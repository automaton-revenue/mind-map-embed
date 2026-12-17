import type { MapNode } from "./parse";

export type Measure = (text: string, bold: boolean) => number;

export interface Box {
	node: MapNode;
	/** Place in the tree, for example "0.2.1:Text". Stays the same when other branches change. */
	key: string;
	parent: Box | null;
	depth: number;
	branch: number;
	lines: string[];
	x: number;
	y: number;
	width: number;
	height: number;
	folded: boolean;
	children: Box[];
}

export const LINE = 20;
export const PAD_X = 10;
export const PAD_Y = 5;
export const GAP_X = 44;
export const GAP_Y = 8;

/** Breaks at spaces; a word that is too long, or text without spaces such as Chinese, is cut where it has to be. */
export function wrap(text: string, max: number, width: (t: string) => number): string[] {
	const out: string[] = [];
	let line = "";
	for (let word of text.split(" ")) {
		const next = line ? `${line} ${word}` : word;
		if (width(next) <= max) {
			line = next;
			continue;
		}
		if (line) out.push(line);
		line = "";
		while (width(word) > max) {
			const chars = Array.from(word);
			let n = chars.length;
			while (n > 1 && width(chars.slice(0, n).join("")) > max) n = Math.min(n - 1, Math.max(1, Math.ceil((n * max) / width(chars.slice(0, n).join("")))));
			if (n === chars.length) break;
			out.push(chars.slice(0, n).join(""));
			word = chars.slice(n).join("");
		}
		line = word;
	}
	if (line || out.length === 0) out.push(line);
	return out;
}

export interface Layout {
	boxes: Box[];
	root: Box;
	width: number;
	height: number;
}

export function layout(root: MapNode, isFolded: (key: string, node: MapNode, depth: number) => boolean, measure: Measure, maxWidth: number): Layout {
	const boxes: Box[] = [];
	const build = (node: MapNode, key: string, parent: Box | null, depth: number, branch: number): Box => {
		const bold = depth < 2;
		const label = node.task === undefined ? node.text : `${node.task === " " ? "☐" : "☑\uFE0E"} ${node.text}`;
		const lines = wrap(label, maxWidth, (t) => measure(t, bold));
		const box: Box = {
			node, key, parent, depth, branch, lines, x: 0, y: 0,
			width: Math.ceil(Math.max(...lines.map((l) => measure(l, bold)), 8)) + 2 * PAD_X,
			height: lines.length * LINE + 2 * PAD_Y,
			folded: node.children.length > 0 && isFolded(key, node, depth),
			children: [],
		};
		boxes.push(box);
		if (!box.folded) {
			const seen = new Map<string, number>();
			box.children = node.children.map((c, i) => {
				const n = seen.get(c.text) ?? 0;
				seen.set(c.text, n + 1);
				return build(c, `${key}\n${c.text}#${n}`, box, depth + 1, depth === 0 ? i : branch);
			});
		}
		return box;
	};
	const top = build(root, "root", null, 0, 0);

	const spans = new Map<Box, number>();
	const span = (b: Box): number => {
		let s = 0;
		for (const c of b.children) s += span(c) + GAP_Y;
		const v = Math.max(b.height, s - GAP_Y);
		spans.set(b, v);
		return v;
	};
	span(top);
	let width = 0;
	const place = (b: Box, x: number, y: number): void => {
		const total = spans.get(b) ?? b.height;
		b.x = x;
		width = Math.max(width, x + b.width + (b.folded ? 34 : 0));
		const inner = b.children.reduce((s, c) => s + (spans.get(c) ?? 0) + GAP_Y, -GAP_Y);
		let cy = y + Math.max(0, (total - inner) / 2);
		for (const c of b.children) {
			place(c, x + b.width + GAP_X, cy);
			cy += (spans.get(c) ?? 0) + GAP_Y;
		}
		const first = b.children[0];
		const last = b.children[b.children.length - 1];
		const middle = first && last ? (first.y + first.height / 2 + last.y + last.height / 2) / 2 : y + total / 2;
		b.y = Math.min(Math.max(middle - b.height / 2, y), y + total - b.height);
	};
	place(top, 0, 0);
	return { boxes, root: top, width, height: spans.get(top) ?? top.height };
}
