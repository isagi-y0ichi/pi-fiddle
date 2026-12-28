import assert from "node:assert/strict";
import { it } from "node:test";
import { comesTo, type Edit, promptOf, readClass, readPlugin, revertOf, tidy } from "../diff.ts";

it("reads the file and the class out of a class name on the page", () => {
	const all = ["chord_0a1b2c3d_log_list_row", "chord_0a1b2c3d_log_list_row_open", "chord_99999999_log_row"];
	const file = "log-list.module.css";
	assert.deepEqual(readClass("chord_0a1b2c3d_log_list_row_open", all), { file, className: "row_open" });
	assert.deepEqual(readClass("chord_0a1b2c3d_log_list_row", all), { file, className: "row" });
	assert.deepEqual(readClass("chord_11111111_web_card", all), { file: "web.module.css", className: "card" });
	assert.equal(readClass("elanor-button", all), undefined);
});

it("tells an installed plugin's stylesheet from one of Pi Roam's own", () => {
	const hash = "0".repeat(64);
	const at = (id: string) => readPlugin(`http://x/_chord/web/plugin/${id}.${hash}.d6bf426c38c9cefa.css`);
	assert.deepEqual(at("home"), { name: "home", installed: false });
	assert.deepEqual(at("dir-reading-list-difjk3znezx7b"), { name: "reading-list", installed: true });
	assert.equal(readPlugin("http://x/tokens.css"), undefined);
});

const edit: Edit = {
	target: {
		selector: ".x",
		name: ".item",
		scope: "rule",
		file: "list.module.css",
		plugin: "reading-list",
		what: '<li> "a"',
	},
	state: "",
	count: 24,
	changes: {
		"block-size": {
			before: "64px",
			after: "56px",
			shown: "56px",
			rule: { name: ".item", within: "@container list (min-width: 440px)" },
		},
		"column-gap": { before: "12px", after: "var(--small)", shown: "8px", rule: { name: ".item", within: "" } },
		opacity: { before: "1", after: "0.8", shown: "0.8" },
	},
	note: "denser",
	sent: false,
};

it("tells the agent the rule, the container it stands in, the exact values and the note", () => {
	const text = promptOf({ edits: [edit], acts: [] });
	assert.match(text, /1\. `\.item` in `list\.module\.css` \(plugin reading-list\): <li> "a", 24 on the page/);
	assert.match(text, /- block-size: 64px → 56px; set today by the rule inside `@container list \(min-width: 440px\)`/);
	assert.match(text, /- column-gap: 12px → var\(--small\) \(8px\)\n/);
	assert.match(text, /- opacity: 1 → 0\.8; no rule of the plugin's sets it yet/);
	assert.match(text, /- Note: denser/);
});

it("asks for the way back", () => {
	assert.match(revertOf({ edits: [edit], acts: [] }), /- block-size: 56px → 64px/);
});

it("reads a size past a scaled screen", () => {
	assert.equal(tidy("63.9929px"), "64px");
	assert.equal(tidy("16.0001px 8.254px"), "16px 8.25px");
	assert.equal(tidy("0.5"), "0.5");
});

it("says a plain size as it was set, whatever a scaled screen makes of it", () => {
	assert.equal(comesTo({ before: "0px", after: "1px", shown: "0.75px" }), "1px");
	assert.equal(comesTo({ before: "0px", after: "var(--large)", shown: "11.9971px" }), "12px");
});

it("asks for another width's grid to be changed alike, not overwritten", () => {
	const rule = { name: ".item", within: "", again: ["@container list (min-width: 680px)"] };
	const changes = {
		"grid-template-areas": { before: '"a b"', after: '"b a"', shown: '"b a"', rule },
		"column-gap": { before: "8px", after: "20px", shown: "20px", rule },
	};
	const text = promptOf({ edits: [{ ...edit, changes }], acts: [] });
	assert.match(text, /grid-template-areas: .*680px\)` sets one of its own: make the same change there and keep/);
	assert.match(text, /column-gap: .*680px\)` sets it too: use this value there as well/);
});
