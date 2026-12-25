import { describe, expect, it } from "vitest";
import { cleanPage, findPage, flatten, turnPage, wholeOf, type Pixels, type Quad } from "./paper-scan";

function picture(width: number, height: number, tone: (x: number, y: number) => number): Pixels {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) data.set([tone(x, y), tone(x, y), tone(x, y), 255], (y * width + x) * 4);
  }
  return { data, width, height };
}
const inside = (q: Quad, x: number, y: number) =>
  q.every((p, i) => {
    const n = q[(i + 1) % 4]!;
    return (n.x - p.x) * (y - p.y) - (n.y - p.y) * (x - p.x) >= 0;
  });
const at = (p: Pixels, x: number, y: number) => p.data[(y * p.width + x) * 4]!;

// A page lying askew on a dark table, with two lines of print.
const askew: Quad = [
  { x: 60, y: 30 },
  { x: 250, y: 48 },
  { x: 236, y: 210 },
  { x: 40, y: 190 },
];
const photo = picture(320, 240, (x, y) =>
  inside(askew, x, y) ? (y % 60 < 4 && x > 90 && x < 200 ? 40 : 215) : 60 + (x % 7),
);

describe("the invoice scanner (ADR-112)", () => {
  it("finds a page lying askew, to a few pixels", () => {
    const found = findPage(photo)!;
    expect(found).not.toBeNull();
    found.forEach((p, i) => {
      expect(Math.hypot(p.x - askew[i]!.x, p.y - askew[i]!.y)).toBeLessThan(5);
    });
  });

  it("finds none in an even picture, or in a small light spot", () => {
    expect(findPage(picture(120, 90, () => 130))).toBeNull();
    expect(findPage(picture(120, 90, (x, y) => (Math.hypot(x - 60, y - 45) < 8 ? 240 : 30)))).toBeNull();
  });

  it("pulls it straight: the table is gone and the page fills the picture", () => {
    const flat = flatten(photo, askew);
    expect(flat.width).toBeGreaterThan(180);
    expect(flat.height).toBeGreaterThan(150);
    for (const [x, y] of [
      [3, 3],
      [flat.width - 4, 3],
      [flat.width - 4, flat.height - 4],
      [3, flat.height - 4],
    ] as const) {
      expect(at(flat, x, y)).toBeGreaterThan(180);
    }
  });

  it("keeps the long side within the limit, and a whole photo as it is", () => {
    expect(Math.max(flatten(photo, askew, 100).width, flatten(photo, askew, 100).height)).toBe(100);
    const whole = flatten(photo, wholeOf(photo));
    expect([whole.width, whole.height]).toEqual([319, 239]);
  });

  it("takes a shadow off and keeps the ink", () => {
    // Lit on the left, in shadow on the right; ink a third as bright as its paper.
    const shaded = picture(300, 200, (x, y) => (230 - x * 0.4) * (y % 40 < 3 ? 0.3 : 1));
    const clean = cleanPage(shaded);
    expect(at(clean, 10, 20)).toBeGreaterThan(245);
    expect(at(clean, 290, 20)).toBeGreaterThan(245);
    expect(at(clean, 10, 41)).toBeLessThan(110);
    expect(at(clean, 290, 41)).toBeLessThan(110);
  });

  it("turns a page to the right", () => {
    const turned = turnPage(picture(3, 2, (x, y) => y * 3 + x));
    expect([turned.width, turned.height]).toEqual([2, 3]);
    expect([at(turned, 0, 0), at(turned, 1, 0), at(turned, 0, 2)]).toEqual([3, 0, 5]);
  });
});
