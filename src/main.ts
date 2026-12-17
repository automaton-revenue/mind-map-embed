import { FuzzySuggestModal, Plugin, TFile, type App, type Editor } from "obsidian";
import { BLOCK, MapEmbed } from "./embed";
import { DEFAULTS, MapSettingTab, type MapSettings } from "./settings";
import { MapView, VIEW_TYPE } from "./view";

class NotePicker extends FuzzySuggestModal<TFile> {
	constructor(app: App, private readonly choose: (file: TFile) => void) {
		super(app);
		this.setPlaceholder("Which note should the map show?");
	}

	getItems(): TFile[] {
		return this.app.vault.getMarkdownFiles().sort((a, b) => b.stat.mtime - a.stat.mtime);
	}

	getItemText(file: TFile): string {
		return file.path.replace(/\.md$/, "");
	}

	onChooseItem(file: TFile): void {
		this.choose(file);
	}
}

export default class MindMapEmbedPlugin extends Plugin {
	settings: MapSettings = { ...DEFAULTS };

	async onload(): Promise<void> {
		this.settings = { ...DEFAULTS, ...((await this.loadData()) as Partial<MapSettings> | null) };
		this.registerView(VIEW_TYPE, (leaf) => new MapView(leaf, this));
		this.registerMarkdownCodeBlockProcessor(BLOCK, (source, el, ctx) => {
			ctx.addChild(new MapEmbed(el, this.app, source, ctx.sourcePath, this.settings));
		});
		this.addRibbonIcon("network", "Open this note as a map", () => void this.openMap(this.app.workspace.getActiveFile()));
		this.addCommand({
			id: "open",
			name: "Open this note as a map",
			checkCallback: (checking) => {
				const file = this.app.workspace.getActiveFile();
				if (file?.extension !== "md") return false;
				if (!checking) void this.openMap(file);
				return true;
			},
		});
		this.addCommand({
			id: "insert",
			name: "Insert the map of a note",
			editorCallback: (editor, info) => {
				new NotePicker(this.app, (file) => this.insert(editor, file, info.file?.path ?? "")).open();
			},
		});
		this.registerEvent(this.app.workspace.on("file-menu", (menu, file) => {
			if (!(file instanceof TFile) || file.extension !== "md") return;
			menu.addItem((i) => i.setTitle("Open as mind map").setIcon("network").onClick(() => void this.openMap(file)));
		}));
		this.addSettingTab(new MapSettingTab(this.app, this));
	}

	private insert(editor: Editor, file: TFile, sourcePath: string): void {
		const link = this.app.metadataCache.fileToLinktext(file, sourcePath, true);
		const from = editor.getCursor("from");
		const before = editor.getLine(from.line).slice(0, from.ch).trim() ? "\n" : "";
		editor.replaceSelection(`${before}\`\`\`${BLOCK}\n[[${link}]]\n\`\`\`\n`);
	}

	private async openMap(file: TFile | null): Promise<void> {
		const { workspace } = this.app;
		const leaf = workspace.getLeavesOfType(VIEW_TYPE)[0] ?? workspace.getLeaf("split", "vertical");
		await leaf.setViewState({ type: VIEW_TYPE, active: true, state: { file: file?.path ?? "" } });
		await workspace.revealLeaf(leaf);
	}
}
