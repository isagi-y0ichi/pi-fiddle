import assert from "node:assert/strict";
import { test } from "node:test";
import {
	alphaOf,
	calculate,
	formatGradient,
	formatShadows,
	parseGradient,
	parseShadows,
	splitTop,
	toHex,
	withAlpha,
} from "../values.ts";

test("splitTop ignores separators inside parentheses", () => {
	assert.deepEqual(splitTop(" a, rgb(1, 2, 3) ,, b ", ","), ["a", "rgb(1, 2, 3)", "b"]);
	assert.deepEqual(splitTop("1px  calc(1px + 2px)\nred", " "), ["1px", "calc(1px + 2px)", "red"]);
	assert.deepEqual(splitTop("", ","), []);
});

test("parseShadows handles computed and authored forms", () => {
	assert.deepEqual(parseShadows("none"), []);
	assert.deepEqual(parseShadows("rgba(0, 0, 0, 0.5) 1px 2px 3px 4px inset"), [
		{ inset: true, x: "1px", y: "2px", blur: "3px", spread: "4px", color: "rgba(0, 0, 0, 0.5)" },
	]);
	assert.deepEqual(parseShadows("0 1px red"), [
		{ inset: false, x: "0", y: "1px", blur: "0px", spread: "0px", color: "red" },
	]);
	for (const color of ["oklch(0.5 0.1 20 / 50%)", "color-mix(in srgb, red 50%, blue)", "var(--c)", "#abc"]) {
		assert.equal(parseShadows(`1px 1px 2px ${color}`)[0]?.color, color);
		assert.equal(parseShadows(`${color} 1px 1px 2px`)[0]?.color, color);
	}
	assert.equal(parseShadows("1px 1px")[0]?.color, "currentcolor");
});

test("shadows round trip", () => {
	assert.equal(formatShadows([]), "none");
	const value = "inset 1px 2px 3px 4px red, 0px 0px 0px 1px rgb(0, 0, 0)";
	assert.equal(formatShadows(parseShadows(value)), value);
});

test("gradients round trip", () => {
	for (const value of [
		"linear-gradient(90deg, red, blue)",
		"linear-gradient(to right, rgb(0, 0, 0) 0%, var(--x) 50% 60%, white 100%)",
		"linear-gradient(red, 30%, blue)",
		"radial-gradient(circle at 50% 50%, red 0px, blue 10px)",
		"radial-gradient(40% 60% at 50% 0%, red, blue)",
		"conic-gradient(from 45deg at 50% 50%, red, blue)",
	]) {
		const parsed = parseGradient(value);
		assert.ok(parsed);
		assert.equal(formatGradient(parsed), value);
	}
	assert.equal(parseGradient("linear-gradient(red, blue)")?.head, "");
	assert.equal(parseGradient("linear-gradient(to right, red, blue)")?.head, "to right");
});

test("parseGradient refuses what it cannot edit", () => {
	for (const value of [
		"none",
		"url(a.png)",
		"repeating-linear-gradient(red, blue)",
		"linear-gradient(red, blue), linear-gradient(red, blue)",
	])
		assert.equal(parseGradient(value), undefined);
});

test("calculate", () => {
	const cases: readonly (readonly [string, string, string])[] = [
		["12", "4px", "12px"],
		["12", "400", "12"],
		["12", "1.5", "12"],
		[" 50% ", "1px", "50%"],
		["2rem", "1px", "2rem"],
		["auto", "1px", "auto"],
		["calc(100% - 8px)", "1px", "calc(100% - 8px)"],
		["var(--x)", "1px", "var(--x)"],
		["20*1.5", "", "30px"],
		["10 + 4 * 2", "", "18px"],
		["(10+2)/2", "", "6px"],
		["1rem*2", "", "2rem"],
		["2.50rem", "1px", "2.50rem"],
		["*2", "12px", "24px"],
		["+4", "12px", "16px"],
		["-4", "12px", "-4px"],
		["1/3", "", "0.333px"],
		["1/0", "1px", "1/0"],
		[" 1px+1em ", "1px", "1px+1em"],
		["2+", "1px", "2+"],
		["*2", "auto", "*2"],
	];
	for (const [typed, current, expected] of cases) assert.equal(calculate(typed, current), expected, typed);
});

test("toHex and alphaOf", () => {
	const cases: readonly (readonly [string, string, number])[] = [
		["#abc", "#aabbcc", 1],
		["#abc0", "#aabbcc", 0],
		["#112233", "#112233", 1],
		["#11223300", "#112233", 0],
		["rgb(255, 0, 0)", "#ff0000", 1],
		["rgba(0, 0, 255, 0.5)", "#0000ff", 0.5],
		["rgb(100% 0% 0% / 25%)", "#ff0000", 0.25],
		["oklch(1 0 0)", "#ffffff", 1],
		["oklch(0.627955 0.257683 29.2339)", "#ff0000", 1],
		["oklab(0.519752 -0.140302 0.107676 / 50%)", "#008000", 0.5],
		["oklch(1.5 0 0)", "#ffffff", 1],
		["color(srgb 0 0.5 1 / 0.2)", "#0080ff", 0.2],
	];
	for (const [color, hex, alpha] of cases) {
		assert.equal(toHex(color), hex, color);
		assert.equal(alphaOf(color), alpha, color);
	}
	for (const color of ["red", "var(--x)", "color(display-p3 1 0 0)", "#12345", "rgb(a b c)"]) {
		assert.equal(toHex(color), undefined, color);
		assert.equal(alphaOf(color), 1);
	}
});

test("withAlpha", () => {
	assert.equal(withAlpha("#112233", 1), "#112233");
	assert.equal(withAlpha("#112233", 0.5), "#11223380");
	assert.equal(withAlpha("#112233", 0), "#11223300");
});
