import { PluginSettingTab, Setting, type App, type SettingDefinitionItem } from "obsidian";
import type MindMapEmbedPlugin from "./main";

export interface MapSettings {
	levels: number;
	lists: boolean;
	height: number;
	labelWidth: number;
}

export const DEFAULTS: MapSettings = { levels: 3, lists: true, height: 420, labelWidth: 260 };

type Row = { name: string; desc: string } & ({ key: "lists" } | { key: "levels" | "height" | "labelWidth"; min: number; max: number; step: number });

const ROWS: Row[] = [
	{ key: "levels", name: "Open levels", desc: "How many levels below the title are shown when a map opens.", min: 1, max: 8, step: 1 },
	{ key: "lists", name: "Show list items", desc: "Turn off to draw headings only." },
	{ key: "height", name: "Greatest height in a note", desc: "In pixels. Small maps take less.", min: 200, max: 1200, step: 20 },
	{ key: "labelWidth", name: "Width of long texts", desc: "In pixels. Longer texts go on in the next line.", min: 120, max: 600, step: 20 },
];

export class MapSettingTab extends PluginSettingTab {
	constructor(app: App, private readonly plugin: MindMapEmbedPlugin) {
		super(app, plugin);
	}

	/** Obsidian 1.13 and later draws the settings from this list and finds them in its search. */
	getSettingDefinitions(): SettingDefinitionItem[] {
		return ROWS.map((row) => ({
			name: row.name,
			desc: row.desc,
			control: row.key === "lists"
				? { type: "toggle", key: row.key, defaultValue: DEFAULTS.lists }
				: { type: "slider", key: row.key, min: row.min, max: row.max, step: row.step, defaultValue: DEFAULTS[row.key] },
		}));
	}

	/** Older versions call this instead. */
	display(): void {
		const { containerEl, plugin } = this;
		containerEl.empty();
		for (const row of ROWS) {
			const setting = new Setting(containerEl).setName(row.name).setDesc(row.desc);
			if (row.key === "lists") {
				setting.addToggle((t) => t.setValue(plugin.settings.lists).onChange(async (v) => {
					plugin.settings.lists = v;
					await plugin.saveData(plugin.settings);
				}));
			} else {
				const key = row.key;
				// These versions draw a slider without its number, so the text says it.
				const tell = (v: number): void => void setting.setDesc(`${row.desc} Now: ${v}.`);
				tell(plugin.settings[key]);
				setting.addSlider((s) => s.setLimits(row.min, row.max, row.step).setValue(plugin.settings[key]).onChange(async (v) => {
					tell(v);
					plugin.settings[key] = v;
					await plugin.saveData(plugin.settings);
				}));
			}
		}
	}
}
