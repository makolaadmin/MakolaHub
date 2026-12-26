import { beforeAll, describe, expect, it, vi } from "vitest";
import { advertHref, toAdverts, toLiveAdverts } from "./adverts";

const urlOf = (path: string) => `https://cdn.test/${path}`;

beforeAll(() => {
  vi.stubEnv("NEXT_PUBLIC_MAKOLA_APP_ENV", "development");
  vi.stubEnv("NEXT_PUBLIC_MAKOLA_ROOT_DOMAIN", "localhost:3000");
  vi.stubEnv("NEXT_PUBLIC_MAKOLA_URL_SCHEME", "http");
});

describe("live adverts (ADR-136)", () => {
  it("reads the pop-up and the flyers, with their pictures' addresses and sizes", () => {
    const live = toLiveAdverts(
      {
        popup: {
          id: "a1",
          style: "popup",
          alt_text: "Jollof Friday",
          wide_path: "adverts/w.webp",
          wide_width: 1600,
          wide_height: 900,
          phone_path: "adverts/p.webp",
          phone_width: 1080,
          phone_height: 1920,
          link: { kind: "dish", division: "kitchen", slug: "jollof-rice" },
        },
        flyers: [
          {
            id: "a2",
            style: "flyer",
            alt_text: "Open late",
            wide_path: "adverts/f.webp",
            wide_width: 800,
            wide_height: 1000,
          },
        ],
      },
      urlOf,
    );
    expect(live.popup).toMatchObject({
      altText: "Jollof Friday",
      wide: { url: "https://cdn.test/adverts/w.webp", width: 1600, height: 900 },
      phone: { url: "https://cdn.test/adverts/p.webp", width: 1080, height: 1920 },
      link: { kind: "dish", slug: "jollof-rice" },
    });
    expect(live.flyers).toHaveLength(1);
    expect(live.flyers[0]).toMatchObject({ phone: null, link: null });
  });

  it("shows nothing when there is nothing", () => {
    expect(toLiveAdverts(null, urlOf)).toEqual({ popup: null, flyers: [] });
    expect(toLiveAdverts({ popup: null, flyers: [] }, urlOf)).toEqual({ popup: null, flyers: [] });
  });

  it("keeps a link only when it is one it knows", () => {
    const read = (link: unknown) =>
      toLiveAdverts({ popup: { id: "a", wide_path: "adverts/w.webp", link }, flyers: [] }, urlOf).popup?.link;
    expect(read({ kind: "url", url: "javascript:alert(1)" })).toBeNull();
    expect(read({ kind: "page", page: "admin" })).toBeNull();
    expect(read({ kind: "url", url: "https://example.com/event" })).toEqual({
      kind: "url",
      url: "https://example.com/event",
    });
  });
});

describe("advertHref", () => {
  it("builds each address from the app registry", () => {
    expect(advertHref({ kind: "dish", division: "kitchen", slug: "jollof-rice" })).toBe(
      "http://kitchen.localhost:3000/menu/jollof-rice",
    );
    expect(advertHref({ kind: "category", division: "kitchen", slug: "grill" })).toBe(
      "http://kitchen.localhost:3000/#grill",
    );
    expect(advertHref({ kind: "category", division: "store", slug: "rice" })).toBe(
      "http://store.localhost:3000/category/rice",
    );
    expect(advertHref({ kind: "page", page: "faq" })).toBe("http://localhost:3000/faq");
    expect(advertHref({ kind: "page", page: "sign_up" })).toBe("http://localhost:3000/sign-up");
    expect(advertHref({ kind: "page", page: "store" })).toBe("http://store.localhost:3000/");
    expect(advertHref(null)).toBeNull();
  });
});

describe("adverts in Admin", () => {
  it("reads who may change them and each advert", () => {
    const data = toAdverts(
      {
        can_manage_kitchen: true,
        can_manage_all: false,
        adverts: [
          {
            id: "a1",
            name: "March",
            style: "popup",
            placement: "both",
            alt_text: "March deals",
            wide_path: "adverts/w.webp",
            wide_width: 1600,
            wide_height: 900,
            link_kind: "page",
            link_page: "faq",
            is_active: true,
            state: "live",
            can_manage: false,
          },
        ],
        dishes: [],
        categories: [{ id: "c1", name: "Rice", division: "store" }],
      },
      urlOf,
    );
    expect(data.canManageKitchen).toBe(true);
    expect(data.canManageAll).toBe(false);
    expect(data.adverts[0]).toMatchObject({ placement: "both", linkPage: "faq", canManage: false, phone: null });
    expect(data.categories[0]?.division).toBe("store");
  });
});
