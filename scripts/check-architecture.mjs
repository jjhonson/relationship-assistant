// Check literal runtime dependencies in the tracked source tree. Type-only
// imports disappear during transpilation. Computed imports need code review.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import ts from "typescript";

const files = execFileSync("git",["ls-files","-z","src","scripts","fixtures"],{encoding:"utf8"})
  .split("\0").filter(f => /\.(?:tsx?|m?js)$/.test(f) && !/\.d\.ts$|\.test\.|\.check\.|\/test\//.test(f));
const tracked = new Set(files);
const baseline = process.argv.includes("--baseline");
const applicationFiles = [];
const errors = new Set();
const graph = new Map();
for (const file of files) {
  const source = readFileSync(file,"utf8");
  if (baseline && file.startsWith("src/") && !file.endsWith("/network-map-basemap.ts")) {
    applicationFiles.push({ file, lines: source.trimEnd().split(/\r?\n/).length });
  }
  const js = /\.tsx?$/.test(file) ? ts.transpileModule(source,{fileName:file,
    compilerOptions:{target:ts.ScriptTarget.ESNext,module:ts.ModuleKind.ESNext,jsx:ts.JsxEmit.Preserve}}).outputText : source;
  const ast = ts.createSourceFile(file,js,ts.ScriptTarget.ESNext,true,ts.ScriptKind.JSX);
  const edges = [];
  function visit(node) {
    let spec;
    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) spec = node.moduleSpecifier;
    if (ts.isCallExpression(node) && (node.expression.kind === ts.SyntaxKind.ImportKeyword ||
        ts.isIdentifier(node.expression) && node.expression.text === "require")) spec = node.arguments[0];
    if (spec && ts.isStringLiteralLike(spec)) {
      const name = spec.text;
      const base = name.startsWith("@/") ? "src/"+name.slice(2) :
        name.startsWith(".") ? path.posix.join(path.posix.dirname(file),name) : undefined;
      if (base) {
        const target = ["",".ts",".tsx",".mjs",".js","/index.ts","/index.tsx"].map(ext => base+ext).find(f => tracked.has(f));
        if (target) {
          edges.push(target);
          if (file.startsWith("src/lib/") && target.startsWith("src/app/")) errors.add(file+" imports "+target);
        }
      }
    }
    ts.forEachChild(node,visit);
  }
  visit(ast);
  graph.set(file, [...new Set(edges)]);
}
const done = new Set();
const active = new Set();
const stack = [];
function walk(file) {
  if (active.has(file)) {
    errors.add("Runtime cycle: "+[...stack.slice(stack.indexOf(file)),file].join(" -> "));
    return;
  }
  if (done.has(file)) return;
  active.add(file);
  stack.push(file);
  for (const next of graph.get(file)) walk(next);
  stack.pop();
  active.delete(file);
  done.add(file);
}
for (const file of files) walk(file);
if (errors.size) {
  console.error([...errors].join("\n"));
  process.exitCode = 1;
}
if (baseline) {
  const lines = applicationFiles.map(row => row.lines).sort((a, b) => a - b);
  const middle = Math.floor(lines.length / 2);
  const incoming = new Map(files.map(file => [file, 0]));
  let edgeCount = 0;
  for (const edges of graph.values()) {
    edgeCount += edges.length;
    for (const file of edges) incoming.set(file, incoming.get(file) + 1);
  }
  const revision = execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim();
  const changes = execFileSync("git", [
    "status", "--porcelain", "--untracked-files=no", "--", "src", "scripts", "fixtures",
  ], { encoding: "utf8" });
  console.log(JSON.stringify({
    revision,
    trackedEdits: Boolean(changes.trim()),
    runtimeModules: files.length,
    runtimeEdges: edgeCount,
    violations: [...errors],
    application: {
      modules: lines.length,
      lines: lines.reduce((sum, n) => sum + n, 0),
      medianFileLines: (lines[middle] + lines[Math.floor((lines.length - 1) / 2)]) / 2,
      p90FileLines: lines[Math.ceil(lines.length * 0.9) - 1],
      largestFiles: applicationFiles.sort((a, b) => b.lines - a.lines).slice(0, 5),
    },
    mostImported: [...incoming].map(([file, modules]) => ({ file, modules }))
      .sort((a, b) => b.modules - a.modules).slice(0, 5),
  }, null, 2));
} else if (!errors.size) {
  console.log("Checked runtime imports in " + files.length + " tracked modules.");
}
