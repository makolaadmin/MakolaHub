import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { ZXING_WASM_SHA256, ZXING_WASM_VERSION } from "zxing-wasm/reader";
import { READER_WASM_DIR, readerWasmUrl } from "./asset-check-reader";

const publicDir = fileURLToPath(new URL("../../../public", import.meta.url));

describe("the label reader's own copy of zxing-wasm (ADR-128)", () => {
  it("is the installed version's file, byte for byte (run pnpm vendor:zxing after an upgrade)", () => {
    const file = readFileSync(`${publicDir}${readerWasmUrl(ZXING_WASM_VERSION)}`);
    expect(createHash("sha256").update(file).digest("hex")).toBe(ZXING_WASM_SHA256);
  });

  it("keeps only that version", () => {
    expect(readdirSync(`${publicDir}${READER_WASM_DIR}`)).toEqual([ZXING_WASM_VERSION]);
  });

  it("is served under /media, which the proxy passes through on every host", () => {
    expect(readerWasmUrl("3.1.9")).toBe("/media/vendor/zxing-wasm/3.1.9/zxing_reader.wasm");
  });
});
