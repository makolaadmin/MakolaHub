import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { sql } from "./auth-helpers";
import { IS_LOCAL } from "./env";

/**
 * The demo catalogue's items that specs order, search and count, for the length of a run
 * (Playwright's global set-up). On a fresh database, as in CI, they are all for sale and nothing
 * is done. On a computer where the owner has archived some in Admin, they go back on sale when a
 * run starts and are archived again, with their old dates, when it ends. Only what is archived is
 * touched: a price, a stock count or a draft is never changed here.
 *
 * What was changed is kept in e2e/.cache until it is put back, so a run that is killed is
 * cleaned up at the end of the next one.
 */

/** division/product. */
const PRODUCTS = ["kitchen/bottled-water", "store/bottled-water", "store/goat-meat", "store/roasted-peanuts"];

/** The Kitchen's demo categories, and a dish that must be in each (null: only the category). */
const CATEGORIES: readonly (readonly [category: string, product: string | null])[] = [
  ["drinks", "chilled-sobolo"],
  ["drinks", "bottled-water"],
  ["sides", "sweet-fried-plantain"],
  ["soups", "goat-light-soup"],
  ["goat-meat", null],
  ["fried-rice", null],
  ["waakye", null],
];

interface Changed {
  /** Archived before the run, and since when. */
  offerings: { id: string; was: string }[];
  categories: { id: string; was: string }[];
  /** Added for the run. */
  assignments: { category: string; offering: string }[];
}

const FILE = path.join(import.meta.dirname, ".cache", "demo-shelf.json");

async function pending(): Promise<Changed> {
  try {
    return JSON.parse(await readFile(FILE, "utf8")) as Changed;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    return { offerings: [], categories: [], assignments: [] };
  }
}

async function putOut(changed: Changed): Promise<void> {
  // Shelves of store-site's own, left by a run that was killed.
  await sql("delete from public.categories where slug ~ '^e2e-shelf-[0-9a-f]{8}$'");
  const keep = async () => {
    await mkdir(path.dirname(FILE), { recursive: true });
    await writeFile(FILE, JSON.stringify(changed));
  };
  // Noted before the change is made: archiving again what is still archived does no harm.
  const offerings = await sql(
    `select o.id::text, o.archived_at::text as was from public.division_offerings o
     join public.products p on p.id = o.product_id join public.divisions d on d.id = o.division_id
     where o.status = 'archived' and d.code || '/' || p.slug = any($1)`,
    [PRODUCTS],
  );
  const categories = await sql(
    `select c.id::text, c.archived_at::text as was from public.categories c
     join public.divisions d on d.id = c.division_id
     where d.code = 'kitchen' and c.archived_at is not null and c.slug = any($1)`,
    [CATEGORIES.map(([category]) => category)],
  );
  const assignments = await sql(
    `select c.id::text as category, o.id::text as offering
     from unnest($1::text[], $2::text[]) x (category, product)
     join public.divisions d on d.code = 'kitchen'
     join public.categories c on c.division_id = d.id and c.slug = x.category
     join public.products p on p.slug = x.product
     join public.division_offerings o on o.product_id = p.id and o.division_id = d.id
     where not exists (select 1 from public.category_assignments a
                       where a.category_id = c.id and a.offering_id = o.id)`,
    [CATEGORIES.map(([category]) => category), CATEGORIES.map(([, product]) => product)],
  );
  if (offerings.rowCount || categories.rowCount || assignments.rowCount) {
    changed.offerings.push(...offerings.rows);
    changed.categories.push(...categories.rows);
    changed.assignments.push(...assignments.rows);
    await keep();
  }

  await sql("update public.division_offerings set status = 'active', archived_at = null where id = any($1::uuid[])", [
    offerings.rows.map((row) => row.id),
  ]);
  await sql("update public.categories set archived_at = null where id = any($1::uuid[])", [
    categories.rows.map((row) => row.id),
  ]);
  await sql(
    `insert into public.category_assignments (category_id, offering_id)
     select * from unnest($1::uuid[], $2::uuid[]) on conflict do nothing`,
    [assignments.rows.map((row) => row.category), assignments.rows.map((row) => row.offering)],
  );
}

async function putBack({ offerings, categories, assignments }: Changed): Promise<void> {
  await sql(
    `delete from public.category_assignments a using unnest($1::uuid[], $2::uuid[]) x (category, offering)
     where a.category_id = x.category and a.offering_id = x.offering`,
    [assignments.map((row) => row.category), assignments.map((row) => row.offering)],
  );
  await sql(
    `update public.categories c set archived_at = x.was
     from unnest($1::uuid[], $2::timestamptz[]) x (id, was) where c.id = x.id and c.archived_at is null`,
    [categories.map((row) => row.id), categories.map((row) => row.was)],
  );
  await sql(
    `update public.division_offerings o set status = 'archived', archived_at = x.was
     from unnest($1::uuid[], $2::timestamptz[]) x (id, was) where o.id = x.id and o.status <> 'archived'`,
    [offerings.map((row) => row.id), offerings.map((row) => row.was)],
  );
  await rm(FILE, { force: true });
}

export default async function demoShelf(): Promise<(() => Promise<void>) | undefined> {
  if (!IS_LOCAL) return;
  const changed = await pending();
  try {
    await putOut(changed);
  } catch (error) {
    // The projects that need no database (`visual`, `hosts`) run without one.
    if ((error as NodeJS.ErrnoException).code === "ECONNREFUSED") return;
    await putBack(changed);
    throw error;
  }
  return () => putBack(changed);
}
