// Where a moved layer wants to land: in line with its neighbors, as far apart as they are, or on the grid. Plain
// rectangles in, a correction and its guides out; no DOM here, so tests call it directly.

import type { Area } from "./canvas.tsx";

/** A line to draw: along the x axis at a height (`across`), or along the y axis at a place from the left. */
export type Line = { readonly across: boolean; readonly at: number; readonly start: number; readonly end: number };

export type Scene = {
	/** The layers around, as they stand on the screen. */
	readonly others: readonly Area[];
	readonly canvas: Area;
	/** The grid's step on the screen, counted from the canvas's corner; none while grid mode is off. */
	readonly grid?: number | undefined;
};

export type Snap = {
	/** What to add to the pointer's own movement. */
	readonly x: number;
	readonly y: number;
	/** The edges and centers in line. */
	readonly guides: readonly Line[];
	/** The equal gaps. */
	readonly gaps: readonly Line[];
};

export const FREE: Snap = { x: 0, y: 0, guides: [], gaps: [] };

/** How near is near, in pixels of the screen and not of the page, so it feels the same at every zoom. */
export const NEAR = 6;
/** Two places this close are the same place: a browser's own rounding. */
const SAME = 0.5;

/** A rectangle seen along one axis: `from` and `to` on it, `low` and `high` beside it. */
type Span = { readonly from: number; readonly to: number; readonly low: number; readonly high: number };
const middle = ({ from, to }: Span) => (from + to) / 2;
const along = (box: Area, x: boolean): Span =>
	x
		? { from: box.left, to: box.left + box.width, low: box.top, high: box.top + box.height }
		: { from: box.top, to: box.top + box.height, low: box.left, high: box.left + box.width };
const beside = (a: Span, b: Span) => a.low < b.high && b.low < a.high;
const around = (a: Span, b: Span) => a.from <= b.from && a.to >= b.to && a.low <= b.low && a.high >= b.high;

/** An edge meets an edge, a center a center. */
function* meetings(moving: Span, other: Span): Generator<readonly [mine: number, theirs: number]> {
	for (const mine of [moving.from, moving.to]) for (const theirs of [other.from, other.to]) yield [mine, theirs];
	yield [middle(moving), middle(other)];
}

type Gap = { readonly before: Span; readonly after: Span; readonly size: number };

/** The gaps between next neighbors in the row (or column) the layer is in. */
function gapsIn(row: readonly Span[]): readonly Gap[] {
	return row.flatMap((before) => {
		const after = row.filter((one) => one.from >= before.to - SAME && beside(before, one));
		const next = after.toSorted((a, b) => a.from - b.from)[0];
		const size = next === undefined ? 0 : next.from - before.to;
		return next === undefined || size < 1 ? [] : [{ before, after: next, size }];
	});
}

/** The layers right before and right after the moved one. */
function neighbors(
	moving: Span,
	row: readonly Span[],
): { readonly before?: Span | undefined; readonly after?: Span | undefined } {
	const center = middle(moving);
	const before = row.filter((one) => middle(one) < center && one.to <= moving.from + NEAR);
	const after = row.filter((one) => middle(one) > center && one.from >= moving.to - NEAR);
	return {
		before: before.toSorted((a, b) => b.to - a.to)[0],
		after: after.toSorted((a, b) => a.from - b.from)[0],
	};
}

/** What it takes to stand as far from the neighbors as they stand from each other, or halfway between two. */
function spacings(moving: Span, row: readonly Span[], gaps: readonly Gap[]): readonly number[] {
	const { before, after } = neighbors(moving, row);
	const found: number[] = [];
	if (before !== undefined && after !== undefined) found.push((before.to + after.from) / 2 - middle(moving));
	for (const { size } of gaps) {
		if (before !== undefined) found.push(before.to + size - moving.from);
		if (after !== undefined) found.push(after.from - size - moving.to);
	}
	return found;
}

/** The smallest correction within reach. Of two alike the first, so the choice doesn't flicker. */
function nearest(wanted: Iterable<number>): number | undefined {
	let best: number | undefined;
	for (const by of wanted)
		if (Math.abs(by) <= NEAR && (best === undefined || Math.abs(by) < Math.abs(best) - 0.01)) best = by;
	return best;
}

/** The correction on one axis: in line first, then evenly spaced where that is nearer, and else the grid. */
function settle(moving: Span, others: readonly Span[], canvas: Span, grid: number | undefined): number {
	const row = others.filter((one) => beside(moving, one) && !around(one, moving));
	const aligned = nearest(
		(function* () {
			for (const other of others) for (const [mine, theirs] of meetings(moving, other)) yield theirs - mine;
			yield middle(canvas) - middle(moving);
		})(),
	);
	const spaced = nearest(spacings(moving, row, gapsIn(row)));
	if (aligned !== undefined && (spaced === undefined || Math.abs(aligned) <= Math.abs(spaced))) return aligned;
	if (spaced !== undefined) return spaced;
	if (grid === undefined || grid <= 0) return 0;
	const place = moving.from - canvas.from;
	return Math.round(place / grid) * grid - place;
}

/** Every line the layer is on where it now stands: more than one neighbor may agree. */
function linesOf(moving: Span, others: readonly Span[], canvas: Span, x: boolean): Pick<Snap, "guides" | "gaps"> {
	const guides = new Map<number, Line>();
	const add = (at: number, spans: readonly Span[]) => {
		const key = [...guides.keys()].find((one) => Math.abs(one - at) <= SAME) ?? at;
		const old = guides.get(key);
		guides.set(key, {
			across: !x,
			at: key,
			start: Math.min(old?.start ?? Number.POSITIVE_INFINITY, ...spans.map((span) => span.low)),
			end: Math.max(old?.end ?? Number.NEGATIVE_INFINITY, ...spans.map((span) => span.high)),
		});
	};
	for (const other of others)
		for (const [mine, theirs] of meetings(moving, other))
			if (Math.abs(mine - theirs) <= SAME) add(theirs, [moving, other]);
	if (Math.abs(middle(moving) - middle(canvas)) <= SAME) add(middle(canvas), [moving, canvas]);

	const row = others.filter((one) => beside(moving, one) && !around(one, moving));
	const { before, after } = neighbors(moving, row);
	const mine: Gap[] = [];
	if (before !== undefined) mine.push({ before, after: moving, size: moving.from - before.to });
	if (after !== undefined) mine.push({ before: moving, after, size: after.from - moving.to });
	const all = [...mine, ...gapsIn(row)];
	const alike = (a: Gap, b: Gap) => Math.abs(a.size - b.size) <= SAME;
	// The layer's own gap has to be one of them: others that are evenly spaced without it say nothing about it.
	const own = mine.filter((gap) => gap.size >= 1 && all.some((one) => one !== gap && alike(one, gap)));
	const equal = all.filter((gap) => own.some((one) => alike(one, gap)));
	const gaps = equal.map((gap): Line => {
		const low = Math.max(gap.before.low, gap.after.low);
		const high = Math.min(gap.before.high, gap.after.high);
		return { across: x, at: (low + high) / 2, start: gap.before.to, end: gap.after.from };
	});
	return { guides: [...guides.values()], gaps };
}

/**
 * Where `moving` lands, given where the pointer alone would have it. Always worked out from there and never from the
 * last landing, so a guide lets go as soon as the pointer is out of its reach.
 */
export function snap(moving: Area, { others, canvas, grid }: Scene): Snap {
	const solve = (x: boolean) =>
		settle(
			along(moving, x),
			others.map((one) => along(one, x)),
			along(canvas, x),
			grid,
		);
	const x = solve(true);
	const y = solve(false);
	const landed = { ...moving, left: moving.left + x, top: moving.top + y };
	const show = (way: boolean) =>
		linesOf(
			along(landed, way),
			others.map((one) => along(one, way)),
			along(canvas, way),
			way,
		);
	const [columns, rows] = [show(true), show(false)];
	return { x, y, guides: [...columns.guides, ...rows.guides], gaps: [...columns.gaps, ...rows.gaps] };
}
