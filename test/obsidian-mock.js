// A small stand-in for the parts of Obsidian that the plugin uses, written from obsidian.d.ts. It is NOT Obsidian: a green test here does not prove that the plugin works there.
export class Events {
	constructor() { this.h = []; }
	on(name, fn) { const r = { name, fn, owner: this }; this.h.push(r); return r; }
	trigger(name, ...a) { for (const r of [...this.h]) if (r.name === name) r.fn(...a); }
}
export class Component {
	constructor() { this._refs = []; this._kids = []; }
	registerEvent(r) { this._refs.push(r); }
	addChild(c) { this._kids.push(c); c.onload?.(); return c; }
	unload() { for (const r of this._refs) r.owner.h = r.owner.h.filter((x) => x !== r); this._kids.forEach((k) => k.unload()); this.onunload?.(); }
}
export class MarkdownRenderChild extends Component { constructor(el) { super(); this.containerEl = el; } }
export class TFile { constructor(path) { this.rename(path); this.stat = { mtime: 0 }; } rename(path) { this.path = path; this.name = path.split("/").pop(); this.extension = this.name.split(".").pop(); this.basename = this.name.replace(/\.[^.]+$/, ""); } }
export class ItemView extends Component {
	constructor(leaf) { super(); this.leaf = leaf; this.app = leaf.app; this.contentEl = leaf.el; this.containerEl = leaf.el; }
	async setState() {} getState() { return {}; }
}
export class MarkdownView { constructor(file) { this.file = file; } }
export class Plugin extends Component {
	constructor(app) { super(); this.app = app; this.commands = {}; this.blocks = {}; this.views = {}; this.ribbon = []; }
	async loadData() { return this.data ?? null; } async saveData(d) { this.data = JSON.parse(JSON.stringify(d)); }
	registerView(t, f) { this.views[t] = f; } registerMarkdownCodeBlockProcessor(l, f) { this.blocks[l] = f; }
	addRibbonIcon(i, t, f) { this.ribbon.push(f); } addCommand(c) { this.commands[c.id] = c; } addSettingTab(t) { this.tab = t; }
}
export class PluginSettingTab { constructor(app) { this.app = app; } }
export class Setting {
	constructor() { (globalThis.settingRows ??= []).push(this); }
	setName(t) { this.name = t; return this; } setDesc(t) { this.desc = t; return this; }
	addToggle(f) { return this.addSlider(f); }
	addSlider(f) { const c = { setLimits: (...l) => { this.limits = l; return c; }, setValue: (v) => { this.value = v; return c; }, onChange: (g) => { this.change = g; return c; } }; f(c); return this; }
}
export class FuzzySuggestModal { constructor(app) { this.app = app; } setPlaceholder() {} open() { globalThis.lastModal = this; } }
export class Notice { constructor(t) { (globalThis.notices ??= []).push(t); } }
export class Menu {
	constructor() { this.items = []; }
	addItem(f) { const i = { setTitle(t) { i.title = t; return i; }, setIcon() { return i; }, onClick(c) { i.click = c; return i; } }; f(i); this.items.push(i); return this; }
	showAtMouseEvent() { globalThis.lastMenu = this; }
}
export const Keymap = { isModEvent: (e) => (e.ctrlKey ? "tab" : false) };
export const setIcon = (el, name) => { el.textContent = { "zoom-out": "-", "zoom-in": "+", maximize: "[ ]", "chevrons-down-up": "><", download: "save", pin: "pin" }[name] ?? name; };
export const debounce = (f, ms, reset) => { let t; return (...a) => { if (t && !reset) return; clearTimeout(t); t = setTimeout(() => { t = 0; f(...a); }, ms); }; };
