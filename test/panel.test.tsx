import assert from "node:assert/strict";
import { it } from "node:test";
import { componentPage } from "@earendil-works/pi-roam/v1/testing/component";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { Handles } from "../handles.tsx";
import { holdStill, inCode, inPage, mount, ruleOf, showState } from "../live.ts";
import { hold, markSent, redo, release, setProperties, settle, undo } from "../store.ts";

const NAME = "chord_0a1b2c3d_panel_box";

/** A plugin's DOM of the test's own: one of the page's sheets, given an installed plugin's address, styles a box. */
async function box() {
	const page = await componentPage();
	await page.loaded();
	const sheet = [...document.styleSheets].find((one) => one.href !== null);
	assert.ok(sheet);
	const href = `${location.origin}/_chord/web/plugin/dir-mine-abcdefghijklm.${"0".repeat(64)}.x.css`;
	Object.defineProperty(sheet, "href", { value: href });
	const add = (text: string) => {
		const rule = sheet.cssRules[sheet.insertRule(text, sheet.cssRules.length)];
		assert.ok(rule);
		return rule;
	};
	const wrap = document.createElement("div");
	wrap.style.cssText = "container: pane / inline-size; width: 400px";
	const el = document.createElement("div");
	el.className = NAME;
	wrap.append(el);
	document.body.append(wrap);
	const base = add(`.${NAME} { padding-left: 4px; margin-left: 1px }`) as CSSStyleRule;
	add(`@container pane (min-width: 300px) { .${NAME} { width: 100px } }`);
	add(`.${NAME}:hover { color: rgb(1, 2, 3) }`);
	mount();
	const target = {
		selector: `.${NAME}`.repeat(3),
		name: ".box",
		scope: "rule" as const,
		file: "panel.module.css",
		what: "<div>",
	};
	return { el, base, picks: [{ el, target }] };
}

const read = (el: Element, property: string) => getComputedStyle(el).getPropertyValue(property);

it("names the @container block that sets a value", async () => {
	const { el } = await box();
	const rule = ruleOf(el, "", "width", "200px", "200px");
	assert.deepEqual(rule, { name: ".box", within: "@container pane (min-width: 300px)" });
});

it("shows a set property live, and undoes and redoes it", async () => {
	const { el, picks } = await box();
	assert.equal(setProperties(picks, "", { "padding-left": "12px" }), true);
	assert.equal(read(el, "padding-left"), "12px");
	assert.equal(inCode(el, "", "padding-left"), "4px");
	undo();
	assert.equal(read(el, "padding-left"), "4px");
	redo();
	assert.equal(read(el, "padding-left"), "12px");
});

it("drops a sent change the stylesheet has, and keeps another", async () => {
	const { el, base, picks } = await box();
	setProperties(picks, "", { "padding-left": "12px", "margin-left": "7px" });
	markSent({ edits: [], acts: [] });
	base.style.paddingLeft = "12px";
	settle();
	// A dropped change follows the code from now on; a kept one still overrides it.
	base.style.paddingLeft = "20px";
	base.style.marginLeft = "2px";
	assert.equal(read(el, "padding-left"), "20px");
	assert.equal(read(el, "margin-left"), "7px");
});

it("shows a hover edit through showState", async () => {
	const { el, picks } = await box();
	setProperties(picks, ":hover", { color: "rgb(9, 8, 7)" });
	assert.notEqual(read(el, "color"), "rgb(9, 8, 7)");
	showState([el], ":hover");
	assert.equal(read(el, "color"), "rgb(9, 8, 7)");
	assert.equal(inPage(el, ":hover", "color"), "rgb(9, 8, 7)");
	showState([], "");
	assert.notEqual(read(el, "color"), "rgb(9, 8, 7)");
});

it("takes a given up drag back whole, and keeps a slow one as one step", async () => {
	const { el, picks } = await box();
	setProperties(picks, "", { "margin-left": "2px" });
	hold();
	for (const at of ["10px", "20px"]) setProperties(picks, "", { translate: at });
	release(false);
	assert.equal(read(el, "translate"), "none");
	assert.equal(read(el, "margin-left"), "2px");
	hold();
	setProperties(picks, "", { translate: "10px" });
	await new Promise((resolve) => setTimeout(resolve, 900));
	setProperties(picks, "", { translate: "30px" });
	release(true);
	assert.equal(read(el, "translate"), "30px");
	undo();
	assert.equal(read(el, "translate"), "none");
	assert.equal(read(el, "margin-left"), "2px");
});

it("moves a layer in the look it has at rest, and gives the page its hover rules back", async () => {
	const { base } = await box();
	const hover = [...(base.parentStyleSheet?.cssRules ?? [])].at(-1) as CSSStyleRule;
	const text = hover.selectorText;
	assert.match(text, /:hover/);
	holdStill(true);
	assert.doesNotMatch(hover.selectorText, /:hover/);
	holdStill(false);
	assert.equal(hover.selectorText, text);
});

it("names the rule behind a value kept as two axes, and reads past an override's own transition", async () => {
	const { el, base, picks } = await box();
	base.style.setProperty("overflow", "clip");
	assert.equal(ruleOf(el, "", "overflow", "visible", "visible")?.name, ".box");
	setProperties(picks, "", { transition: "color 5s" });
	assert.equal(inPage(el, "", "transition"), "color 5s");
	setProperties(picks, "", { color: "rgb(9, 9, 9)" });
	assert.equal(inPage(el, "", "color"), "rgb(9, 9, 9)");
});

it("keeps the padding handle within reach where a narrow first child puts the gap's in the same place", async () => {
	await componentPage();
	const el = document.createElement("div");
	el.style.cssText =
		"display: flex; flex-direction: column; gap: 8px; padding: 4px; width: 200px; position: fixed; top: 100px; left: 100px";
	for (const height of [40, 40]) {
		const kid = document.createElement("div");
		kid.style.cssText = `width: 10px; height: ${height}px`;
		el.append(kid);
	}
	const over = document.createElement("div");
	document.body.append(el, over);
	const root = createRoot(over);
	flushSync(() =>
		root.render(
			<Handles
				el={el}
				zoom={1}
				tokens={{ padding: [], gap: [], radius: [], font: [], color: [], shadow: [], presets: [] }}
				set={() => true}
			/>,
		),
	);
	const handle = over.querySelector("[data-pad=left]");
	assert.ok(handle);
	const at = handle.getBoundingClientRect();
	assert.equal(document.elementFromPoint(at.left + at.width / 2, at.top + at.height / 2), handle);
	root.unmount();
});
