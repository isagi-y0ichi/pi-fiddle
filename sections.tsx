// The Design tab: what can be changed on the picked element, by section.

import { useRef, useState } from "react";
import controls from "./controls.module.css";
import styles from "./fiddle.module.css";
import { type Bench, Choice, Line, Num, Paint, Section, short } from "./fields.tsx";
import { formatGradient, formatShadows, type Gradient, parseGradient, parseShadows, type Shadow } from "./values.ts";

const SIDES = ["top", "right", "bottom", "left"] as const;
const CORNERS = ["top-left", "top-right", "bottom-right", "bottom-left"] as const;

/** Padding, margin or radius: two fields or one, and each side by itself behind ⋯. */
function RadiusChips({ bench }: { readonly bench: Bench }) {
	const chips = [
		// The largest token is a pill, which has a chip of its own.
		...bench.tokens.radius
			.filter((one) => one.px < 100)
			.map((one) => ({
				label: `${Math.round(one.px)}`,
				title: one.label,
				value: `var(${one.name})`,
			})),
		{ label: "Pill", title: "Pill", value: "999px" },
	];
	return (
		<div className={styles.row}>
			{chips.map((chip) => (
				<button
					aria-label={`Radius: ${chip.title}`}
					key={chip.value}
					onClick={() => bench.set({ "border-radius": chip.value })}
					title={chip.title}
					type="button"
				>
					{chip.label}
				</button>
			))}
		</div>
	);
}

/** Fixed, hug or fill, in whatever CSS the parent's layout needs for that. */
function Sizing({ bench, axis }: { readonly bench: Bench; readonly axis: "Width" | "Height" }) {
	const size = axis === "Width" ? "inline-size" : "block-size";
	const flex = /flex/.test(bench.flow.display);
	const main = flex && bench.flow.direction.startsWith("column") === (axis === "Height");
	const own = bench.own(size);
	const filled =
		own === "100%" ||
		(main && bench.own("flex")?.startsWith("1 1 0") === true) ||
		(flex && !main && own === "auto" && bench.own("align-self") === "stretch");
	const mode = filled ? "Fill" : own === "fit-content" ? "Hug" : own?.endsWith("px") ? "Fixed" : undefined;
	const apply = (next: "Fixed" | "Hug" | "Fill") => {
		// An earlier Fill leaves the item growing, which would win over the new size.
		const still: Record<string, string> = main ? { flex: "0 0 auto" } : {};
		if (next === "Fixed")
			return bench.set({ [size]: bench.value(size), ...(bench.own("flex") === undefined ? {} : still) });
		if (next === "Hug") return bench.set({ [size]: "fit-content", ...still });
		if (main) return bench.set({ flex: "1 1 0", [`min-${size}`]: "0px" });
		return bench.set(flex ? { "align-self": "stretch", [size]: "auto" } : { [size]: "100%" });
	};
	return (
		<div className={styles.line}>
			<span>{axis === "Width" ? "W is" : "H is"}</span>
			<fieldset aria-label={`${axis} mode`} className={styles.seg}>
				{(["Fixed", "Hug", "Fill"] as const).map((one) => (
					<button
						aria-label={`${axis}: ${one}`}
						aria-pressed={mode === one}
						key={one}
						onClick={() => apply(one)}
						type="button"
					>
						{one}
					</button>
				))}
			</fieldset>
		</div>
	);
}

const PLACES = ["start", "center", "end"] as const;

/** The browser's several words for one side, as the pad's three. */
const placeOf = (value: string) =>
	/^(normal|stretch|start|flex-start|left)$/.test(value)
		? "start"
		: /^(end|flex-end|right)$/.test(value)
			? "end"
			: value;

function AlignPad({ bench }: { readonly bench: Bench }) {
	const column = /flex/.test(bench.value("display")) && bench.value("flex-direction").startsWith("column");
	const justify = bench.value("justify-content");
	const main = placeOf(justify);
	const cross = placeOf(bench.value("align-items"));
	const spread = justify === "space-between";
	return (
		<div className={styles.row}>
			<fieldset aria-label="Alignment" className={controls.pad}>
				{(["top", "middle", "bottom"] as const).map((row, y) =>
					(["left", "center", "right"] as const).map((col, x) => {
						const along = PLACES[column ? y : x] ?? "start";
						const over = PLACES[column ? x : y] ?? "start";
						return (
							<button
								aria-label={`Align ${row} ${col}`}
								aria-pressed={main === along && cross === over}
								key={`${row} ${col}`}
								onClick={() => bench.set({ "justify-content": along, "align-items": over })}
								type="button"
							>
								•
							</button>
						);
					}),
				)}
			</fieldset>
			<button
				aria-pressed={spread}
				className={controls.toggle}
				onClick={() => bench.set({ "justify-content": spread ? "start" : "space-between" })}
				type="button"
			>
				Auto gap
			</button>
		</div>
	);
}

const LARGEST = 2 * 1024 * 1024;

/** A button that asks for a picture and fills the element with it. */
function Picture({ bench, label }: { readonly bench: Bench; readonly label: string }) {
	const input = useRef<HTMLInputElement>(null);
	const [large, setLarge] = useState(false);
	const read = (file: File) => {
		setLarge(file.size > LARGEST);
		if (file.size > LARGEST) return;
		const reader = new FileReader();
		reader.onload = () => {
			// One call, so that one undo takes the whole fill back.
			bench.set({
				"background-image": `url("${String(reader.result)}")`,
				"background-size": "cover",
				"background-position": "center",
				"background-repeat": "no-repeat",
			});
		};
		reader.readAsDataURL(file);
	};
	return (
		<>
			<button onClick={() => input.current?.click()} type="button">
				{label}
			</button>
			<input
				accept="image/*"
				aria-label={`${label}: file`}
				hidden
				onChange={(event) => {
					const file = event.target.files?.[0];
					// Cleared so that the same file can be picked again.
					event.target.value = "";
					if (file !== undefined) read(file);
				}}
				ref={input}
				type="file"
			/>
			{large && <small role="alert">That image is over 2 MB.</small>}
		</>
	);
}

function ImageControls({ bench, image }: { readonly bench: Bench; readonly image: string }) {
	const size = bench.value("background-size");
	const repeat = bench.value("background-repeat");
	const fits = [
		["Fill", "cover", "no-repeat"],
		["Fit", "contain", "no-repeat"],
		["Tile", "auto", "repeat"],
	] as const;
	return (
		<>
			<div className={styles.row}>
				<span aria-label="Image preview" className={controls.thumb} role="img" style={{ backgroundImage: image }} />
				<Picture bench={bench} label="Replace" />
				<button
					aria-label="Remove the image"
					onClick={() => bench.set({ "background-image": "none" })}
					type="button"
				>
					✕
				</button>
			</div>
			<div className={styles.row}>
				<fieldset aria-label="Image fit" className={styles.seg}>
					{fits.map(([text, fit, tile]) => (
						<button
							aria-pressed={size === fit && repeat === tile}
							key={text}
							onClick={() => bench.set({ "background-size": fit, "background-repeat": tile })}
							type="button"
						>
							{text}
						</button>
					))}
				</fieldset>
			</div>
			<Num bench={bench} label="Pos X" property="background-position-x" />
			<Num bench={bench} label="Pos Y" property="background-position-y" />
		</>
	);
}

function Sides({ bench, kind }: { readonly bench: Bench; readonly kind: "padding" | "margin" | "border-radius" }) {
	const [each, setEach] = useState(false);
	const radius = kind === "border-radius";
	const scale = radius ? "radius" : "padding";
	const name = { padding: "Pad", margin: "Margin", "border-radius": "Radius" }[kind];
	const all = radius
		? CORNERS.map(
				(corner) => [corner.replace(/(\w)\w*-(\w)\w*/, "$1$2").toUpperCase(), `border-${corner}-radius`] as const,
			)
		: SIDES.map((side) => [side, `${kind}-${side}`] as const);
	return (
		<>
			{radius ? (
				<>
					<Num bench={bench} label={name} property={kind} scale={scale} />
					<RadiusChips bench={bench} />
				</>
			) : (
				<>
					<Num bench={bench} label={`${name} X`} property={`${kind}-inline`} scale={scale} />
					<Num bench={bench} label={`${name} Y`} property={`${kind}-block`} scale={scale} />
				</>
			)}
			<button aria-expanded={each} className={styles.each} onClick={() => setEach(!each)} type="button">
				{radius ? "Corners" : "Sides"}
			</button>
			{each &&
				all.map(([label, property]) => (
					<Num bench={bench} key={property} label={label} property={property} scale={scale} />
				))}
		</>
	);
}

function Fill({ bench }: { readonly bench: Bench }) {
	const image = bench.own("background-image") ?? bench.value("background-image");
	const gradient = parseGradient(image);
	const picture = image.startsWith("url(");
	// A data URL is thousands of characters nobody can read or edit.
	const inline = /^url\(["']?data:/.test(image);
	const color = bench.value("background-color");
	const write = (next: Gradient | undefined) =>
		bench.set({ "background-image": next === undefined ? "none" : formatGradient(next) });
	const change = (index: number, stop: Partial<Gradient["stops"][number]>) =>
		gradient &&
		write({ ...gradient, stops: gradient.stops.map((one, at) => (at === index ? { ...one, ...stop } : one)) });
	return (
		<>
			<Paint
				family="background"
				label="Color"
				own={bench.own("background-color")}
				set={(value) => bench.set({ "background-color": value })}
				tokens={bench.tokens}
				value={color}
			/>
			{gradient === undefined ? (
				<div className={styles.row}>
					<button
						onClick={() =>
							write({
								kind: "linear",
								head: "180deg",
								stops: [
									{ color: "var(--semantic-color-background-fill-secondary)", at: "0%" },
									{ color: "transparent", at: "100%" },
								],
							})
						}
						type="button"
					>
						+ Gradient
					</button>
					{!picture && <Picture bench={bench} label="+ Image" />}
				</div>
			) : (
				<>
					<div className={styles.row}>
						<select
							aria-label="Gradient"
							onChange={(event) => {
								const kind = event.target.value as Gradient["kind"];
								write({
									...gradient,
									kind,
									head: { linear: "180deg", radial: "circle at 50% 50%", conic: "from 0deg" }[kind],
								});
							}}
							value={gradient.kind}
						>
							<option>linear</option>
							<option>radial</option>
							<option>conic</option>
						</select>
						<input
							aria-label="Direction"
							defaultValue={gradient.head}
							key={gradient.head}
							onBlur={(event) => write({ ...gradient, head: event.target.value.replace(/^(\d+)$/, "$1deg") })}
							onKeyDown={(event) => event.key === "Enter" && event.currentTarget.blur()}
						/>
						<button
							onClick={() =>
								write({ ...gradient, stops: [...gradient.stops, { color: "transparent", at: "100%" }] })
							}
							type="button"
						>
							+ Stop
						</button>
						<button aria-label="Remove the gradient" onClick={() => write(undefined)} type="button">
							✕
						</button>
					</div>
					{gradient.stops.map((stop, index) => (
						// biome-ignore lint/suspicious/noArrayIndexKey: a stop is its place.
						<div className={styles.stop} key={index}>
							<Paint
								label={`Stop ${index + 1}`}
								own={stop.color.startsWith("var(") ? stop.color : undefined}
								set={(value) => change(index, { color: value })}
								compact
								tokens={bench.tokens}
								value={bench.tokens.color.find((one) => stop.color === `var(${one.name})`)?.value ?? stop.color}
							/>
							<input
								aria-label={`Stop ${index + 1}: place`}
								defaultValue={stop.at}
								key={stop.at}
								onBlur={(event) => change(index, { at: event.target.value.replace(/^(\d+)$/, "$1%") })}
								onKeyDown={(event) => event.key === "Enter" && event.currentTarget.blur()}
							/>
							<button
								aria-label={`Remove stop ${index + 1}`}
								disabled={gradient.stops.length < 3}
								onClick={() => write({ ...gradient, stops: gradient.stops.filter((_, at) => at !== index) })}
								type="button"
							>
								✕
							</button>
						</div>
					))}
				</>
			)}
			{picture && <ImageControls bench={bench} image={image} />}
			{gradient === undefined && image !== "none" && !inline && (
				<Line bench={bench} label="Image" property="background-image" />
			)}
			{image !== "none" && !picture && (
				<>
					<Choice bench={bench} label="Size" options={["auto", "cover", "contain"]} property="background-size" />
					<Choice
						bench={bench}
						label="Repeat"
						options={["repeat", "no-repeat", "repeat-x", "repeat-y"]}
						property="background-repeat"
					/>
				</>
			)}
		</>
	);
}

function Stroke({ bench }: { readonly bench: Bench }) {
	const [side, setSide] = useState("border");
	const width = `${side}-width`;
	const color = `${side}-color`;
	return (
		<>
			<label className={styles.field}>
				<span>Side</span>
				<select aria-label="Side" onChange={(event) => setSide(event.target.value)} value={side}>
					<option value="border">all</option>
					{SIDES.map((one) => (
						<option key={one} value={`border-${one}`}>
							{one}
						</option>
					))}
				</select>
			</label>
			<Num bench={bench} label="Width" property={width} />
			<Choice
				bench={bench}
				label="Style"
				options={["none", "solid", "dashed", "dotted", "double"]}
				property={`${side}-style`}
			/>
			<Paint
				family="border"
				label="Color"
				own={bench.own(color)}
				set={(value) => bench.set({ [color]: value })}
				tokens={bench.tokens}
				value={bench.value(side === "border" ? "border-top-color" : color)}
			/>
		</>
	);
}

function Shadows({ bench }: { readonly bench: Bench }) {
	const shadows = parseShadows(bench.value("box-shadow"));
	const write = (next: readonly Shadow[]) => bench.set({ "box-shadow": formatShadows(next) });
	const change = (index: number, next: Partial<Shadow>) =>
		write(shadows.map((one, at) => (at === index ? { ...one, ...next } : one)));
	return (
		<>
			<div className={styles.row}>
				<b>Shadow</b>
				<select
					aria-label="Shadow style"
					onChange={(event) => event.target.value !== "" && bench.set({ "box-shadow": event.target.value })}
					value=""
				>
					<option value="">Style…</option>
					{bench.tokens.shadow.map((one) => (
						<option key={one.name} value={`var(${one.name})`}>
							{one.label}
						</option>
					))}
					<option value="none">none</option>
				</select>
				<button
					onClick={() =>
						write([
							...shadows,
							{ inset: false, x: "0px", y: "2px", blur: "8px", spread: "0px", color: "#00000026" },
						])
					}
					type="button"
				>
					+ Add
				</button>
			</div>
			{shadows.map((shadow, index) => (
				// biome-ignore lint/suspicious/noArrayIndexKey: a shadow is its place in the list.
				<div className={styles.shadow} key={index}>
					{(["x", "y", "blur", "spread"] as const).map((part) => (
						<label key={part}>
							<span>{part}</span>
							<input
								aria-label={`Shadow ${index + 1}: ${part}`}
								defaultValue={short(shadow[part])}
								key={shadow[part]}
								onBlur={(event) =>
									change(index, { [part]: event.target.value.replace(/^(-?[\d.]+)$/, "$1px") })
								}
								onKeyDown={(event) => {
									if (event.key === "Enter") event.currentTarget.blur();
									if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
									event.preventDefault();
									const by = (event.key === "ArrowUp" ? 1 : -1) * (event.shiftKey ? 10 : 1);
									change(index, { [part]: `${(Number.parseFloat(shadow[part]) || 0) + by}px` });
								}}
							/>
						</label>
					))}
					<Paint
						label="Color"
						own={undefined}
						set={(value) => change(index, { color: value })}
						tokens={bench.tokens}
						value={shadow.color}
					/>
					<div className={styles.row}>
						<label>
							<input
								checked={shadow.inset}
								onChange={(event) => change(index, { inset: event.target.checked })}
								type="checkbox"
							/>{" "}
							inside
						</label>
						<button onClick={() => write(shadows.filter((_, at) => at !== index))} type="button">
							Remove
						</button>
					</div>
				</div>
			))}
		</>
	);
}

const blurOf = (value: string) => /blur\(([^)]+)\)/.exec(value)?.[1] ?? "0px";

export function Design(props: {
	readonly bench: Bench;
	readonly parent: string;
	readonly pseudo: boolean;
	/** A property's CSS as the plugin has it, where the browser would answer pixels. */
	readonly written: (property: string) => string | undefined;
}) {
	const { bench, written } = props;
	const { value } = bench;
	const inside = /flex|grid/.exec(value("display"))?.[0];
	const placed = value("position") !== "static";
	const child = /flex|grid/.exec(props.parent)?.[0];
	const touched = (...names: readonly string[]) => names.some((name) => bench.own(name) !== undefined);
	return (
		<>
			{props.pseudo && (
				<div className={styles.grid}>
					<Line bench={bench} label="Content" property="content" />
				</div>
			)}
			<Section changed={touched("display", "gap", "align-items")} open title="Layout">
				<Choice
					bench={bench}
					label="Display"
					options={[
						"block",
						"flex",
						"grid",
						"inline",
						"inline-block",
						"inline-flex",
						"inline-grid",
						"contents",
						"none",
					]}
					property="display"
				/>
				{inside === "flex" && (
					<>
						<Choice
							bench={bench}
							label="Flow"
							options={["row", "column", "row-reverse", "column-reverse"]}
							property="flex-direction"
						/>
						<Choice
							bench={bench}
							label="Wrap"
							options={["nowrap", "wrap", "wrap-reverse"]}
							property="flex-wrap"
						/>
					</>
				)}
				{inside !== undefined && (
					<>
						<AlignPad bench={bench} />
						<Choice
							bench={bench}
							label="Align"
							options={["normal", "stretch", "start", "center", "end", "baseline"]}
							property="align-items"
						/>
						<Choice
							bench={bench}
							label="Justify"
							options={["normal", "start", "center", "end", "space-between", "space-around", "space-evenly"]}
							property="justify-content"
						/>
						<Num bench={bench} label="Gap X" property="column-gap" scale="gap" />
						<Num bench={bench} label="Gap Y" property="row-gap" scale="gap" />
					</>
				)}
				{inside === "grid" && (
					<>
						<Line
							bench={bench}
							label="Columns"
							property="grid-template-columns"
							shown={written("grid-template-columns")}
						/>
						<Line
							bench={bench}
							label="Rows"
							property="grid-template-rows"
							shown={written("grid-template-rows")}
						/>
						{value("grid-template-areas") !== "none" && (
							<Line bench={bench} label="Areas" property="grid-template-areas" />
						)}
					</>
				)}
				{child !== undefined && (
					<>
						<Choice
							bench={bench}
							label="Self"
							options={["auto", "stretch", "start", "center", "end", "baseline"]}
							property="align-self"
						/>
						{child === "flex" && <Num bare bench={bench} label="Grow" property="flex-grow" />}
						{child === "flex" && <Num bare bench={bench} label="Shrink" property="flex-shrink" />}
						{child === "grid" && <Line bench={bench} label="Column" property="grid-column" />}
					</>
				)}
				<Choice
					bench={bench}
					label="Overflow"
					options={["visible", "hidden", "clip", "auto", "scroll"]}
					property="overflow"
				/>
			</Section>
			<Section changed={touched("inline-size", "block-size")} open title="Size and space">
				<Sizing axis="Width" bench={bench} />
				<Sizing axis="Height" bench={bench} />
				<Num bench={bench} label="Width" property="inline-size" step={1} />
				<Num bench={bench} label="Height" property="block-size" step={1} />
				<Num bench={bench} label="Min W" property="min-inline-size" />
				<Num bench={bench} label="Max W" property="max-inline-size" />
				<Num bench={bench} label="Min H" property="min-block-size" />
				<Num bench={bench} label="Max H" property="max-block-size" />
				<Sides bench={bench} kind="padding" />
				<Sides bench={bench} kind="margin" />
				<Sides bench={bench} kind="border-radius" />
			</Section>
			<Section changed={touched("font-size", "font-weight", "color")} open title="Text">
				<label className={styles.line}>
					<span>Style</span>
					<select
						aria-label="Text style"
						onChange={(event) => {
							const preset = bench.tokens.presets.find((one) => one.label === event.target.value);
							if (preset !== undefined) bench.set(preset.set);
						}}
						value={
							bench.tokens.presets.find(
								(one) =>
									bench.own("font-size") !== undefined && one.set["font-size"] === bench.own("font-size"),
							)?.label ?? ""
						}
					>
						<option value="">Pick a text style…</option>
						{bench.tokens.presets.map((one) => (
							<option key={one.label}>{one.label}</option>
						))}
					</select>
				</label>
				<Num bench={bench} label="Size" property="font-size" scale="font" />
				<Choice
					bench={bench}
					label="Weight"
					options={["300", "400", "500", "600", "700", "800"]}
					property="font-weight"
				/>
				<Num bench={bench} label="Line" property="line-height" />
				<Num bench={bench} label="Track" property="letter-spacing" step={0.1} />
				<Choice bench={bench} label="Align" options={["start", "center", "end", "justify"]} property="text-align" />
				<Choice
					bench={bench}
					label="Case"
					options={["none", "uppercase", "lowercase", "capitalize"]}
					property="text-transform"
				/>
				<Choice
					bench={bench}
					label="Line type"
					options={["none", "underline", "line-through", "overline"]}
					property="text-decoration-line"
				/>
				<Choice
					bench={bench}
					label="Wrap"
					options={["normal", "nowrap", "pre", "pre-wrap"]}
					property="white-space"
				/>
				<Paint
					family="text"
					label="Color"
					own={bench.own("color")}
					set={(next) => bench.set({ color: next })}
					tokens={bench.tokens}
					value={value("color")}
				/>
				<Line bench={bench} label="Font" property="font-family" />
			</Section>
			<Section changed={touched("background-color", "background-image")} open title="Fill">
				<Fill bench={bench} />
			</Section>
			<Section changed={touched("border-width", "border-color", "border-style")} title="Stroke">
				<Stroke bench={bench} />
			</Section>
			<Section changed={touched("box-shadow", "opacity", "filter", "transform")} title="Effects">
				<Num bare bench={bench} label="Opacity" property="opacity" step={0.05} />
				<Num
					bench={bench}
					label="Blur"
					property="filter"
					shown={blurOf(value("filter"))}
					wrap={(next) => `blur(${next})`}
				/>
				<Num
					bench={bench}
					label="Glass"
					property="backdrop-filter"
					shown={blurOf(value("backdrop-filter"))}
					wrap={(next) => `blur(${next})`}
				/>
				<Num bench={bench} label="Rotate" property="rotate" shown={value("rotate").replace("none", "0deg")} />
				<Num
					bare
					bench={bench}
					label="Scale"
					property="scale"
					shown={value("scale").replace("none", "1")}
					step={0.05}
				/>
				<Shadows bench={bench} />
				<Line bench={bench} label="Transition" property="transition" />
			</Section>
			<Section changed={touched("position", "z-index")} title="Position">
				<Choice
					bench={bench}
					label="Position"
					options={["static", "relative", "absolute", "fixed", "sticky"]}
					property="position"
				/>
				{placed && (
					<>
						<Num bare bench={bench} label="Layer" property="z-index" />
						{SIDES.map((side) => (
							<Num bench={bench} key={side} label={side} property={side} />
						))}
					</>
				)}
			</Section>
		</>
	);
}
