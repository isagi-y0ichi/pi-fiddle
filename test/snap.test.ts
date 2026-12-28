import assert from "node:assert/strict";
import { it } from "node:test";
import type { Area } from "../canvas.tsx";
import { NEAR, type Scene, snap } from "../snap.ts";

const box = (left: number, top: number, width = 100, height = 40): Area => ({ left, top, width, height });
/** A canvas whose middle, 5000, is out of everything's way. */
const canvas = box(0, 0, 10_000, 10_000);
const scene = (others: readonly Area[], more: Partial<Scene> = {}): Scene => ({ others, canvas, ...more });

it("brings an edge in line with an edge and shows the line through both", () => {
	const to = snap(box(204, 300), scene([box(200, 100)]));
	assert.equal(to.x, -4);
	assert.equal(to.y, 0);
	const left = to.guides.find((line) => !line.across && line.at === 200);
	assert.deepEqual(left, { across: false, at: 200, start: 100, end: 340 });
});

it("snaps a right edge to a left one, and top and bottom edges", () => {
	assert.equal(snap(box(97, 300), scene([box(200, 100, 60)])).x, 3);
	assert.equal(snap(box(500, 137), scene([box(200, 100)])).y, 3);
	assert.equal(snap(box(500, 63), scene([box(200, 100)])).y, -3);
});

it("brings centers in line for layers of different sizes", () => {
	const to = snap(box(223, 300, 60), scene([box(200, 100)]));
	assert.equal(to.x, -3);
	assert.deepEqual(
		to.guides.map((line) => line.at),
		[250],
	);
});

it("snaps to the middle of the canvas on both axes", () => {
	const to = snap(box(453, 377), { others: [], canvas: box(0, 0, 1000, 800) });
	assert.deepEqual([to.x, to.y], [-3, 3]);
	assert.deepEqual(
		to.guides.map(({ across, at }) => [across, at]),
		[
			[false, 500],
			[true, 400],
		],
	);
});

it("takes the nearest of several, and lets go past its reach", () => {
	const others = [box(200, 100), box(207, 700)];
	assert.equal(snap(box(205, 300), scene(others)).x, 2);
	assert.equal(snap(box(200 + NEAR, 300), scene([box(200, 100)])).x, -NEAR);
	assert.deepEqual(snap(box(200 + NEAR + 1, 300), scene([box(200, 100)])), { x: 0, y: 0, guides: [], gaps: [] });
});

it("never holds a layer back: a slow pull past a guide leaves it, from either side", () => {
	const landed = Array.from({ length: 41 }, (_, step) => {
		const left = 180 + step;
		return left + snap(box(left, 300), scene([box(200, 100)])).x;
	});
	assert.equal(landed[0], 180);
	assert.equal(landed[20], 200);
	assert.equal(landed.at(-1), 220);
	for (const [index, at] of landed.entries()) assert.ok(index === 0 || at >= (landed[index - 1] ?? 0));
});

it("repeats the gap between its neighbors", () => {
	// 30 between the two; the third comes to stand 30 after them.
	const near = snap(box(263, 105, 80, 30), scene([box(0, 100), box(130, 100)]));
	assert.equal(near.x, -3);
	assert.deepEqual(
		near.gaps.map((gap) => [gap.start, gap.end]),
		[
			[230, 260],
			[100, 130],
		],
	);
});

it("stands halfway between two layers, down a column too", () => {
	const across = snap(box(253, 107, 90, 30), scene([box(0, 100), box(500, 100)]));
	assert.equal(across.x, 2);
	assert.deepEqual(
		across.gaps.map((gap) => gap.end - gap.start),
		[155, 155],
	);
	const down = snap(box(7, 203, 90, 50), scene([box(0, 0), box(0, 420)]));
	assert.equal(down.y, 2);
	assert.ok(down.gaps.every((gap) => !gap.across));
	assert.equal(down.gaps.length, 2);
});

it("doesn't measure gaps to the layer it is in, or to one it isn't beside", () => {
	const parent = box(0, 0, 900, 900);
	assert.deepEqual(snap(box(333, 333), scene([parent])).gaps, []);
	assert.deepEqual(snap(box(263, 600), scene([box(0, 100), box(130, 100)])).gaps, []);
});

it("falls back to the grid on the axis where nothing lines up", () => {
	const to = snap(box(204, 301), scene([box(200, 100)], { grid: 8 }));
	assert.equal(to.x, -4);
	assert.equal(to.y, 3);
	assert.equal(snap(box(204, 301), scene([])).y, 0);
	const off = { others: [], canvas: box(3, 0, 10_000, 10_000), grid: 8 };
	assert.equal(snap(box(12, 300), off).x, -1);
});

it("reaches as far on the screen at every zoom", () => {
	// The same page at 1× and 4×: what is 5 screen pixels off snaps in both, 8 in neither.
	for (const zoom of [0.5, 1, 4]) {
		const at = (left: number, top: number) => box(left * zoom, top * zoom, 100 * zoom, 40 * zoom);
		const other = at(200, 100);
		const near = { ...at(200, 300), left: 200 * zoom + 5 };
		const far = { ...at(200, 300), left: 200 * zoom + 8 };
		assert.equal(snap(near, scene([other])).x, -5);
		assert.equal(snap(far, scene([other])).x, 0);
	}
});
