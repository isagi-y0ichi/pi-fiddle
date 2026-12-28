// The panel's controls. Each shows what the picked element has and hands back CSS.

import { type PointerEvent, type ReactNode, useRef, useState } from "react";
import controls from "./controls.module.css";
import type { Token, Tokens } from "./css.ts";
import { tidy } from "./diff.ts";
import styles from "./fiddle.module.css";
import { alphaOf, calculate, splitTop, toHex, withAlpha } from "./values.ts";

/** What the sections read and write: the picked element's values and its edits. */
export type Bench = {
	readonly value: (property: string) => string;
	/** The CSS set by hand, or `undefined`. */
	readonly own: (property: string) => string | undefined;
	readonly set: (wanted: Readonly<Record<string, string>>) => boolean;
	readonly tokens: Tokens;
	/** Several elements are picked and their values differ. */
	readonly mixed: (property: string) => boolean;
	/** How the picked element's parent lays out; "" when there is none. */
	readonly flow: { readonly display: string; readonly direction: string };
};

type Scale = "padding" | "gap" | "radius" | "font";
export const short = tidy;

/** What was typed, worked out; `*2` on a value of several parts (`16px 8px`) goes to each. */
const typed = (text: string, value: string) =>
	/^\s*[*/+]/.test(text)
		? splitTop(value, " ")
				.map((part) => calculate(text, part))
				.join(" ")
		: calculate(text, value);

/**
 * A number: ↑↓ go along the design tokens where there is a scale, Shift one unit, Alt a tenth; arithmetic and any unit
 * can be typed; its label drags.
 */
export function Num(props: {
	readonly bench: Bench;
	readonly label: string;
	readonly property: string;
	readonly scale?: Scale;
	readonly step?: number;
	/** What the field shows for a value the browser words otherwise. */
	readonly shown?: string;
	/** Turns a typed value into the property's (`blur(4px)`). */
	readonly wrap?: (value: string) => string;
	readonly bare?: boolean;
}) {
	const { bench, label, property, scale, step = 1, wrap = (value: string) => value, bare = false } = props;
	const value = props.shown ?? bench.value(property);
	const [draft, setDraft] = useState<string>();
	const [bad, setBad] = useState(false);
	const tokens: readonly Token[] = scale === undefined ? [] : bench.tokens[scale];
	const amount = Number.parseFloat(value) || 0;
	const token = /^[\d.]+px$/.test(value) ? tokens.find((one) => Math.abs(one.px - amount) < 0.05) : undefined;
	const changed = bench.own(property) !== undefined;
	const mixed = bench.mixed(property);

	const write = (next: string) => {
		const taken = bench.set({ [property]: wrap(next) });
		setBad(!taken);
		return taken;
	};
	const move = (direction: 1 | -1, fine: boolean, tiny: boolean) => {
		const next =
			direction === 1
				? tokens.find((one) => one.px > amount + 0.05)
				: tokens.findLast((one) => one.px < amount - 0.05);
		if (!fine && !tiny && next !== undefined) return write(`var(${next.name})`);
		const by = tiny ? step / 10 : fine && tokens.length === 0 ? step * 10 : step;
		const sum = Math.round((amount + direction * by) * 1000) / 1000;
		return write(
			bare ? `${sum}` : `${sum}${/[a-z%]+$/.exec(value)?.[0] ?? "px"}`.replace(/(normal|auto|none)$/, "px"),
		);
	};
	const latest = useRef(move);
	latest.current = move;
	const commit = () => {
		if (draft === undefined || draft.trim() === "" || (!mixed && draft === short(value))) return setDraft(undefined);
		if (write(typed(draft, bare ? `${amount}` : value))) setDraft(undefined);
	};
	const scrub = (event: PointerEvent<HTMLSpanElement>) => {
		const handle = event.currentTarget;
		let from = event.clientX;
		handle.setPointerCapture(event.pointerId);
		handle.onpointermove = (moved) => {
			const by = tokens.length > 0 && !moved.shiftKey ? 12 : 3;
			if (Math.abs(moved.clientX - from) < by) return;
			latest.current(moved.clientX > from ? 1 : -1, tokens.length > 0 && moved.shiftKey, moved.altKey);
			from = moved.clientX;
		};
		handle.onpointerup = () => {
			handle.onpointermove = null;
		};
	};
	return (
		<label className={styles.field} data-changed={changed || undefined} title={token?.name ?? property}>
			<span className={styles.scrub} onPointerDown={scrub}>
				{label}
			</span>
			<input
				aria-invalid={bad || undefined}
				aria-label={label}
				data-fiddle-field={property}
				onBlur={() => {
					commit();
					setBad(false);
				}}
				onChange={(event) => setDraft(event.target.value)}
				onFocus={(event) => event.target.select()}
				onKeyDown={(event) => {
					if (event.key === "Enter") commit();
					if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
					event.preventDefault();
					setDraft(undefined);
					move(event.key === "ArrowUp" ? 1 : -1, event.shiftKey, event.altKey);
				}}
				placeholder={mixed ? "Mixed" : undefined}
				value={draft ?? (mixed ? "" : short(value))}
			/>
			{!mixed && token !== undefined && <em>{token.label}</em>}
		</label>
	);
}

export function Choice(props: {
	readonly bench: Bench;
	readonly label: string;
	readonly property: string;
	readonly options: readonly string[];
	readonly shown?: string;
}) {
	const { bench, label, property, options } = props;
	const value = bench.mixed(property) ? "Mixed" : (props.shown ?? bench.value(property));
	return (
		<label className={styles.field} data-changed={bench.own(property) !== undefined || undefined}>
			<span>{label}</span>
			<select
				aria-label={label}
				data-fiddle-field={property}
				onChange={(event) => bench.set({ [property]: event.target.value })}
				value={value}
			>
				{!options.includes(value) && <option disabled={bench.mixed(property)}>{value}</option>}
				{options.map((option) => (
					<option key={option}>{option}</option>
				))}
			</select>
		</label>
	);
}

/** Any CSS, for the values no control could say. */
export function Line(props: {
	readonly bench: Bench;
	readonly label: string;
	readonly property: string;
	readonly shown?: string | undefined;
}) {
	const { bench, label, property } = props;
	const value = bench.own(property) ?? props.shown ?? bench.value(property);
	const [draft, setDraft] = useState<string>();
	const [bad, setBad] = useState(false);
	const commit = () => {
		if (draft === undefined || draft === value) return setDraft(undefined);
		const taken = bench.set({ [property]: draft });
		setBad(!taken);
		if (taken) setDraft(undefined);
	};
	return (
		<label className={styles.line} data-changed={bench.own(property) !== undefined || undefined}>
			<span>{label}</span>
			<textarea
				aria-invalid={bad || undefined}
				aria-label={label}
				data-fiddle-field={property}
				onBlur={commit}
				onChange={(event) => setDraft(event.target.value)}
				onKeyDown={(event) => {
					if (event.key !== "Enter" || event.shiftKey) return;
					event.preventDefault();
					commit();
				}}
				rows={1}
				value={draft ?? value}
			/>
		</label>
	);
}

type EyeDropperClass = new () => { readonly open: () => Promise<{ readonly sRGBHex: string }> };

/** A color: a token first, or any color with its opacity. `value` is a color, not a property, so stops use it too. */
export function Paint(props: {
	readonly tokens: Tokens;
	readonly label: string;
	readonly value: string;
	readonly own: string | undefined;
	readonly family?: string;
	readonly set: (color: string) => void;
	/** Inside a gradient stop there is less room. */
	readonly compact?: boolean;
}) {
	const { tokens, label, value, own, family = "", set } = props;
	const named = /^var\((--[\w-]+)\)$/.exec(own ?? "")?.[1];
	const first = tokens.color.filter((one) => one.label.startsWith(family));
	const rest = tokens.color.filter((one) => !first.includes(one));
	const current =
		tokens.color.find((one) => one.name === named) ??
		(own === undefined ? first.find((one) => one.value === value) : undefined);
	const hex = toHex(value) ?? "#000000";
	const alpha = value === "transparent" ? 0 : alphaOf(value);
	const options = (list: readonly Token[]) =>
		list.map((one) => (
			<option key={one.name} value={`var(${one.name})`}>
				{one.label}
			</option>
		));
	const dropper = "EyeDropper" in window ? (window.EyeDropper as EyeDropperClass) : undefined;
	const pick = (Dropper: EyeDropperClass) =>
		new Dropper().open().then(
			(picked) => set(withAlpha(picked.sRGBHex, alpha === 0 ? 1 : alpha)),
			// Escape rejects; nothing was picked, so there is nothing to do.
			() => undefined,
		);
	return (
		<div
			className={`${styles.paint} ${controls.paint}`}
			data-changed={own !== undefined || undefined}
			data-compact={props.compact || undefined}
			data-dropper={dropper !== undefined || undefined}
		>
			<span>{label}</span>
			<span className={styles.swatch} style={{ color: value }}>
				<input
					aria-label={`${label}: any color`}
					onChange={(event) => set(withAlpha(event.target.value, alpha === 0 ? 1 : alpha))}
					type="color"
					value={hex}
				/>
			</span>
			<select
				aria-label={label}
				onChange={(event) => event.target.value !== "" && set(event.target.value)}
				value={current === undefined ? "" : `var(${current.name})`}
			>
				{current === undefined && <option value="">{alpha === 0 ? "none" : hex}</option>}
				{options(first)}
				{rest.length > 0 && first.length > 0 && <hr />}
				{options(rest)}
				<option value="transparent">transparent</option>
			</select>
			<input
				aria-label={`${label}: opacity`}
				className={styles.alpha}
				key={`${hex}${alpha}`}
				defaultValue={`${Math.round(alpha * 100)}%`}
				onBlur={(event) => {
					const next = Number.parseFloat(event.target.value) / 100;
					if (!Number.isNaN(next) && Math.abs(next - alpha) > 0.004)
						set(withAlpha(hex, Math.min(1, Math.max(0, next))));
				}}
				onKeyDown={(event) => event.key === "Enter" && event.currentTarget.blur()}
			/>
			{dropper !== undefined && (
				<button aria-label={`${label}: pick from screen`} onClick={() => pick(dropper)} type="button">
					⌖
				</button>
			)}
		</div>
	);
}

export function Seg<T extends string | number>(props: {
	readonly label: string;
	readonly options: readonly (readonly [T, string])[];
	readonly value: T | undefined;
	readonly set: (value: T) => void;
}) {
	return (
		<fieldset aria-label={props.label} className={styles.seg}>
			{props.options.map(([value, text]) => (
				<button aria-pressed={props.value === value} key={value} onClick={() => props.set(value)} type="button">
					{text}
				</button>
			))}
		</fieldset>
	);
}

export function Section(props: {
	readonly title: string;
	readonly open?: boolean;
	readonly changed?: boolean;
	readonly children: ReactNode;
}) {
	return (
		<details className={styles.section} open={props.open}>
			<summary data-changed={props.changed || undefined}>{props.title}</summary>
			<div className={styles.grid}>{props.children}</div>
		</details>
	);
}
