// The panel: what is picked, its controls, the changes so far and where they go.

import { type PointerEvent, useEffect, useMemo, useReducer, useRef, useState } from "react";
import { Menu, Outline, type Spot, UI, useHand } from "./canvas.tsx";
import { insertInChat } from "./composer.ts";
import { authored, contextOf, layersAround, readTokens, rootOf, targetOne, targetsOf } from "./css.ts";
import {
	type Change,
	comesTo,
	hasWork,
	imageless,
	keyOf,
	promptOf,
	revertOf,
	STATES,
	type State,
	tidy,
	type Work,
} from "./diff.ts";
import styles from "./fiddle.module.css";
import { type Bench, Seg } from "./fields.tsx";
import { Grid, Guides, Handles, Measure } from "./handles.tsx";
import { Layers } from "./layers.tsx";
import {
	holdStill,
	makeRoom,
	setSpeed,
	showBefore,
	showState,
	showView,
	showWidth,
	type View,
	zoomed,
} from "./live.ts";
import { Design } from "./sections.tsx";
import { FREE, type Scene, type Snap, snap } from "./snap.ts";
import * as store from "./store.ts";
import { duplicate, inOrder, insert, isText, moveTo, type Shape, setText, typeInto } from "./structure.ts";
import { alphaOf, toHex } from "./values.ts";

const STATE_NAMES: Readonly<Record<State, string>> = {
	"": "Default",
	":hover": "Hover",
	":focus-visible": "Focus",
	":active": "Press",
	":disabled": "Disabled",
	"::before": "Before",
	"::after": "After",
};
/** What Copy look takes along. */
const LOOK = [
	...["padding-block", "padding-inline", "border-radius", "background-color", "background-image", "color", "opacity"],
	...["border-width", "border-style", "border-color", "box-shadow"],
	...["font-size", "font-weight", "line-height", "letter-spacing"],
];
let look: Readonly<Record<string, string>> | undefined;

const DOCKED = "isagi.fiddle.docked";
function wasDocked(): boolean {
	try {
		return localStorage.getItem(DOCKED) !== "0";
	} catch {
		return true;
	}
}

const HERE: View = { zoom: 1, x: 0, y: 0 };

/** A layer on its way: where it and the pointer began, and what stands around it. Read once, at the start. */
type Trip = {
	readonly left: number;
	readonly top: number;
	readonly box: DOMRect;
	readonly scene: Scene;
};

type Tab = "design" | "layers" | "view" | "sent";
type Picked = { readonly els: readonly Element[]; readonly rule?: string | undefined };

export function Panel({ close }: { readonly close: () => void }) {
	const { edits, acts, landed, log, undos, redos } = store.useWork();
	const tokens = useMemo(() => readTokens(UI), []);
	const [picking, setPicking] = useState(true);
	const [tab, setTab] = useState<Tab>("design");
	const [hovered, setHovered] = useState<Element>();
	const [{ els, rule }, setPicked] = useState<Picked>({ els: [] });
	const [state, setState] = useState<State>("");
	const [width, setWidth] = useState<number>();
	const [speed, setRate] = useState(1);
	const [said, setSaid] = useState<string>();
	const [at, setAt] = useState({ x: 16, y: 64 });
	const [docked, setDocked] = useState(wasDocked);
	const [view, setView] = useState(HERE);
	const [menu, setMenu] = useState<Spot>();
	const [alt, setAlt] = useState(false);
	const [space, setSpace] = useState(false);
	const [grid, setGrid] = useState<number>();
	const trip = useRef<Trip>(undefined);
	/** What the layer being moved lines up with; `undefined` while none is moved. */
	const [snapped, setSnapped] = useState<Snap>();
	const [, redraw] = useReducer((count: number) => count + 1, 0);

	const el = els.at(-1);
	const picks = useMemo(
		() =>
			els.map((one) => {
				if (rule === "one") return { el: one, target: targetOne(one) };
				const all = targetsOf(one);
				return { el: one, target: all.find((target) => target.name === rule) ?? all[0] ?? targetOne(one) };
			}),
		[els, rule],
	);
	const target = picks.at(-1)?.target;
	const edit = target && edits.find((one) => keyOf(one.target, one.state) === keyOf(target, state));

	const say = (text: string) => {
		setSaid(text);
		setTimeout(() => setSaid((now) => (now === text ? undefined : now)), 3500);
	};
	const pick = (one: Element, more = false) => {
		if (document.activeElement instanceof HTMLElement && document.activeElement.closest(`[${UI}]`))
			document.activeElement.blur();
		setPicked((was) => {
			if (!more) return { els: [one] };
			return { els: was.els.includes(one) ? was.els.filter((other) => other !== one) : [...was.els, one] };
		});
	};
	const change = (wanted: Readonly<Record<string, string>>) => store.setProperties(picks, state, wanted);
	const placed = (one: Element) => getComputedStyle(one).position !== "static";
	const move = (one: Element, index: number) => {
		const moved = moveTo(one, index);
		if (moved === "flow")
			say(
				"Its parent lays it out in normal flow. Make the parent flex or grid to reorder, or hold Alt to move it freely.",
			);
		if (moved === "areas") say("This grid places its children by area: pick the parent and edit Areas.");
	};
	const drawn = useHand(picking, {
		hover: setHovered,
		pick,
		type: (one) => {
			pick(one);
			if (isText(one) && one instanceof HTMLElement) typeInto(one);
		},
		held: (one) => (el?.contains(one) ? el : undefined),
		drag: (one, by, start, { free, loose }) => {
			// Out of the layout's hands: `left` and `top` where it is positioned, else `translate`.
			if (!placed(one) && !free) return;
			if (start) {
				store.hold();
				holdStill(true);
				const style = getComputedStyle(one);
				const now = placed(one) ? [style.left, style.top] : style.translate.split(" ");
				const [left = 0, top = 0] = now.map((value) => Number.parseFloat(value) || 0);
				// All that the edit moves along is no neighbor to line up with.
				const moving = picks.flatMap(({ target: { selector } }) => [...document.querySelectorAll(selector)]);
				const others = layersAround(one, moving).map((other) => other.getBoundingClientRect());
				const step = grid === undefined ? undefined : grid * view.zoom;
				const scene = { others, canvas: rootOf(one).getBoundingClientRect(), grid: step };
				trip.current = { left, top, box: one.getBoundingClientRect(), scene };
				setHovered(undefined);
			}
			if (trip.current === undefined) return;
			const { left, top, box, scene } = trip.current;
			const spot = { left: box.left + by.x, top: box.top + by.y, width: box.width, height: box.height };
			const to = loose ? FREE : snap(spot, scene);
			setSnapped(to);
			// A free move stays on whole pixels; what it lined up with may stand between two.
			const place = (from: number, moved: number, by: number) => {
				const at = from + (moved + by) / view.zoom;
				return `${by === 0 ? Math.round(at) : Math.round(at * 100) / 100}px`;
			};
			const x = place(left, by.x, to.x);
			const y = place(top, by.y, to.y);
			change(placed(one) ? { left: x, top: y } : { translate: `${x} ${y}` });
		},
		drop: (one, index) => {
			if (!placed(one) && index !== undefined) move(one, index);
		},
		end: (kept) => {
			if (trip.current === undefined) return;
			trip.current = undefined;
			setSnapped(undefined);
			holdStill(false);
			store.release(kept);
		},
		box: (found) => setPicked({ els: found }),
		menu: (one, spot) => {
			if (!els.includes(one)) pick(one);
			setMenu(spot);
		},
		zoom: (one, spot, by) => setView((was) => zoomed(one, was, spot, by)),
		panning: () => space,
		pan: (_one, by) => setView((was) => (was.zoom === 1 ? was : { ...was, x: was.x + by.x, y: was.y + by.y })),
	});

	useEffect(() => {
		showState(els, state);
		return () => showState([], "");
	}, [els, state]);
	useEffect(() => {
		showWidth(el, width);
		redraw();
	}, [el, width]);
	useEffect(() => {
		showView(el ?? hovered, view);
		redraw();
	}, [el, hovered, view]);
	useEffect(() => {
		const keys = (event: KeyboardEvent) => {
			setAlt(event.altKey);
			if (event.key === " " && event.type === "keyup") setSpace(false);
		};
		window.addEventListener("keydown", keys, true);
		window.addEventListener("keyup", keys, true);
		return () => {
			window.removeEventListener("keydown", keys, true);
			window.removeEventListener("keyup", keys, true);
		};
	}, []);
	useEffect(() => setSpeed(speed), [speed]);
	useEffect(() => {
		makeRoom(docked);
		try {
			localStorage.setItem(DOCKED, docked ? "1" : "0");
		} catch {
			// Private mode: it docks again next time.
		}
		return () => makeRoom(false);
	}, [docked]);
	useEffect(
		() => () => {
			showWidth(undefined, undefined);
			showView(undefined, HERE);
			setSpeed(1);
			showBefore(false);
		},
		[],
	);

	// The outlines follow a scroll or a layout change; an element the page drew anew is found again by its rule.
	useEffect(() => {
		const tick = () => {
			store.settle();
			setPicked((was) => {
				if (was.els.every((one) => one.isConnected)) return was;
				const found = picks.flatMap(({ el: one, target: { selector } }) =>
					one.isConnected ? [one] : [...document.querySelectorAll(selector)].slice(0, 1),
				);
				return { ...was, els: found };
			});
			redraw();
		};
		const timer = setInterval(tick, 300);
		window.addEventListener("scroll", redraw, true);
		return () => {
			clearInterval(timer);
			window.removeEventListener("scroll", redraw, true);
		};
	}, [picks]);

	useEffect(() => {
		const onKey = (event: KeyboardEvent) => {
			const on = event.target instanceof Element ? event.target : undefined;
			const ours = on?.closest(`[${UI}]`) != null;
			const typing = on?.closest("input, textarea, select, [contenteditable]") != null;
			const command = event.metaKey || event.ctrlKey;
			const key = event.key.toLowerCase();
			const handled = (() => {
				if (command && key === "z" && (ours || !typing)) return event.shiftKey ? store.redo() : store.undo();
				if (key === "escape" && menu !== undefined) return setMenu(undefined);
				if (key === "escape" && on?.closest("[contenteditable]") == null && (picking || ours))
					return els.length === 0 ? close() : setPicked({ els: [] });
				if (typing || !picking) return "not ours";
				// As in React Grab: point, ⌘C, and the agent knows which element is meant.
				const pointed = hovered ?? el;
				if (command && key === "c" && pointed && getSelection()?.isCollapsed !== false) return void grab(pointed);
				const middle = (one: Element) => {
					const box = one.getBoundingClientRect();
					return { x: box.left + box.width / 2, y: box.top + box.height / 2 };
				};
				if (key === "0" && !command) return setView(HERE);
				if (event.shiftKey && key === "g") return setGrid(grid === undefined ? 8 : undefined);
				if ((key === "+" || key === "=" || key === "-") && !command && pointed)
					return setView(zoomed(pointed, view, middle(pointed), key === "-" ? 0.8 : 1.25));
				if (key === " " && pointed) return setSpace(true);
				if (el === undefined) return "not ours";
				const parent = el.parentElement;
				if (command && key === "a" && parent) return setPicked({ els: inOrder(parent) });
				if (command) return key === "d" ? pick(duplicate(el)) : "not ours";
				if (event.shiftKey && (key === "h" || key === "v")) return flip(key);
				const beside = (step: 1 | -1) => {
					const list = parent === null ? [] : inOrder(parent);
					return list[list.indexOf(el) + step];
				};
				if (key === "enter") {
					const next = event.shiftKey ? parent : el.firstElementChild;
					return next && pick(next);
				}
				if (key === "tab") {
					const next = beside(event.shiftKey ? -1 : 1);
					return next && pick(next);
				}
				if (key === "delete" || key === "backspace") return void change({ display: "none" });
				const shape = ({ t: "text", r: "box", o: "circle", l: "line" } as Record<string, Shape>)[key];
				if (shape !== undefined) return pick(insert(el, shape));
				if (key === "c") return document.querySelector<HTMLElement>("[data-fiddle-note]")?.focus();
				if (key === "b") return setPicking(false);
				if (!key.startsWith("arrow")) return "not ours";
				const forward = key === "arrowright" || key === "arrowdown";
				if (!placed(el) && !event.altKey)
					return move(el, inOrder(parent as Element).indexOf(el) + (forward ? 1 : -1));
				const side = key === "arrowleft" || key === "arrowright" ? "left" : "top";
				const by = (forward ? 1 : -1) * (event.shiftKey ? 10 : 1);
				if (!placed(el)) {
					const old = getComputedStyle(el).translate.split(" ");
					const [x = 0, y = 0] = old.map((value) => Number.parseFloat(value) || 0);
					return void change({ translate: side === "left" ? `${x + by}px ${y}px` : `${x}px ${y + by}px` });
				}
				const now = Number.parseFloat(getComputedStyle(el).getPropertyValue(side)) || 0;
				return void change({ [side]: `${now + by}px` });
			})();
			if (handled === "not ours") return;
			event.preventDefault();
			event.stopImmediatePropagation();
		};
		window.addEventListener("keydown", onKey, true);
		return () => window.removeEventListener("keydown", onKey, true);
	});

	const unsent: Work = { edits: edits.filter((one) => !one.sent), acts: acts.filter((one) => !one.sent) };
	const fresh = unsent.edits.length + unsent.acts.length > 0;
	const waiting = edits.filter((one) => one.sent).reduce((sum, one) => sum + Object.keys(one.changes).length, 0);
	// With nothing new, what didn't land goes again.
	const request: Work = fresh ? unsent : { edits, acts: [] };
	const words = fresh ? promptOf(request) : promptOf(request, "These changes from before are not in the code yet.");
	const copy = async (text: string) => {
		await navigator.clipboard.writeText(text);
		say("Copied");
	};
	const grab = async (one: Element) => {
		await navigator.clipboard.writeText(contextOf(one));
		say("Copied what this element is. Paste it to your agent.");
	};
	const flip = (way: "h" | "v") => {
		if (el === undefined) return;
		const [x = 1, y = x] = getComputedStyle(el)
			.scale.split(" ")
			.map((value) => Number.parseFloat(value) || 1);
		change({ scale: way === "h" ? `${-x} ${y}` : `${x} ${-y}` });
	};
	const copyLook = () => {
		if (el === undefined) return;
		const style = getComputedStyle(el);
		look = Object.fromEntries(LOOK.map((one) => [one, edit?.changes[one]?.after ?? style.getPropertyValue(one)]));
		say("Look copied. Pick another element, then Paste look.");
	};
	const send = async (way: "chat" | "copy") => {
		if (way === "copy" || !insertInChat(words)) await copy(words);
		else say("Added to chat. Read it, then send it.");
		store.markSent(request);
	};
	const bench: Bench | undefined = el && {
		value: (property) => getComputedStyle(el, state.startsWith("::") ? state : undefined).getPropertyValue(property),
		own: (property) => edit?.changes[property]?.after,
		set: change,
		tokens,
		mixed: (property) =>
			els.length > 1 && new Set(els.map((one) => getComputedStyle(one).getPropertyValue(property))).size > 1,
		flow:
			el.parentElement === null
				? { display: "", direction: "" }
				: {
						display: getComputedStyle(el.parentElement).display,
						direction: getComputedStyle(el.parentElement).flexDirection,
					},
	};
	const measuring = alt && el !== undefined && hovered !== undefined && hovered !== el;
	const total = edits.reduce((sum, one) => sum + Math.max(1, Object.keys(one.changes).length), 0) + acts.length;

	return (
		<div data-fiddle-ui="">
			{target?.scope === "rule" &&
				[...document.querySelectorAll(target.selector)]
					.filter((one) => !els.includes(one))
					.slice(0, 40)
					// biome-ignore lint/suspicious/noArrayIndexKey: an element has no name of its own.
					.map((one, index) => <Outline el={one} key={index} look="same" />)}
			{hovered && !els.includes(hovered) && <Outline el={hovered} look="hover" zoom={view.zoom} />}
			{drawn.over && <Outline el={drawn.over} look="drop" />}
			{grid !== undefined && picking && el && <Grid on={rootOf(el)} step={grid * view.zoom} />}
			{snapped && <Guides snap={snapped} zoom={view.zoom} />}
			{drawn.area && <div className={styles.area} style={drawn.area} />}
			{measuring && el && hovered && <Measure from={el} to={hovered} zoom={view.zoom} />}
			{els.map((one, index) => (
				// biome-ignore lint/suspicious/noArrayIndexKey: an element has no name of its own.
				<Outline el={one} key={index} look="picked" zoom={view.zoom} />
			))}
			{picking && el && !measuring && !snapped && <Handles el={el} set={change} tokens={tokens} zoom={view.zoom} />}
			{menu && el && target && (
				<Menu
					at={menu}
					close={() => setMenu(undefined)}
					items={[
						["Copy for the agent", "⌘C", () => void grab(el)],
						["Add to chat", "", () => (insertInChat(contextOf(el)) ? say("Added to chat") : void grab(el))],
						"line",
						["Select parent", "⇧Enter", () => el.parentElement && pick(el.parentElement)],
						["Select siblings", "⌘A", () => el.parentElement && setPicked({ els: inOrder(el.parentElement) })],
						"line",
						["Duplicate", "⌘D", () => pick(duplicate(el))],
						["Copy look", "", copyLook],
						["Paste look", "", () => (look ? change(look) : say("Copy a look first."))],
						["Flip across", "⇧H", () => flip("h")],
						["Flip over", "⇧V", () => flip("v")],
						"line",
						["Take back its changes", "", () => store.reset(target)],
						["Remove", "Del", () => change({ display: "none" })],
					]}
				/>
			)}
			<section
				aria-label="pi-fiddle"
				className={styles.panel}
				data-docked={docked || undefined}
				style={docked ? undefined : { right: at.x, top: at.y }}
			>
				<header className={styles.head} onPointerDown={(event) => !docked && dragPanel(event, at, setAt)}>
					<Seg
						label="Mode"
						options={[
							["pick", "Pick"],
							["browse", "Browse"],
						]}
						set={(mode) => setPicking(mode === "pick")}
						value={picking ? "pick" : "browse"}
					/>
					<button aria-label="Undo" disabled={undos === 0} onClick={store.undo} title="⌘Z" type="button">
						↶
					</button>
					<button aria-label="Redo" disabled={redos === 0} onClick={store.redo} title="⌘⇧Z" type="button">
						↷
					</button>
					<button
						aria-label={docked ? "Float over the page" : "Dock beside the page"}
						onClick={() => setDocked(!docked)}
						title={docked ? "Float over the page" : "Dock beside the page"}
						type="button"
					>
						{docked ? "⧉" : "▥"}
					</button>
					<button aria-label="Close" onClick={close} type="button">
						✕
					</button>
				</header>
				<nav className={styles.tabs}>
					<Seg
						label="Tabs"
						options={[
							["design", "Design"],
							["layers", "Layers"],
							[
								"view",
								width !== undefined || speed !== 1 || view.zoom !== 1 || grid !== undefined ? "View •" : "View",
							],
							["sent", "Sent"],
						]}
						set={setTab}
						value={tab}
					/>
				</nav>
				<div className={styles.body}>
					{tab === "design" && (el === undefined || target === undefined || bench === undefined) && (
						<p className={styles.hint}>
							Click anything in a plugin you installed. Shift-click for several. Pi Roam's own parts keep
							working.
						</p>
					)}
					{tab === "design" && el && target && bench && (
						<>
							<div className={styles.name}>
								<select
									aria-label="What changes"
									onChange={(event) => setPicked({ els, rule: event.target.value })}
									value={target.scope === "one" ? "one" : target.name}
								>
									{targetsOf(el)
										.filter((one) => one.scope === "rule")
										.map((one) => (
											<option key={one.selector} value={one.name}>
												{one.name} · {document.querySelectorAll(one.selector).length} on page
											</option>
										))}
									<option value="one">Only this one</option>
								</select>
								<select
									aria-label="State"
									data-changed={state !== "" || undefined}
									onChange={(event) => setState(event.target.value as State)}
									value={state}
								>
									{STATES.map((one) => (
										<option key={one} value={one}>
											{STATE_NAMES[one]}
										</option>
									))}
								</select>
								<small>
									{els.length > 1
										? `${els.length} picked`
										: `${target.file ?? "no file"} · ${target.plugin ?? "no plugin"}`}
								</small>
							</div>
							<div className={styles.row}>
								<button
									onClick={() => el.parentElement && pick(el.parentElement)}
									title="Shift+Enter"
									type="button"
								>
									↑ Parent
								</button>
								<button onClick={() => pick(duplicate(el))} title="⌘D" type="button">
									Duplicate
								</button>
								<button onClick={copyLook} type="button">
									Copy look
								</button>
								{look && (
									<button onClick={() => look && change(look)} type="button">
										Paste look
									</button>
								)}
								<button onClick={() => change({ display: "none" })} title="Delete" type="button">
									Remove
								</button>
							</div>
							{isText(el) && els.length === 1 && (
								<textarea
									aria-label="Text"
									data-fiddle-text=""
									onChange={(event) => setText(el, event.target.value)}
									rows={1}
									value={el.textContent ?? ""}
								/>
							)}
							<Design
								bench={bench}
								key={`${target.selector}${state}`}
								parent={el.parentElement ? getComputedStyle(el.parentElement).display : ""}
								pseudo={state.startsWith("::")}
								written={(property) => authored(el, property)}
							/>
							<input
								aria-label="Any CSS"
								onKeyDown={(event) => {
									const [property, value] = event.currentTarget.value.split(/:(.*)/s);
									if (event.key !== "Enter" || !property || !value) return;
									const taken = change({ [property.trim()]: value.replace(/;\s*$/, "").trim() });
									if (taken) event.currentTarget.value = "";
									else say("The browser doesn't take that.");
								}}
								placeholder="Any CSS, e.g. aspect-ratio: 1"
							/>
							<textarea
								aria-label="Note"
								data-fiddle-note=""
								onChange={(event) => store.setNote(target, state, event.target.value)}
								placeholder={`Note for the agent about ${target.scope === "one" ? "this one" : target.name}`}
								rows={2}
								value={edit?.note ?? ""}
							/>
						</>
					)}
					{tab === "layers" && <Layers hover={setHovered} pick={pick} picks={els} />}
					{tab === "view" && (
						<>
							<p className={styles.hint}>Only for looking; none of this goes to the agent.</p>
							<b>Zoom</b>
							<div className={styles.row}>
								{[0.5, 1, 2, 4].map((zoom) => (
									<button
										aria-pressed={view.zoom === zoom}
										key={zoom}
										onClick={() => setView({ ...HERE, zoom })}
										type="button"
									>
										{zoom * 100}%
									</button>
								))}
								<small>{Math.round(view.zoom * 100)}% · ⌘ and scroll, Space and drag</small>
							</div>
							<b>Grid</b>
							<Seg
								label="Grid"
								options={[
									[0, "Off"],
									[4, "4"],
									[8, "8"],
									[16, "16"],
								]}
								set={(next) => setGrid(next || undefined)}
								value={grid ?? 0}
							/>
							<small>Moves land on it where no layer lines up · Shift+G</small>
							<b>Pane width</b>
							<Seg
								label="Pane width"
								options={[
									[0, "Full"],
									[360, "360"],
									[480, "480"],
									[680, "680"],
									[900, "900"],
								]}
								set={(next) =>
									el === undefined ? say("Pick something in the plugin first.") : setWidth(next || undefined)
								}
								value={width ?? 0}
							/>
							<input
								aria-label="Pane width in pixels"
								max={2000}
								min={200}
								onChange={(event) => setWidth(Number(event.target.value))}
								step={10}
								type="range"
								value={width ?? 1000}
							/>
							<small>{width === undefined ? "as it is" : `${width}px, as wide as the pane allows`}</small>
							<b>Motion</b>
							<Seg
								label="Motion"
								options={[
									[0, "Pause"],
									[0.1, "0.1×"],
									[0.25, "0.25×"],
									[1, "1×"],
									[2, "2×"],
								]}
								set={setRate}
								value={speed}
							/>
						</>
					)}
					{tab === "sent" && log.length === 0 && <p className={styles.hint}>What you send shows here.</p>}
					{tab === "sent" &&
						log.map((sent) => (
							<div className={styles.sent} key={sent.at}>
								<small>
									{new Date(sent.at).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}
								</small>
								{summary(sent).map((line) => (
									<div key={line}>{line}</div>
								))}
								<div className={styles.row}>
									<button onClick={() => store.restore(sent)} type="button">
										Edit again
									</button>
									<button
										onClick={() =>
											insertInChat(revertOf(sent)) ? say("Added to chat") : void copy(revertOf(sent))
										}
										type="button"
									>
										Ask to revert
									</button>
								</div>
							</div>
						))}
				</div>
				{(total > 0 || landed > 0) && (
					<details className={styles.changes} open>
						<summary>
							{total} {total === 1 ? "change" : "changes"}
							{waiting > 0 && ` · ${waiting} sent, not in the code yet`}
							{landed > 0 && <b data-fiddle-landed={landed}> · ✓ {landed} landed</b>}
						</summary>
						<ul>
							{edits.filter(hasWork).flatMap((one) => [
								...Object.entries(one.changes).map(([property, change]) => (
									<li data-sent={one.sent || undefined} key={keyOf(one.target, one.state) + property}>
										<span>
											<b>
												{one.target.name}
												{one.state}
											</b>{" "}
											{property === "display" && change.shown === "none"
												? "removed"
												: `${property} ${plain(change.before)} → ${plain(change.shown, change)}`}
										</span>
										<button
											aria-label={`Take back ${property}`}
											onClick={() => store.drop(one, property)}
											type="button"
										>
											✕
										</button>
									</li>
								)),
								...(one.note.trim() === ""
									? []
									: [
											<li key={`${keyOf(one.target, one.state)} note`}>
												<span>
													<b>{one.target.name}</b> “{one.note}”
												</span>
											</li>,
										]),
							])}
							{acts.map((one) => (
								<li data-sent={one.sent || undefined} key={one.id}>
									<span>
										<b>{one.kind}</b> {one.short}
									</span>
									<button
										aria-label={`Take back ${one.kind}`}
										onClick={() => store.dropAct(one.id)}
										type="button"
									>
										✕
									</button>
								</li>
							))}
						</ul>
					</details>
				)}
				{total > 0 && (
					<footer className={styles.foot}>
						<button
							onPointerDown={() => showBefore(true)}
							onPointerLeave={() => showBefore(false)}
							onPointerUp={() => showBefore(false)}
							title="Hold"
							type="button"
						>
							Before
						</button>
						<button onClick={store.clear} type="button">
							Clear
						</button>
						<button onClick={() => void send("copy")} type="button">
							Copy
						</button>
						<button className={styles.primary} onClick={() => void send("chat")} type="button">
							{fresh ? "Add to chat" : "Send again"}
						</button>
					</footer>
				)}
				{said && <output className={styles.said}>{said}</output>}
			</section>
		</div>
	);

	/** A color's own token where the edit names one; two tokens may look alike, so a value alone gets no name. */
	function plain(value: string, change?: Change): string {
		const hex = toHex(value);
		if (hex !== undefined) {
			const named = change?.after.replace(/^var\(--semantic-color-([\w-]+)\)$/, "$1");
			return named ?? (alphaOf(value) === 0 ? "none" : hex);
		}
		const text = imageless(change === undefined ? tidy(value) : comesTo(change));
		return text.length > 40 ? `${text.slice(0, 40)}…` : text;
	}
}

function summary({ edits, acts }: Work): readonly string[] {
	return [
		...edits.map((edit) => `${edit.target.name}${edit.state}: ${Object.keys(edit.changes).join(", ") || edit.note}`),
		...acts.map((one) => `${one.kind}: ${one.short}`),
	];
}

function dragPanel(event: PointerEvent<HTMLElement>, from: Spot, set: (at: Spot) => void): void {
	if (event.target instanceof Element && event.target.closest("button") !== null) return;
	const head = event.currentTarget;
	const { clientX, clientY } = event;
	head.setPointerCapture(event.pointerId);
	head.onpointermove = (moved) =>
		set({ x: Math.max(0, from.x - moved.clientX + clientX), y: Math.max(0, from.y + moved.clientY - clientY) });
	head.onpointerup = () => {
		head.onpointermove = null;
	};
}
