/**
 * Reads asset labels from the camera during a room check (ADR-128). The browser's own
 * `BarcodeDetector` when it reads QR codes (Chrome on Android, macOS and ChromeOS); otherwise
 * zxing-wasm's reader (iPhone and iPad, Firefox, Chrome on Windows), loaded only when a check
 * opens its camera. Its WebAssembly file is Makola's own copy under /media (the admin CSP
 * allows no outside fetch); `pnpm vendor:zxing` refreshes it and asset-check-reader.test.ts
 * fails while the copy and the installed package differ.
 */

export const READER_WASM_DIR = "/media/vendor/zxing-wasm";

export function readerWasmUrl(version: string): string {
  return `${READER_WASM_DIR}/${version}/zxing_reader.wasm`;
}

export interface LabelReader {
  readonly kind: "native" | "wasm";
  /** The text of every QR code in the video's current frame. */
  read(video: HTMLVideoElement): Promise<string[]>;
}

interface NativeDetector {
  detect(source: HTMLVideoElement): Promise<Array<{ rawValue: string }>>;
}
interface NativeDetectorClass {
  new (options: { formats: string[] }): NativeDetector;
  getSupportedFormats?: () => Promise<string[]>;
}

/** The longest side of a frame given to the WebAssembly reader: enough for a label at arm's length. */
const WASM_FRAME = 1280;

export async function openLabelReader(): Promise<LabelReader> {
  const Native = (globalThis as { BarcodeDetector?: NativeDetectorClass }).BarcodeDetector;
  if (Native) {
    try {
      const formats = (await Native.getSupportedFormats?.()) ?? [];
      if (formats.includes("qr_code")) {
        const detector = new Native({ formats: ["qr_code"] });
        return {
          kind: "native",
          read: async (video) => (await detector.detect(video)).map((b) => b.rawValue).filter(Boolean),
        };
      }
    } catch {
      // A detector that cannot say what it reads is not used.
    }
  }

  const zxing = await import("zxing-wasm/reader");
  await zxing.prepareZXingModule({
    overrides: {
      locateFile: (path: string, prefix: string) =>
        path.endsWith(".wasm") ? readerWasmUrl(zxing.ZXING_WASM_VERSION) : prefix + path,
    },
    fireImmediately: true,
  });
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d", { willReadFrequently: true });
  return {
    kind: "wasm",
    read: async (video) => {
      const width = video.videoWidth;
      const height = video.videoHeight;
      if (!width || !height || !context) return [];
      const scale = Math.min(1, WASM_FRAME / Math.max(width, height));
      canvas.width = Math.round(width * scale);
      canvas.height = Math.round(height * scale);
      context.drawImage(video, 0, 0, canvas.width, canvas.height);
      const image = context.getImageData(0, 0, canvas.width, canvas.height);
      const results = await zxing.readBarcodes(image, { formats: ["QRCode"], tryHarder: true, maxNumberOfSymbols: 4 });
      return results.filter((r) => r.isValid && r.text).map((r) => r.text);
    },
  };
}
