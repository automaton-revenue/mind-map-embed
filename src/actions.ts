import { Keymap, MarkdownView, Menu, Notice, type App, type TFile } from "obsidian";
import type { MapCanvas } from "./canvas";
import { toPng } from "./picture";

/** Shows a line of a note: in the tab that already has the note, else in the last used one. */
export async function openLine(app: App, file: TFile, line: number, event: MouseEvent | KeyboardEvent): Promise<void> {
	const modifier = Keymap.isModEvent(event);
	const open = app.workspace.getLeavesOfType("markdown").find((l) => l.view instanceof MarkdownView && l.view.file?.path === file.path);
	const leaf = !modifier && open ? open : app.workspace.getLeaf(modifier);
	await leaf.openFile(file, { active: true, eState: { line } });
}

async function save(app: App, canvas: MapCanvas, file: TFile, type: "svg" | "png"): Promise<void> {
	try {
		const picture = canvas.toPicture();
		const data = picture && (type === "png" ? await toPng(picture) : new TextEncoder().encode(picture.source).buffer);
		if (!data) {
			new Notice("The map could not be drawn as a picture.");
			return;
		}
		const path = await app.fileManager.getAvailablePathForAttachment(`${file.basename} map.${type}`, file.path);
		await app.vault.createBinary(path, data);
		new Notice(`Saved ${path}`);
	} catch (error) {
		new Notice(`The map could not be saved: ${error instanceof Error ? error.message : String(error)}`);
	}
}

export function exportMenu(app: App, canvas: MapCanvas, file: TFile | null, event: MouseEvent): void {
	if (!file) return;
	const menu = new Menu();
	menu.addItem((i) => i.setTitle("Save as SVG").setIcon("file-code").onClick(() => void save(app, canvas, file, "svg")));
	menu.addItem((i) => i.setTitle("Save as PNG").setIcon("image").onClick(() => void save(app, canvas, file, "png")));
	menu.showAtMouseEvent(event);
}
