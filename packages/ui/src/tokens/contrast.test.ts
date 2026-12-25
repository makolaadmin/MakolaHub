/**
 * Contrast pairs (M1.7, UI_UX §7.1). Parses the token files, resolves the --ui-*
 * contract to colours (var(), hex, rgb() with alpha, color-mix with transparent)
 * and checks each documented foreground/background pair against WCAG 2.2:
 * 4.5:1 for text (SC 1.4.3), 3:1 for focus indicators and state-bearing
 * component parts (SC 1.4.11). A translucent colour is composited over the
 * pair's backdrop first, which is how the browser paints it.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

type Rgb = readonly [number, number, number];
interface Rgba {
  rgb: Rgb;
  alpha: number;
}
type Vars = ReadonlyMap<string, string>;

function read(file: string): string {
  return readFileSync(new URL(`./${file}`, import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
}

/** Declarations of the block whose selector is exactly `:where(<selector>)`. */
function block(css: string, selector: string): Map<string, string> {
  const head = `:where(${selector})`;
  const start = css.indexOf(`${head} {`);
  if (start < 0) throw new Error(`No block ${head}`);
  const open = css.indexOf("{", start);
  const close = css.indexOf("}", open);
  const vars = new Map<string, string>();
  for (const declaration of css.slice(open + 1, close).split(";")) {
    const match = /^\s*(--[\w-]+)\s*:\s*([\s\S]+?)\s*$/.exec(declaration);
    if (match?.[1] && match[2]) vars.set(match[1], match[2]);
  }
  return vars;
}

function hex(value: string): Rgb {
  const h = value.slice(1);
  const full = h.length === 3 ? [...h].map((c) => c + c).join("") : h;
  if (full.length !== 6) throw new Error(`Unsupported hex ${value}`);
  return [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16)) as unknown as Rgb;
}

function colour(vars: Vars, value: string, depth = 0): Rgba {
  if (depth > 20) throw new Error(`Cycle resolving ${value}`);
  const v = value.trim();
  const ref = /^var\((--[\w-]+)\)$/.exec(v);
  if (ref?.[1]) {
    const next = vars.get(ref[1]);
    if (next === undefined) throw new Error(`Undefined ${ref[1]}`);
    return colour(vars, next, depth + 1);
  }
  if (v.startsWith("#")) return { rgb: hex(v), alpha: 1 };
  if (v === "transparent") return { rgb: [0, 0, 0], alpha: 0 };
  const rgb = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)\s*(?:[/,]\s*([\d.]+)(%?))?\s*\)$/.exec(v);
  if (rgb) {
    const a = rgb[4] === undefined ? 1 : Number(rgb[4]) / (rgb[5] ? 100 : 1);
    return { rgb: [Number(rgb[1]), Number(rgb[2]), Number(rgb[3])], alpha: a };
  }
  const mix = /^color-mix\(in srgb,\s*(.+?)\s+([\d.]+)%,\s*transparent\)$/.exec(v);
  if (mix?.[1] && mix[2]) {
    const base = colour(vars, mix[1], depth + 1);
    return { rgb: base.rgb, alpha: base.alpha * (Number(mix[2]) / 100) };
  }
  throw new Error(`Unsupported colour value "${v}"`);
}

function over(top: Rgba, under: Rgb): Rgb {
  return top.rgb.map((c, i) => c * top.alpha + (under[i] ?? 0) * (1 - top.alpha)) as unknown as Rgb;
}

function luminance([r, g, b]: Rgb): number {
  const lin = (c: number) => {
    const s = c / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

/** Ratio of `fg` on `bg`, with `bg` itself painted over `backdrop`. */
function ratio(vars: Vars, fg: string, bg: string, backdrop = "--ui-surface"): number {
  const floor = over(colour(vars, `var(${backdrop})`), [255, 255, 255]);
  const behind = over(colour(vars, `var(${bg})`), floor);
  const front = over(colour(vars, `var(${fg})`), behind);
  const [hi, lo] = [luminance(front), luminance(behind)].sort((a, b) => b - a) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

/** [foreground, background, minimum, what it is]. Backgrounds sit on --ui-surface. */
type Pair = readonly [string, string, number, string];

const TEXT = 4.5;
const UI = 3;

const COMMON: Pair[] = [
  ["--ui-text", "--ui-bg", TEXT, "body text on the page"],
  ["--ui-text", "--ui-surface", TEXT, "body text on a panel"],
  ["--ui-text-muted", "--ui-bg", TEXT, "secondary text on the page"],
  ["--ui-text-muted", "--ui-surface", TEXT, "secondary text on a panel"],
  ["--ui-text-muted", "--ui-surface-subtle", TEXT, "secondary text on a subtle fill"],
  ["--ui-text-placeholder", "--ui-field-bg", TEXT, "placeholder in a field"],
  ["--ui-text", "--ui-field-bg", TEXT, "value in a field"],
  ["--ui-label-color", "--ui-surface", TEXT, "field label"],
  ["--ui-btn-fg", "--ui-btn-bg", TEXT, "default button"],
  ["--ui-btn-fg", "--ui-btn-hover-bg", TEXT, "default button, hover"],
  ["--ui-primary-fg", "--ui-primary-bg", TEXT, "primary button"],
  ["--ui-primary-fg", "--ui-primary-hover", TEXT, "primary button, hover"],
  ["--ui-action-fg", "--ui-action-bg", TEXT, "action button"],
  ["--ui-action-fg", "--ui-action-hover", TEXT, "action button, hover"],
  ["--ui-danger-fg", "--ui-danger-bg", TEXT, "danger button"],
  ["--ui-danger-fg", "--ui-danger-hover-bg", TEXT, "danger button, hover"],
  ["--ui-danger-solid-fg", "--ui-danger-solid-bg", TEXT, "destructive confirm"],
  ["--ui-danger-solid-fg", "--ui-danger-solid-hover", TEXT, "destructive confirm, hover"],
  ["--ui-sel-fg", "--ui-sel-bg", TEXT, "selected chip, segment, rail item"],
  ["--ui-text", "--ui-chip-bg", TEXT, "chip"],
  ["--ui-good-ink", "--ui-good-soft", TEXT, "good badge and notice"],
  ["--ui-warn-ink", "--ui-warn-soft", TEXT, "warning badge and notice"],
  ["--ui-bad-ink", "--ui-bad-soft", TEXT, "error badge and notice"],
  ["--ui-bad-ink", "--ui-surface", TEXT, "field error text"],
  ["--ui-info-ink", "--ui-info-soft", TEXT, "info badge and notice"],
  ["--ui-accent-ink", "--ui-accent-soft", TEXT, "accent badge"],
  ["--ui-neutral-ink", "--ui-neutral-soft", TEXT, "neutral badge"],
  ["--ui-toast-fg", "--ui-toast-bg", TEXT, "toast"],
  ["--ui-focus-color", "--ui-bg", UI, "focus outline on the page"],
  ["--ui-focus-color", "--ui-surface", UI, "focus outline on a panel"],
  ["--ui-switch-on", "--ui-surface", UI, "switch track, on"],
  ["--ui-decoration", "--ui-surface", UI, "switch track ring, off"],
  ["--ui-good", "--ui-surface", UI, "good status icon"],
];

const POS_ONLY: Pair[] = [
  ["--ui-control-border", "--ui-surface", 1, "button outline (text carries the meaning)"],
  ["--ui-danger-solid-border", "--ui-surface", UI, "outlined destructive button"],
  ["--ui-toast-icon", "--ui-toast-bg", UI, "toast check icon"],
  ["--ui-text", "--rail", TEXT, "rail item"],
  ["--rail-muted", "--rail", TEXT, "rail group heading"],
  ["--brand-green-ink", "--rail", TEXT, "logo sub-label on the rail"],
  ["--ui-text-muted", "--ui-surface-raised", TEXT, "totals rows"],
];

const ADMIN_ONLY: Pair[] = [
  ["--ui-seg-on-fg", "--ui-seg-on-bg", TEXT, "chosen tile, and the open page in the sidebar"],
  ["--a-primary-text", "--ui-surface", TEXT, "link on a panel"],
  ["--a-on-primary", "--a-brand", TEXT, "logo"],
  ["--a-sheet", "--ui-surface", UI, "Export icon"],
  ["--a-sheet", "--a-positive-tint", UI, "Export and Import icons on their square"],
];

const themes: ReadonlyArray<{ name: string; vars: Vars; pairs: Pair[] }> = (() => {
  const adminCss = read("admin.css");
  const admin = block(adminCss, ".theme-admin");
  // The colors the admin can choose (ADR-118).
  const colors = [...adminCss.matchAll(/:where\(\[data-admin-color="(\w+)"\]\)/g)].map((m) => m[1]!);
  const storefront = block(read("storefront.css"), ".theme-storefront");
  const posCss = read("pos.css");
  const pos = block(posCss, ".theme-pos");
  const posDark = new Map([...pos, ...block(posCss, '.theme-pos[data-theme="dark"]')]);
  return [
    ...colors.map((color) => ({
      name: `admin, ${color}`,
      vars: new Map([...admin, ...block(adminCss, `[data-admin-color="${color}"]`)]),
      pairs: [...COMMON, ...ADMIN_ONLY],
    })),
    { name: "storefront", vars: storefront, pairs: COMMON },
    { name: "POS light", vars: pos, pairs: [...COMMON, ...POS_ONLY] },
    { name: "POS dark", vars: posDark, pairs: [...COMMON, ...POS_ONLY] },
  ];
})();

describe("token contrast (UI_UX §7.1)", () => {
  it("resolves a known reference pair", () => {
    // #767676 on white is the classic 4.54:1 boundary colour.
    const vars = new Map([
      ["--fg", "#767676"],
      ["--bg", "#ffffff"],
      ["--ui-surface", "#ffffff"],
    ]);
    expect(ratio(vars, "--fg", "--bg")).toBeCloseTo(4.54, 2);
  });

  for (const theme of themes) {
    describe(theme.name, () => {
      it.each(theme.pairs)("%s on %s ≥ %s:1 (%s)", (fg, bg, min) => {
        expect(ratio(theme.vars, fg, bg)).toBeGreaterThanOrEqual(min);
      });
    });
  }

  // The landing layer (brand.css, ADR-049): text on its own colours.
  describe("landing", () => {
    const vars = new Map([...block(read("brand.css"), ".theme-brand"), ["--ui-surface", "#ffffff"]]);
    const flat = (fg: string, scrim: string) =>
      ratio(new Map([...vars, ["--ui-surface", vars.get("--lp-hero-bg")!], ["--bg", vars.get(scrim)!]]), fg, "--bg");
    it.each([
      ["--lp-topbar-text", "--lp-topbar-bg"],
      ["--lp-footer-text", "--lp-footer-bg"],
      ["--lp-footer-muted", "--lp-footer-bg"],
      ["--lp-footer-accent", "--lp-footer-bg"],
    ])("%s on %s ≥ 4.5:1", (fg, bg) => {
      expect(ratio(vars, fg, bg)).toBeGreaterThanOrEqual(TEXT);
    });
    it("hero text stays readable on the darkest part of the scrim", () => {
      expect(flat("--lp-hero-text", "--lp-scrim-strong")).toBeGreaterThanOrEqual(TEXT);
      expect(flat("--lp-hero-accent", "--lp-scrim-strong")).toBeGreaterThanOrEqual(TEXT);
    });
  });

  it("prints the table for the docs", () => {
    // Run with MAKOLA_CONTRAST_TABLE=1 to regenerate UI_UX §7.1.
    if (!process.env.MAKOLA_CONTRAST_TABLE) return;
    const lines = ["| Pair | Use | Min | Admin | Storefront | POS light | POS dark |", "|---|---|---|---|---|---|---|"];
    for (const [fg, bg, min, use] of [...COMMON, ...POS_ONLY]) {
      const cells = themes.map((t) =>
        t.pairs.some((p) => p[0] === fg && p[1] === bg) ? ratio(t.vars, fg, bg).toFixed(2) : "–",
      );
      lines.push(`| \`${fg}\` on \`${bg}\` | ${use} | ${min} | ${cells.join(" | ")} |`);
    }
    console.log(lines.join("\n"));
  });
});
