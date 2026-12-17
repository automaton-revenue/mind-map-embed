// Which version of Obsidian does each part of its API that src/ uses need? Asks the type checker, reads @since. usage: node test/api.mjs
import ts from "typescript";
import { readFileSync } from "node:fs";
const min = JSON.parse(readFileSync("manifest.json", "utf8")).minAppVersion;
const num = (v) => v.split(".").reduce((s, p) => s * 1000 + Number(p), 0);
const cfg = ts.parseJsonConfigFileContent(ts.readConfigFile("tsconfig.json", ts.sys.readFile).config, ts.sys, ".");
const program = ts.createProgram(cfg.fileNames, cfg.options), checker = program.getTypeChecker();
const found = new Map();
for (const file of program.getSourceFiles()) {
	if (!/\/src\/[^/]+\.ts$/.test(file.fileName) || file.fileName.includes("node_modules")) continue;
	const visit = (node) => {
		if (ts.isIdentifier(node)) {
			let s = checker.getSymbolAtLocation(node);
			if (s && s.flags & ts.SymbolFlags.Alias) s = checker.getAliasedSymbol(s);
			// An overload such as on("css-change") has its own mark, so ask for the signature that is really called.
			const call = ts.isPropertyAccessExpression(node.parent) && ts.isCallExpression(node.parent.parent) && node.parent.name === node ? checker.getResolvedSignature(node.parent.parent)?.declaration : undefined;
			const d = call ?? s?.declarations?.[0];
			if (d && /obsidian[\\/]obsidian\.d\.ts$/.test(d.getSourceFile().fileName)) {
				const tag = ts.getJSDocTags(d).find((t) => t.tagName.text === "since");
				const since = tag ? String(ts.getTextOfJSDocComment(tag.comment) ?? "").trim() : "?";
				const args = call && node.text === "on" ? `(${node.parent.parent.arguments[0].getText()})` : "";
				const name = `${d.parent.name?.text ?? ""}.${node.text}${args}`;
				const line = file.getLineAndCharacterOfPosition(node.getStart()).line + 1;
				if (!found.has(name)) found.set(name, { since, at: `${file.fileName.split("/").pop()}:${line}` });
			}
		}
		ts.forEachChild(node, visit);
	};
	visit(file);
}
const rows = [...found].sort((a, b) => (b[1].since === "?" ? 1e12 : num(b[1].since)) - (a[1].since === "?" ? 1e12 : num(a[1].since)));
for (const [name, r] of rows) if (process.argv[2] === "all" || r.since === "?" || num(r.since) > num("1.5.0")) console.log(r.since, name, r.at);
console.log(`${rows.length} parts of the API used; minAppVersion ${min}`);
