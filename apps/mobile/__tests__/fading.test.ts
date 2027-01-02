/**
 * What fades, fades with its shadows.
 *
 * Android draws the shadow under a raised piece by itself, and a parent's fade
 * does not reach it: as a screen opens, every shadow on it is there at full
 * strength before anything else, and as it closes they are the last to go. They
 * showed as dark frames over the page behind. needsOffscreenAlphaCompositing has
 * the view faded as one picture, shadows and all. It costs nothing at rest.
 *
 * So every view that fades in or out and holds a raised piece, its own or one
 * inside a component it shows, has to ask for that.
 */

import { readdirSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { describe, expect, it } from "vitest";

const ROOT = fileURLToPath(new URL("../src/", import.meta.url));
const SHADOW = /depth\.shadow|\belevation: [1-9]/;
const FADES = /\bFade(In|Out)|\bfocus(In|Out)|\(entering\)/;
/** Views that show whatever they are given, and are only given flat pieces. */
const FLAT = ["components/ChatBubble.tsx", "components/SpinWindow.tsx"];

const sources = readdirSync(ROOT, { recursive: true, encoding: "utf8" })
  .filter((f) => f.endsWith(".tsx"))
  .map((f) => ts.createSourceFile(ROOT + f, readFileSync(ROOT + f, "utf8"), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX));

/** Everything declared at the top of a file, and what each name in it stands for: "file#name". */
const declared = new Map<string, string>();
const names = new Map<ts.SourceFile, Map<string, string>>();
for (const source of sources) {
  const known = new Map<string, string>();
  names.set(source, known);
  for (const s of source.statements) {
    if (ts.isImportDeclaration(s)) {
      const from = (s.moduleSpecifier as ts.StringLiteral).text;
      const picked = s.importClause?.namedBindings;
      if (from.startsWith(".") && picked && ts.isNamedImports(picked))
        for (const n of picked.elements) known.set(n.name.text, `${resolve(dirname(source.fileName), from)}.tsx#${(n.propertyName ?? n.name).text}`);
      continue;
    }
    const found = ts.isVariableStatement(s) ? s.declarationList.declarations.map((d) => d.name.getText()) : ts.isFunctionDeclaration(s) && s.name ? [s.name.text] : [];
    for (const name of found) {
      known.set(name, `${source.fileName}#${name}`);
      declared.set(`${source.fileName}#${name}`, s.getText());
    }
  }
}

/** Whether this code draws a raised piece, itself or through something it uses. */
const answers = new Map<string, boolean>();
function raises(code: string, source: ts.SourceFile): boolean {
  if (SHADOW.test(code)) return true;
  const used = new Set(code.match(/\b[A-Za-z]\w*/g));
  return [...names.get(source)!].some(([name, at]) => used.has(name) && isRaised(at));
}
function isRaised(at: string): boolean {
  if (!answers.has(at)) {
    answers.set(at, false); // for two that use each other
    const source = sources.find((s) => at.startsWith(`${s.fileName}#`));
    if (source && declared.has(at)) answers.set(at, raises(declared.get(at)!, source));
  }
  return answers.get(at)!;
}

const fading = sources.flatMap((source) => {
  const file = source.fileName.slice(ROOT.length);
  const found: { at: string; holdsRaised: boolean; asOne: boolean }[] = [];
  const look = (node: ts.Node): void => {
    if (ts.isJsxElement(node) && node.openingElement.tagName.getText() === "Animated.View") {
      const props = node.openingElement.attributes.properties.filter(ts.isJsxAttribute);
      if (props.some((p) => /^(entering|exiting)$/.test(p.name.getText()) && FADES.test(p.getText()))) {
        const inside = node.children.map((c) => c.getText()).join("");
        found.push({
          at: `${file}:${source.getLineAndCharacterOfPosition(node.getStart()).line + 1}`,
          // {children} and <Screen /> can be anything.
          holdsRaised: (/\{children\}|<Screen \/>/.test(inside) && !FLAT.includes(file)) || raises(inside, source),
          asOne: props.some((p) => p.name.getText() === "needsOffscreenAlphaCompositing"),
        });
      }
    }
    ts.forEachChild(node, look);
  };
  look(source);
  return found;
});

describe("a view that fades", () => {
  it("is found by this scan", () => {
    expect(fading.length).toBeGreaterThan(20);
    expect(fading.filter((f) => f.holdsRaised).length).toBeGreaterThan(12);
  });

  it("takes the shadows of its raised pieces with it", () => {
    expect(fading.filter((f) => f.holdsRaised && !f.asOne).map((f) => f.at)).toEqual([]);
  });
});
