// Copies the barcode reader's WebAssembly file into the app's public media (ADR-128), so
// room checks read labels on iPhones and iPads with a file served by Makola itself: the
// admin host's CSP allows no outside script or fetch, and the package would otherwise fetch
// it from a CDN. Run after changing the zxing-wasm version (`pnpm vendor:zxing`); a unit
// test (asset-check-reader.test.ts) fails while the copy and the installed package differ.
import { copyFileSync, mkdirSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const web = join(root, "apps", "web");
const require = createRequire(join(web, "package.json"));
// The package exports the file itself, not its package.json: the version is two folders up.
const source = require.resolve("zxing-wasm/reader/zxing_reader.wasm");
const { version } = JSON.parse(readFileSync(join(dirname(source), "..", "..", "package.json"), "utf8"));
const base = join(web, "public", "media", "vendor", "zxing-wasm");
mkdirSync(join(base, version), { recursive: true });
copyFileSync(source, join(base, version, "zxing_reader.wasm"));
// Only the version in use is kept.
for (const old of readdirSync(base)) {
  if (old !== version) rmSync(join(base, old), { recursive: true, force: true });
}
console.log(`vendor:zxing: public/media/vendor/zxing-wasm/${version}/zxing_reader.wasm`);
