import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { appEntries, chooseLanding, workspaceHref, WORKSPACES, type WorkspaceInstance } from "./workspaces";

const migrations = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../supabase/migrations");

/** Splits one SQL tuple body into values: 'text' (with '' escapes), null or a number. */
function parseTuple(body: string): (string | number | null)[] {
  const values: (string | number | null)[] = [];
  let i = 0;
  while (i < body.length) {
    while (body[i] === " " || body[i] === ",") i++;
    if (i >= body.length) break;
    if (body[i] === "'") {
      let text = "";
      i++;
      for (;;) {
        if (body[i] === "'" && body[i + 1] === "'") {
          text += "'";
          i += 2;
        } else if (body[i] === "'") {
          i++;
          break;
        } else {
          text += body[i++];
        }
      }
      values.push(text);
    } else {
      const end = body.indexOf(",", i);
      const raw = body.slice(i, end === -1 ? undefined : end).trim();
      values.push(raw === "null" ? null : Number(raw));
      i = end === -1 ? body.length : end;
    }
  }
  return values;
}

const pgArray = (value: string | number | null) =>
  value === "{}"
    ? []
    : String(value)
        .replace(/^\{|\}$/g, "")
        .split(",");

/** The registry as the latest migration that restates it (marked block) seeds it. */
function registryFromMigrations() {
  const files = readdirSync(migrations)
    .filter((f) => f.endsWith(".sql"))
    .sort();
  let block: string | undefined;
  for (const file of files) {
    const text = readFileSync(path.join(migrations, file), "utf8").replace(/\r\n/g, "\n");
    const match = /-- workspace-registry:begin[^\n]*\n([\s\S]*?)-- workspace-registry:end/.exec(text);
    if (match) block = match[1];
  }
  if (!block) throw new Error("no workspace-registry block in supabase/migrations");
  return block
    .split("\n")
    .map((line) => /^\s*\((.*)\)[,;]\s*$/.exec(line)?.[1])
    .filter((body): body is string => body !== undefined && !body.startsWith("key,"))
    .map((body) => {
      const [key, app, p, label, description, instanceScope, division, all, any, availability, sortOrder] =
        parseTuple(body);
      return {
        key,
        app,
        path: p,
        label,
        description,
        instanceScope,
        division,
        requiredAll: pgArray(all!),
        requiredAny: pgArray(any!),
        availability,
        sortOrder,
      };
    });
}

describe("workspace registry", () => {
  it("is identical to the rows the database seeds", () => {
    expect(registryFromMigrations()).toEqual(WORKSPACES.map((w) => ({ ...w })));
  });

  it("has unique keys and sort orders", () => {
    expect(new Set(WORKSPACES.map((w) => w.key)).size).toBe(WORKSPACES.length);
    expect(new Set(WORKSPACES.map((w) => w.sortOrder)).size).toBe(WORKSPACES.length);
  });

  it("names its application's entry permission first", () => {
    for (const w of WORKSPACES) expect(w.requiredAll[0]).toBe(w.app === "pos" ? "pos.access" : "admin.access");
  });
});

const instance = (over: Partial<WorkspaceInstance>): WorkspaceInstance => ({
  key: "admin.kitchen",
  app: "admin",
  path: "/kitchen",
  label: "Kitchen management",
  description: "",
  division_id: "d1",
  division_code: "kitchen",
  division_name: "Makola Kitchen",
  location_id: "l1",
  location_name: "West Bellfort",
  status: "available",
  is_default: false,
  ...over,
});

describe("chooseLanding (SECURITY §12.3)", () => {
  const register = instance({ key: "pos.register", app: "pos", path: "/" });
  const kitchen = instance({});
  const kds = instance({ key: "admin.store", path: "/store", division_code: "store", status: "planned" });

  it("prefers a safe next path", () => {
    expect(chooseLanding([register, kitchen], "/kitchen/menu")).toEqual({ kind: "next", path: "/kitchen/menu" });
  });
  it("goes to the default when it is still available", () => {
    expect(chooseLanding([register, { ...kitchen, is_default: true }], null)).toMatchObject({
      kind: "workspace",
      instance: { key: "admin.kitchen" },
    });
  });
  it("ignores a planned default and lands on the only available workspace", () => {
    expect(chooseLanding([{ ...kds, is_default: true }, kitchen], null)).toMatchObject({
      kind: "workspace",
      instance: { key: "admin.kitchen" },
    });
  });
  it("lands on Admin before the POS when both are available (ADR-050)", () => {
    expect(chooseLanding([register, kitchen], null)).toMatchObject({
      kind: "workspace",
      instance: { key: "admin.kitchen" },
    });
  });
  it("opens Admin on the dashboard when the caller may see it", () => {
    const dashboard = instance({ key: "admin.dashboard", path: "/", division_id: null, division_code: null });
    expect(chooseLanding([register, kitchen, dashboard], null)).toMatchObject({
      kind: "workspace",
      instance: { key: "admin.dashboard" },
    });
  });
  it("stays on the register on a paired till, whatever else the caller may open (ADR-087)", () => {
    const preferred = { ...kitchen, is_default: true };
    expect(chooseLanding([register, preferred], null, true)).toMatchObject({ instance: { key: "pos.register" } });
    // Someone who may not sell still goes to their own application.
    expect(chooseLanding([preferred], null, true)).toMatchObject({ instance: { key: "admin.kitchen" } });
  });
  it("lands a cashier on the POS", () => {
    expect(chooseLanding([register], null)).toMatchObject({ kind: "workspace", instance: { key: "pos.register" } });
  });

  it("lands on the application of the caller's roles, not one opened only by an individual grant (ADR-060)", () => {
    // A cashier given a receiving grant: Admin comes from the grant, the register from the role.
    const granted = { ...kitchen, via_role: false };
    expect(chooseLanding([{ ...register, via_role: true }, granted], null)).toMatchObject({
      kind: "workspace",
      instance: { key: "pos.register" },
    });
    // With nothing from roles, the granted application still opens.
    expect(chooseLanding([granted], null)).toMatchObject({ kind: "workspace", instance: { key: "admin.kitchen" } });
  });
  it("shows the selector when only planned workspaces exist", () => {
    expect(chooseLanding([kds], null)).toEqual({ kind: "selector" });
  });
  it("shows the none-assigned screen without any workspace", () => {
    expect(chooseLanding([], "/")).toEqual({ kind: "none" });
  });
});

describe("appEntries (ADR-050)", () => {
  const register = instance({ key: "pos.register", app: "pos", path: "/" });
  const kitchen = instance({});
  const location = instance({ key: "admin.location", path: "/location", division_id: null, division_code: null });

  it("lists each application once, Admin first, opening on its first module", () => {
    const entries = appEntries([register, location, kitchen]);
    expect(entries.map((e) => [e.app, e.instance.key])).toEqual([
      ["admin", "admin.kitchen"],
      ["pos", "pos.register"],
    ]);
  });
  it("opens an application on the caller's default when it belongs to it", () => {
    const entries = appEntries([kitchen, { ...location, is_default: true }]);
    expect(entries[0]?.instance.key).toBe("admin.location");
  });
  it("leaves out applications with nothing available", () => {
    expect(appEntries([{ ...register, status: "planned" }, kitchen]).map((e) => e.app)).toEqual(["admin"]);
  });
});

describe("workspaceHref", () => {
  it("adds the division filter to a register", () => {
    expect(workspaceHref({ key: "pos.register", path: "/", division_code: "store" })).toBe("/?division=store");
    expect(workspaceHref({ key: "admin.kitchen", path: "/kitchen", division_code: "kitchen" })).toBe("/kitchen");
  });
});
