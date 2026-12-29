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
function resolve(files: Set<string>, file: string, spec: string) {
  if (!spec.startsWith("./") && !spec.startsWith("../")) return;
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
  const files = new Set(sources.keys());
  const edges: Edge[] = [];
  for (const [from, text] of sources) {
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
        const to = resolve(files, from, spec.text);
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
