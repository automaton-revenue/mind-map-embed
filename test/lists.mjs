// List items and labels against markdown-it, an independent parser. Not in package.json: npm i --no-save markdown-it. usage: node test/unit.mjs, then node test/lists.mjs test/out/unit-bundle.mjs DIR [rows shown]
import MarkdownIt from "markdown-it"; import { readdirSync, readFileSync } from "node:fs"; import { join, resolve } from "node:path"; import { pathToFileURL } from "node:url";
const { parseNote } = await import(pathToFileURL(resolve(process.argv[2])).href);
const md = new MarkdownIt({ html: true, linkify: false });
const walk = (d) => readdirSync(d, { withFileTypes: true }).flatMap((e) => e.name === ".git" || e.name === "node_modules" ? [] : e.isDirectory() ? walk(join(d, e.name)) : /\.md$/i.test(e.name) ? [join(d, e.name)] : []);
const inl = (c) => c.map((t) => t.type === "image" ? (t.content || "image") : t.type === "text" || t.type === "code_inline" || t.type === "text_special" ? t.content : "\n".repeat(t.type.endsWith("break") ? 1 : 0)).join("");
const key = (s) => s.replace(/[^\p{L}\p{N}]+/gu, "").toLowerCase();
const S = { files: 0, ref: 0, missing: [], extra: [], parent: [], text: [], wrapped: [], whole: [], textChecked: 0 };
for (const f of walk(process.argv[3])) {
  let src = readFileSync(f, "utf8").replace(/^\ufeff/, "").replace(/\r\n?/g, "\n"); S.files++;
  const body = src.replace(/^---\n[\s\S]*?\n(---|\.\.\.)[ \t]*(\n|$)/, (m) => m.replace(/[^\n]+/g, ""));
  const ours = new Map(); const w = (n, p) => { if (n.line >= 0) ours.set(n.line, { p: p ? p.line : -1, t: n.text, k: n.kind }); n.children.forEach((c) => w(c, n)); };
  // a second top heading keeps the first from becoming the root
  const root = parseNote(src, "T", { lists: true }); w(root, null);
  const ref = new Map(); const st = []; let head = [], quote = 0;
  const T = md.parse(body, {});
  for (let i = 0; i < T.length; i++) { const t = T[i];
    if (t.type === "blockquote_open") quote++; if (t.type === "blockquote_close") quote--;
    if (quote) continue;
    if (t.type === "heading_open" && !st.length) { const l = +t.tag[1]; while (head.length && head.at(-1).l >= l) head.pop(); ref.set(t.map[0], { k: "heading", p: head.at(-1)?.line ?? -1, t: inl(T[i + 1].children) }); head.push({ l, line: t.map[0] }); }
    if (t.type === "list_item_open") { const n = { line: t.map[0], first: null }; const p = st.at(-1)?.line ?? head.at(-1)?.line ?? -1; st.push(n); if (!ref.has(n.line)) ref.set(n.line, { k: "item", p, t: T[i + 1].type === "paragraph_open" ? inl(T[i + 2].children) : null }); }
    if (t.type === "list_item_close") st.pop();
  }
  const L = src.split("\n"); const at = (l) => `${f}:${l + 1}: ${(L[l] ?? "").slice(0, 110)}`;
  for (const [l, r] of ref) { if (r.k !== "item") continue; S.ref++; const o = ours.get(l);
    if (!o) { S.missing.push(at(l)); continue; }
    if (o.p !== r.p) S.parent.push(at(l) + ` [ours ${o.p + 1}, ref ${r.p + 1}]`);
    if (r.t === null) continue; const first = r.t.split("\n")[0]; if (r.t.includes("\n")) (key(o.t) === key(r.t) ? S.whole : S.wrapped).push(at(l) + " ⏎ " + r.t.split("\n")[1].slice(0, 60));
    if (/\[\[|\[\^|\$|%%|\^[\w-]+$|^\[.\] /.test(L[l])|| o.t.endsWith("…")) continue; S.textChecked++;
    const all = key(r.t), mine = key(o.t); if (mine !== key(first) && !(mine.length > key(first).length && all.startsWith(mine))) S.text.push(at(l) + `\n      ours ${o.t.slice(0, 120)}\n      ref  ${first.slice(0, 120)}`); }
  for (const [l, o] of ours) if (o.k === "item" && ref.get(l)?.k !== "item") S.extra.push(at(l));
}
const n = +(process.argv[4] ?? 12);
console.log(`files ${S.files}, reference items ${S.ref}, labels compared ${S.textChecked}`);
for (const k of ["missing", "extra", "parent", "text", "wrapped", "whole"]) { const fs = new Set(S[k].map((x) => x.split(".md:")[0])).size; console.log(`== ${k}: ${S[k].length} in ${fs} files`); const step = Math.max(1, Math.floor(S[k].length / n)); for (let i = 0, c = 0; i < S[k].length && c < n; i += step, c++) console.log("  " + S[k][i].replace(process.argv[3], "")); }
