// Changes to what is there: text, order, copies and new elements. React owns the page's elements, so none of them is
// moved or removed: a move is `order`, a removal `display: none`, and what is added are elements React doesn't know.

import { nameOf, targetsOf, wordsOf } from "./css.ts";
import { act } from "./store.ts";

const ids = new WeakMap<Element, string>();
let count = 0;
function idOf(el: Element): string {
	const id = ids.get(el) ?? `e${count++}`;
	ids.set(el, id);
	return id;
}

const pathOf = (el: Element) => {
	const target = targetsOf(el)[0];
	return target?.file === undefined
		? wordsOf(el)
		: `\`${target.name}\` in \`${target.file}\` (plugin ${target.plugin})`;
};

/** Whether `el` holds text alone, so its text can be typed over. */
export const isText = (el: Element) =>
	el.childNodes.length > 0 && [...el.childNodes].every((node) => node.nodeType === 3);

const texts = new WeakMap<Element, string>();

export function setText(el: Element, after: string): void {
	const before = texts.get(el) ?? el.textContent ?? "";
	texts.set(el, before);
	// The text nodes are React's: their data changes, the nodes stay.
	const write = (value: string) =>
		el.childNodes.forEach((node, index) => {
			node.nodeValue = index === 0 ? value : "";
		});
	const parts = [...el.childNodes].map((node) => node.nodeValue ?? "");
	const old = before === parts.join("") ? parts : [before];
	act(
		{
			id: `text ${idOf(el)}`,
			kind: "text",
			words: `Text of ${pathOf(el)}: "${before}" → "${after}" (it may live in the plugin's messages, in each language, or come from data: then change how it is made)`,
			short: `“${before}” → “${after}”`,
			undo: `Text of ${pathOf(el)}: "${after}" → "${before}"`,
		},
		{
			el,
			do: () => write(after),
			undo: () =>
				el.childNodes.forEach((node, index) => {
					node.nodeValue = old[index] ?? "";
				}),
		},
	);
}

/** Types over `el` where it stands. React's own text nodes are put back before the change is written. */
export function typeInto(el: HTMLElement): void {
	const nodes = [...el.childNodes];
	const parts = nodes.map((node) => node.nodeValue);
	const before = el.textContent ?? "";
	el.setAttribute("contenteditable", "plaintext-only");
	el.focus();
	getSelection()?.selectAllChildren(el);
	const keys = (event: KeyboardEvent) => {
		event.stopImmediatePropagation();
		if (event.key !== "Enter" && event.key !== "Escape") return;
		event.preventDefault();
		if (event.key === "Escape") el.textContent = before;
		el.blur();
	};
	const done = () => {
		window.removeEventListener("keydown", keys, true);
		const after = (el.textContent ?? "").replace(/\s+/g, " ");
		el.removeAttribute("contenteditable");
		nodes.forEach((node, index) => {
			node.nodeValue = parts[index] ?? "";
		});
		el.replaceChildren(...nodes);
		if (after !== before && after.trim() !== "") setText(el, after);
	};
	window.addEventListener("keydown", keys, true);
	el.addEventListener("blur", done, { once: true });
}

const kids = (parent: Element) => [...parent.children].filter((el) => el.closest("[data-fiddle-ui]") === null);
const orders = new WeakMap<Element, readonly Element[]>();

export type Moved = "moved" | "flow" | "areas" | "end";

/** The children of a flex or grid parent as they stand now. */
export function inOrder(parent: Element): readonly Element[] {
	return orders.get(parent) ?? kids(parent);
}

/** Moves `el` to `index` among its siblings, in every element of its parent's rule. Says why where it can't. */
export function moveTo(el: Element, index: number): Moved {
	const parent = el.parentElement;
	if (parent === null) return "end";
	const style = getComputedStyle(parent);
	if (!/flex|grid/.test(style.display)) return "flow";
	if (style.gridTemplateAreas !== "none" && getComputedStyle(el).gridRowStart !== "auto") return "areas";
	const old = inOrder(parent);
	const from = old.indexOf(el);
	if (from === -1 || index < 0 || index >= old.length || index === from) return "end";
	const next = old.filter((one) => one !== el);
	next.splice(index, 0, el);
	const first = kids(parent);
	const selector = targetsOf(parent)[0]?.selector ?? "";
	const css = first
		.map((child, at) => `${selector} > :nth-child(${at + 1}) { order: ${next.indexOf(child)} !important; }`)
		.join("\n");
	const say = (list: readonly Element[]) =>
		list.map((child) => (nameOf(child).startsWith("<") ? wordsOf(child) : nameOf(child))).join(", ");
	const was = orders.get(parent);
	act(
		{
			id: `order ${idOf(parent)}`,
			kind: "order",
			words: `Order of the children of ${pathOf(parent)}: ${say(first)} → ${say(next)}. Move them in the markup, not with \`order\``,
			short: `${nameOf(parent)}: ${say(next)}`,
			undo: `Order of the children of ${pathOf(parent)}: ${say(next)} → ${say(first)}`,
		},
		{
			el: parent,
			css,
			do: () => orders.set(parent, next),
			undo: () => {
				if (was === undefined) orders.delete(parent);
				else orders.set(parent, was);
			},
		},
	);
	return "moved";
}

function add(after: Element, made: Element, kind: "copy" | "insert", words: string, short: string): Element {
	const id = `${kind} ${idOf(made)}`;
	const undo = `Take out again what this added: ${words}`;
	act({ id, kind, words, short, undo }, { el: made, do: () => after.after(made), undo: () => made.remove() });
	return made;
}

export function duplicate(el: Element): Element {
	const copy = el.cloneNode(true) as Element;
	for (const one of [copy, ...copy.querySelectorAll("*")])
		for (const { name } of [...one.attributes])
			if (name === "id" || name.startsWith("data-fiddle")) one.removeAttribute(name);
	return add(el, copy, "copy", `Another ${pathOf(el)} right after ${wordsOf(el)}`, `copy of ${nameOf(el)}`);
}

const SHAPES = {
	text: { say: "text element", css: {} },
	box: { say: "box (96 × 48 px)", css: { inlineSize: "96px", blockSize: "48px" } },
	circle: { say: "circle (48 px)", css: { inlineSize: "48px", blockSize: "48px", borderRadius: "50%" } },
	line: { say: "line (96 × 1 px)", css: { inlineSize: "96px", blockSize: "1px" } },
} as const;
export type Shape = keyof typeof SHAPES;

export function insert(after: Element, kind: Shape): Element {
	const made = document.createElement(kind === "text" ? "span" : "div");
	if (kind === "text") made.textContent = "New text";
	else
		Object.assign(made.style, SHAPES[kind].css, {
			background: "var(--semantic-color-background-fill-secondary-active)",
		});
	const words = `A new ${SHAPES[kind].say} right after ${pathOf(after)}; what else I changed on it is in the other items`;
	return add(after, made, "insert", words, `new ${kind} after ${nameOf(after)}`);
}
