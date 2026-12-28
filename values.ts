/** Pure parsing and formatting of CSS values, kept DOM-free so the inspector's editors are testable. */

export type Shadow = {
	readonly inset: boolean;
	readonly x: string;
	readonly y: string;
	readonly blur: string;
	readonly spread: string;
	readonly color: string;
};

export type Stop = { readonly color: string; readonly at: string };

export type Gradient = {
	readonly kind: "linear" | "radial" | "conic";
	readonly head: string;
	readonly stops: readonly Stop[];
};

/** A naive split would cut through the commas and spaces inside colour functions and calc(). */
export function splitTop(text: string, separator: "," | " "): string[] {
	const parts: string[] = [];
	let depth = 0;
	let quote = "";
	let current = "";
	for (const char of text) {
		// Quoted url() contents may hold unbalanced parentheses.
		if (quote) {
			if (char === quote) quote = "";
		} else if (char === '"' || char === "'") quote = char;
		else if (char === "(") depth++;
		else if (char === ")") depth--;
		const splits = separator === " " ? /\s/.test(char) : char === ",";
		if (splits && depth === 0 && !quote) {
			parts.push(current);
			current = "";
		} else current += char;
	}
	parts.push(current);
	return parts.map((part) => part.trim()).filter((part) => part !== "");
}

/** var() is left out on purpose: in a shadow or stop it is far more often a colour than a length. */
function isLength(token: string): boolean {
	return /^([+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?([a-z]+|%)?|(calc|min|max|clamp)\(.*\))$/i.test(token);
}

/** Computed values put the colour first and authored ones last, so position cannot identify it. */
export function parseShadows(value: string): readonly Shadow[] {
	if (value.trim() === "none") return [];
	return splitTop(value, ",").map((layer) => {
		let inset = false;
		const lengths: string[] = [];
		const colors: string[] = [];
		for (const token of splitTop(layer, " ")) {
			if (token.toLowerCase() === "inset") inset = true;
			// A var() after the first length can still be a colour, so it is never counted as one.
			else if (isLength(token)) lengths.push(token);
			else colors.push(token);
		}
		const [x = "0px", y = "0px", blur = "0px", spread = "0px"] = lengths;
		return { inset, x, y, blur, spread, color: colors.join(" ") || "currentcolor" };
	});
}

/** Writes every length so that editing one field never shifts the meaning of another. */
export function formatShadows(shadows: readonly Shadow[]): string {
	if (shadows.length === 0) return "none";
	return shadows.map((s) => `${s.inset ? "inset " : ""}${s.x} ${s.y} ${s.blur} ${s.spread} ${s.color}`).join(", ");
}

/** The first argument is optional in CSS, so it has to be told apart from a colour stop. */
function isHead(part: string): boolean {
	return (
		/^(to|at|from|in|circle|ellipse|closest-side|closest-corner|farthest-side|farthest-corner)(\s|$)/i.test(part) ||
		// Sized radial heads such as "40% 60% at 50% 0%" start with a length; no colour stop contains "at".
		splitTop(part, " ").includes("at") ||
		splitTop(part, " ").every(isLength)
	);
}

/** Only one plain gradient layer is editable; anything else is refused so it is not silently rewritten. */
export function parseGradient(value: string): Gradient | undefined {
	const layers = splitTop(value, ",");
	const layer = layers.length === 1 ? layers[0] : undefined;
	const match = layer?.match(/^(linear|radial|conic)-gradient\((.*)\)$/is);
	const name = match?.[1]?.toLowerCase();
	if (name !== "linear" && name !== "radial" && name !== "conic") return undefined;
	const parts = splitTop(match?.[2] ?? "", ",");
	const first = parts[0];
	const head = first !== undefined && isHead(first) ? first : "";
	const stops = parts.slice(head ? 1 : 0).map((part) => {
		const tokens = splitTop(part, " ");
		let start = tokens.length;
		// Trailing lengths are positions (there may be two); a lone length is an interpolation hint.
		while (start > 0 && isLength(tokens[start - 1] ?? "")) start--;
		return { color: tokens.slice(0, start).join(" "), at: tokens.slice(start).join(" ") };
	});
	if (stops.length === 0) return undefined;
	return { kind: name, head, stops };
}

/** Skips empty fields so that hints and position-less stops do not leave stray spaces. */
export function formatGradient(gradient: Gradient): string {
	const stops = gradient.stops.map((s) => [s.color, s.at].filter(Boolean).join(" "));
	return `${gradient.kind}-gradient(${[gradient.head, ...stops].filter(Boolean).join(", ")})`;
}

type Quantity = { readonly value: number; readonly unit: string };

/** Hand-written descent keeps typed input away from eval; any failure means "not arithmetic". */
function evaluate(source: string): Quantity | undefined {
	const tokens = source.match(/(\d+\.?\d*|\.\d+)([a-z]+|%)?|\S/gi) ?? [];
	let index = 0;
	let unit = "";
	let failed = false;

	function factor(): number {
		const token = tokens[index++] ?? "";
		if (token === "-") return -factor();
		if (token === "+") return factor();
		if (token === "(") {
			const inner = sum();
			if (tokens[index++] !== ")") failed = true;
			return inner;
		}
		const match = token.match(/^(\d+\.?\d*|\.\d+)([a-z]+|%)?$/i);
		const found = match?.[2]?.toLowerCase() ?? "";
		// Mixed units need layout information that a pure function does not have.
		if (!match || (found && unit && found !== unit)) failed = true;
		unit ||= found;
		return Number(match?.[1]);
	}

	function product(): number {
		let total = factor();
		while (tokens[index] === "*" || tokens[index] === "/") {
			const operator = tokens[index++];
			const next = factor();
			total = operator === "*" ? total * next : total / next;
		}
		return total;
	}

	function sum(): number {
		let total = product();
		while (tokens[index] === "+" || tokens[index] === "-") {
			const operator = tokens[index++];
			const next = product();
			total = operator === "+" ? total + next : total - next;
		}
		return total;
	}

	const value = sum();
	if (failed || index !== tokens.length || !Number.isFinite(value)) return undefined;
	return { value, unit };
}

/** Lets a number field accept sums and relative edits while passing real CSS through untouched. */
export function calculate(typed: string, current: string): string {
	const text = typed.trim();
	const now = current.trim();
	// A lone dimension is already valid CSS; evaluating it would reformat what was typed.
	if (/^-?(\d+\.?\d*|\.\d+)([a-z]+|%)$/i.test(text)) return text;
	const relative = /^[+*/]/.test(text);
	// "+4" alone would parse as a signed number, so the current value must be prefixed first.
	const result = evaluate(relative ? `${now}${text}` : text);
	if (!result) return text;
	const unitless = /^-?(\d+\.?\d*|\.\d+)$/.test(now);
	const unit = result.unit || (unitless ? "" : "px");
	return `${Math.round(result.value * 1000) / 1000 || 0}${unit}`;
}

type Rgba = { readonly rgb: readonly [number, number, number]; readonly alpha: number };

/** Reads "50%" against the scale that 100% stands for in that channel; "none" counts as zero. */
function channel(token: string, scale: number): number {
	if (token === "none") return 0;
	const match = token.match(/^([+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)(%|deg|rad|turn|grad)?$/i);
	if (!match) return NaN;
	const number = Number(match[1]);
	switch (match[2]?.toLowerCase()) {
		case "%":
			return (number / 100) * scale;
		case "rad":
			return (number * 180) / Math.PI;
		case "turn":
			return number * 360;
		case "grad":
			return number * 0.9;
		default:
			return number;
	}
}

/** Picker and swatch work in gamma-encoded sRGB, so Oklab has to go through linear light. */
function fromOklab(l: number, a: number, b: number): [number, number, number] {
	const long = (l + 0.3963377774 * a + 0.2158037573 * b) ** 3;
	const medium = (l - 0.1055613458 * a - 0.0638541728 * b) ** 3;
	const short = (l - 0.0894841775 * a - 1.291485548 * b) ** 3;
	const encode = (v: number): number => (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055);
	return [
		encode(4.0767416621 * long - 3.3077115913 * medium + 0.2309699292 * short),
		encode(-1.2684380046 * long + 2.6097574011 * medium - 0.3413193965 * short),
		encode(-0.0041960863 * long - 0.7034186147 * medium + 1.707614701 * short),
	];
}

const clamp = (value: number): number => Math.min(1, Math.max(0, value));

/** One reader for every format keeps toHex and alphaOf from disagreeing about what is valid. */
function readColor(color: string): Rgba | undefined {
	const text = color.trim().toLowerCase();
	const hex = text.match(/^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/)?.[1];
	if (hex) {
		const full = hex.length < 5 ? [...hex].map((c) => c + c).join("") : hex;
		const at = (i: number): number => parseInt(full.slice(i, i + 2), 16) / 255;
		return { rgb: [at(0), at(2), at(4)], alpha: full.length === 8 ? at(6) : 1 };
	}
	const match = text.match(/^(rgba?|oklch|oklab|color)\(([^()]*)\)$/);
	const name = match?.[1];
	const tokens = (match?.[2] ?? "").split(/[\s,/]+/).filter(Boolean);
	if (name === "color" && tokens.shift() !== "srgb") return undefined;
	if (!name || tokens.length < 3 || tokens.length > 4) return undefined;
	const [first = "", second = "", third = "", fourth] = tokens;
	const alpha = fourth === undefined ? 1 : channel(fourth, 1);
	let rgb: [number, number, number];
	if (name === "oklch") {
		const chroma = channel(second, 0.4);
		const hue = (channel(third, 360) * Math.PI) / 180;
		rgb = fromOklab(channel(first, 1), chroma * Math.cos(hue), chroma * Math.sin(hue));
	} else if (name === "oklab") {
		rgb = fromOklab(channel(first, 1), channel(second, 0.4), channel(third, 0.4));
	} else {
		const max = name === "color" ? 1 : 255;
		rgb = [channel(first, max) / max, channel(second, max) / max, channel(third, max) / max];
	}
	if ([...rgb, alpha].some(Number.isNaN)) return undefined;
	return { rgb: [clamp(rgb[0]), clamp(rgb[1]), clamp(rgb[2])], alpha: clamp(alpha) };
}

const byte = (value: number): string =>
	Math.round(value * 255)
		.toString(16)
		.padStart(2, "0");

/** Native colour inputs accept only #rrggbb. */
export function toHex(color: string): string | undefined {
	const read = readColor(color);
	return read && `#${read.rgb.map(byte).join("")}`;
}

/** Alpha is read separately because the native picker would otherwise discard it. */
export function alphaOf(color: string): number {
	return readColor(color)?.alpha ?? 1;
}

/** Opaque colours stay in the short form people expect to see in their CSS. */
export function withAlpha(hex: string, alpha: number): string {
	const base = toHex(hex) ?? hex;
	const suffix = byte(clamp(alpha));
	return suffix === "ff" ? base : `${base}${suffix}`;
}
