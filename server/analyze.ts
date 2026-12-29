import ts from "typescript";
import { posix as path } from "node:path";
import { resource } from "./resources";
import type { Edge, Resource } from "../src/graph";

const extensions = [
  ".ts",
  ".tsx",
  ".js",
  ".jsx",
  ".mts",
  ".mjs",
  ".cts",
  ".cjs",
];
function resolve(
  files: Set<string>,
  file: string,
  spec: string,
  aliases: Map<string, string[]>,
): string | undefined {
  if (!spec.startsWith("./") && !spec.startsWith("../")) {
    for (const [prefix, targets] of aliases) {
      if (!spec.startsWith(prefix)) continue;
      for (const target of targets) {
        const found = resolve(
          files,
          "root.ts",
          "./" + path.join(target, spec.slice(prefix.length)),
          new Map(),
        );
        if (found) return found;
      }
    }
    return;
  }
  const base = path.join(path.dirname(file), spec);
  const stem = base.replace(/\.[cm]?jsx?$/, "");
  return [
    base,
    ...extensions.map((ext) => stem + ext),
    ...extensions.map((ext) => base + "/index" + ext),
  ].find((f) => files.has(f));
}

export function analyze(
  sources: Map<string, string>,
  resources?: Resource[],
): Edge[] {
  const aliases = new Map<string, string[]>();
  const config = ts.parseConfigFileTextToJson(
    "tsconfig.json",
    sources.get("tsconfig.json") ?? "{}",
  ).config?.compilerOptions;
  if (config?.paths && typeof (config.baseUrl ?? ".") === "string") {
    for (const [pattern, targets] of Object.entries(config.paths)) {
      if (!pattern.endsWith("/*") || !Array.isArray(targets)) continue;
      aliases.set(
        pattern.slice(0, -1),
        targets
          .filter((t) => typeof t === "string" && t.endsWith("/*"))
          .map((t) => path.join(config.baseUrl ?? ".", t.slice(0, -1))),
      );
    }
  }
  const files = new Set(
    [...sources.keys()].filter((f) => /\.[cm]?[jt]sx?$/i.test(f)),
  );
  const edges: Edge[] = [];
  for (const [from, text] of sources) {
    if (!files.has(from)) continue;
    const ast = ts.createSourceFile(from, text, ts.ScriptTarget.Latest);
    const seen = new Set<string>();
    function visit(node: ts.Node) {
      if (resources) {
        const found = resource(node, ast);
        if (found) resources.push(found);
      }
      let spec: ts.Node | undefined;
      if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node))
        spec = node.moduleSpecifier;
      if (
        ts.isCallExpression(node) &&
        (node.expression.kind === ts.SyntaxKind.ImportKeyword ||
          (ts.isIdentifier(node.expression) &&
            node.expression.text === "require"))
      )
        spec = node.arguments[0];
      if (spec && ts.isStringLiteralLike(spec)) {
        const to = resolve(files, from, spec.text, aliases);
        if (to && !seen.has(to)) {
          seen.add(to);
          edges.push({
            from,
            to,
            line:
              ast.getLineAndCharacterOfPosition(spec.getStart(ast)).line + 1,
          });
        }
      }
      ts.forEachChild(node, visit);
    }
    visit(ast);
  }
  return edges;
}
