import { MarkdownRenderChild, type App, type TFile } from "obsidian";
import { exportMenu, openLine } from "./actions";
import { MapCanvas } from "./canvas";
import { parseNote } from "./parse";
import type { MapSettings } from "./settings";

export interface EmbedSpec {
	link: string;
	heading: string;
	levels?: number;
	height?: number;
	lists?: boolean;
}

export const BLOCK = "mind-map-embed";

/** Reads the text of a block. Returns a sentence for the reader when something is wrong. */
export function readSpec(source: string): EmbedSpec | string {
	const spec: EmbedSpec = { link: "", heading: "" };
	for (const raw of source.split("\n")) {
		const line = raw.trim();
		if (!line) continue;
		const option = /^(levels|height|lists)\s*:\s*(.*)$/i.exec(line);
		if (option) {
			const name = option[1]?.toLowerCase();
			const value = (option[2] ?? "").toLowerCase();
			if (name === "lists") {
				if (!/^(yes|no|true|false)$/.test(value)) return `"${line}": lists can be yes or no.`;
				spec.lists = value === "yes" || value === "true";
				continue;
			}
			const n = Number(value);
			const [low, high] = name === "levels" ? [1, 20] : [100, 3000];
			if (!Number.isInteger(n) || n < low || n > high) return `"${line}": ${name ?? ""} can be a whole number from ${low} to ${high}.`;
			if (name === "levels") spec.levels = n;
			else spec.height = n;
			continue;
		}
		if (spec.link || spec.heading) return `"${line}" is not understood. After the note you can write levels, height or lists.`;
		const inner = (/^!?\[\[(.+?)\]\]$/.exec(line)?.[1] ?? line).split("|")[0] ?? "";
		const hash = inner.indexOf("#");
		spec.link = (hash < 0 ? inner : inner.slice(0, hash)).trim();
		spec.heading = hash < 0 ? "" : inner.slice(hash + 1).trim();
		if (spec.heading.startsWith("^")) return "A map can show a whole note or the section under a heading, not a single block.";
	}
	return spec;
}

/** The map inside a note. It follows the note it shows until the block leaves the page. */
export class MapEmbed extends MarkdownRenderChild {
	private canvas: MapCanvas | null = null;
	private file: TFile | null = null;
	private request = 0;
	private shown = "";

	constructor(containerEl: HTMLElement, private readonly app: App, private readonly source: string, private readonly sourcePath: string, private readonly settings: MapSettings) {
		super(containerEl);
	}

	onload(): void {
		const spec = readSpec(this.source);
		const canvas = new MapCanvas(this.containerEl, {
			embedded: true,
			maxLabelWidth: this.settings.labelWidth,
			maxHeight: (typeof spec === "string" ? undefined : spec.height) ?? this.settings.height,
			onOpen: (line, event) => {
				if (this.file) void openLine(this.app, this.file, line, event);
			},
			onExport: (event) => exportMenu(this.app, canvas, this.file, event),
		});
		this.canvas = canvas;
		if (typeof spec === "string") {
			canvas.showMessage(spec);
			return;
		}
		void this.refresh(spec);
		this.registerEvent(this.app.workspace.on("css-change", () => canvas.redraw()));
		this.registerEvent(this.app.metadataCache.on("changed", (file, data) => {
			if (file.path === this.shown) this.show(spec, file, data);
			else if (!this.shown) void this.refresh(spec);
		}));
		const again = (): void => {
			if ((this.resolve(spec)?.path ?? "") !== this.shown) void this.refresh(spec);
		};
		this.registerEvent(this.app.vault.on("rename", again));
		this.registerEvent(this.app.vault.on("delete", again));
	}

	onunload(): void {
		this.canvas?.destroy();
		this.canvas = null;
	}

	private resolve(spec: EmbedSpec): TFile | null {
		if (!spec.link) return this.app.vault.getFileByPath(this.sourcePath);
		return this.app.metadataCache.getFirstLinkpathDest(spec.link, this.sourcePath);
	}

	private async refresh(spec: EmbedSpec): Promise<void> {
		const request = ++this.request;
		const file = this.resolve(spec);
		if (!file || file.extension !== "md") {
			this.file = null;
			this.shown = "";
			this.canvas?.showMessage(file ? `"${file.name}" is not a Markdown note.` : `There is no note called "${spec.link}".`);
			return;
		}
		const data = await this.app.vault.cachedRead(file);
		if (request === this.request) this.show(spec, file, data);
	}

	private show(spec: EmbedSpec, file: TFile, data: string): void {
		this.request++;
		const tree = parseNote(data, file.basename, { lists: spec.lists ?? this.settings.lists, heading: spec.heading });
		const isNewNote = this.shown !== file.path;
		this.file = file;
		this.shown = file.path;
		if (!tree) this.canvas?.showMessage(`"${file.basename}" has no heading "${spec.heading}".`);
		else if (tree.children.length === 0) this.canvas?.showMessage(`"${tree.text}" has nothing to draw yet. Headings and list items become the map.`);
		else this.canvas?.setTree(tree, spec.levels ?? this.settings.levels, isNewNote);
	}
}
