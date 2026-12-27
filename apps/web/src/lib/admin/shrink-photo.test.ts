import { describe, expect, it } from "vitest";
import { fitPhotos, sendSize } from "./shrink-photo";

const photo = (name: string, bytes: number) => new File([new Uint8Array(bytes)], name, { type: "image/jpeg" });
/** A stand-in for the browser's encoder: the lower the quality, the smaller the file. */
const make = async (file: File, quality: number) => photo(file.name, Math.round(file.size * quality * 0.1));

describe("pictures of one save", () => {
  it("sends each kind no larger than the server keeps it, and never larger than it was", () => {
    expect(sendSize(4032, 3024, "product")).toEqual({ width: 1200, height: 900 });
    expect(sendSize(4032, 3024, "landingTop")).toEqual({ width: 2000, height: 1500 });
    expect(sendSize(4032, 3024, "paper")).toEqual({ width: 2400, height: 1800 });
    expect(sendSize(800, 600, "product")).toEqual({ width: 800, height: 600 });
  });

  it("keeps the side a long thin picture needs", () => {
    expect(sendSize(4000, 800, "product")).toEqual({ width: 1500, height: 300 });
    expect(sendSize(8000, 800, "banner")).toEqual({ width: 5000, height: 500 });
    expect(sendSize(4000, 400, "logo")).toEqual({ width: 600, height: 60 });
  });

  it("leaves pictures alone that already fit", async () => {
    const form = new FormData();
    form.append("photo", photo("small.jpg", 900));
    expect(await fitPhotos(form, "product", { make, most: 1000, each: 1000 })).toBe(form);
  });

  it("keeps every field in its order, a pack without a photo too", async () => {
    const form = new FormData();
    form.append("name", "Rice");
    form.append("photo", photo("main.jpg", 5000));
    form.append("sizePhoto", photo("", 0));
    form.append("sizePhoto", photo("large.jpg", 5000));
    const fitted = (await fitPhotos(form, "product", { make, most: 1000 }))!;
    expect([...fitted.keys()]).toEqual(["name", "photo", "sizePhoto", "sizePhoto"]);
    expect(fitted.get("name")).toBe("Rice");
    expect(fitted.getAll("sizePhoto").map((f) => (f as File).size)).toEqual([0, 450]);
  });

  it("lowers the quality only as far as it must, and says when nothing fits", async () => {
    const form = new FormData();
    for (let i = 0; i < 10; i++) form.append("morePhoto", photo(`${i}.jpg`, 1000));
    const total = async (most: number) =>
      (await fitPhotos(form, "product", { make, most }))
        ?.getAll("morePhoto")
        .reduce((sum, f) => sum + (f as File).size, 0);
    expect(await total(1000)).toBe(900);
    expect(await total(800)).toBe(750);
    expect(await total(100)).toBeUndefined();
  });

  it("makes one file smaller that the server alone would refuse", async () => {
    const form = new FormData();
    form.append("logo", photo("logo.png", 900));
    const fitted = await fitPhotos(form, "logo", { make, most: 1000, each: 800 });
    expect((fitted!.get("logo") as File).size).toBe(81);
  });
});
