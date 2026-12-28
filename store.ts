// The work of this tab: edits, structure changes, undo and redo, what was sent. Edits to rules outlive a plugin apply (the
// page is drawn anew then) and a reload; what was done to one element lasts as long as the element.

import { useSyncExternalStore } from "react";
import { type Act, type Edit, hasWork, keyOf, type State, type Target, type Work } from "./diff.ts";
import { inCode, inPage, paint, ruleOf } from "./live.ts";

const KEY = "isagi.fiddle.edits";
const LOG = "isagi.fiddle.log";

export type Sent = Work & { readonly at: number };
type Snapshot = Work & { readonly landed: number };

function load<T>(storage: () => Storage, key: string, fallback: T): T {
	try {
		return (JSON.parse(storage().getItem(key) ?? "null") as T | null) ?? fallback;
	} catch {
		return fallback;
	}
}
function save(storage: () => Storage, key: string, value: unknown): void {
	try {
		storage().setItem(key, JSON.stringify(value));
	} catch {
		// Private mode: it lasts as long as the page.
	}
}

const session = () => sessionStorage;
const local = () => localStorage;
const lasting = (edits: readonly Edit[]) => edits.filter((edit) => edit.target.scope === "rule");

let state: Snapshot = { edits: lasting(load(session, KEY, [] as Edit[])), acts: [], landed: 0 };
let log: readonly Sent[] = load(local, LOG, [] as Sent[]);
let past: Work[] = [];
let future: Work[] = [];
/** The last change's name: a run of the same one (a drag, a held key) is one step of undo. */
let run = "";
let runAt = 0;
/** What there was when a drag took hold; until it ends, all it does is one step, however long it takes. */
let grip: { readonly work: Work; readonly steps: number } | undefined;
const listeners = new Set<() => void>();

/** How an act is done and undone on the page, by its id. Not stored: a reload draws the page without it. */
type Doing = { readonly el: Element; readonly css?: string; readonly do: () => void; readonly undo: () => void };
const doings = new Map<string, Doing>();
let done: readonly string[] = [];

function perform(acts: readonly Act[]): void {
	const wanted = acts.map((act) => act.id);
	for (const id of done.toReversed()) if (!wanted.includes(id)) doings.get(id)?.undo();
	for (const id of wanted) if (!done.includes(id)) doings.get(id)?.do();
	done = wanted;
}

function draw(work: Work): void {
	paint(
		work.edits,
		work.acts.flatMap((act) => doings.get(act.id)?.css ?? []),
	);
}

function set(next: Partial<Snapshot>): void {
	const edits = (next.edits ?? state.edits).filter(hasWork);
	state = { ...state, ...next, edits };
	perform(state.acts);
	draw(state);
	save(session, KEY, lasting(edits));
	for (const listener of listeners) listener();
}

function step(name: string, next: Partial<Work>): void {
	const now = Date.now();
	if (name !== run || (grip === undefined && now - runAt > 800)) {
		past = [...past.slice(-99), { edits: state.edits, acts: state.acts }];
		future = [];
	}
	run = name;
	runAt = now;
	set({ ...next, landed: 0 });
}

/** A drag begins. */
export function hold(): void {
	run = "";
	grip = { work: { edits: state.edits, acts: state.acts }, steps: past.length };
}

/** A drag ends. Where it is given up, everything is as it was before it, and no step of undo is left of it. */
export function release(kept: boolean): void {
	if (!kept && grip !== undefined && past.length > grip.steps) {
		past = past.slice(0, grip.steps);
		set({ ...grip.work, landed: 0 });
	}
	grip = undefined;
	run = "";
}

export function useWork(): Snapshot & {
	readonly log: readonly Sent[];
	readonly undos: number;
	readonly redos: number;
} {
	const snapshot = useSyncExternalStore(
		(listener) => {
			listeners.add(listener);
			return () => listeners.delete(listener);
		},
		() => state,
	);
	return { ...snapshot, log, undos: past.length, redos: future.length };
}

function editOf(target: Target, at: State): Edit {
	const own = state.edits.find((edit) => keyOf(edit.target, edit.state) === keyOf(target, at));
	const count = document.querySelectorAll(target.selector).length;
	return own ?? { target, state: at, count, changes: {}, note: "", sent: false };
}

function put(edits: readonly Edit[], edit: Edit): readonly Edit[] {
	const key = keyOf(edit.target, edit.state);
	const at = edits.findIndex((one) => keyOf(one.target, one.state) === key);
	return at === -1 ? [...edits, edit] : edits.map((one, index) => (index === at ? edit : one));
}

export type Pick = { readonly el: Element; readonly target: Target };

/**
 * Sets properties on every pick's rule. A value the code already has is no edit. False where the browser takes none of
 * them.
 */
export function setProperties(picks: readonly Pick[], at: State, wanted: Readonly<Record<string, string>>): boolean {
	const valid = Object.entries(wanted).filter(([property, value]) => CSS.supports(property, value));
	if (valid.length === 0) return false;
	let edits = state.edits;
	const seen = new Set<string>();
	for (const { el, target } of picks) {
		if (seen.has(target.selector)) continue;
		seen.add(target.selector);
		for (const [property, after] of valid) {
			const edit = edits.find((one) => keyOf(one.target, one.state) === keyOf(target, at)) ?? editOf(target, at);
			const old = edit.changes[property];
			const before = old?.before ?? inCode(el, at, property);
			const { [property]: _, ...others } = edit.changes;
			const trial = put(edits, { ...edit, changes: { ...others, [property]: { before, after, shown: after } } });
			draw({ edits: trial, acts: state.acts });
			const shown = inPage(el, at, property);
			const rule = old?.rule ?? (shown === before ? undefined : ruleOf(el, at, property, after, shown));
			const change = { before, after, shown, ...(rule === undefined ? {} : { rule }) };
			const changes = shown === before ? others : { ...edit.changes, [property]: change };
			edits = put(edits, { ...edit, changes, sent: false });
		}
	}
	const name = `${[...seen].join()}|${at}|${valid.map(([property]) => property).join()}`;
	step(name, { edits });
	return true;
}

/** Takes one change back, whenever it was made. */
export function drop(edit: Edit, property: string): void {
	const { [property]: _, ...changes } = edit.changes;
	step(`drop ${Date.now()}`, { edits: put(state.edits, { ...edit, changes }) });
}

/** Takes back all that was changed on a rule, in every state. */
export function reset(target: Target): void {
	step(`reset ${Date.now()}`, { edits: state.edits.filter((edit) => edit.target.selector !== target.selector) });
}

export function setNote(target: Target, at: State, note: string): void {
	step(`note ${target.selector}`, { edits: put(state.edits, { ...editOf(target, at), note, sent: false }) });
}

/** Does something to what is on the page; the last act of the same `kind` on the same thing (`id`) is replaced. */
export function act(what: Omit<Act, "sent">, doing: Doing): void {
	if (done.includes(what.id)) {
		doings.get(what.id)?.undo();
		done = done.filter((id) => id !== what.id);
	}
	doings.set(what.id, doing);
	step(`act ${what.id}`, { acts: [...state.acts.filter((one) => one.id !== what.id), { ...what, sent: false }] });
}

export function dropAct(id: string): void {
	step(`drop ${id}`, { acts: state.acts.filter((one) => one.id !== id) });
}

export function undo(): void {
	const back = past.at(-1);
	if (back === undefined) return;
	past = past.slice(0, -1);
	future = [...future, { edits: state.edits, acts: state.acts }];
	run = "";
	set({ ...back, landed: 0 });
}

export function redo(): void {
	const next = future.at(-1);
	if (next === undefined) return;
	future = future.slice(0, -1);
	past = [...past, { edits: state.edits, acts: state.acts }];
	run = "";
	set({ ...next, landed: 0 });
}

export function clear(): void {
	if (state.edits.length + state.acts.length > 0) step(`clear ${Date.now()}`, { edits: [], acts: [] });
}

export function markSent(work: Work): void {
	log = [{ ...work, at: Date.now() }, ...log].slice(0, 30);
	save(local, LOG, log);
	past = [];
	future = [];
	set({
		edits: state.edits.map((edit) => ({ ...edit, sent: true })),
		acts: state.acts.map((one) => ({ ...one, sent: true })),
	});
}

/** Puts a sent request's rule edits on the page again. */
export function restore(sent: Sent): void {
	let { edits } = state;
	for (const edit of lasting(sent.edits)) edits = put(edits, { ...edit, sent: false });
	step(`restore ${sent.at}`, { edits });
}

/** Drops each sent change the code now makes by itself. One whose element isn't on the page is left waiting. */
export function settle(): void {
	let landed = 0;
	const edits = state.edits.map((edit) => {
		if (!edit.sent) return edit;
		const el = document.querySelector(edit.target.selector);
		if (el === null) return edit;
		const waiting = Object.entries(edit.changes).filter(
			([property]) => inCode(el, edit.state, property) !== inPage(el, edit.state, property),
		);
		const count = Object.keys(edit.changes).length - waiting.length;
		landed += count;
		// Its note went along with the last change.
		return count === 0 ? edit : { ...edit, changes: Object.fromEntries(waiting), note: "" };
	});
	// Once the page is drawn anew, what was sent about one element is the code's to show.
	const acts = state.acts.filter((one) => !one.sent || doings.get(one.id)?.el.isConnected === true);
	if (acts.length < state.acts.length) set({ acts });
	if (landed > 0) set({ edits, landed: state.landed + landed });
}

export function repaint(): void {
	perform(state.acts);
	draw(state);
}
