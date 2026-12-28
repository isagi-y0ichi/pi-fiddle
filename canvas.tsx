// Work on the page itself: picking, a box around several, dragging into another place, the right-click menu, zoom.

import { useEffect, useRef, useState } from "react";
import { isYours, nameOf } from "./css.ts";
import styles from "./fiddle.module.css";
import { inOrder } from "./structure.ts";

export const UI = "data-fiddle-ui";
export const inUi = (event: Event) => event.target instanceof Element && event.target.closest(`[${UI}]`) !== null;

/** The element of an installed plugin at a point; Pi Roam's own page stays as it is. */
function elementAt(x: number, y: number): Element | undefined {
	const el = document.elementsFromPoint(x, y).find((one) => one.closest(`[${UI}]`) === null);
	return el !== undefined && isYours(el) ? el : undefined;
}

export type Hand = {
	readonly hover: (el: Element | undefined) => void;
	readonly pick: (el: Element, more: boolean) => void;
	readonly type: (el: Element) => void;
	/** The picked element the press is in, if any: a drag moves it. */
	readonly held: (el: Element) => Element | undefined;
	/** `free`: begun with Alt, out of its place in the layout. `loose`: with ⌘ or Ctrl, nothing snaps. */
	readonly drag: (
		el: Element,
		by: Spot,
		start: boolean,
		how: { readonly free: boolean; readonly loose: boolean },
	) => void;
	/** `index`: the place among its siblings it was dropped at. */
	readonly drop: (el: Element, index: number | undefined) => void;
	/** The drag is over, dropped or, with Esc or a lost pointer, given up. */
	readonly end: (kept: boolean) => void;
	readonly box: (els: readonly Element[]) => void;
	readonly menu: (el: Element, at: Spot) => void;
	readonly zoom: (el: Element, at: Spot, by: number) => void;
	/** Space is down: a drag moves the view. */
	readonly panning: () => boolean;
	readonly pan: (el: Element, by: Spot) => void;
};

export type Spot = { readonly x: number; readonly y: number };
export type Area = { readonly left: number; readonly top: number; readonly width: number; readonly height: number };

/** Which sibling's place the pointer is at. */
function placeAt(el: Element, x: number, y: number): { readonly index: number; readonly over: Element } | undefined {
	const parent = el.parentElement;
	if (parent === null) return undefined;
	const list = inOrder(parent);
	const away = (one: Element) => {
		const box = one.getBoundingClientRect();
		const dx = Math.max(box.left - x, 0, x - box.right);
		const dy = Math.max(box.top - y, 0, y - box.bottom);
		return dx * dx + dy * dy;
	};
	const over = list.toSorted((a, b) => away(a) - away(b))[0];
	return over === undefined ? undefined : { index: list.indexOf(over), over };
}

/** The outermost elements of installed plugins that lie wholly in `area`. */
function within(area: Area): readonly Element[] {
	const found = [...document.querySelectorAll("body *")].filter((el) => {
		if (el.closest(`[${UI}]`) !== null || !isYours(el)) return false;
		const box = el.getBoundingClientRect();
		const inside = box.left >= area.left && box.right <= area.left + area.width;
		return box.width > 0 && inside && box.top >= area.top && box.bottom <= area.top + area.height;
	});
	const all = new Set(found);
	return found.filter((el) => el.parentElement === null || !all.has(el.parentElement));
}

/** What a drag under way shows: the place it would drop at, or the box drawn so far. */
export type Drawn = { readonly over?: Element | undefined; readonly area?: Area };

/** While picking, presses on a plugin pick; on the rest of the page they work as ever. */
export function useHand(on: boolean, hand: Hand): Drawn {
	const latest = useRef(hand);
	latest.current = hand;
	const [drawn, setDrawn] = useState<Drawn>({});
	useEffect(() => {
		if (!on) return;
		type Press = {
			x: number;
			y: number;
			under: Element;
			el?: Element | undefined;
			how: "move" | "box" | "pan";
			/** Alt was down at the press; letting go of it later doesn't turn a move into a reorder. */
			free: boolean;
			moving: boolean;
		};
		let press: Press | undefined;
		let dragged = false;
		// The last move of a frame is the one that counts: pointers report faster than screens draw.
		let frame = 0;
		let next: (() => void) | undefined;
		const flush = () => {
			cancelAnimationFrame(frame);
			frame = 0;
			const run = next;
			next = undefined;
			run?.();
		};
		const stop = (event: Event) => {
			event.preventDefault();
			event.stopImmediatePropagation();
		};
		const areaTo = ({ x, y }: Spot, event: globalThis.MouseEvent): Area => ({
			left: Math.min(x, event.clientX),
			top: Math.min(y, event.clientY),
			width: Math.abs(event.clientX - x),
			height: Math.abs(event.clientY - y),
		});
		const typing = (event: Event) =>
			event.target instanceof Element && event.target.closest("[contenteditable='plaintext-only']") !== null;
		const move = (event: globalThis.PointerEvent) => {
			const { clientX: x, clientY: y } = event;
			if (press === undefined || event.buttons === 0) {
				latest.current.hover(inUi(event) ? undefined : elementAt(x, y));
				return;
			}
			const by = { x: x - press.x, y: y - press.y };
			if (!press.moving && Math.hypot(by.x, by.y) < 5) return;
			const start = !press.moving;
			press.moving = true;
			stop(event);
			if (press.how === "box") setDrawn({ area: areaTo(press, event) });
			else if (press.how === "pan") {
				latest.current.pan(press.under, by);
				press = { ...press, x, y };
			} else if (press.el !== undefined) {
				const { el, free } = press;
				const how = { free, loose: event.metaKey || event.ctrlKey };
				if (start) latest.current.drag(el, by, true, how);
				else next = () => latest.current.drag(el, by, false, how);
				if (frame === 0) frame = requestAnimationFrame(flush);
				setDrawn({ over: free ? undefined : placeAt(el, x, y)?.over });
			}
		};
		const giveUp = () => {
			if (press?.moving !== true) return false;
			const { how } = press;
			next = undefined;
			flush();
			press = undefined;
			// The click that the release still brings picks nothing.
			dragged = true;
			setDrawn({});
			if (how === "move") latest.current.end(false);
			return true;
		};
		const onEscape = (event: KeyboardEvent) => {
			if (event.key === "Escape" && giveUp()) stop(event);
		};
		const take = (event: globalThis.MouseEvent) => {
			if (inUi(event) || typing(event)) return;
			const el = elementAt(event.clientX, event.clientY);
			const command = event.metaKey || event.ctrlKey;
			if (event.type === "contextmenu") {
				if (el === undefined) return;
				stop(event);
				latest.current.menu(el, { x: event.clientX, y: event.clientY });
				return;
			}
			if (event.type === "pointerdown") {
				dragged = false;
				const how = latest.current.panning() || event.button === 1 ? "pan" : command ? "box" : "move";
				if (event.button === 2 || el === undefined) press = undefined;
				else
					press = {
						x: event.clientX,
						y: event.clientY,
						under: el,
						el: latest.current.held(el),
						how,
						free: event.altKey,
						moving: false,
					};
			}
			if (event.type === "pointerup" && press !== undefined) {
				if (press.moving) {
					dragged = true;
					if (press.how === "box") latest.current.box(within(areaTo(press, event)));
					if (press.how === "move" && press.el !== undefined) {
						flush();
						if (!press.free)
							latest.current.drop(press.el, placeAt(press.el, event.clientX, event.clientY)?.index);
						latest.current.end(true);
					}
					setDrawn({});
				}
				press = undefined;
			}
			if (el === undefined && !dragged) return;
			stop(event);
			if (el === undefined || dragged || latest.current.panning()) return;
			if (event.type === "click") latest.current.pick(el, event.shiftKey || command);
			if (event.type === "dblclick") latest.current.type(el);
		};
		const wheel = (event: WheelEvent) => {
			if (!event.ctrlKey && !event.metaKey) return;
			const el = elementAt(event.clientX, event.clientY);
			if (el === undefined) return;
			stop(event);
			latest.current.zoom(el, { x: event.clientX, y: event.clientY }, Math.exp(-event.deltaY / 300));
		};
		const presses = [
			...(["pointerdown", "mousedown", "pointerup", "mouseup", "click", "dblclick", "contextmenu"] as const),
		];
		window.addEventListener("pointermove", move, true);
		window.addEventListener("pointercancel", giveUp, true);
		window.addEventListener("blur", giveUp);
		window.addEventListener("keydown", onEscape, true);
		window.addEventListener("wheel", wheel, { capture: true, passive: false });
		for (const type of presses) window.addEventListener(type, take, true);
		return () => {
			giveUp();
			window.removeEventListener("pointermove", move, true);
			window.removeEventListener("pointercancel", giveUp, true);
			window.removeEventListener("blur", giveUp);
			window.removeEventListener("keydown", onEscape, true);
			window.removeEventListener("wheel", wheel, true);
			for (const type of presses) window.removeEventListener(type, take, true);
			latest.current.hover(undefined);
			setDrawn({});
		};
	}, [on]);
	return drawn;
}

/** A menu at the pointer; a press beside it or Esc closes it. */
export function Menu(props: {
	readonly at: Spot;
	readonly items: readonly (readonly [string, string, () => void] | "line")[];
	readonly close: () => void;
}) {
	const { at, items, close } = props;
	const latest = useRef(close);
	latest.current = close;
	useEffect(() => {
		const out = (event: Event) => {
			if (event.target instanceof Element && event.target.closest("[role=menu]") !== null) return;
			latest.current();
		};
		window.addEventListener("pointerdown", out, true);
		return () => window.removeEventListener("pointerdown", out, true);
	}, []);
	const height = items.length * 25;
	const spot = { left: Math.min(at.x, innerWidth - 230), top: Math.max(8, Math.min(at.y, innerHeight - height - 16)) };
	return (
		<div aria-label="Element" className={styles.menu} role="menu" style={spot}>
			{items.map((item, index) =>
				item === "line" ? (
					// biome-ignore lint/suspicious/noArrayIndexKey: a line is its place.
					<hr key={index} />
				) : (
					<button
						key={item[0]}
						onClick={() => {
							close();
							item[2]();
						}}
						role="menuitem"
						type="button"
					>
						<span>{item[0]}</span>
						<kbd>{item[1]}</kbd>
					</button>
				),
			)}
		</div>
	);
}

export function Outline(props: {
	readonly el: Element;
	readonly look: "hover" | "picked" | "same" | "drop";
	readonly zoom?: number;
}) {
	const { el, look, zoom = 1 } = props;
	const { left, top, width, height } = el.getBoundingClientRect();
	// Hidden at this width.
	if (width === 0 && height === 0) return null;
	return (
		<div className={styles.outline} data-look={look} style={{ left, top, width, height }}>
			{(look === "hover" || look === "picked") && (
				<span data-low={top < 24 || undefined}>
					{nameOf(el)} {Math.round(width / zoom)} × {Math.round(height / zoom)}
				</span>
			)}
		</div>
	);
}
