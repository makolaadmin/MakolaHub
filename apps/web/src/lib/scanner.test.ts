import { describe, expect, it } from "vitest";
import { ScanReader } from "./scanner";

/** Types `text` with `gap` between the keys; the time of the last one. */
function type(reader: ScanReader, text: string, from: number, gap: number): number {
  [...text].forEach((char, i) => reader.key(char, from + i * gap));
  return from + (text.length - 1) * gap;
}

describe("ScanReader", () => {
  it("reads a quick code ended by a key, also from a slow wireless scanner", () => {
    for (const gap of [1, 10, 70]) {
      const reader = new ScanReader();
      const last = type(reader, "036000291452", 1000, gap);
      expect(reader.end(last + gap), `${gap} ms`).toBe("036000291452");
    }
  });

  it("leaves a hand alone, a very quick one too", () => {
    const reader = new ScanReader();
    let last = type(reader, "036000291452", 1000, 85);
    expect(reader.end(last + 85)).toBeNull();
    // Seven digits on the number keys.
    last = type(reader, "5550142", 5000, 50);
    expect(reader.end(last + 50)).toBeNull();
    // Too short to be a code, however fast.
    last = type(reader, "10000", 9000, 5);
    expect(reader.end(last + 5)).toBeNull();
    expect(reader.end(9500)).toBeNull();
  });

  it("takes a word that comes at once for a word", () => {
    const reader = new ScanReader();
    let last = type(reader, "ZL88412099", 1000, 2);
    expect(reader.end(last + 2)).toBeNull();
    last = type(reader, "88412099a", 3000, 2);
    expect(reader.end(last + 2)).toBeNull();
  });

  it("keeps what was typed before the scan out of the code", () => {
    const reader = new ScanReader();
    expect(reader.key("7", 1000)).toBe(true);
    expect(reader.key("4", 1200)).toBe(true);
    expect(reader.key("0", 1205)).toBe(false);
    const last = type(reader, "06381333931", 1210, 5);
    expect(reader.end(last + 5)).toBe("4006381333931");
  });

  it("ends a whole barcode by silence, and nothing else", () => {
    const reader = new ScanReader();
    type(reader, "4006381333931", 1000, 5);
    expect(reader.silence()).toBe("4006381333931");
    type(reader, "4006381333932", 3000, 5);
    expect(reader.silence()).toBeNull();
    type(reader, "7135550142", 5000, 1);
    expect(reader.silence()).toBeNull();
    expect(reader.silence()).toBeNull();
  });

  it("knows the second Enter of one scan, and gives the next scan its own", () => {
    const reader = new ScanReader();
    expect(reader.trails(0)).toBe(false);
    let last = type(reader, "4006381333931", 1000, 5);
    expect(reader.end(last + 5)).toBe("4006381333931");
    expect(reader.trails(last + 10)).toBe(true);
    expect(reader.trails(last + 400)).toBe(false);
    last = type(reader, "4006381333931", last + 20, 5);
    expect(reader.end(last + 5)).toBe("4006381333931");
  });
});
