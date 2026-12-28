// The Layers tab: the installed plugins' elements on the page, as a tree.

import { useState } from "react";
import { isYours, nameOf, rootOf } from "./css.ts";
import styles from "./fiddle.module.css";
import { isText } from "./structure.ts";

const MOST = 60;

type Tree = {
	readonly picks: readonly Element[];
	readonly pick: (el: Element, more: boolean) => void;
	readonly hover: (el: Element | undefined) => void;
};

export function Layers(props: Tree) {
	const roots = [...document.querySelectorAll('[class*="chord_"]')].filter(
		(el) => el.closest("[data-fiddle-ui]") === null && isYours(el) && rootOf(el) === el,
	);
	if (roots.length === 0) return <p className={styles.hint}>No plugin of yours is open on this page.</p>;
	return (
		<ul className={styles.tree}>
			{roots.map((el, index) => (
				// biome-ignore lint/suspicious/noArrayIndexKey: an element has no name of its own.
				<Layer depth={0} el={el} key={index} {...props} />
			))}
		</ul>
	);
}

function Layer({ el, depth, ...tree }: Tree & { readonly el: Element; readonly depth: number }) {
	const [open, setOpen] = useState<boolean>();
	const kids = el instanceof SVGElement ? [] : [...el.children];
	const holds = tree.picks.some((one) => one !== el && el.contains(one));
	const shown = open ?? (holds || depth < 2);
	return (
		<li>
			<div
				className={styles.layer}
				data-picked={tree.picks.includes(el) || undefined}
				onPointerEnter={() => tree.hover(el)}
				onPointerLeave={() => tree.hover(undefined)}
				style={{ paddingInlineStart: 4 + depth * 10 }}
			>
				<button
					aria-label={shown ? "Fold" : "Unfold"}
					disabled={kids.length === 0}
					onClick={() => setOpen(!shown)}
					type="button"
				>
					{kids.length === 0 ? "·" : shown ? "▾" : "▸"}
				</button>
				<button onClick={(event) => tree.pick(el, event.shiftKey)} type="button">
					{nameOf(el)} {isText(el) && <small>{el.textContent?.slice(0, 24)}</small>}
				</button>
			</div>
			{shown && kids.length > 0 && (
				<ul>
					{kids.slice(0, MOST).map((kid, index) => (
						// biome-ignore lint/suspicious/noArrayIndexKey: an element has no name of its own.
						<Layer depth={depth + 1} el={kid} key={index} {...tree} />
					))}
					{kids.length > MOST && <li className={styles.hint}>and {kids.length - MOST} more</li>}
				</ul>
			)}
		</li>
	);
}
