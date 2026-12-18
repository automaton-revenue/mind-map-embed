// What the real Obsidian shows for hard lines, beside our map: node test/agree.mjs DIR (see real-app.mjs). Picture in test/out.
import { startObsidian } from "./real-app.mjs";
const W = "# Plan\n\n- Generate a built book before the change you want to test by running `mdbook\n  build -d tmp/before` and keep it until the\n  end\n- See the [schedule][s] and the [Rationale] and [`Rc`][rc], not [this][no]\n- Fish &amp; chips&nbsp;&mdash; 5&deg; &lt;now&gt; &rarr; `&amp;`\n- [a [b] c](http://d.e) done\n- Title\n  details below it\n- end.<a href=https://a.b/c>1</a>\n\nThis text speaks of RFC\n1681. And goes on.\n\n## [Linked](http://x.y) part\n- inside\n\n[s]: http://a.b\n[Rationale]: http://a.b\n[rc]: http://a.b\n";
const o = await startObsidian(process.argv[2], { "Wrapped.md": W, "Home.md": "```mind-map-embed\n[[Wrapped]]\nheight: 900\n```\n\n```mind-map-embed\n[[Wrapped#Linked http x.y part]]\n```\n" });
const { page } = o;
await page.getByText("Trust author and enable plugins").click({ timeout: 20000 });
await page.waitForTimeout(2000);
await page.keyboard.press("Escape");
const r = await page.evaluate(async () => { const ob = app, f = ob.vault.getAbstractFileByPath("Wrapped.md"); const leaf = ob.workspace.getLeaf(false); await leaf.openFile(f, { state: { mode: "preview" } }); await new Promise((r) => setTimeout(r, 2500)); const c = ob.metadataCache.getFileCache(f); return { li: [...leaf.view.containerEl.querySelectorAll(".markdown-preview-view li, .markdown-preview-view p")].map((x) => x.tagName + " " + x.innerText), cacheItems: c.listItems.map((x) => x.position.start.line + 1), heads: c.headings.map((h) => h.heading) }; });
console.log(JSON.stringify(r, null, 1));
await page.evaluate(async () => { await app.workspace.getLeaf(false).openFile(app.vault.getAbstractFileByPath("Home.md"), { state: { mode: "preview" } }); }); await page.waitForTimeout(2500);
console.log(JSON.stringify(await page.evaluate(() => [...document.querySelectorAll(".markdown-preview-view svg")].map((x) => x.textContent).filter((t) => t.length > 5)), null, 1));
await page.screenshot({ path: "test/out/wrapped.png" }); o.stop(); process.exit(0);
