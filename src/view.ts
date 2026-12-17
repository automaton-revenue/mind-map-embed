import { debounce, ItemView, type TFile, type ViewStateResult, type WorkspaceLeaf } from "obsidian";
import { exportMenu, openLine } from "./actions";
import { MapCanvas } from "./canvas";
import type MindMapEmbedPlugin from "./main";
import { parseNote } from "./parse";

export const VIEW_TYPE = "mind-map-embed-view";

/** A tab with the map of the note you work on. */
export class MapView extends ItemView {
	private canvas: MapCanvas | null = null;
	private file: TFile | null = null;
	private shown = "";
	private pinned = false;
	private pin: HTMLElement | null = null;
	private request = 0;

	constructor(leaf: WorkspaceLeaf, private readonly plugin: MindMapEmbedPlugin) {
		super(leaf);
		this.icon = "network";
	}

	getViewType(): string {
		return VIEW_TYPE;
	}

	getDisplayText(): string {
		return this.file ? `Map of ${this.file.basename}` : "Mind map";
	}

	getState(): Record<string, unknown> {
		return { file: this.file?.path ?? "", pinned: this.pinned };
	}

	async setState(state: unknown, result: ViewStateResult): Promise<void> {
		const s = (state ?? {}) as { file?: unknown; pinned?: unknown };
		if (typeof s.pinned === "boolean") this.setPinned(s.pinned);
		if (typeof s.file === "string" && s.file) await this.showFile(this.app.vault.getFileByPath(s.file));
		await super.setState(state, result);
	}

	async onOpen(): Promise<void> {
		this.contentEl.empty();
		const canvas = new MapCanvas(this.contentEl.createDiv(), {
			embedded: false,
			maxLabelWidth: this.plugin.settings.labelWidth,
			maxHeight: 0,
			onOpen: (line, event) => {
				if (this.file) void openLine(this.app, this.file, line, event);
			},
			onExport: (event) => exportMenu(this.app, canvas, this.file, event),
		});
		this.canvas = canvas;
		this.pin = canvas.addButton("pin", "Stay with this note", () => {
			this.setPinned(!this.pinned);
			this.app.workspace.requestSaveLayout();
			if (!this.pinned) void this.showFile(this.app.workspace.getActiveFile());
		});
		this.setPinned(this.pinned);
		canvas.showMessage("Open a note to see its map.");
		this.registerEvent(this.app.workspace.on("file-open", (file) => {
			if (!this.pinned && file && file.path !== this.shown) void this.showFile(file);
		}));
		this.registerEvent(this.app.workspace.on("css-change", () => canvas.redraw()));
		const typed = debounce((file: TFile, text: string) => {
			if (file.path === this.shown) this.show(file, text);
		}, 300, true);
		this.registerEvent(this.app.workspace.on("editor-change", (editor, info) => {
			if (info.file && info.file.path === this.shown) typed(info.file, editor.getValue());
		}));
		this.registerEvent(this.app.metadataCache.on("changed", (file, data) => {
			if (file.path === this.shown) this.show(file, data);
		}));
		this.registerEvent(this.app.vault.on("rename", (file) => {
			if (file === this.file) void this.showFile(this.file);
		}));
		this.registerEvent(this.app.vault.on("delete", (file) => {
			if (file !== this.file) return;
			this.file = null;
			this.shown = "";
			canvas.showMessage("This note was deleted.");
		}));
		await this.showFile(this.app.workspace.getActiveFile());
	}

	async onClose(): Promise<void> {
		this.canvas?.destroy();
		this.canvas = null;
	}

	private setPinned(pinned: boolean): void {
		this.pinned = pinned;
		this.pin?.toggleClass("is-active", pinned);
		this.pin?.setAttribute("aria-pressed", String(pinned));
	}

	/** The app asks for the title only when the tab opens. This call is not in its documentation, so it may be missing. */
	private updateTitle(): void {
		(this.leaf as WorkspaceLeaf & { updateHeader?: () => void }).updateHeader?.();
		this.containerEl.querySelector(".view-header-title")?.setText(this.getDisplayText());
	}

	private async showFile(file: TFile | null): Promise<void> {
		if (file?.extension !== "md") return;
		const request = ++this.request;
		const data = await this.app.vault.cachedRead(file);
		if (request === this.request) this.show(file, data);
	}

	private show(file: TFile, data: string): void {
		if (!this.canvas) return;
		this.request++;
		const isNewNote = this.shown !== file.path;
		this.file = file;
		this.shown = file.path;
		if (isNewNote) this.updateTitle();
		const tree = parseNote(data, file.basename, { lists: this.plugin.settings.lists });
		if (!tree || tree.children.length === 0) this.canvas.showMessage(`"${file.basename}" has nothing to draw yet. Headings and list items become the map.`);
		else this.canvas.setTree(tree, this.plugin.settings.levels, isNewNote);
	}
}
