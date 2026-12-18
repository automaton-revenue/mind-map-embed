// Tests of the parser, the block text and the layout. Expected trees are written by hand. usage: node test/unit.mjs [folder with .md files]
import { build } from "esbuild";
import { readdirSync, readFileSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import assert from "node:assert/strict";

mkdirSync("test/out", { recursive: true });
const mock = { name: "mock", setup(b) { b.onResolve({ filter: /^obsidian$/ }, () => ({ path: join(process.cwd(), "test/obsidian-mock.js") })); } };
writeFileSync("test/out/entry.ts", 'export * from "../../src/parse"; export * from "../../src/layout"; export { readSpec } from "../../src/embed";');
await build({ entryPoints: ["test/out/entry.ts"], bundle: true, format: "esm", outfile: "test/out/unit-bundle.mjs", plugins: [mock], logLevel: "error" });
const { parseNote, plainText, layout, readSpec, countNodes } = await import("./out/unit-bundle.mjs");

let n = 0, bad = 0;
const t = (name, f) => { n++; try { f(); } catch (e) { bad++; console.log("FAIL", name, "\n", e.message.slice(0, 700)); } };
// "a(b c)" notation of a tree
const show = (x) => x.text + (x.children.length ? `(${x.children.map(show).join(" | ")})` : "");
const tree = (md, o = {}) => { const r = parseNote(md, "T", { lists: true, ...o }); return r && show(r); };
const is = (name, md, want, o) => t(name, () => assert.equal(tree(md, o), want));

is("headings", "# A\n## B\n## C\n### D\n# E", "T(A(B | C(D)) | E)");
is("one H1 becomes the root", "# A\n## B", "A(B)");
is("skipped levels", "## A\n#### B\n### C\n# D", "T(A(B | C) | D)");
is("lists under headings, tabs and spaces", "## A\n- x\n\t- y\n\t\t- z\n- w\n  1. q", "A(x(y(z)) | w(q))");
is("list that steps back to a middle indent", "- a\n    - b\n  - c", "T(a(b | c))");
is("blank line inside a list", "- a\n\n  - b\n\n- c", "T(a(b) | c)");
is("text below an item does not end it", "- a\n  more\n  - b\nlazy\n  - c", "T(a(b | c))");
is("a paragraph ends the list", "## H\n- a\n\npara\n\n- b", "H(a | b)");
is("code block is no heading", "# A\n```sh\n# no\n- no\n```\n## B", "A(B)");
is("longer fence holds a shorter one", "# A\n````\n```\n# no\n```\n# no\n````\n## B", "A(B)");
is("tilde fence, indented fence in a list", "- a\n  ~~~\n  # no\n  - no\n  ~~~\n- b", "T(a | b)");
is("code block right after a bullet", "- ```js\n  - no\n  ```\n- b", "T(js block | b)");
is("unclosed fence", "# A\n## B\n```\n# no", "A(B)");
is("inline code with three marks is no fence", "```a``` b\n# A\n## B", "A(B)");
is("properties", "---\ntags: [a]\n# no\n---\n# A\n## B", "A(B)");
is("rule at the top is no property block", "---\n# A\n## B", "A(B)");
is("comments", "%%\n# no\n%%\n# A\n<!--\n# no\n-->\n## B %%x%%", "A(B)");
is("math block", "# A\n$$\n- no\n$$\n## B", "A(B)");
is("callouts are left out", "# A\n> [!note] x\n> - no\n## B", "A(B)");
is("a tag is no heading", "# A\n#tag\n## B\n####### no", "A(B)");
is("closing marks", "# A #\n## C# ##\n## F#", "A(C# | F#)");
is("underlined headings", "A\n===\nB\n---\ntext\n\n---\n- x", "A(B(x))");
is("rules are no items", "## A\n- x\n\n* * *\n- y\n***", "A(x | y)");
is("tasks", "- [ ] a\n- [x] b\n- [link](u) c", "T(a | b | link c)");
t("task marks", () => assert.deepEqual(parseNote("- [ ] a\n- [x] b\n- c", "T", { lists: true }).children.map((c) => c.task), [" ", "x", undefined]));
is("lists off", "# A\n- x\n## B\n- y", "A(B)", { lists: false });
is("only paragraphs", "one\nstill one\n\ntwo", "T(one still one | two)");
is("empty", "\n\n", "T");
is("Windows line ends", "# A\r\n## B\r\n- c\r\n", "A(B(c))");
is("section", "# A\n## B\n- x\n## C\n- y", "C(y)", { heading: "C" });
is("section by path and loose marks", "# A\n## B: *one*\n- x", "B: one(x)", { heading: "A#B one" });
t("section missing", () => assert.equal(tree("# A", { heading: "Z" }), null));
t("lines", () => {
	const r = parseNote("---\na: 1\n---\n# A\n\n- b\n\t- c", "T", { lists: true });
	assert.deepEqual([r.line, r.children[0].line, r.children[0].children[0].line], [3, 5, 6]);
});

const p = (md, want) => t("text " + md, () => assert.equal(plainText(md), want));
p("**a** *b* __c__ _d_ ~~e~~ ==f== ***g***", "a b c d e f g");
p("snake_case_name and 2 * 3 * 4 and a*b", "snake_case_name and 2 * 3 * 4 and a*b");
p("[[Note]] [[Note|alias]] [[Note#Part]] [[#Part]] ![[pic.png|300]]", "Note alias Note > Part Part pic.png");
p("[a](http://x.y/z_(q)) ![alt](p.png) ![](p.png)", "a alt image");
p("`**x**` and ``a ` b``", "**x** and a ` b");
p("\\*no\\* \\# x", "*no* # x");
p("https://a.b/c_d_e_f <https://q.w>", "https://a.b/c_d_e_f https://q.w");
p("fact[^1] text ^abc-1", "fact text");
p("<b>x</b> a < b and c > d", "x a < b and c > d");
p("cost $5 and $6, $a_1 + b_1$", "cost $5 and $6, a_1 + b_1");
p("zażółć _gęślą_ 日本語 **강조**", "zażółć gęślą 日本語 강조");
p("[a [b] c](http://d.e) and [`f[0]`](g)", "a [b] c and f[0]");
p("x &rlm;&amp; y&nbsp;z &lt;b&gt; &#8212; &#x41; `&amp;` &unknown; AT&T;", "x \u200f& y z <b> — A &amp; &unknown; AT&T;");
p("end.<a href=https://a.b/c>1</a> and <https://q.w>", "end.1 and https://q.w");
p("&#xE000;0&#xE000; `x` &#0; &#x110000;", "&#xE000;0&#xE000; x &#0; &#x110000;");
p("**`[[x]]`** \\[[y]]", "[[x]] [[y]]");

// Faults of 1.0.1, found in notes by many authors (test/lists.mjs)
const W = "- Generate a built book before the change you want to test by running `mdbook";
is("a wrapped item is joined", W + "\n  build -d tmp` and then\n  look\n- b", "T(Generate a built book before the change you want to test by running mdbook build -d tmp and then look | b)");
is("a wrapped item, every line full", "- " + "word ".repeat(15) + "\n  " + "more ".repeat(15) + "\nlast one\n  - c", `T(${"word ".repeat(15)}${"more ".repeat(15)}last one(c))`);
is("details under a short title stay out", "- Title\n  details of it\n- b", "T(Title | b)");
is("a hard break ends the label", "- " + "word ".repeat(15) + "  \n  more", `T(${"word ".repeat(15).trim()})`);
is("an open code mark joins short lines", "- run `a\n  b` now\n- c", "T(run a b now | c)");
is("a lone mark does not swallow the next item", "- it`s\n- c", "T(it`s | c)");
is("a picture, table, quote or code after a full line", ["![[p.png]]", "| a | b |", "> q", "```\n  x\n  ```"].map((x) => "- " + "word ".repeat(15) + "\n  " + x).join("\n\npara\n\n"), `T(${Array(4).fill("word ".repeat(15).trim()).join(" | ")})`);
is("text after a blank line is not joined", "- " + "word ".repeat(15) + "\n\n  more", `T(${"word ".repeat(15).trim()})`);
is("wrapped task", "- [x] " + "word ".repeat(15) + "\n  end", `T(${"word ".repeat(15)}end)`);
is("a number that ends a sentence is no item", "# A\ntext of RFC\n1681. More\n\n2. b", "A(b)");
is("a list may follow text at once", "# A\ntext\n1. a\n2. b\n\ntext\n- c", "A(a | b | c)");
is("reference links", "# A\n- [x y][r] and [R] and [z][] and [no][q] [1]\n\n[r]: http://a.b\n[Z]: <c>", "A(x y and R and z and [no][q] [1])");
is("definitions are no text", "one [a]\n\n[a]: http://b.c\n\n[^1]: note\n\ntwo", "T(one a | two)");
is("section whose heading holds a link", "# A\n## [B](http://c.d) x\n- y", "B x(y)", { heading: "B http c.d x" });

t("block text", () => {
	assert.deepEqual(readSpec("[[A b#C|x]]\nlevels: 2\nheight: 300\nlists: no"), { link: "A b", heading: "C", levels: 2, height: 300, lists: false });
	assert.deepEqual(readSpec("folder/Note"), { link: "folder/Note", heading: "" });
	assert.deepEqual(readSpec(""), { link: "", heading: "" });
	assert.deepEqual(readSpec("[[#Own part]]"), { link: "", heading: "Own part" });
	assert.equal(typeof readSpec("[[A]]\nlevels: x"), "string");
	assert.equal(typeof readSpec("[[A]]\ncolour: red"), "string");
	assert.equal(typeof readSpec("[[A#^id]]"), "string");
});

const width = (s) => Array.from(s).length * 7;
const check = (root, fold = () => false) => {
	const l = layout(root, fold, width, 200);
	const b = l.boxes;
	for (const x of b) {
		assert.ok(x.x >= 0 && x.y >= -0.01 && x.x + x.width <= l.width + 0.01 && x.y + x.height <= l.height + 0.01, "outside: " + x.lines[0]);
		assert.ok(x.lines.every((s) => width(s) <= 200), "line too wide");
		assert.equal(x.lines.join("").replace(/ /g, ""), ((x.node.task === undefined ? "" : x.node.task === " " ? "☐" : "☑\uFE0E") + x.node.text).replace(/ /g, ""), "text lost");
	}
	const s = [...b].sort((p, q) => p.y - q.y);
	for (let i = 0; i < s.length; i++) for (let j = i + 1; j < s.length && s[j].y < s[i].y + s[i].height - 0.01; j++)
		assert.ok(s[j].x >= s[i].x + s[i].width || s[i].x >= s[j].x + s[j].width, `overlap: ${s[i].lines[0]} / ${s[j].lines[0]}`);
	assert.equal(new Set(b.map((x) => x.key)).size, b.length, "keys not unique");
	return l;
};
t("layout: 300 random trees", () => {
	let seed = 7; const r = (k) => (seed = (seed * 48271) % 2147483647) % k;
	const make = (d) => ({ text: Array.from({ length: 1 + r(25) }, () => "x".repeat(1 + r(r(9) ? 8 : 60))).join(" "), line: 0, kind: "item", children: d > 4 ? [] : Array.from({ length: r(5) }, () => make(d + 1)) });
	for (let i = 0; i < 300; i++) check(make(0), (k, node, d) => d > 1 && k.length % 3 === 0);
});
t("long text without spaces", () => assert.ok(check(parseNote("- " + "漢字".repeat(80) + "\n- b", "T", { lists: true })).boxes[1].lines.length > 4));

const dir = process.argv[2];
if (dir) {
	let files = 0, nodes = 0, heads = 0, diff = [];
	const walk = (d) => readdirSync(d, { withFileTypes: true }).flatMap((e) => e.name === ".git" ? [] : e.isDirectory() ? walk(join(d, e.name)) : e.name.endsWith(".md") ? [join(d, e.name)] : []);
	const cnt = (x) => (x.kind === "heading" ? 1 : 0) + x.children.reduce((s, c) => s + cnt(c), 0);
	for (const f of walk(dir)) {
		const md = readFileSync(f, "utf8"); files++;
		t("real file " + f, () => { const r = parseNote(md, "T", { lists: true }); nodes += countNodes(r); heads += cnt(r); check(r);
			// independent count: drop properties, fences and comments, then count # lines
			const rest = md.replace(/\r/g, "").replace(/^---\n[\s\S]*?\n---(\n|$)/, "").replace(/^[ \t]*(`{3,}|~{3,})[^\n`]*\n[\s\S]*?^[ \t]*\1[`~]*[ \t]*$/gm, "").replace(/<!--[\s\S]*?-->/g, "");
			const want = (rest.match(/^ {0,3}#{1,6}[ \t]+\S/gm) ?? []).length; if (want !== cnt(r)) diff.push(`${f}: ours ${cnt(r)}, count ${want}`); });
	}
	console.log(`real files ${files}, boxes ${nodes}, headings ${heads}, files with another heading count: ${diff.length}`); diff.slice(0, 12).forEach((d) => console.log("  ", d));
}
console.log(`unit: ${n - bad} of ${n} passed`);
process.exit(bad ? 1 : 0);
