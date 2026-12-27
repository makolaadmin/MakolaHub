import { readdirSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  cardViews,
  LIMITS,
  linkHref,
  ORIGINAL,
  ORIGINAL_LANDING,
  pictureSrc,
  problemsOf,
  resolveLinks,
  shownMiddle,
  toLanding,
  type Landing,
  type LandingCategory,
  type LandingSections,
  type SectionKey,
} from "./landing";

const places = {
  market: "https://makola.test/",
  kitchen: "https://kitchen.makola.test/",
  store: "https://store.makola.test/",
  pictures: "https://files.test/product-images/",
};
const category = (key: string, more: Partial<LandingCategory> = {}): LandingCategory => ({
  key,
  name: "Beef",
  photo: null,
  itemPhoto: null,
  stocked: true,
  ...more,
});
const landing = (sections: Partial<LandingSections> = {}, categories: string[] | null = null): Landing => ({
  ...ORIGINAL_LANDING,
  sections: { ...ORIGINAL, ...sections },
  categories,
});

describe("the landing page's settings", () => {
  it("are the original ones until a part is saved", () => {
    expect(toLanding(null)).toEqual(ORIGINAL_LANDING);
    const saved = toLanding({
      sections: { header: { content: { tagline: null, links: [] }, version: 3 } },
      categories: ["kitchen/beef"],
    });
    expect(saved.sections.header).toEqual({ tagline: null, links: [] });
    expect(saved.sections.hero).toEqual(ORIGINAL.hero);
    expect(saved.versions).toMatchObject({ header: 3, hero: 0 });
    expect(saved.categories).toEqual(["kitchen/beef"]);
  });

  it("start within their own rules, with pictures that exist", () => {
    for (const key of Object.keys(ORIGINAL) as SectionKey[]) expect(problemsOf(key, ORIGINAL[key])).toEqual({});
    expect(ORIGINAL.categories.items.length).toBeLessThanOrEqual(LIMITS.tiles);
    expect(ORIGINAL.search.description.length).toBeLessThanOrEqual(LIMITS.searchDescription);
    const files = readdirSync(path.join(__dirname, "../../../public/media/landing"));
    const used = JSON.stringify(ORIGINAL).match(/media:[^"]+/g)!;
    expect(used.map((m) => m.slice(6)).filter((f) => !files.includes(f))).toEqual([]);
  });

  it("keep the middle in order, without what is off", () => {
    expect(shownMiddle({ layout: { order: ["banner", "favorites", "categories"], off: ["favorites"] } })).toEqual([
      "banner",
      "categories",
    ]);
  });
});

describe("a link", () => {
  it("opens a site, a page, a part, a category or an address", () => {
    const to = (name: string, away = false) => linkHref(name, landing(), places, away);
    expect(to("page:store")).toBe("https://store.makola.test/");
    expect(to("page:faq")).toBe("/faq");
    expect(to("page:faq", true)).toBe("https://makola.test/faq");
    expect(to("section:favorites")).toBe("#products");
    expect(to("section:visit", true)).toBe("https://makola.test/#visit");
    expect(to("category:kitchen/beef")).toBe("https://kitchen.makola.test/#beef");
    expect(to("category:store/snacks")).toBe("https://store.makola.test/category/snacks");
    expect(to("https://example.com/a?b=c:d")).toBe("https://example.com/a?b=c:d");
    expect(to("page:elsewhere")).toBeNull();
    expect(to("javascript:alert(1)")).toBeNull();
  });

  it("is left out when it leads to nothing on show", () => {
    const page = landing({ layout: { order: ORIGINAL.layout.order, off: ["favorites"] } }, ["kitchen/beef"]);
    const links = [
      { label: "Favorites", to: "section:favorites" },
      { label: "Beef", to: "category:kitchen/beef" },
      { label: "Goat", to: "category:kitchen/goat" },
      { label: "Visit", to: "section:visit" },
    ];
    expect(resolveLinks(links, page, places).map((l) => l.label)).toEqual(["Beef", "Visit"]);
  });
});

describe("a category card", () => {
  const card = { category: "kitchen/beef", photo: null, zoom: true };
  const one = (photo: string | null, more?: Partial<LandingCategory>) =>
    cardViews([{ ...card, photo }], [category("kitchen/beef", more)], places)[0];

  it("shows the page's photo, else the category's, else the site's, else a product's", () => {
    const all = { photo: "own.webp", itemPhoto: "item.webp" };
    expect(one("landing/x.webp", all)).toMatchObject({ src: `${places.pictures}landing/x.webp`, zoom: true });
    expect(one("media:suya.jpg", all)).toMatchObject({ src: "own.webp", zoom: false });
    expect(one("media:suya.jpg", { itemPhoto: "item.webp" })).toMatchObject({ src: "/media/landing/suya.jpg" });
    expect(one(null, { itemPhoto: "item.webp" })).toMatchObject({ src: "item.webp", zoom: false });
    expect(one(null)).toMatchObject({ src: null });
  });

  it("is left out when its category is hidden or empty, and stays while the catalogue cannot be read", () => {
    expect(one(null, { stocked: false })).toBeUndefined();
    expect(cardViews([card], [], places)).toEqual([]);
    expect(cardViews([{ ...card, category: "" }], null, places)).toEqual([]);
    expect(cardViews([{ ...card, category: "store/meat-fish" }], null, places)[0]).toMatchObject({
      name: "Meat Fish",
      division: "store",
    });
  });

  it("shows a photo just chosen", () => {
    expect(pictureSrc("blob:https://admin.test/1", places)).toBe("blob:https://admin.test/1");
  });
});

describe("the editor's checks", () => {
  it("name each field that needs something", () => {
    expect(
      problemsOf("hero", {
        ...ORIGINAL.hero,
        title: " ",
        background: "photos",
        buttons: [
          { label: "", to: "" },
          { label: "Ours", to: "https://" },
        ],
      }),
    ).toEqual({
      title: "Enter the heading",
      photos: "Add a photo",
      "buttons.0.label": "Enter the words",
      "buttons.0.to": "Choose what it opens",
      "buttons.1.to": "Enter an address that starts with https://",
    });
    expect(problemsOf("favorites", { ...ORIGINAL.favorites, items: [] })).toHaveProperty("items");
    const beef = { category: "kitchen/beef", photo: null, zoom: false };
    expect(problemsOf("categories", { title: "Shop", items: [beef, beef, { ...beef, category: "" }] })).toEqual({
      "items.1.category": "This category is already in the list",
      "items.2.category": "Choose a category",
    });
  });
});
