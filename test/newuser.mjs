// The plugin as a new user meets it: search in the app's own plugin browser (needs the network; installs nothing), first run, usual first mistakes.
// node test/newuser.mjs DIR [offline]   (offline: without the search)   pictures: test/out/new-*.png
import { startObsidian } from "./real-app.mjs";
const ONLY_TEXT = "Just a paragraph about my week.\n\nAnother paragraph.\n";
const o = await startObsidian(process.argv[2], { "Week.md": ONLY_TEXT, "Blank.md": "", "Plan.md": "# Plan\n- One\n- Two\n", "Home.md": "" });
const { page } = o;
const wait = (ms) => page.waitForTimeout(ms);
page.on("pageerror", (e) => console.log("thrown", e.message));
const trust = page.getByText("Trust author and enable plugins");
if (await trust.count()) await trust.click();
await wait(1500);
await page.keyboard.press("Escape");
if (process.argv[3] !== "offline") {
await page.evaluate(() => { app.setting.open(); app.setting.openTabById("community-plugins"); });
await wait(800);
let win = page; // since 1.15 the settings have a window of their own
for (const p of o.context.pages()) if (await p.locator(".mod-settings").count()) win = p;
await win.locator("button", { hasText: "Browse" }).first().click({ timeout: 5000 });
await wait(9000);
for (const p of o.context.pages()) if (await p.locator(".community-modal-search-summary, .community-item").count()) win = p;
await win.screenshot({ path: "test/out/new-browse.png" });
const box = win.locator("input[type=search]:visible").last();
for (const q of ["mind map embed", "mind map", "mindmap", "mind-map", "mindmap embed", "embed", "markmap", "outline map", "svg"]) {
	await box.fill(q);
	await wait(1500);
	const r = await win.evaluate(() => {
		const names = [...document.querySelectorAll(".community-item")].map((e) => [e.querySelector(".community-item-name")?.textContent?.trim(), e.querySelector(".community-item-downloads")?.textContent?.trim()]);
		return { summary: document.querySelector(".community-modal-search-summary")?.textContent, n: names.length, at: names.findIndex((x) => x[0]?.startsWith("Mind Map Embed")) + 1, first: names.slice(0, 4), shows: Math.round(document.querySelector(".community-item")?.parentElement?.parentElement?.clientHeight / document.querySelector(".community-item")?.offsetHeight) };
	});
	console.log(JSON.stringify(q), JSON.stringify(r));
	if (q === "mind map" || q === "mind map embed") await win.screenshot({ path: `test/out/new-search-${q.replaceAll(" ", "-")}.png` });
}
await page.evaluate(() => app.setting.close()); await wait(500); await page.bringToFront();
}
const cmd = async (text) => {
	await page.keyboard.press("Control+p");
	await wait(400);
	await page.keyboard.type(text);
	await wait(400);
	console.log("palette", JSON.stringify(text), await page.locator(".suggestion-item").allTextContents().then((a) => a.slice(0, 5)));
};
// without an open note the commands hide; a user who just installed it has one open
await page.evaluate(async () => { await app.workspace.getLeaf("tab").openFile(app.vault.getFileByPath("Plan.md"), { active: true }); });
await wait(800);
for (const t of ["open", "mind map", "mindmap", "embed"]) { await cmd(t); await page.keyboard.press("Escape"); }
for (const f of ["Week.md", "Blank.md"]) {
	await page.evaluate(async (f) => { const l = app.workspace.getLeaf("tab"); await l.openFile(app.vault.getFileByPath(f), { active: true }); }, f);
	await cmd("open this note as a map");
	await page.keyboard.press("Enter");
	await wait(1500);
	await page.screenshot({ path: `test/out/new-${f.slice(0, -3)}.png` });
	console.log(f, JSON.stringify(await page.evaluate(() => [...document.querySelectorAll(".mod-active .view-content, .workspace-leaf .mind-map-embed-view")].map((e) => e.textContent.slice(0, 200)))));
}
await page.evaluate(async () => { const l = app.workspace.getLeaf("tab"); await l.openFile(app.vault.getFileByPath("Home.md"), { active: true, state: { mode: "source" } }); app.workspace.activeLeaf.view.editor.focus(); });
await cmd("insert the map");
await page.keyboard.press("Enter");
await wait(700);
await page.screenshot({ path: "test/out/new-insert.png" });
await page.keyboard.type("Plan"); await wait(300); await page.keyboard.press("Enter"); await wait(1500);
await page.screenshot({ path: "test/out/new-inserted.png" });
o.stop();
process.exit(0);
