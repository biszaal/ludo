/**
 * A worklet may only use what is written above it in its file.
 *
 * On the phone, a function marked "worklet" is packed up with everything it
 * uses at the moment the file gets to it. A helper written further down does
 * not exist yet, so it is packed as undefined and the app crashes the first
 * time the worklet runs. Plain JavaScript lifts functions to the top of the
 * file, so tests and the browser never see it: only a phone does.
 *
 * What a parameter falls back on (`share = SHARE`) is never packed at all, wherever it is
 * written. It crashes the same way, but only for a caller that leaves the parameter out.
 */

import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { describe, expect, it } from "vitest";

type Fn = ts.FunctionDeclaration | ts.ArrowFunction | ts.FunctionExpression;

const isWorklet = (fn: Fn) => {
  const first = fn.body && ts.isBlock(fn.body) ? fn.body.statements[0] : undefined;
  return !!first && ts.isExpressionStatement(first) && ts.isStringLiteral(first.expression) && first.expression.text === "worklet";
};

const parse = (name: string, source: string) => ts.createSourceFile(name, source, ts.ScriptTarget.Latest, true, name.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);

/** "falls back on b" for each worklet with a name as the default of a parameter. */
function namedDefaults(name: string, source: string): string[] {
  const found: string[] = [];
  const inDefault = (n: ts.Node) => {
    if (ts.isIdentifier(n)) found.push(`${name}: falls back on ${n.text}`);
    ts.forEachChild(n, inDefault);
  };
  const inParameter = (n: ts.Node) => {
    if ((ts.isParameter(n) || ts.isBindingElement(n)) && n.initializer) inDefault(n.initializer);
    ts.forEachChild(n, inParameter);
  };
  const visit = (n: ts.Node) => {
    if ((ts.isFunctionDeclaration(n) || ts.isArrowFunction(n) || ts.isFunctionExpression(n)) && isWorklet(n)) n.parameters.forEach(inParameter);
    ts.forEachChild(n, visit);
  };
  visit(parse(name, source));
  return found;
}

/** "a uses b" for each worklet that uses something from further down its file. */
function usedTooSoon(name: string, source: string): string[] {
  const file = parse(name, source);
  const at = new Map<string, number>();
  const worklets: { name: string; fn: Fn; pos: number }[] = [];
  for (const s of file.statements) {
    if (ts.isFunctionDeclaration(s) && s.name) {
      at.set(s.name.text, s.pos);
      if (isWorklet(s)) worklets.push({ name: s.name.text, fn: s, pos: s.pos });
    } else if (ts.isVariableStatement(s)) {
      for (const d of s.declarationList.declarations) {
        if (!ts.isIdentifier(d.name)) continue;
        at.set(d.name.text, s.pos);
        const v = d.initializer;
        if (v && (ts.isArrowFunction(v) || ts.isFunctionExpression(v)) && isWorklet(v)) worklets.push({ name: d.name.text, fn: v, pos: s.pos });
      }
    }
  }
  const found = new Set<string>();
  for (const w of worklets) {
    const own = new Set<string>();
    const names: string[] = [];
    const visit = (n: ts.Node) => {
      if ((ts.isParameter(n) || ts.isVariableDeclaration(n) || ts.isBindingElement(n)) && ts.isIdentifier(n.name)) own.add(n.name.text);
      if (ts.isIdentifier(n)) {
        const p = n.parent;
        const label = (ts.isPropertyAccessExpression(p) && p.name === n) || (ts.isPropertyAssignment(p) && p.name === n) || ts.isTypeReferenceNode(p);
        if (!label) names.push(n.text);
      }
      ts.forEachChild(n, visit);
    };
    ts.forEachChild(w.fn, visit);
    for (const n of names) if (!own.has(n) && (at.get(n) ?? -1) > w.pos) found.add(`${name}: ${w.name} uses ${n}`);
  }
  return [...found];
}

const SRC = fileURLToPath(new URL("../src", import.meta.url));

describe("worklets", () => {
  it("only use what is written above them", () => {
    const files = readdirSync(SRC, { recursive: true, encoding: "utf8" }).filter((f) => /\.tsx?$/.test(f));
    const marked = files.map((f) => [f, readFileSync(join(SRC, f), "utf8")] as const).filter(([, s]) => s.includes('"worklet"'));
    expect(marked.length).toBeGreaterThan(5); // it did look
    expect(marked.flatMap(([f, s]) => usedTooSoon(f, s))).toEqual([]);
    expect(marked.flatMap(([f, s]) => namedDefaults(f, s))).toEqual([]);
  });

  it("are caught when they do not", () => {
    const late = `export function a(x: number) { "worklet"; return b(x); }\nfunction b(x: number) { "worklet"; return x; }`;
    expect(usedTooSoon("late.ts", late)).toEqual(["late.ts: a uses b"]);
    const fine = `const K = 1;\nfunction b(x: number) { "worklet"; return x * K; }\nexport const a = (x: number) => { "worklet"; const c = { b: x }; return b(c.b); };`;
    expect(usedTooSoon("fine.ts", fine)).toEqual([]);
  });

  it("are caught when a parameter falls back on a name", () => {
    expect(namedDefaults("a.ts", `const K = 1;\nfunction a({ x = K }: { x?: number }, y = K) { "worklet"; return x + y; }`)).toEqual(["a.ts: falls back on K", "a.ts: falls back on K"]);
    expect(namedDefaults("b.ts", `const K = 1;\nfunction b({ x = 2 }: { x?: number }) { "worklet"; return x * K; }\nfunction c(y = K) { return y; }`)).toEqual([]);
  });
});
