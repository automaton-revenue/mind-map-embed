// Runs the whole plugin in a real browser (Chromium) against the stand-in obsidian-mock.js, and draws pictures to look at. usage: node test/ui.mjs
import { build } from "esbuild";
import { chromium } from "playwright-core";
import { mkdirSync, writeFileSync, readFileSync, globSync } from "node:fs";
import { join } from "node:path";
import assert from "node:assert/strict";

mkdirSync("test/out", { recursive: true });
const mockPath = join(process.cwd(), "test/obsidian-mock.js");
const mock = { name: "mock", setup(b) { b.onResolve({ filter: /^obsidian$/ }, () => ({ path: mockPath })); } };
writeFileSync("test/out/ui-entry.ts", 'export { default as MapPlugin } from "../../src/main"; export * as O from "obsidian";');
await build({ entryPoints: ["test/out/ui-entry.ts"], bundle: true, format: "iife", globalName: "P", outfile: "test/out/ui-bundle.js", plugins: [mock], logLevel: "error" });

const light = "--background-primary:#fff;--background-secondary:#f6f6f6;--background-modifier-border:#e0e0e0;--background-modifier-border-focus:#999;--text-normal:#222;--text-muted:#5c5c5c;--interactive-accent:#8a5cf5;--color-red:#e93147;--color-orange:#ec7500;--color-green:#08b94e;--color-cyan:#00bfbc;--color-blue:#086ddd;--color-purple:#7852ee;";
const dark = "--background-primary:#1e1e1e;--background-secondary:#262626;--background-modifier-border:#363636;--background-modifier-border-focus:#777;--text-normal:#dadada;--text-muted:#b3b3b3;--interactive-accent:#8a5cf5;--color-red:#fb464c;--color-orange:#e9973f;--color-green:#44cf6e;--color-cyan:#53dfdd;--color-blue:#027aff;--color-purple:#a882ff;";
const html = `<!doctype html><meta charset="utf-8"><style>${readFileSync("styles.css", "utf8")}
body{margin:0;font:16px "Segoe UI",sans-serif;--font-text:"Segoe UI",sans-serif;--radius-m:8px;--radius-s:4px;--size-4-4:16px;background:var(--background-primary);color:var(--text-normal)}
body.l{${light}} body.d{${dark}} .clickable-icon{border:0;background:none;color:var(--text-muted);font:12px sans-serif;height:24px}
#note{width:700px;margin:20px auto} #tab{height:600px}</style><body class="l"><div id="note"></div></body>`;

const exe = process.env.CHROMIUM ?? globSync("../../../programs/playwright/chromium_headless_shell-*/*/chrome-headless-shell.exe")[0];
const browser = await chromium.launch({ executablePath: exe, headless: true });
let n = 0, bad = 0;
async function scene(name, size, f) {
	const { touch, ...viewport } = size;
	const page = await browser.newPage({ viewport, hasTouch: !!touch, isMobile: !!touch });
	const errors = [];
	page.on("pageerror", (e) => errors.push(String(e)));
	page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
	page.on("request", (r) => { if (!/^(data|blob|about):/.test(r.url())) errors.push("network: " + r.url()); });
	await page.setContent(html);
	await page.evaluate(() => {
		const E = Element.prototype;
		Object.assign(E, {
			createEl(tag, o = {}) { const e = document.createElement(tag); if (o.cls) e.className = o.cls; if (o.text) e.textContent = o.text; for (const k in o.attr ?? {}) e.setAttribute(k, o.attr[k]); this.appendChild(e); return e; },
			createDiv(o) { return this.createEl("div", o); }, createSpan(o) { return this.createEl("span", o); }, addClass(c) { this.classList.add(c); }, toggleClass(c, v) { this.classList.toggle(c, v); },
			setText(t) { this.textContent = t; }, empty() { this.replaceChildren(); }, hide() { this.style.display = "none"; }, show() { this.style.display = ""; },
			setCssProps(p) { for (const k in p) this.style.setProperty(k, p[k]); },
		});
		window.activeDocument = document;
	});
	await page.addScriptTag({ path: "test/out/ui-bundle.js" });
	await page.evaluate(async () => {
		const { O, MapPlugin } = P;
		const files = new Map(), text = new Map();
		const vault = Object.assign(new O.Events(), {
			getFileByPath: (p) => files.get(p) ?? null, cachedRead: async (f) => text.get(f.path), getMarkdownFiles: () => [...files.values()],
			createBinary: async (p, d) => { W.saved.push({ path: p, bytes: Array.from(new Uint8Array(d)) }); },
		});
		const metadataCache = Object.assign(new O.Events(), {
			getFirstLinkpathDest: (l) => [...files.values()].find((f) => f.path === l + ".md" || f.basename === l || f.name === l) ?? null, fileToLinktext: (f) => f.basename,
		});
		const workspace = Object.assign(new O.Events(), {
			active: null, leaves: {}, getActiveFile: () => workspace.active, getLeavesOfType: (t) => workspace.leaves[t] ?? [], requestSaveLayout() {},
			getLeaf: (m) => ({ app, openFile: async (f, s) => W.opened.push([m, f.path, s.eState.line]), el: null,
				async setViewState(s) { this.el = document.body.createDiv(); this.el.id = "tab"; this.view = W.plugin.views[s.type](this); await this.view.onOpen(); await this.view.setState(s.state, {}); workspace.leaves[s.type] = [this]; } }),
			async revealLeaf() {},
		});
		const app = { vault, metadataCache, workspace, fileManager: { getAvailablePathForAttachment: async (n) => "att/" + n } };
		window.W = { app, files, text, opened: [], saved: [], blocks: [],
			put(p, t) { const isNew = !files.has(p); if (isNew) files.set(p, new O.TFile(p)); text.set(p, t); metadataCache.trigger("changed", files.get(p), t, {}); },
			rename(a, b) { const f = files.get(a), t = text.get(a); files.delete(a); text.delete(a); f.rename(b); files.set(b, f); text.set(b, t); vault.trigger("rename", f, a); },
			del(p) { const f = files.get(p); files.delete(p); vault.trigger("delete", f); },
			block(src, from = "Home.md") { const el = document.createElement("div"); const kids = []; W.plugin.blocks["mind-map-embed"](src, el, { sourcePath: from, addChild: (c) => { kids.push(c); c.onload(); } }); document.querySelector("#note").appendChild(el); W.blocks.push(kids[0]); },
		};
		W.plugin = new MapPlugin(app); await W.plugin.onload();
	});
	const h = {
		page, ev: (f, a) => page.evaluate(f, a), wait: () => page.waitForTimeout(80),
		labels: () => page.evaluate(() => [...document.querySelectorAll(".mind-map-embed-node")].map((g) => g.getAttribute("data-label"))),
		msg: () => page.evaluate(() => { const m = document.querySelector(".mind-map-embed-message"); return m.style.display === "none" ? "" : m.textContent; }),
		moved: () => page.evaluate(() => document.querySelector(".mind-map-embed-frame svg > g").getAttribute("transform")),
		node: (t) => page.locator(`.mind-map-embed-node[data-label="${t}"] > text`).first(),
		knob: (t) => page.locator(`.mind-map-embed-node[data-label="${t}"] .mind-map-embed-knob`),
	};
	n++;
	try { await f(h); await h.wait(); assert.deepEqual(errors, []); } catch (e) { bad++; console.log("FAIL", name, "\n ", String(e.message).slice(0, 600)); }
	await page.close();
}
const NOTE = "# Garden plan\n## Spring\n- Soil\n  - compost\n  - test the **pH**\n- Seeds: [[Seed list|see list]]\n## Summer\n- [ ] water twice a day, and more often when it is hot, because pots dry out much faster than beds do\n- [x] buy a hose\n### Pests\n- slugs\n- aphids\n## Autumn\n- leaves\n";
const put = (h, p, t) => h.ev(([p, t]) => W.put(p, t), [p, t]);
const block = (h, s, f) => h.ev(([s, f]) => W.block(s, f), [s, f]);
const S = { width: 1000, height: 800 };

await scene("block draws, follows changes, keeps folds", S, async (h) => {
	await put(h, "Garden.md", NOTE); await block(h, "[[Garden]]\nlevels: 2"); await h.wait();
	let l = await h.labels(); assert.ok(l.includes("Garden plan") && l.includes("Pests") && !l.includes("compost"), l.join());
	await h.page.screenshot({ path: "test/out/embed-light.png" });
	await h.knob("Soil").click(); await h.wait(); assert.ok((await h.labels()).includes("compost"));
	await put(h, "Garden.md", NOTE.replace("## Autumn", "## Autumn and winter")); await h.wait();
	l = await h.labels(); assert.ok(l.includes("Autumn and winter") && !l.includes("Autumn") && l.includes("compost"), l.join());
	await put(h, "Other.md", "# x"); await h.wait(); assert.ok((await h.labels()).includes("compost"));
});
await scene("click opens the line, control click a new tab, drag opens nothing", S, async (h) => {
	await put(h, "Garden.md", NOTE); await block(h, "[[Garden]]"); await h.wait();
	await h.node("Summer").click(); await h.node("Summer").click({ modifiers: ["Control"] });
	assert.deepEqual(await h.ev(() => W.opened), [[false, "Garden.md", 6], ["tab", "Garden.md", 6]]);
	const b = await h.node("Summer").boundingBox(), t0 = await h.moved();
	await h.page.mouse.move(b.x + 5, b.y + 5); await h.page.mouse.down(); await h.page.mouse.move(b.x + 45, b.y + 25, { steps: 4 }); await h.page.mouse.up();
	assert.equal((await h.ev(() => W.opened)).length, 2); const b2 = await h.node("Summer").boundingBox();
	assert.ok(Math.abs(b2.x - b.x - 40) < 1 && Math.abs(b2.y - b.y - 20) < 1, `${t0} ${await h.moved()}`);
	await h.node("Summer").click(); assert.equal((await h.ev(() => W.opened)).length, 3);
});
await scene("wheel scrolls the note, control wheel zooms at the pointer", S, async (h) => {
	await put(h, "Garden.md", NOTE); await block(h, "[[Garden]]"); await h.ev(() => document.body.createDiv().style.setProperty("height", "3000px")); await h.wait();
	const t0 = await h.moved(), b = await h.node("Summer").boundingBox(); const x = b.x + 4, y = b.y + 8;
	await h.page.mouse.move(x, y); await h.page.mouse.wheel(0, 50); await h.page.waitForTimeout(200);
	assert.equal(await h.moved(), t0); assert.ok(await h.ev(() => scrollY) > 0); await h.ev(() => scrollTo(0, 0));
	await h.page.keyboard.down("Control"); await h.page.mouse.wheel(0, -60); await h.page.keyboard.up("Control"); await h.wait();
	assert.notEqual(await h.moved(), t0); const c = await h.node("Summer").boundingBox();
	assert.ok(c.width > b.width * 1.1 && Math.abs(c.x + 4 * c.width / b.width - x) < 1.5, JSON.stringify([b, c]));
});
await scene("folding keeps the box in place", S, async (h) => {
	await put(h, "Garden.md", NOTE); await block(h, "[[Garden]]"); await h.wait();
	const a = await h.node("Spring").boundingBox(); await h.knob("Spring").click(); await h.wait(); const b = await h.node("Spring").boundingBox();
	assert.ok(Math.abs(a.x - b.x) < 1 && Math.abs(a.y - b.y) < 1); assert.equal(await h.knob("Spring").textContent(), "4"); assert.equal((await h.ev(() => W.opened)).length, 0);
});
await scene("rename, delete, come back, bad blocks", S, async (h) => {
	await block(h, "[[Garden]]"); await h.wait(); assert.match(await h.msg(), /no note called "Garden"/);
	await put(h, "Garden.md", NOTE); await h.wait(); assert.equal(await h.msg(), "");
	await h.ev(() => W.rename("Garden.md", "Yard.md")); await h.wait(); assert.match(await h.msg(), /no note/);
	await h.ev(() => W.rename("Yard.md", "Garden.md")); await h.wait(); assert.equal(await h.msg(), "");
	await h.ev(() => W.del("Garden.md")); await h.wait(); assert.match(await h.msg(), /no note/);
	for (const [s, r] of [["[[Garden]]\nlevels: 99", /1 to 20/], ["[[G#^x]]", /single block/], ["[[E]]", /nothing to draw/], ["[[E#Q]]", /no heading "Q"/], ["[[p.canvas]]", /not a Markdown note/]]) {
		await h.ev(() => document.querySelector("#note").empty()); await put(h, "E.md", "\n"); await put(h, "p.canvas", "{}"); await block(h, s); await h.wait(); assert.match(await h.msg(), r);
	}
});
await scene("section, own note, options", S, async (h) => {
	await put(h, "Garden.md", NOTE); await block(h, "[[Garden#Summer]]\nlists: no"); await h.wait(); assert.deepEqual(await h.labels(), ["Summer", "Pests"]);
	await h.ev(() => document.querySelector("#note").empty()); await put(h, "Home.md", "## A\n- b\n```mind-map-embed\n\n```\n## C"); await block(h, "\nlevels: 1"); await h.wait(); assert.deepEqual(await h.labels(), ["Home", "A", "C"]);
});
await scene("text of a note is never taken as HTML", S, async (h) => {
	await put(h, "X.md", "# a\n- `<img src=x onerror=alert(1)>`\n- \\<script>alert(1)\\</script>\n- & < > \" '\n"); await block(h, "[[X]]"); await h.wait();
	assert.equal(await h.page.locator("#note img, #note script").count(), 0); assert.ok((await h.labels()).includes("<img src=x onerror=alert(1)>"));
});
await scene("keys", S, async (h) => {
	await put(h, "Garden.md", NOTE); await block(h, "[[Garden]]"); await h.wait(); await h.page.locator("#note svg").first().focus();
	const sel = () => h.ev(() => document.querySelector(".is-selected")?.getAttribute("data-label"));
	for (const [k, want] of [["ArrowDown", "Garden plan"], ["ArrowRight", "Summer"], ["ArrowDown", "Autumn"], ["ArrowDown", "Autumn"], ["ArrowUp", "Summer"]]) { await h.page.keyboard.press(k); assert.equal(await sel(), want); }
	await h.page.keyboard.press("Space"); assert.ok(!(await h.labels()).includes("Pests")); await h.page.keyboard.press("ArrowRight"); assert.ok((await h.labels()).includes("Pests"));
	await h.page.keyboard.press("Enter"); assert.deepEqual(await h.ev(() => W.opened), [[false, "Garden.md", 6]]);
});
for (const theme of ["l", "d"]) await scene("export " + theme, S, async (h) => {
	await h.ev((t) => (document.body.className = t), theme); await put(h, "Garden.md", NOTE + "- <&> \"q\" 日本\n"); await block(h, "[[Garden]]"); await h.wait();
	await h.node("Spring").click();
	await h.page.locator('[aria-label="Save as picture"]').click(); await h.ev(async () => { for (const i of lastMenu.items) i.click(); });
	await h.page.waitForFunction(() => W.saved.length === 2);
	const s = await h.ev(() => W.saved); const svg = Buffer.from(s.find((x) => x.path.endsWith(".svg")).bytes), png = Buffer.from(s.find((x) => x.path.endsWith(".png")).bytes);
	assert.deepEqual(s.map((x) => x.path).sort(), ["att/Garden map.png", "att/Garden map.svg"]);
	writeFileSync(`test/out/export-${theme}.svg`, svg); writeFileSync(`test/out/export-${theme}.png`, png);
	const t = svg.toString(); assert.ok(!/var\(|class=|foreignObject/.test(t)); assert.ok(!t.includes("138, 92, 245"), "selection colour left in the file");
	assert.equal(await h.ev((t) => new DOMParser().parseFromString(t, "image/svg+xml").querySelector("parsererror"), t), null);
	const w = Number(/width="(\d+)"/.exec(t)[1]); assert.equal(png.readUInt32BE(16), 2 * w); assert.equal(png.toString("latin1", 1, 4), "PNG");
	assert.ok((await h.ev(() => [...document.querySelectorAll(".is-selected")].length)) === 1);
});
await scene("tab: follows the note, typing, pin, deletion", S, async (h) => {
	await put(h, "Garden.md", NOTE); await put(h, "Two.md", "# Two\n- second");
	await h.ev(async () => { W.app.workspace.active = W.files.get("Garden.md"); W.plugin.commands.open.checkCallback(false); }); await h.wait();
	assert.ok((await h.labels()).includes("Spring")); await h.ev(() => (document.body.className = "d")); await h.page.screenshot({ path: "test/out/tab-dark.png" });
	const open = (p) => h.ev((p) => { const f = W.files.get(p); W.app.workspace.active = f; W.app.workspace.trigger("file-open", f); }, p);
	await open("Two.md"); await h.wait(); assert.ok((await h.labels()).includes("second"));
	await h.ev(() => W.app.workspace.trigger("editor-change", { getValue: () => "# Two\n- typed" }, { file: W.files.get("Two.md") })); await h.page.waitForTimeout(400); assert.ok((await h.labels()).includes("typed"));
	await h.page.locator('[aria-label="Stay with this note"]').click(); await open("Garden.md"); await h.wait(); assert.ok((await h.labels()).includes("typed"));
	await h.page.locator('[aria-label="Stay with this note"]').click(); await h.wait(); assert.ok((await h.labels()).includes("Spring"));
	await h.ev(() => W.del("Garden.md")); await h.wait(); assert.match(await h.msg(), /deleted/);
});
await scene("insert command writes a block", S, async (h) => {
	await put(h, "Garden.md", NOTE); const got = await h.ev(() => { let out; const ed = { getCursor: () => ({ line: 0, ch: 3 }), getLine: () => "abc", replaceSelection: (t) => (out = t) }; W.plugin.commands.insert.editorCallback(ed, { file: W.files.get("Garden.md") }); lastModal.onChooseItem(lastModal.getItems()[0]); return out; });
	assert.equal(got, "\n```mind-map-embed\n[[Garden]]\n```\n");
});
await scene("closing a note leaves nothing behind", S, async (h) => {
	const count = () => h.ev(() => [W.app.vault, W.app.metadataCache].map((x) => x.h.length).join());
	await put(h, "Garden.md", NOTE); const before = await count(); await block(h, "[[Garden]]"); await h.wait(); assert.notEqual(await count(), before);
	await h.ev(() => W.blocks[0].unload()); assert.equal(await count(), before);
});
await scene("narrow, and a note of 6,000 items", { width: 380, height: 700 }, async (h) => {
	await h.ev(() => document.querySelector("#note").style.setProperty("width", "auto")); await put(h, "Garden.md", NOTE); await block(h, "[[Garden]]"); await h.wait(); await h.page.screenshot({ path: "test/out/narrow.png" });
	await h.ev(() => document.querySelector("#note").empty());
	await put(h, "Big.md", Array.from({ length: 60 }, (_, i) => `## Part ${i}\n` + Array.from({ length: 10 }, (_, j) => `- item ${i}.${j}\n` + Array.from({ length: 9 }, (_, k) => `\t- detail ${i}.${j}.${k}`).join("\n")).join("\n")).join("\n"));
	const ms = await h.ev(async () => { const t = performance.now(); W.block("[[Big]]"); await new Promise((r) => setTimeout(r, 0)); await new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0))); return performance.now() - t; });
	assert.equal((await h.labels()).length, 61);
	const all = await h.ev(async () => { const t = performance.now(); document.querySelector('[aria-label="Fold or unfold all"]').click(); document.body.offsetHeight; return performance.now() - t; });
	assert.equal((await h.labels()).length, 6061); console.log(`6,061 boxes: opens in ${ms.toFixed(0)} ms, unfolded whole in ${all.toFixed(0)} ms`); assert.ok(ms < 1000 && all < 4000);
});
await scene("a finger beside the circle folds, every fold area is at least 24 px", { width: 380, height: 700, touch: true }, async (h) => {
	await h.ev(() => document.querySelector("#note").style.setProperty("width", "auto")); await put(h, "Garden.md", NOTE); await block(h, "[[Garden]]"); await h.wait();
	const areas = await h.ev(() => [...document.querySelectorAll(".mind-map-embed-touch")].map((r) => { const b = r.getBoundingClientRect(); return [b.width, b.height]; }));
	assert.ok(areas.length >= 4 && areas.every(([w, t]) => w >= 24 && t >= 24), JSON.stringify(areas));
	await h.page.locator('[aria-label="Show the whole map"]').tap(); const b = await h.node("Garden plan").boundingBox(); assert.ok(b);
	const c = await h.knob("Spring").locator("circle").boundingBox();
	await h.page.touchscreen.tap(c.x + c.width / 2 + 11, c.y + c.height / 2 + 10); await h.wait();
	assert.ok(!(await h.labels()).includes("Soil"), "the tap did not fold"); assert.equal((await h.ev(() => W.opened)).length, 0);
	await h.page.screenshot({ path: "test/out/touch.png" });
});
await scene("two fingers zoom, one finger sideways moves, one finger down scrolls the note", { width: 380, height: 700, touch: true }, async (h) => {
	await h.ev(() => { document.querySelector("#note").style.setProperty("width", "auto"); document.body.createDiv().style.setProperty("height", "3000px"); });
	await put(h, "Garden.md", NOTE); await block(h, "[[Garden]]"); await h.wait();
	const cdp = await h.page.context().newCDPSession(h.page), send = (type, pts) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: pts.map(([x, y], id) => ({ x, y, id })) });
	const swipe = async (from, to) => { await send("touchStart", from); for (let i = 1; i <= 10; i++) { await send("touchMove", from.map(([x, y], k) => [x + (to[k][0] - x) * i / 10, y + (to[k][1] - y) * i / 10])); await h.page.waitForTimeout(16); } await send("touchEnd", []); await h.page.waitForTimeout(200); };
	const state = async () => { const m = /translate\((\S+) (\S+)\) scale\((\S+)\)/.exec(await h.moved()); return { x: +m[1], y: +m[2], s: +m[3], scroll: await h.ev(() => scrollY) }; };
	const f = await h.page.locator(".mind-map-embed-frame").boundingBox(), y = f.y + f.height - 45;
	const a = await state(); await swipe([[60, y]], [[160, y]]); const b = await state();
	assert.ok(b.x - a.x > 80 && b.s === a.s && b.scroll === 0, "sideways " + JSON.stringify([a, b]));
	for (const [p, q] of [[[[150, y], [210, y]], [[90, y], [270, y]]], [[[180, y - 20], [180, y + 10]], [[180, y - 50], [180, y + 40]]]]) {
		await h.page.locator('[aria-label="Show the whole map"]').click();
		const c = await state(); await swipe(p, q); const d = await state();
		assert.ok(d.s > c.s * 1.5 && d.scroll === c.scroll, "pinch " + JSON.stringify([p, c, d]));
	}
	const e = await state(); await swipe([[60, y]], [[60, y - 80]]); const g = await state();
	assert.ok(g.scroll > 40 && g.s === e.s, "down " + JSON.stringify([e, g])); assert.equal((await h.ev(() => W.opened)).length, 0);
});
await scene("with a mouse the area beside the circle is narrow and not seen", S, async (h) => {
	await put(h, "Garden.md", NOTE); await block(h, "[[Garden]]"); await h.wait();
	const r = await h.ev(() => { const e = document.querySelector(".mind-map-embed-touch"), s = getComputedStyle(e); return [e.getBoundingClientRect().width, s.fill, s.stroke]; });
	assert.deepEqual(r, [24, "rgba(0, 0, 0, 0)", "none"]);
});
await scene("theme change: new widths, fold kept, export in the new colours", S, async (h) => {
	await put(h, "Garden.md", NOTE); await block(h, "[[Garden]]"); await h.wait(); await h.knob("Spring").click(); await h.wait();
	const w = () => h.ev(() => Number(document.querySelector('[data-label="Summer"] > rect').getAttribute("width"))); const before = await w();
	await h.ev(() => { document.body.className = "d"; document.body.style.setProperty("--font-text", '"Courier New", monospace'); W.app.workspace.trigger("css-change"); }); await h.wait();
	const after = await w(); console.log(`Summer: ${before} wide, then ${after}`); assert.ok(after - 20 === Math.ceil(6 * 0.6001 * 14), "the width is not that of Courier: 0.6 em a letter"); assert.notEqual(after, before); assert.ok(!(await h.labels()).includes("Soil"));
	const fits = await h.ev(() => [...document.querySelectorAll(".mind-map-embed-node")].every((g) => g.querySelector(":scope > text").getBBox().width <= Number(g.querySelector("rect").getAttribute("width")) - 18)); assert.ok(fits, "text leaves its box");
	await h.page.locator('[aria-label="Save as picture"]').click(); await h.ev(() => lastMenu.items[0].click()); await h.page.waitForFunction(() => W.saved.length === 1);
	const t = Buffer.from((await h.ev(() => W.saved))[0].bytes).toString(); assert.ok(t.includes('fill="#1e1e1e"') && t.includes("rgb(218, 218, 218)") && !t.includes("rgb(34, 34, 34)"));
	assert.ok(!/rgba\(0, 0, 0, 0\)/.test(t), "the unseen area is in the file"); assert.ok(t.includes("Courier New"));
});
await scene("settings: the new list and the old page offer the same and write the same keys", S, async (h) => {
	const r = await h.ev(async () => {
		const tab = W.plugin.tab; tab.containerEl = document.createElement("div"); window.settingRows = []; tab.display();
		const defs = tab.getSettingDefinitions(), first = settingRows.map((x) => x.desc); for (const x of settingRows) await x.change(x.value === true ? false : x.limits[0]);
		return { defs, first, old: settingRows.map((x) => ({ name: x.name, desc: x.desc, limits: x.limits, value: x.value })), saved: W.plugin.data };
	});
	const now = (d, v) => (d.control.type === "slider" ? `${d.desc} Now: ${v}.` : d.desc);
	assert.deepEqual(r.defs.map((d) => d.name), r.old.map((d) => d.name));
	assert.deepEqual(r.first, r.defs.map((d) => now(d, d.control.defaultValue)), "before 1.13 a slider shows no number, the text has to");
	assert.deepEqual(r.old.map((d) => d.desc), r.defs.map((d) => now(d, r.saved[d.control.key])));
	assert.deepEqual(r.defs.map((d) => d.control.defaultValue), r.old.map((d) => d.value));
	assert.deepEqual(r.defs.map((d) => (d.control.type === "slider" ? [d.control.min, d.control.max, d.control.step] : undefined)), r.old.map((d) => d.limits ?? undefined));
	assert.deepEqual(r.saved, { levels: 1, lists: false, height: 200, labelWidth: 120 }); assert.deepEqual(r.defs.map((d) => d.control.key).sort(), Object.keys(r.saved).sort());
});
await browser.close();
console.log(`ui: ${n - bad} of ${n} scenes passed`);
process.exit(bad ? 1 : 0);
