// The page's stylesheets, read: whose a class is, which rule decides a value, what `:hover` would look like, the tokens.

import { type Rule, readClass, readPlugin, type State, type Target } from "./diff.ts";
import { splitTop } from "./values.ts";

const CLASS = /chord_[0-9a-f]{8}_[\w-]+/g;

type Found = { readonly rule: CSSStyleRule; readonly within: readonly string[]; readonly own: boolean };
type Owner = { readonly name: string; readonly installed: boolean };

/** What stands before a grouping rule's braces: `@container list (min-width: 640px)`. */
function prelude(rule: CSSRule): string {
	if (rule instanceof CSSStyleRule) return "";
	const text = rule.cssText;
	return text.slice(0, text.indexOf("{")).trim();
}

function walk(sheet: CSSStyleSheet, see: (rule: CSSStyleRule, within: readonly string[]) => void): void {
	const into = (rules: CSSRuleList, within: readonly string[]) => {
		for (const rule of rules) {
			if (rule instanceof CSSStyleRule) see(rule, within);
			else if ("cssRules" in rule && !(rule instanceof CSSKeyframesRule))
				into(rule.cssRules as CSSRuleList, [...within, prelude(rule)]);
		}
	};
	try {
		into(sheet.cssRules, []);
	} catch {
		// A stylesheet of another origin can't be read.
	}
}

type Read = {
	readonly sheets: string;
	readonly rules: readonly Found[];
	readonly owners: ReadonlyMap<string, Owner>;
	readonly names: ReadonlyMap<string, { readonly file: string; readonly className: string }>;
};
let last: Read | undefined;

/** Every style rule on the page, read again once an apply changed the stylesheets. */
function read(): Read {
	const sheets = [...document.styleSheets].map((sheet) => sheet.href).join("\n");
	if (last?.sheets === sheets) return last;
	const rules: Found[] = [];
	const owners = new Map<string, Owner>();
	for (const sheet of document.styleSheets) {
		const owner = readPlugin(sheet.href ?? "");
		walk(sheet, (rule, within) => {
			rules.push({ rule, within, own: owner?.installed === true });
			if (owner !== undefined) for (const [name] of rule.selectorText.matchAll(CLASS)) owners.set(name, owner);
		});
	}
	const all = [...owners.keys()];
	const names = new Map(
		all.flatMap((name) => {
			const found = readClass(name, all);
			return found === undefined ? [] : [[name, found] as const];
		}),
	);
	last = { sheets, rules, owners, names };
	return last;
}

/** A selector or condition as its file has it, Chord's prefixes gone. */
function plain(text: string): string {
	const { names } = read();
	return text
		.replace(CLASS, (name) => names.get(name)?.className ?? name)
		.replace(/^(@container )chord_[0-9a-f]{8}_\w+?_([a-zA-Z0-9-]+)(?=[ (])/, "$1$2");
}

const classesOf = (el: Element) => [...el.classList].filter((name) => name.startsWith("chord_"));

/** Whether `el` is part of a plugin someone installed: the nearest class around it says whose it is. */
export function isYours(el: Element): boolean {
	const { owners } = read();
	for (let up: Element | null = el; up !== null; up = up.parentElement) {
		for (const name of classesOf(up)) {
			const owner = owners.get(name);
			if (owner !== undefined) return owner.installed;
		}
	}
	return false;
}

/** The layers a moved `el` can line up with: what is beside it, and beside each element around it, that can be seen. */
export function layersAround(el: Element, moving: readonly Element[]): readonly Element[] {
	const found: Element[] = [];
	const root = rootOf(el);
	const seen = (one: Element) => {
		if (one.closest("[data-fiddle-ui]") !== null || moving.some((own) => own.contains(one))) return false;
		const box = one.getBoundingClientRect();
		const onScreen = box.right > 0 && box.bottom > 0 && box.left < innerWidth && box.top < innerHeight;
		return box.width > 0 && box.height > 0 && onScreen && one.checkVisibility({ visibilityProperty: true });
	};
	for (let up: Element = el; up !== root && up.parentElement !== null; up = up.parentElement) {
		// An element around the moved one has edges to line up with too, if only the nearest: the others are far off.
		if (up.parentElement === el.parentElement) found.push(up.parentElement);
		found.push(...[...up.parentElement.children].filter((one) => !one.contains(el) && seen(one)));
	}
	return found;
}

/** The plugin's outermost element around `el`. */
export function rootOf(el: Element): Element {
	let root = el;
	for (let up: Element | null = el; up !== null && isYours(up); up = up.parentElement) root = up;
	return root;
}

export function wordsOf(el: Element): string {
	const text = (el instanceof HTMLElement ? el.innerText : (el.textContent ?? ""))
		.replace(/\s+/g, " ")
		.trim()
		.slice(0, 40);
	const words = el.getAttribute("aria-label") ?? text;
	return `<${el.tagName.toLowerCase()}>${words === "" ? "" : ` "${words}"`}`;
}

/** The parts of a rule's selector that take `el`, a state's part left out. */
function partsFor(el: Element, rule: CSSStyleRule, state: string): readonly string[] {
	return splitTop(rule.selectorText, ",").filter((part) => {
		if (state !== "" && !part.includes(state)) return false;
		try {
			return el.matches(state === "" ? part : part.replaceAll(state, "") || "*");
		} catch {
			return false;
		}
	});
}

const MARK = "data-fiddle-pick";
let marks = 0;

/** This element alone. */
export function targetOne(el: Element): Target {
	if (!el.hasAttribute(MARK)) el.setAttribute(MARK, `${Date.now().toString(36)}${marks++}`);
	const { owners, names } = read();
	const what = wordsOf(el);
	const one = `[${MARK}="${el.getAttribute(MARK)}"]`;
	for (let up: Element | null = el; up !== null; up = up.parentElement) {
		const near = classesOf(up)[0];
		const found = near === undefined ? undefined : names.get(near);
		if (near === undefined || found === undefined) continue;
		const plugin = owners.get(near)?.name;
		return {
			selector: one,
			name: what,
			scope: "one",
			file: found.file,
			...(plugin === undefined ? {} : { plugin }),
			what,
			inside: `.${found.className}`,
		};
	}
	return { selector: one, name: what, scope: "one", what };
}

/** What a change to `el` can go to: each of its classes, or, without one, the plugin's selectors that style it. */
export function targetsOf(el: Element): readonly Target[] {
	const { rules, owners, names } = read();
	const what = wordsOf(el);
	const own = classesOf(el).flatMap((name): Target[] => {
		const found = names.get(name);
		const owner = owners.get(name);
		if (found === undefined || owner?.installed !== true) return [];
		// Three times the class: over any rule of the plugin's own.
		const selector = `.${CSS.escape(name)}`.repeat(3);
		return [{ selector, name: `.${found.className}`, scope: "rule", file: found.file, plugin: owner.name, what }];
	});
	if (own.length > 0) return own;
	const seen = new Map<string, Target>();
	for (const { rule, own: yours } of rules) {
		if (!yours) continue;
		for (const part of partsFor(el, rule, "")) {
			const name = part.match(CLASS)?.[0];
			const file = name === undefined ? undefined : names.get(name)?.file;
			if (name === undefined || file === undefined || /:(hover|active|focus|disabled)/.test(part)) continue;
			const plugin = owners.get(name)?.name ?? "";
			seen.set(part, { selector: part, name: plain(part), scope: "rule", file, plugin, what });
		}
	}
	const found = [...seen.values()].reverse();
	return found.length > 0 ? found : [targetOne(el)];
}

export function nameOf(el: Element): string {
	const own = classesOf(el)[0];
	const found = own === undefined ? undefined : read().names.get(own);
	return found === undefined ? `<${el.tagName.toLowerCase()}>` : `.${found.className}`;
}

/** What an agent needs to find `el` in the source and see it: its rules, what it is in, how it looks now. */
export function contextOf(el: Element): string {
	const target = targetsOf(el)[0];
	const { rules, names } = read();
	const around: string[] = [];
	for (let up = el.parentElement; up !== null && isYours(up) && around.length < 6; up = up.parentElement) {
		const name = classesOf(up)[0];
		const found = name === undefined ? undefined : names.get(name)?.className;
		around.push(found === undefined ? up.tagName.toLowerCase() : `.${found}`);
	}
	const styledBy = rules
		.filter(({ rule, own }) => own && partsFor(el, rule, "").length > 0)
		.map(({ rule, within }) => {
			const place = within
				.filter((one) => /^@(container|media)/.test(one))
				.map(plain)
				.join(" ");
			return `\`${plain(partsFor(el, rule, "").at(-1) ?? "")}\`${place === "" ? "" : ` in \`${place}\``}`;
		});
	const style = getComputedStyle(el);
	const { width, height } = el.getBoundingClientRect();
	const say = ["display", "padding", "gap", "border-radius", "font-size", "font-weight", "color", "background-color"];
	const looks = say.map((name) => `${name}: ${style.getPropertyValue(name)}`).join("; ");
	const own =
		target?.scope === "rule" && /^\.[\w-]+$/.test(target.name)
			? ` (\`styles.${target.name.slice(1)}\` in the markup)`
			: "";
	return [
		`This element of the Pi Roam plugin ${target?.plugin ?? "on the page"}: ${wordsOf(el)}`,
		`- Rule: \`${target?.name ?? ""}\`${own}${target?.file === undefined ? "" : `, \`${target.file}\``}`,
		`- Inside: ${around.join(" < ") || "the plugin's root"}`,
		`- Styled by: ${[...new Set(styledBy)].join(", ") || "no rule of the plugin's"}`,
		`- Now: ${Math.round(width)} × ${Math.round(height)} px; ${looks}`,
	].join("\n");
}

/** Whether a declaration of `declared` says something about `property`. */
function speaks(declared: string, property: string): boolean {
	if (declared === property) return true;
	// The browser keeps `overflow` as its two axes.
	if (property === "overflow") return declared.startsWith("overflow-");
	const radius = /radius/.test(property);
	if (radius || /radius/.test(declared)) return radius && /radius/.test(declared);
	const family = (name: string) =>
		/^(inline-size|width)$/.test(name)
			? "width"
			: /^(block-size|height)$/.test(name)
				? "height"
				: /^(min|max)-/.test(name)
					? name.replace("inline-size", "width").replace("block-size", "height")
					: /gap$/.test(name)
						? "gap"
						: /^(top|right|bottom|left)$/.test(name)
							? "inset"
							: (name.split("-")[0] ?? name);
	const own = family(property);
	return own === family(declared) && !["font", "text", "grid", "align", "flex", "overflow"].includes(own);
}

/**
 * The rule that decides `property` on `el`: the one where `after` would show if it were written there. Tried, not
 * worked out, so layers, containers and specificity are the browser's own. Call it with Fiddle's overrides off.
 */
export function ruleFor(el: Element, state: State, property: string, after: string, shown: string): Rule | undefined {
	const pseudo = state.startsWith("::") ? state : undefined;
	const look = () => getComputedStyle(el, pseudo).getPropertyValue(property);
	// Pi Roam's own rules are not the plugin's to change.
	const candidates = read().rules.filter(
		({ rule, own }) => own && [...rule.style].some((name) => speaks(name, property)),
	);
	for (const { rule, within } of candidates.reverse()) {
		// A state's own rules are tried through the copies that show it (`stateRules`), so here by selector alone.
		const parts = partsFor(el, rule, state);
		if (parts.length === 0) continue;
		const name = plain(parts.at(-1) ?? "");
		const place = {
			name,
			within: within
				.filter((one) => !one.startsWith("@layer"))
				.map(plain)
				.join(" "),
		};
		if (state !== "" && pseudo === undefined) return place;
		const text = rule.style.cssText;
		rule.style.setProperty(property, after);
		const wins = look() === shown;
		rule.style.cssText = text;
		if (!wins) continue;
		const again = candidates
			.filter((one) => one.rule !== rule && one.rule.selectorText === rule.selectorText)
			.map((one) =>
				one.within
					.filter((group) => /^@(container|media)/.test(group))
					.map(plain)
					.join(" "),
			)
			.filter((group) => group !== "" && group !== place.within);
		return again.length === 0 ? place : { ...place, again: [...new Set(again)] };
	}
	return undefined;
}

/** What the CSS says, not what it comes to: `minmax(0, 1fr) 144px` where the browser answers pixels. */
export function authored(el: Element, property: string): string | undefined {
	const value = getComputedStyle(el).getPropertyValue(property);
	for (const { rule } of read().rules.toReversed()) {
		const text = rule.style.getPropertyValue(property);
		if (text === "" || partsFor(el, rule, "").length === 0) continue;
		const all = rule.style.cssText;
		rule.style.setProperty(property, "none");
		const wins = getComputedStyle(el).getPropertyValue(property) !== value;
		rule.style.cssText = all;
		if (wins) return text;
	}
	return undefined;
}

let muted: readonly (() => void)[] = [];

/**
 * Turns the page's hover and press rules off, or on again. A dragged layer is under a pressed pointer all the way: a
 * button that shrinks while pressed would be lined up at a size it doesn't keep.
 */
export function muteStates(on: boolean): void {
	for (const back of muted) back();
	muted = [];
	if (!on) return;
	const pressed = /:(hover|active)(?![\w-])/;
	muted = read().rules.flatMap(({ rule }) => {
		const text = rule.selectorText;
		if (!pressed.test(text)) return [];
		// `:not(:hover)` is how it looks without the pointer: that one stays.
		const kept = splitTop(text, ",").filter((part) => !pressed.test(part.replace(/:not\([^)]*\)/g, "")));
		if (kept.length > 0 && kept.join() === splitTop(text, ",").join()) return [];
		rule.selectorText = kept.length === 0 ? ":not(*)" : kept.join(", ");
		return [
			() => {
				rule.selectorText = text;
			},
		];
	});
}

export const SHOWN = "data-fiddle-state";

/** Copies of the page's rules for `state`, for the element marked `SHOWN` to look so without the pointer or focus. */
export function stateRules(state: State): string {
	if (state === "" || state.startsWith("::")) return "";
	const copies = read().rules.flatMap(({ rule, within }) => {
		if (!rule.selectorText.includes(state)) return [];
		const body = `${rule.selectorText.replaceAll(state, `[${SHOWN}]`)} { ${rule.style.cssText} }`;
		return [within.reduceRight((inner, one) => `${one} { ${inner} }`, body)];
	});
	return copies.join("\n");
}

export type Token = { readonly name: string; readonly label: string; readonly value: string; readonly px: number };
export type Preset = { readonly label: string; readonly set: Readonly<Record<string, string>> };
export type Tokens = {
	readonly padding: readonly Token[];
	readonly gap: readonly Token[];
	readonly radius: readonly Token[];
	readonly font: readonly Token[];
	readonly color: readonly Token[];
	readonly shadow: readonly Token[];
	readonly presets: readonly Preset[];
};

/** Pi Roam's design tokens with what each comes to in this theme, one per size. */
export function readTokens(ui: string): Tokens {
	const declared = new Set<string>();
	for (const { rule } of read().rules)
		for (const name of rule.style) if (name.startsWith("--semantic-")) declared.add(name);
	const names = [...declared].sort();
	const probe = document.createElement("div");
	probe.setAttribute(ui, "");
	probe.style.position = "fixed";
	probe.style.visibility = "hidden";
	document.body.append(probe);
	const label = (name: string, prefix: RegExp) => name.replace(prefix, "");
	const sizes = (pattern: RegExp, prefix: RegExp) => {
		const seen = new Map<number, Token>();
		for (const name of names.filter((one) => pattern.test(one))) {
			probe.style.width = `var(${name})`;
			const value = getComputedStyle(probe).width;
			const px = Number.parseFloat(value);
			if (!Number.isNaN(px) && !seen.has(px)) seen.set(px, { name, label: label(name, prefix), value, px });
		}
		return [...seen.values()].sort((a, b) => a.px - b.px);
	};
	const noise = /-(hover|active|halo|media)|data-viz|code|sender|logo|slider|switch|radio|checkbox|skeleton/;
	const styled = (property: string, pattern: RegExp, prefix: RegExp) =>
		names
			.filter((name) => pattern.test(name) && !noise.test(name))
			.map((name) => {
				probe.style.setProperty(property, `var(${name})`);
				const value = getComputedStyle(probe).getPropertyValue(property);
				return { name, label: label(name, prefix), value, px: 0 };
			});
	const parts = ["font-family", "font-size", "font-weight", "line-height", "letter-spacing"];
	const presets = names
		.filter((name) => /^--semantic-typography-(ui|heading-app|code)-.*-font-size$/.test(name))
		.map((name) => name.slice(0, -"-font-size".length))
		.map((base) => ({
			label: base.replace(/^--semantic-typography-/, ""),
			set: Object.fromEntries(
				parts.filter((part) => declared.has(`${base}-${part}`)).map((part) => [part, `var(${base}-${part})`]),
			),
		}));
	const tokens = {
		padding: sizes(/^--semantic-dimension-space-padding-/, /^--semantic-dimension-space-padding-/),
		gap: sizes(/^--semantic-dimension-space-gap-/, /^--semantic-dimension-space-gap-/),
		radius: sizes(/^--semantic-dimension-radius-/, /^--semantic-dimension-radius-/),
		font: sizes(/^--semantic-typography-(ui|heading-app)-.*font-size$/, /^--semantic-typography-|-font-size$/g),
		color: styled("color", /^--semantic-color-(text|background|border|icon)-/, /^--semantic-color-/),
		shadow: styled("box-shadow", /^--semantic-shadow-/, /^--semantic-shadow-/),
		presets,
	};
	probe.remove();
	return tokens;
}
