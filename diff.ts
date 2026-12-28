// What a pick and its edits are, and the text the agent gets. No DOM here, so tests call it directly.

/** Where an element's look is written, and what a change to it reaches. */
export type Target = {
	/** The selector the live override uses, and the key of its edits. */
	readonly selector: string;
	/** The rule as its file has it (`.item`, `.screen .pages button`); for one element alone, the element in words. */
	readonly name: string;
	/** `one`: this element alone, whatever its rule. */
	readonly scope: "rule" | "one";
	/** `log-list.module.css` and its plugin. */
	readonly file?: string;
	readonly plugin?: string;
	/** What the element is, in words: its tag, label and text. */
	readonly what: string;
	/** The nearest class around it, for one element alone. */
	readonly inside?: string;
};

/** The rule that decides a value today: its selector, and the `@container` or `@media` it stands in. */
export type Rule = {
	readonly name: string;
	readonly within: string;
	/** Where the same selector sets it again, for other widths. */
	readonly again?: readonly string[];
};

/** One changed property: the value the page had, the CSS now applied, and what that comes to in the browser. */
export type Change = {
	readonly before: string;
	readonly after: string;
	readonly shown: string;
	readonly rule?: Rule;
};

export const STATES = ["", ":hover", ":focus-visible", ":active", ":disabled", "::before", "::after"] as const;
export type State = (typeof STATES)[number];

export type Edit = {
	readonly target: Target;
	readonly state: State;
	readonly count: number;
	readonly changes: Readonly<Record<string, Change>>;
	readonly note: string;
	readonly sent: boolean;
};

/** A change to what is there, not to how it looks. `words` says it to the agent, `short` in the panel's list. */
export type Act = {
	readonly id: string;
	readonly kind: "text" | "order" | "copy" | "insert";
	readonly words: string;
	readonly short: string;
	readonly undo: string;
	readonly sent: boolean;
};

export type Work = { readonly edits: readonly Edit[]; readonly acts: readonly Act[] };

export const keyOf = (target: Target, state: State): string => `${target.selector}|${state}`;

/**
 * Chord names a CSS module's class `chord_<hash of plugin and path>_<file>_<class>` (chord's css-modules.ts), a dash of
 * the file's name turned into `_`. Where the file's name ends shows in what every class of that hash (`all`) starts
 * with; the only class of its file is split at the last `_`.
 */
export function readClass(
	name: string,
	all: readonly string[],
): { readonly file: string; readonly className: string } | undefined {
	const match = /^(chord_[0-9a-f]{8}_)(.+)$/.exec(name);
	if (match === null) return undefined;
	const [, prefix = "", rest = ""] = match;
	const parts = rest.split("_");
	const others = all.filter((one) => one !== name && one.startsWith(prefix)).map((one) => one.slice(prefix.length));
	let words = parts.length - 1;
	while (words > 1 && !others.every((one) => one.startsWith(`${parts.slice(0, words).join("_")}_`))) words--;
	return { file: `${parts.slice(0, words).join("-")}.module.css`, className: parts.slice(words).join("_") };
}

/**
 * The plugin a stylesheet belongs to, from its address. An installed one is named by its source
 * (`dir-reading-list-difjk3znezx7b`), one of Pi Roam's own by its bare name.
 */
export function readPlugin(href: string): { readonly name: string; readonly installed: boolean } | undefined {
	const id = /\/_chord\/web\/plugin\/(.+?)\.[0-9a-f]{64}\./.exec(href)?.[1];
	if (id === undefined) return undefined;
	const [source = "", ...path] = decodeURIComponent(id).split("/");
	const installed = /^(?:dir|git|npm)-(.+)-[a-z0-9]{13}$/.exec(source);
	return { name: [installed?.[1] ?? source, ...path].join("/"), installed: installed !== null };
}

/** A size without the crumbs a screen scaled to 125% or 150% leaves on it: 63.9929px is 64px. */
export const tidy = (value: string): string =>
	value.replace(/-?\d+\.\d+(?=px)/g, (text) => {
		const size = Number(text);
		const whole = Math.round(size);
		return Math.abs(size - whole) < 0.05 ? `${whole}` : `${Math.round(size * 100) / 100}`;
	});

export function hasWork(edit: Edit): boolean {
	return Object.keys(edit.changes).length > 0 || edit.note.trim() !== "";
}

function whereOf({ target, count }: Edit): string {
	const file = target.file === undefined ? "" : ` in \`${target.file}\``;
	const plugin = target.plugin === undefined ? "" : ` (plugin ${target.plugin})`;
	if (target.scope === "one")
		return `Only this one element: ${target.what}${target.inside === undefined ? "" : `, inside \`${target.inside}\``}${file}${plugin}. Give it a class of its own, or a condition, so the others stay as they are`;
	return `\`${target.name}\`${file}${plugin}: ${target.what}${count > 1 ? `, ${count} on the page` : ""}`;
}

/** What a change comes to, in the browser's words; a plain size in the user's, since a scaled screen bends 1px to 0.75px. */
export const comesTo = ({ after, shown }: Change): string => (/^-?[\d.]+px$/.test(after) ? after : tidy(shown));

/** A picked image is megabytes of text: the request names it instead. */
export const imageless = (text: string): string => text.replace(/url\("?data:[^)]*\)/g, "url(the image I attach)");

function changeLine(edit: Edit, property: string, change: Change): string {
	if (property === "display" && change.after === "none") return "Remove it (I hid it with `display: none`)";
	const comes = comesTo(change);
	const shown = change.after === comes || comes.length > 60 ? "" : ` (${comes})`;
	const { rule } = change;
	const other = rule !== undefined && rule.name !== `${edit.target.name}${edit.state}`;
	const place = [
		other && edit.target.scope === "rule" ? ` \`${rule.name}\`` : "",
		rule !== undefined && rule.within !== "" ? ` inside \`${rule.within}\`` : "",
	].join("");
	const today =
		rule === undefined
			? "; no rule of the plugin's sets it yet"
			: place === ""
				? ""
				: `; set today by the rule${place}`;
	const again = (rule?.again ?? []).map((one) => `\`${one}\``).join(" and ");
	// At another width a grid may have a column more: its template is changed alike, not overwritten.
	const alike = property.startsWith("grid-template")
		? "sets one of its own: make the same change there and keep the columns, rows and areas only it has"
		: "sets it too: use this value there as well";
	const widths = again === "" ? "" : `; ${again} ${alike}`;
	return `${property}: ${tidy(change.before)} → ${change.after}${shown}${today}${widths}`;
}

/** The request the agent reads: a rule per edit, exact values, nothing to guess. */
export function promptOf(work: Work, opening = ""): string {
	const lines = [
		`${opening} Apply these UI changes to the plugin's source. I made them live on the page, so the values are exact. Change only what is listed, keep \`var(--…)\` tokens as tokens, change a value in the rule that sets it today, then apply the plugin.`.trim(),
	];
	let number = 0;
	for (const edit of work.edits.filter(hasWork)) {
		lines.push("", `${++number}. ${whereOf(edit)}`);
		if (edit.state !== "") lines.push(`   On \`${edit.state}\`:`);
		for (const [property, change] of Object.entries(edit.changes))
			lines.push(`   - ${imageless(changeLine(edit, property, change))}`);
		if (edit.note.trim() !== "") lines.push(`   - Note: ${edit.note.trim()}`);
	}
	for (const act of work.acts) lines.push("", `${++number}. ${act.words}`);
	return lines.join("\n");
}

/** The way back, for a change that turned out wrong once it was in the code. */
export function revertOf(work: Work): string {
	const back = work.edits.map((edit) => ({
		...edit,
		note: "",
		changes: Object.fromEntries(
			Object.entries(edit.changes).map(([property, { before, after, rule }]) => [
				property,
				{ before: after, after: tidy(before), shown: before, ...(rule === undefined ? {} : { rule }) },
			]),
		),
	}));
	const acts = work.acts.map((act) => ({ ...act, words: act.undo }));
	return promptOf({ edits: back, acts }, "I want these back as they were before my last request.");
}
