/**
 * No English written straight into a screen.
 *
 * The type checker makes sure every language has every key. It can't see a sentence that
 * never became a key, and those reached players in English in all seven languages.
 */

import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";

const SRC = join(__dirname, "../src");

/** Names and units that are the same everywhere. */
const SAME_EVERYWHERE = new Set(["Ludo", "s"]);

/** Being redrawn, with their text, as part of the friends, account and settings pages.
 *  Take a file out of here once its text is translated. */
const NOT_YET = new Set([
  "AccountSheet.tsx",
  "ProfileChip.tsx",
  "DiceSwatch.tsx",
  "ThemeSwatch.tsx",
  "StatsContent.tsx",
  "AccountScreen.tsx",
  "FriendsScreen.tsx",
  "PlayerProfileScreen.tsx",
  "ProfileScreen.tsx",
  "SettingsScreen.tsx",
]);

const COMPARES = new Set([ts.SyntaxKind.EqualsEqualsEqualsToken, ts.SyntaxKind.ExclamationEqualsEqualsToken]);

const TEXT_PROPS = /^(label|title|subtitle|hint|message|placeholder|accessibilityLabel|accessibilityHint|confirmLabel|cancelLabel)$/;

/** The words of a string with its `${…}` parts taken out. */
function words(node: ts.Node, file: ts.SourceFile): string | null {
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) return node.text;
  if (ts.isTemplateExpression(node)) return [node.head.text, ...node.templateSpans.map((s) => s.literal.text)].join(" ");
  if (ts.isJsxText(node)) return node.getText(file);
  return null;
}

/** Does this string end up on screen (or read out) as it stands? */
function isShown(node: ts.Node): boolean {
  if (ts.isJsxText(node)) return true;
  for (let n = node.parent; n; n = n.parent) {
    // An argument, a comparison or an index: a key or an id, not text.
    if (ts.isCallExpression(n) || ts.isElementAccessExpression(n)) return false;
    if (ts.isBinaryExpression(n) && COMPARES.has(n.operatorToken.kind)) return false;
    if (ts.isJsxAttribute(n)) return TEXT_PROPS.test(n.name.getText());
    if (ts.isPropertyAssignment(n)) return TEXT_PROPS.test(n.name.getText());
    if (ts.isJsxExpression(n) && !ts.isJsxAttribute(n.parent)) return true;
    if (ts.isBlock(n) || ts.isSourceFile(n)) return false;
  }
  return false;
}

function hardcoded(path: string): string[] {
  const file = ts.createSourceFile(path, readFileSync(path, "utf8"), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const out: string[] = [];
  const visit = (node: ts.Node): void => {
    const text = words(node, file)?.trim();
    // "shop.title" is a key waiting for t().
    if (text && /[A-Za-z]/.test(text) && !/^[a-zA-Z]+\.[\w.]+$/.test(text) && !SAME_EVERYWHERE.has(text) && isShown(node)) out.push(text);
    ts.forEachChild(node, visit);
  };
  visit(file);
  return out;
}

describe("text in screens and components", () => {
  const files = ["components", "screens"].flatMap((dir) =>
    readdirSync(join(SRC, dir)).filter((f) => f.endsWith(".tsx") && !NOT_YET.has(f)).map((f) => join(dir, f)),
  );

  it("goes through the translations", () => {
    const found = files.flatMap((f) => hardcoded(join(SRC, f)).map((text) => `${f}: ${text}`));
    expect(found).toEqual([]);
  });
});
