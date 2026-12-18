/** Turns the text of a Markdown note into a tree of headings and list items. No Obsidian code in here, so it can be tested alone. */
export interface MapNode {
	text: string;
	/** Line in the note, counted from 0. -1 for a root that stands for the whole note. */
	line: number;
	kind: "root" | "heading" | "item" | "text";
	/** Character inside [ ] of a task, or undefined when the item is no task. */
	task?: string;
	children: MapNode[];
}

export interface ParseOptions {
	lists: boolean;
	/** Show only the section under this heading. */
	heading?: string;
}

const MAX_LABEL = 300;

const ENTITIES: Record<string, string> = {
	amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", ensp: " ", emsp: " ", thinsp: " ", ndash: "–", mdash: "—", hellip: "…", bull: "•", middot: "·",
	lsquo: "‘", rsquo: "’", ldquo: "“", rdquo: "”", laquo: "«", raquo: "»", copy: "©", reg: "®", trade: "™", deg: "°", times: "×", euro: "€", sect: "§",
	larr: "←", uarr: "↑", rarr: "→", darr: "↓", lrm: "\u200e", rlm: "\u200f",
};

function entity(whole: string, name: string): string {
	if (!name.startsWith("#")) return ENTITIES[name] ?? whole;
	const code = /^#x/i.test(name) ? parseInt(name.slice(2), 16) : parseInt(name.slice(1), 10);
	// Control characters, half characters and the private area, where the mark of this function lives, stay as written.
	if (code < 32 || (code >= 0xd800 && code < 0xf900) || code > 0x10ffff) return whole;
	return String.fromCodePoint(code);
}

const linkKey = (s: string): string => s.replace(/\s+/g, " ").trim().toLowerCase();

/** Markdown of one line to the text a reader would see. `refs` holds the names of the links defined elsewhere in the note. */
export function plainText(source: string, refs?: ReadonlySet<string>): string {
	const kept: string[] = [];
	const keep = (s: string): string => `\uE000${kept.push(s) - 1}\uE000`;
	let s = source.replace(/\uE000/g, "");
	s = s.replace(/(`+)(.+?)\1(?!`)/g, (_m, _t, code: string) => keep(code.trim()));
	s = s.replace(/\\([!-/:-@[-`{-~])/g, (_m, c: string) => keep(c));
	s = s.replace(/\$([^\s$](?:[^$]*[^\s$])?)\$(?!\d)/g, (_m, math: string) => keep(math));
	s = s.replace(/%%.*?%%/g, "").replace(/<!--.*?-->/g, "");
	s = s.replace(/!?\[\[([^\]|]+)(?:\|([^\]]*))?\]\]/g, (m, target: string, alias: string | undefined) => {
		const isImage = m.startsWith("!");
		if (alias && !(isImage && /^\d+(x\d+)?$/.test(alias))) return keep(alias);
		return keep(target.replace(/^#+/, "").replace(/#\^?/g, " > "));
	});
	s = s.replace(/!\[([^\]]*)\]\((?:[^()]|\([^()]*\))*\)/g, (_m, alt: string) => alt || "image");
	s = s.replace(/\[\^[^\]]+\]/g, "");
	s = s.replace(/\[((?:[^[\]]|\[[^[\]]*\])*)\]\((?:[^()]|\([^()]*\))*\)/g, "$1");
	if (refs?.size) {
		const raw = (t: string): string => t.replace(/\uE000(\d+)\uE000/g, (_m, i: string) => kept[Number(i)] ?? "");
		s = s.replace(/\[([^[\]]+)\](?:\[([^[\]]*)\])?/g, (m, text: string, name: string | undefined) => (refs.has(linkKey(raw(name || text)).replace(/`/g, "")) ? text : m));
	}
	s = s.replace(/<((?:https?|mailto):[^>\s]+)>/g, (_m, url: string) => keep(url));
	s = s.replace(/<\/?[a-zA-Z][^<>]*>/g, "");
	s = s.replace(/https?:\/\/\S+/g, (url) => keep(url));
	s = s.replace(/&(#\d{1,7}|#[xX][\da-fA-F]{1,6}|[a-z]{2,6});/g, (m, name: string) => keep(entity(m, name)));
	for (let pass = 0; pass < 2; pass++) {
		s = s.replace(/\*\*(\S|\S.*?\S)\*\*/g, "$1").replace(/~~(\S|\S.*?\S)~~/g, "$1").replace(/==(\S|\S.*?\S)==/g, "$1");
		s = s.replace(/(^|[^\p{L}\p{N}_])__(\S|\S.*?\S)__(?![\p{L}\p{N}_])/gu, "$1$2");
		s = s.replace(/\*([^*\s](?:[^*]*[^*\s])?)\*/g, "$1");
		s = s.replace(/(^|[^\p{L}\p{N}_])_([^_\s](?:[^_]*[^_\s])?)_(?![\p{L}\p{N}_])/gu, "$1$2");
	}
	s = s.replace(/\s\^[A-Za-z0-9-]+\s*$/, "");
	for (let pass = 0; pass < 3 && s.includes("\uE000"); pass++) s = s.replace(/\uE000(\d+)\uE000/g, (_m, i: string) => kept[Number(i)] ?? "");
	s = s.replace(/\s+/g, " ").trim();
	const chars = Array.from(s);
	return chars.length > MAX_LABEL ? chars.slice(0, MAX_LABEL).join("") + "…" : s;
}

function columns(space: string): number {
	let n = 0;
	for (const c of space) n += c === "\t" ? 4 - (n % 4) : 1;
	return n;
}

/** The way Obsidian compares the heading in a link with the heading in a note: marks and spaces do not count. */
function headingKey(s: string): string {
	return s.replace(/[^\p{L}\p{N}]+/gu, " ").trim().toLowerCase();
}

const DEFINITION = /^ {0,3}\[([^[\]]+)\]:\s*\S/;

/** Was this line broken only because it was full, as editors with a fixed width do it, or inside a code mark? A short line above a longer text is a title with details: those stay out of the map. */
function isWrapped(label: { text: string; joined: boolean }, line: string, next: string): boolean {
	if (/(?: {2}|\\|<br ?\/?>)$/.test(line)) return false;
	if (label.joined) return true;
	if ((label.text.match(/`+/g) ?? []).length % 2 === 1 && next.includes("`")) return true;
	return line.length <= 120 && line.length + (next.split(/\s/)[0] ?? "").length >= 70;
}

export function parseNote(source: string, title: string, options: ParseOptions): MapNode | null {
	const lines = (source.charCodeAt(0) === 0xfeff ? source.slice(1) : source).split(/\r\n|\r|\n/);
	const root: MapNode = { text: title, line: -1, kind: "root", children: [] };
	const headings: { level: number; node: MapNode }[] = [];
	let items: { indent: number; node: MapNode }[] = [];
	const paragraphs: MapNode[] = [];
	const refs = new Set<string>();
	for (const l of lines) {
		const name = DEFINITION.exec(l)?.[1];
		if (name && !name.startsWith("^")) refs.add(linkKey(name).replace(/`/g, ""));
	}
	const headingSource = new Map<MapNode, string>();
	/** The item whose text may go on in the next line. */
	let label: { node: MapNode; text: string; line: number; joined: boolean } | null = null;
	let fence: { mark: string; size: number } | null = null;
	let inMath = false;
	let inComment = false;
	let inHtmlComment = false;
	let paragraph: { text: string; line: number } | null = null;
	let i = 0;
	if (lines[0]?.trimEnd() === "---") {
		const end = lines.findIndex((l, n) => n > 0 && /^(---|\.\.\.)\s*$/.test(l));
		if (end > 0) i = end + 1;
	}
	const section = (): MapNode => headings[headings.length - 1]?.node ?? root;
	const endParagraph = (): void => {
		if (paragraph) {
			const text = plainText(paragraph.text, refs);
			if (text) paragraphs.push({ text, line: paragraph.line, kind: "text", children: [] });
		}
		paragraph = null;
	};
	const addHeading = (level: number, text: string, line: number): void => {
		while (headings.length && (headings[headings.length - 1]?.level ?? 0) >= level) headings.pop();
		const node: MapNode = { text: plainText(text, refs) || "(empty heading)", line, kind: "heading", children: [] };
		headingSource.set(node, headingKey(text));
		section().children.push(node);
		headings.push({ level, node });
		items = [];
	};
	for (; i < lines.length; i++) {
		const line = lines[i] ?? "";
		if (fence) {
			const close = /^\s*(`{3,}|~{3,})\s*$/.exec(line)?.[1];
			if (close && close[0] === fence.mark && close.length >= fence.size) fence = null;
			continue;
		}
		if (inMath) {
			if (line.includes("$$")) inMath = false;
			continue;
		}
		if (inComment) {
			if (line.includes("%%")) inComment = false;
			continue;
		}
		if (inHtmlComment) {
			if (line.includes("-->")) inHtmlComment = false;
			continue;
		}
		if (!line.trim()) {
			endParagraph();
			continue;
		}
		const open = /^\s*(`{3,}|~{3,})([^`]*)$/.exec(line);
		if (open?.[1]) {
			endParagraph();
			fence = { mark: open[1].charAt(0), size: open[1].length };
			continue;
		}
		const noCode = line.replace(/`[^`]*`/g, "");
		if (/^\s*\$\$/.test(noCode) && (noCode.split("$$").length - 1) % 2 === 1) {
			endParagraph();
			inMath = true;
			continue;
		}
		if (/^\s*%%/.test(noCode) && (noCode.split("%%").length - 1) % 2 === 1) {
			endParagraph();
			inComment = true;
			continue;
		}
		if (/^\s*<!--/.test(line)) {
			endParagraph();
			inHtmlComment = !line.includes("-->");
			continue;
		}
		if (/^\s{0,3}>/.test(line)) {
			endParagraph();
			items = [];
			continue;
		}
		const heading = /^ {0,3}(#{1,6})(?:[ \t]+(.*?))?(?:[ \t]+#+)?[ \t]*$/.exec(line);
		if (heading?.[1]) {
			endParagraph();
			addHeading(heading[1].length, heading[2] ?? "", i);
			continue;
		}
		const underline = /^ {0,3}(=+|-{2,})[ \t]*$/.exec(line);
		const above = paragraph;
		if (underline?.[1] && above) {
			paragraph = null;
			addHeading(underline[1].startsWith("=") ? 1 : 2, above.text, above.line);
			continue;
		}
		if (/^ {0,3}([-*_])[ \t]*(?:\1[ \t]*){2,}$/.test(line)) {
			endParagraph();
			items = [];
			continue;
		}
		const item = /^(\s*)(?:[-*+]|(\d{1,9})[.)])(?:[ \t]+(.*))?$/.exec(line);
		const indent = columns(/^\s*/.exec(line)?.[0] ?? "");
		// Inside a paragraph only "1." starts a list: another number there is the end of a sentence.
		const inText = paragraph !== null && (!item?.[3] || (item[2] !== undefined && Number(item[2]) !== 1));
		if (item && !inText && (items.length > 0 || indent < 4)) {
			endParagraph();
			let text = item[3] ?? "";
			const code = /^(`{3,}|~{3,})([^`]*)$/.exec(text);
			if (code?.[1]) {
				fence = { mark: code[1].charAt(0), size: code[1].length };
				text = `${code[2]?.trim() || "code"} block`;
			}
			const task = /^\[(.)\][ \t]+(.*)$/.exec(text);
			while (items.length && (items[items.length - 1]?.indent ?? 0) >= indent) items.pop();
			const parent = items[items.length - 1]?.node ?? section();
			const node: MapNode = { text: plainText(task?.[2] ?? text, refs) || "•", line: i, kind: "item", children: [] };
			if (task?.[1]) node.task = task[1];
			if (options.lists) parent.children.push(node);
			items.push({ indent, node });
			label = code ? null : { node, text: task?.[2] ?? text, line: i, joined: false };
			continue;
		}
		if (label && label.line === i - 1 && label.text.length < 2 * MAX_LABEL && !/^\s*(?:\||!\[)/.test(line) && isWrapped(label, lines[i - 1] ?? "", line.trim())) {
			label = { node: label.node, text: `${label.text.trimEnd()} ${line.trim()}`, line: i, joined: true };
			label.node.text = plainText(label.text, refs) || "•";
			continue;
		}
		if (indent >= 2 && items.length > 0) continue;
		if (items.length > 0 && lines[i - 1]?.trim()) continue;
		items = [];
		if (paragraph) (paragraph as { text: string }).text += " " + line.trim();
		else if (!DEFINITION.test(line)) paragraph = { text: line.trim(), line: i };
	}
	endParagraph();

	if (options.heading) {
		const wanted = headingKey(options.heading.split("#").pop() ?? "");
		const find = (n: MapNode): MapNode | null => {
			if (n.kind === "heading" && (headingKey(n.text) === wanted || headingSource.get(n) === wanted)) return n;
			for (const c of n.children) {
				const hit = find(c);
				if (hit) return hit;
			}
			return null;
		};
		return find(root);
	}
	if (root.children.length === 0) root.children = paragraphs;
	const only = root.children[0];
	if (root.children.length === 1 && only?.kind === "heading" && only.children.length > 0) return only;
	return root;
}

export function countNodes(node: MapNode): number {
	let n = 1;
	for (const c of node.children) n += countNodes(c);
	return n;
}
