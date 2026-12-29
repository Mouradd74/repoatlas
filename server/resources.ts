import ts from "typescript";
import type { Resource } from "../src/graph";

export function resource(
  node: ts.Node,
  ast: ts.SourceFile,
): Resource | undefined {
  const at = (kind: Resource["kind"], label: string): Resource => ({
    kind,
    label,
    file: ast.fileName,
    line: ast.getLineAndCharacterOfPosition(node.getStart(ast)).line + 1,
  });
  if (
    ts.isImportDeclaration(node) &&
    ts.isStringLiteral(node.moduleSpecifier)
  ) {
    const name = node.moduleSpecifier.text;
    if (
      [
        "pg",
        "mysql2",
        "mongodb",
        "mongoose",
        "@prisma/client",
        "redis",
        "ioredis",
        "better-sqlite3",
        "@supabase/supabase-js",
        "postgres",
      ].includes(name)
    )
      return at("Database", name);
  }
  const arg = ts.isCallExpression(node)
    ? node.arguments[0]
    : ts.isVariableDeclaration(node)
      ? node.initializer
      : undefined;
  if (!arg) return;
  let prefix = arg;
  while (
    ts.isBinaryExpression(prefix) &&
    prefix.operatorToken.kind === ts.SyntaxKind.PlusToken
  )
    prefix = prefix.left;
  const value = ts.isStringLiteralLike(prefix)
    ? prefix.text
    : ts.isTemplateExpression(prefix)
      ? prefix.head.text
      : "";
  if (!value) return;
  const call = ts.isCallExpression(node) ? node.expression.getText(ast) : "";
  if (
    /^(app|router|server)\.(get|post|put|patch|delete|head|options)$/.test(
      call,
    ) &&
    value.startsWith("/")
  )
    return at("Route", call.split(".")[1].toUpperCase() + " " + value);
  if (/^https?:\/\//.test(value)) {
    try {
      const direct = /^(fetch|axios(\.(get|post|put|patch|delete))?)$/.test(
        call,
      );
      return at(direct ? "HTTP" : "Host", new URL(value).hostname);
    } catch {
      return;
    }
  }
}
