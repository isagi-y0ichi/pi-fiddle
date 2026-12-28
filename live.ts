// What Fiddle puts on the page: the overrides, the state being looked at, a narrower pane, slower motion. All of it in
// constructed sheets, since the page's CSP refuses a <style> of ours, and none of it in the plugin's own elements.

import { muteStates, rootOf, ruleFor, SHOWN, stateRules } from "./css.ts";
import type { Edit, Rule, State } from "./diff.ts";

const values = new CSSStyleSheet();
const states = new CSSStyleSheet();
const frame = new CSSStyleSheet();
const side = new CSSStyleSheet();
const lens = new CSSStyleSheet();
const still = new CSSStyleSheet();
// Over the overrides too, whose own `transition` would have a value read halfway: `:is()` counts as its strongest part.
const ALL = ":is(*, #fiddle#fiddle)";
still.replaceSync(`${ALL}, ${ALL}::before, ${ALL}::after { transition: none !important }`);
still.disabled = true;
let steady = false;
// The order is the cascade's: a state's copies under the overrides.
const sheets = [states, values, frame, side, lens, still];

export function mount(): void {
	unmount();
	document.adoptedStyleSheets = [...document.adoptedStyleSheets, ...sheets];
}

export function unmount(): void {
	document.adoptedStyleSheets = document.adoptedStyleSheets.filter((sheet) => !sheets.includes(sheet));
}

/** Puts the overrides on the page; `order` are the rules of moved children. */
export function paint(edits: readonly Edit[], order: readonly string[]): void {
	const rules = edits.map(({ target, state, changes }) => {
		const body = Object.entries(changes)
			.map(([name, change]) => `${name}: ${change.after} !important;`)
			.join(" ");
		const plain = state === "" || state.startsWith("::");
		const shown = plain ? "" : `, ${target.selector}[${SHOWN}="${state}"]`;
		return `${target.selector}${state}${shown} { ${body} }`;
	});
	values.replaceSync([...rules, ...order].join("\n"));
}

/** Holds the page's transitions and pressed looks off, for a dragged layer to stay itself and under the pointer. */
export function holdStill(on: boolean): void {
	steady = on;
	still.disabled = !on;
	muteStates(on);
}

export function showBefore(on: boolean): void {
	values.disabled = on;
}

let shownOn: readonly Element[] = [];

/** Makes `els` look as in `state`. */
export function showState(els: readonly Element[], state: State): void {
	for (const el of shownOn) el.removeAttribute(SHOWN);
	const plain = state === "" || state.startsWith("::");
	shownOn = plain ? [] : els;
	for (const el of shownOn) el.setAttribute(SHOWN, state);
	states.replaceSync(plain ? "" : stateRules(state));
}

/** `work` with the element settled in `state` and past its transitions; nothing is drawn in between. */
function measured<T>(el: Element, state: State, of: string, work: (look: (property: string) => string) => T): T {
	const pseudo = state.startsWith("::") ? state : undefined;
	const foreign = pseudo === undefined && state !== "" && el.getAttribute(SHOWN) !== state;
	const was = shownOn;
	const wasState = (was[0]?.getAttribute(SHOWN) ?? "") as State;
	if (foreign) showState([el], state);
	// A transition itself is read as it is: turned off, it would always say there is none.
	still.disabled = of.startsWith("transition") && !steady;
	try {
		return work((property) => getComputedStyle(el, pseudo).getPropertyValue(property));
	} finally {
		if (foreign) showState(was, wasState);
		getComputedStyle(el, pseudo).getPropertyValue("color");
		still.disabled = !steady;
	}
}

/** What `property` is with the overrides on. */
export function inPage(el: Element, state: State, property: string): string {
	return measured(el, state, property, (look) => look(property));
}

/** What `property` is in the code, without the overrides. */
export function inCode(el: Element, state: State, property: string): string {
	return measured(el, state, property, (look) => {
		const was = values.disabled;
		values.disabled = true;
		const value = look(property);
		values.disabled = was;
		look(property);
		return value;
	});
}

/** The rule to change for `after` to show. */
export function ruleOf(el: Element, state: State, property: string, after: string, shown: string): Rule | undefined {
	return measured(el, state, property, () => {
		const was = values.disabled;
		values.disabled = true;
		const rule = ruleFor(el, state, property, after, shown);
		values.disabled = was;
		return rule;
	});
}

/** Makes room for the panel beside the page, so it covers none of the plugin. */
export function makeRoom(on: boolean): void {
	side.replaceSync(
		on
			? "@media (min-width: 900px) { body { inline-size: calc(100% - 19rem) !important; min-inline-size: 0 !important; } }"
			: "",
	);
}

const ROOT = "data-fiddle-root";

/** Shows the plugin around `el` in a pane of `width` pixels; its container queries follow. */
export function showWidth(el: Element | undefined, width: number | undefined): void {
	for (const old of document.querySelectorAll(`[${ROOT}]`)) old.removeAttribute(ROOT);
	if (el !== undefined && width !== undefined) rootOf(el).setAttribute(ROOT, "");
	const size = `inline-size: ${width}px !important; max-inline-size: min(100%, ${width}px) !important; margin-inline: auto !important;`;
	frame.replaceSync(width === undefined ? "" : `[${ROOT}] { ${size} outline: 1px dashed currentcolor; }`);
}

export type View = { readonly zoom: number; readonly x: number; readonly y: number };
const ZOOMED = "data-fiddle-zoom";

/** Looks at the plugin around `el` closer. A transform, so its layout and container queries stay as they are. */
export function showView(el: Element | undefined, { zoom, x, y }: View): void {
	const plain = zoom === 1 && x === 0 && y === 0;
	const old = document.querySelector(`[${ZOOMED}]`);
	// With nothing pointed at, the view stays on the plugin it was on.
	const root = el === undefined ? (plain ? null : old) : rootOf(el);
	if (old !== root) old?.removeAttribute(ZOOMED);
	root?.setAttribute(ZOOMED, "");
	const look = `transform: translate(${x}px, ${y}px) scale(${zoom}) !important; transform-origin: 0 0 !important;`;
	lens.replaceSync(plain ? "" : `[${ZOOMED}] { ${look} } :has(> [${ZOOMED}]) { overflow: clip !important; }`);
}

/** The view after zooming by `by` with the point `at` staying where it is. */
export function zoomed(el: Element, view: View, at: { readonly x: number; readonly y: number }, by: number): View {
	const zoom = Math.min(8, Math.max(0.25, view.zoom * by));
	const box = rootOf(el).getBoundingClientRect();
	const scale = zoom / view.zoom;
	const x = view.x + (at.x - box.left) * (1 - scale);
	const y = view.y + (at.y - box.top) * (1 - scale);
	return Math.abs(zoom - 1) < 0.03 ? { zoom: 1, x: 0, y: 0 } : { zoom, x, y };
}

let rate = 1;
let timer: ReturnType<typeof setInterval> | undefined;

/** Plays every animation and transition of the page at `next` times its speed; 0 holds them. */
export function setSpeed(next: number): void {
	rate = next;
	const tune = () => {
		for (const animation of document.getAnimations())
			if (animation.playbackRate !== rate) animation.playbackRate = rate;
	};
	tune();
	clearInterval(timer);
	timer = rate === 1 ? undefined : setInterval(tune, 30);
}
