// The handles on the picked element: size, radius, padding, gap and turn, pulled right where they show.

import { type PointerEvent, type ReactNode, useState } from "react";
import type { Token, Tokens } from "./css.ts";
import styles from "./fiddle.module.css";
import type { Line, Snap } from "./snap.ts";

type Set = (wanted: Readonly<Record<string, string>>) => boolean;
type Box = { readonly left: number; readonly top: number; readonly width: number; readonly height: number };
type Badge = { readonly x: number; readonly y: number; readonly text: string };

const px = (value: string) => Number.parseFloat(value) || 0;
/** Closer than this, in pixels, and a pull takes the token or the neighbor's size. */
const NEAR = 3;

/** The token a pulled length lands on, or the plain length; `free` (⌘ or Ctrl) takes the length as pulled. */
function landed(
	value: number,
	tokens: readonly Token[],
	free: boolean,
): { readonly css: string; readonly text: string } {
	const size = Math.max(0, Math.round(value));
	const near = free ? undefined : tokens.toSorted((a, b) => Math.abs(a.px - value) - Math.abs(b.px - value))[0];
	if (near === undefined || Math.abs(near.px - value) > Math.min(NEAR, near.px / 6 + 0.6))
		return { css: `${size}px`, text: `${size}` };
	return { css: `var(${near.name})`, text: `${Math.round(near.px * 100) / 100} · ${near.label}` };
}

/** Follows a pull until it is let go: how far, in the page's own pixels, and the keys held. */
function pull(
	event: PointerEvent<HTMLElement>,
	zoom: number,
	move: (dx: number, dy: number, event: globalThis.PointerEvent) => void,
	end: () => void,
): void {
	event.preventDefault();
	event.stopPropagation();
	const handle = event.currentTarget;
	const { clientX, clientY } = event;
	handle.setPointerCapture(event.pointerId);
	handle.onpointermove = (moved) => move((moved.clientX - clientX) / zoom, (moved.clientY - clientY) / zoom, moved);
	const stop = () => {
		handle.onpointermove = null;
		handle.onpointerup = null;
		handle.onpointercancel = null;
		end();
	};
	handle.onpointerup = stop;
	handle.onpointercancel = stop;
}

const CORNERS = [
	{ name: "top-left", x: -1, y: -1 },
	{ name: "top-right", x: 1, y: -1 },
	{ name: "bottom-right", x: 1, y: 1 },
	{ name: "bottom-left", x: -1, y: 1 },
] as const;
const EDGES = [
	{ name: "top", x: 0, y: -1 },
	{ name: "right", x: 1, y: 0 },
	{ name: "bottom", x: 0, y: 1 },
	{ name: "left", x: -1, y: 0 },
] as const;

type Props = {
	readonly el: Element;
	readonly zoom: number;
	readonly tokens: Tokens;
	readonly set: Set;
};

export function Handles({ el, zoom, tokens, set }: Props) {
	const [badge, setBadge] = useState<Badge>();
	const [pulled, setPulled] = useState<"padding" | "gap" | "radius">();
	const box = el.getBoundingClientRect();
	// Hidden at this width.
	if (box.width === 0 && box.height === 0) return null;
	const style = getComputedStyle(el);
	const end = () => {
		setBadge(undefined);
		setPulled(undefined);
	};
	const tell = (event: globalThis.PointerEvent, text: string) =>
		setBadge({ x: event.clientX + 14, y: event.clientY + 16, text });

	const resize = (event: PointerEvent<HTMLElement>, x: number, y: number) => {
		const width = box.width / zoom;
		const height = box.height / zoom;
		const beside = [...(el.parentElement?.children ?? [])]
			.filter((one) => one !== el && one.closest("[data-fiddle-ui]") === null)
			.map((one) => one.getBoundingClientRect());
		const snap = (value: number, sizes: readonly number[], free: boolean) => {
			const near = free ? undefined : sizes.find((size) => size > 0 && Math.abs(size - value) < NEAR);
			return { value: Math.max(0, Math.round(near ?? value)), same: near !== undefined };
		};
		pull(
			event,
			zoom,
			(dx, dy, moved) => {
				const free = moved.metaKey || moved.ctrlKey;
				let wide = width + dx * x;
				let high = height + dy * y;
				// Shift on a corner keeps the shape.
				if (moved.shiftKey && x !== 0 && y !== 0) {
					const by = Math.max(wide / width, high / height);
					wide = width * by;
					high = height * by;
				}
				const w = snap(
					wide,
					beside.map((one) => one.width / zoom),
					free,
				);
				const h = snap(
					high,
					beside.map((one) => one.height / zoom),
					free,
				);
				set({
					...(x === 0 ? {} : { "inline-size": `${w.value}px` }),
					...(y === 0 ? {} : { "block-size": `${h.value}px` }),
				});
				const same = (x !== 0 && w.same) || (y !== 0 && h.same) ? " · same as its neighbor" : "";
				tell(moved, `${x === 0 ? "" : `W ${w.value} `}${y === 0 ? "" : `H ${h.value}`}${same}`);
			},
			end,
		);
	};

	const turn = (event: PointerEvent<HTMLElement>) => {
		const cx = box.left + box.width / 2;
		const cy = box.top + box.height / 2;
		const angle = (x: number, y: number) => (Math.atan2(y - cy, x - cx) * 180) / Math.PI;
		const first = angle(event.clientX, event.clientY);
		const old = px(style.rotate);
		pull(
			event,
			zoom,
			(_dx, _dy, moved) => {
				const free = old + angle(moved.clientX, moved.clientY) - first;
				const by = ((Math.round(moved.shiftKey ? Math.round(free / 15) * 15 : free) + 540) % 360) - 180;
				set({ rotate: by === 0 ? "none" : `${by}deg` });
				tell(moved, `${by}°`);
			},
			end,
		);
	};

	const room = Math.min(box.width, box.height);
	const round = (event: PointerEvent<HTMLElement>, corner: (typeof CORNERS)[number]) => {
		const property = `border-${corner.name}-radius`;
		const old = Math.min(px(style.getPropertyValue(property)), room / zoom / 2);
		const alone = event.altKey;
		setPulled("radius");
		pull(
			event,
			zoom,
			(dx, dy, moved) => {
				const to = Math.min(old - (dx * corner.x + dy * corner.y) / 2, room / zoom / 2);
				const { css, text } = landed(to, tokens.radius, moved.metaKey || moved.ctrlKey);
				set({ [alone ? property : "border-radius"]: css });
				tell(moved, `${alone ? corner.name.replace("-", " ") : "Radius"} ${text}`);
			},
			end,
		);
	};

	const pad = (event: PointerEvent<HTMLElement>, edge: (typeof EDGES)[number]) => {
		const property = `padding-${edge.name}`;
		const old = px(style.getPropertyValue(property));
		const pair = edge.x === 0 ? "padding-block" : "padding-inline";
		setPulled("padding");
		pull(
			event,
			zoom,
			(dx, dy, moved) => {
				const { css, text } = landed(
					old - dx * edge.x - dy * edge.y,
					tokens.padding,
					moved.metaKey || moved.ctrlKey,
				);
				// Alt pulls the other side along, Shift all four.
				const what = moved.shiftKey ? "padding" : moved.altKey ? pair : property;
				set(moved.shiftKey ? { "padding-block": css, "padding-inline": css } : { [what]: css });
				tell(moved, `${what.replace("-", " ")} ${text}`);
			},
			end,
		);
	};

	const spread = (event: PointerEvent<HTMLElement>, across: boolean) => {
		const property = across ? "column-gap" : "row-gap";
		const old = px(style.getPropertyValue(property));
		setPulled("gap");
		pull(
			event,
			zoom,
			(dx, dy, moved) => {
				const { css, text } = landed(old + (across ? dx : dy), tokens.gap, moved.metaKey || moved.ctrlKey);
				set({ [property]: css });
				tell(moved, `gap ${text}`);
			},
			end,
		);
	};

	const inside = Object.fromEntries(
		EDGES.map(({ name }) => [name, px(style.getPropertyValue(`padding-${name}`)) * zoom]),
	);
	const bands: readonly { readonly name: string; readonly box: Box }[] = [
		{ name: "top", box: { left: box.left, top: box.top, width: box.width, height: inside.top ?? 0 } },
		{
			name: "bottom",
			box: { left: box.left, top: box.bottom - (inside.bottom ?? 0), width: box.width, height: inside.bottom ?? 0 },
		},
		{ name: "left", box: { left: box.left, top: box.top, width: inside.left ?? 0, height: box.height } },
		{
			name: "right",
			box: { left: box.right - (inside.right ?? 0), top: box.top, width: inside.right ?? 0, height: box.height },
		},
	];
	const pills: ReactNode[] = EDGES.flatMap((edge) => {
		const across = edge.x !== 0;
		// A box too small for its handles keeps those of its size and radius.
		if (across ? box.width < 72 : box.height < 48) return [];
		const deep = Math.max((inside[edge.name] ?? 0) / 2, 9);
		const x = across ? (edge.x > 0 ? box.right - deep : box.left + deep) : box.left + box.width / 2;
		const y = across ? box.top + box.height / 2 : edge.y > 0 ? box.bottom - deep : box.top + deep;
		return [
			<div
				className={styles.pill}
				data-across={across || undefined}
				data-pad={edge.name}
				key={edge.name}
				onPointerDown={(event) => pad(event, edge)}
				style={{ left: x, top: y }}
				title="Padding. Alt: both sides, Shift: all"
			/>,
		];
	});
	// Named by its place: its box moves while it is pulled, and a new name would let go of it.
	const gaps = /flex|grid/.test(style.display) ? gapsOf(el).map((gap, index) => ({ ...gap, id: `gap ${index}` })) : [];
	const deep = Math.min(Math.max(px(style.borderTopLeftRadius) * zoom, 10), room / 2);

	return (
		<>
			{pulled === "padding" && bands.map((band) => <div className={styles.band} key={band.name} style={band.box} />)}
			{pulled === "gap" &&
				gaps.map((gap) => <div className={styles.band} data-gap="" key={gap.id} style={gap.box} />)}
			{CORNERS.map(({ name, x, y }) => (
				<div
					className={styles.turn}
					data-turn={name}
					key={name}
					onPointerDown={turn}
					style={{ left: x < 0 ? box.left - 18 : box.right, top: y < 0 ? box.top - 18 : box.bottom }}
					title="Turn. Shift: by 15°"
				/>
			))}
			{EDGES.map(({ name, x, y }) => (
				<div
					className={styles.side}
					data-across={x !== 0 || undefined}
					data-edge={name}
					key={name}
					onPointerDown={(event) => resize(event, x, y)}
					style={
						x === 0
							? { left: box.left, top: (y < 0 ? box.top : box.bottom) - 3, width: box.width, height: 6 }
							: { left: (x < 0 ? box.left : box.right) - 3, top: box.top, width: 6, height: box.height }
					}
				/>
			))}
			{gaps.slice(0, 12).map((gap) => (
				<div
					className={styles.pill}
					data-across={gap.across || undefined}
					data-gap={gap.across ? "column" : "row"}
					key={gap.id}
					onPointerDown={(event) => spread(event, gap.across)}
					style={{ left: gap.box.left + gap.box.width / 2, top: gap.box.top + gap.box.height / 2 }}
					title="Gap"
				/>
			))}
			{/* Over the gaps: a narrow first child has its gap right where the padding is pulled. */}
			{pills}
			{room >= 26 &&
				CORNERS.map((corner) => (
					<div
						className={styles.dot}
						data-radius={corner.name}
						key={corner.name}
						onPointerDown={(event) => round(event, corner)}
						style={{
							left: corner.x < 0 ? box.left + deep : box.right - deep,
							top: corner.y < 0 ? box.top + deep : box.bottom - deep,
						}}
						title="Radius. Alt: this corner alone"
					/>
				))}
			{CORNERS.map(({ name, x, y }) => (
				<div
					className={styles.edge}
					data-corner={name}
					data-edge={name === "bottom-right" ? "corner" : undefined}
					key={name}
					onPointerDown={(event) => resize(event, x, y)}
					style={{
						left: (x < 0 ? box.left : box.right) - 4,
						top: (y < 0 ? box.top : box.bottom) - 4,
						cursor: x * y > 0 ? "nwse-resize" : "nesw-resize",
					}}
				/>
			))}
			{badge && (
				<div className={styles.badge} style={{ left: badge.x, top: badge.y }}>
					{badge.text}
				</div>
			)}
		</>
	);
}

/** The spaces between neighbors in a flex or grid box, as they show. */
function gapsOf(el: Element): readonly { readonly across: boolean; readonly box: Box }[] {
	const kids = [...el.children]
		.filter((one) => one.closest("[data-fiddle-ui]") === null)
		.map((one) => one.getBoundingClientRect())
		.filter((one) => one.width > 0 && one.height > 0);
	const found: { across: boolean; box: Box }[] = [];
	for (const one of kids) {
		const right = kids
			.filter((next) => next.left >= one.right - 1 && next.top < one.bottom && next.bottom > one.top)
			.sort((a, b) => a.left - b.left)[0];
		const below = kids
			.filter((next) => next.top >= one.bottom - 1 && next.left < one.right && next.right > one.left)
			.sort((a, b) => a.top - b.top)[0];
		if (right !== undefined) {
			const top = Math.max(one.top, right.top);
			const box = {
				left: one.right,
				top,
				width: right.left - one.right,
				height: Math.min(one.bottom, right.bottom) - top,
			};
			found.push({ across: true, box });
		}
		if (below !== undefined) {
			const left = Math.max(one.left, below.left);
			const box = {
				left,
				top: one.bottom,
				width: Math.min(one.right, below.right) - left,
				height: below.top - one.bottom,
			};
			found.push({ across: false, box });
		}
	}
	return found;
}

/** How far two elements are apart, or one from the edges of the one around it: Figma's red lines. */
export function Measure({ from, to, zoom }: { readonly from: Element; readonly to: Element; readonly zoom: number }) {
	const a = from.getBoundingClientRect();
	const b = to.getBoundingClientRect();
	const lines: { across: boolean; at: number; start: number; end: number }[] = [];
	const midY = Math.min(Math.max((a.top + a.bottom) / 2, b.top), b.bottom);
	const midX = Math.min(Math.max((a.left + a.right) / 2, b.left), b.right);
	const add = (across: boolean, at: number, start: number, end: number) => {
		if (end - start >= 0.5) lines.push({ across, at, start, end });
	};
	const around = b.left <= a.left && b.right >= a.right && b.top <= a.top && b.bottom >= a.bottom;
	const within = a.left <= b.left && a.right >= b.right && a.top <= b.top && a.bottom >= b.bottom;
	if (around || within) {
		const [out, into] = around ? [b, a] : [a, b];
		const y = (into.top + into.bottom) / 2;
		const x = (into.left + into.right) / 2;
		add(true, y, out.left, into.left);
		add(true, y, into.right, out.right);
		add(false, x, out.top, into.top);
		add(false, x, into.bottom, out.bottom);
	} else {
		add(true, midY, a.right, b.left);
		add(true, midY, b.right, a.left);
		add(false, midX, a.bottom, b.top);
		add(false, midX, b.bottom, a.top);
	}
	return lines.map(({ across, at, start, end }) => (
		<div
			className={styles.measure}
			data-across={across || undefined}
			key={`${across}${start}`}
			style={
				across
					? { left: start, top: at, width: end - start, height: 1 }
					: { left: at, top: start, width: 1, height: end - start }
			}
		>
			<span>{Math.round((end - start) / zoom)}</span>
		</div>
	));
}

/** What a moved layer lines up with, and the gaps it keeps. Drawn over the page; nothing of it is an edit. */
export function Guides({ snap, zoom }: { readonly snap: Snap; readonly zoom: number }) {
	const place = ({ across, at, start, end }: Line) =>
		across
			? { left: start, top: Math.round(at), width: end - start, height: 1 }
			: { left: Math.round(at), top: start, width: 1, height: end - start };
	return (
		<>
			{snap.guides.map((line) => (
				<div className={styles.guide} key={`${line.across} ${line.at}`} style={place(line)} />
			))}
			{snap.gaps.map((line) => (
				<div
					className={styles.measure}
					data-across={line.across || undefined}
					data-equal=""
					key={`${line.across} ${line.start} ${line.at}`}
					style={place(line)}
				>
					<span>{Math.round((line.end - line.start) / zoom)}</span>
				</div>
			))}
		</>
	);
}

/** The grid of grid mode, over the plugin. */
export function Grid({ on, step }: { readonly on: Element; readonly step: number }) {
	const { left, top, width, height } = on.getBoundingClientRect();
	return <div className={styles.dots} style={{ left, top, width, height, backgroundSize: `${step}px ${step}px` }} />;
}
