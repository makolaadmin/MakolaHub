import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * An element may take classes from two CSS modules, usually the shared admin.module.css and the
 * page's own. When both are a plain `.name` and set the same property, the winner is whichever
 * stylesheet loaded last, and that changes with the way someone reached the page. (The Orders
 * calendar was cut off by its card like that, 2026-12-23.) The page's own rule must weigh more:
 * `section.ordersCard`, not `.ordersCard`.
 */
type Rules = Map<string, Map<string, string>>;

/** Every plain `.name` rule of a module, inside media queries too: class → property → values. */
function plainRules(css: string): Rules {
  const rules: Rules = new Map();
  for (const [, selectors = "", body = ""] of css.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    for (const selector of selectors.split(",")) {
      const name = /^\s*\.([\w-]+)\s*$/.exec(selector)?.[1];
      if (!name) continue;
      const own = rules.get(name) ?? new Map<string, string>();
      for (const line of body.split(";")) {
        const at = line.indexOf(":");
        if (at < 0) continue;
        const property = line.slice(0, at).trim();
        own.set(property, `${own.get(property) ?? ""}|${line.slice(at + 1).trim()}`);
      }
      rules.set(name, own);
    }
  }
  return rules;
}

/** `overflow` also decides `overflow-x`; `border` also decides `border-color`. */
const overlaps = (a: string, b: string) => a === b || a.startsWith(`${b}-`) || b.startsWith(`${a}-`);

function clashes(file: string): string[] {
  const source = readFileSync(file, "utf8");
  const modules = new Map<string, Rules>();
  for (const [, name = "", from = ""] of source.matchAll(/import (\w+) from "(\.[^"]+\.module\.css)"/g)) {
    modules.set(name, plainRules(readFileSync(path.join(path.dirname(file), from), "utf8")));
  }
  const found: string[] = [];
  if (modules.size < 2) return found;
  for (const [, template = ""] of source.matchAll(/className=\{`([^`]*)`\}/g)) {
    const used = [...template.matchAll(/\b(\w+)\.(\w+)/g)].flatMap(([, sheet = "", name = ""]) => {
      const rules = modules.get(sheet)?.get(name);
      return rules ? [{ sheet, name, rules }] : [];
    });
    used.forEach((a, i) => {
      for (const b of used.slice(i + 1)) {
        if (a.sheet === b.sheet) continue;
        for (const [p, v] of a.rules) {
          for (const [q, w] of b.rules) {
            if (overlaps(p, q) && v !== w) {
              found.push(`${path.basename(file)}: ${a.sheet}.${a.name} { ${p} } and ${b.sheet}.${b.name} { ${q} }`);
            }
          }
        }
      }
    });
  }
  return found;
}

describe("Admin's stylesheets", () => {
  it("give the same page whichever of them loads last", () => {
    const files = readdirSync(__dirname, { recursive: true, encoding: "utf8" }).filter((f) => f.endsWith(".tsx"));
    expect(files.length).toBeGreaterThan(20);
    expect(files.flatMap((f) => clashes(path.join(__dirname, f)))).toEqual([]);
  });
});
