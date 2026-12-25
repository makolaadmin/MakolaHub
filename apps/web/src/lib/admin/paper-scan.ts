/**
 * Turning a photo of a paper into a flat, clean page (ADR-112): find the page, pull its four
 * corners straight, and take the shadows off. Plain arithmetic on pixels, so it runs on the
 * person's own device and can be tested without a camera.
 */

export interface Pixels {
  /** Red, green, blue and alpha, a byte each, row by row. */
  readonly data: Uint8ClampedArray;
  readonly width: number;
  readonly height: number;
}

export interface Spot {
  readonly x: number;
  readonly y: number;
}

/** Top left, top right, bottom right, bottom left. */
export type Quad = readonly [Spot, Spot, Spot, Spot];

const luma = (d: Uint8ClampedArray, i: number) => (d[i]! * 77 + d[i + 1]! * 150 + d[i + 2]! * 29) >> 8;

const distance = (a: Spot, b: Spot) => Math.hypot(a.x - b.x, a.y - b.y);

function areaOf(q: Quad): number {
  let sum = 0;
  q.forEach((p, i) => {
    const n = q[(i + 1) % 4]!;
    sum += p.x * n.y - n.x * p.y;
  });
  return sum / 2;
}

/** The grey level that best splits a picture into dark and light (Otsu's method). */
function splitLevel(grey: Uint8Array): number {
  const counts = new Array<number>(256).fill(0);
  for (const g of grey) counts[g]!++;
  let all = 0;
  counts.forEach((n, g) => (all += n * g));
  let dark = 0;
  let darkSum = 0;
  let best = -1;
  let level = 128;
  for (let g = 0; g < 256; g++) {
    dark += counts[g]!;
    darkSum += counts[g]! * g;
    const light = grey.length - dark;
    if (dark === 0 || light === 0) continue;
    const gap = darkSum / dark - (all - darkSum) / light;
    const score = dark * light * gap * gap;
    if (score > best) {
      best = score;
      level = g;
    }
  }
  return level;
}

/**
 * The page in a small picture (about 320 pixels is plenty): the largest light area whose
 * outline is close to four straight sides. Null when nothing looks like one.
 */
export function findPage({ data, width, height }: Pixels): Quad | null {
  const size = width * height;
  const grey = new Uint8Array(size);
  for (let i = 0; i < size; i++) grey[i] = luma(data, i * 4);
  const level = splitLevel(grey);

  const seen = new Uint8Array(size);
  const queue = new Int32Array(size);
  let most = 0;
  let quad: Quad | null = null;
  for (let from = 0; from < size; from++) {
    if (seen[from] || grey[from]! <= level) continue;
    // Walk the whole light area, keeping its furthest point towards each corner.
    let head = 0;
    let tail = 0;
    queue[tail++] = from;
    seen[from] = 1;
    const at = [from, from, from, from];
    const far = [-Infinity, -Infinity, -Infinity, -Infinity];
    while (head < tail) {
      const i = queue[head++]!;
      const x = i % width;
      const y = (i - x) / width;
      const lean = [-(x + y), x - y, x + y, y - x];
      for (let k = 0; k < 4; k++) {
        if (lean[k]! <= far[k]!) continue;
        far[k] = lean[k]!;
        at[k] = i;
      }
      const next = [x > 0 ? i - 1 : -1, x < width - 1 ? i + 1 : -1, y > 0 ? i - width : -1, i + width];
      for (const n of next) {
        if (n < 0 || n >= size || seen[n] || grey[n]! <= level) continue;
        seen[n] = 1;
        queue[tail++] = n;
      }
    }
    if (tail <= most) continue;
    most = tail;
    const [a, b, c, d] = at.map((i) => ({ x: i % width, y: Math.floor(i / width) }));
    quad = [a!, b!, c!, d!];
  }
  if (!quad) return null;
  const area = areaOf(quad);
  const share = area / size;
  // Print takes a little out of the page; a lamp or a table fills its four corners badly.
  const filled = most / Math.max(1, area);
  return share > 0.15 && share < 0.97 && filled > 0.7 && filled < 1.15 ? quad : null;
}

export const wholeOf = ({ width, height }: Pick<Pixels, "width" | "height">): Quad => [
  { x: 0, y: 0 },
  { x: width - 1, y: 0 },
  { x: width - 1, y: height - 1 },
  { x: 0, y: height - 1 },
];

/** Where each point of a 1 × 1 square lands in the four corners (a projective map). */
function squareTo([a, b, c, d]: Quad) {
  const dx1 = b.x - c.x;
  const dx2 = d.x - c.x;
  const sx = a.x - b.x + c.x - d.x;
  const dy1 = b.y - c.y;
  const dy2 = d.y - c.y;
  const sy = a.y - b.y + c.y - d.y;
  const under = dx1 * dy2 - dx2 * dy1 || 1;
  const g = (sx * dy2 - dx2 * sy) / under;
  const h = (dx1 * sy - sx * dy1) / under;
  const m = [b.x - a.x + g * b.x, d.x - a.x + h * d.x, a.x, b.y - a.y + g * b.y, d.y - a.y + h * d.y, a.y] as const;
  return (u: number, v: number): Spot => {
    const w = g * u + h * v + 1;
    return { x: (m[0] * u + m[1] * v + m[2]) / w, y: (m[3] * u + m[4] * v + m[5]) / w };
  };
}

/** The page seen from straight above, its long side at most `longest` pixels. */
export function flatten(source: Pixels, quad: Quad, longest = 2000): Pixels {
  const [a, b, c, d] = quad;
  const wide = Math.max(distance(a, b), distance(d, c));
  const tall = Math.max(distance(a, d), distance(b, c));
  const scale = Math.min(1, longest / Math.max(wide, tall, 1));
  const width = Math.max(1, Math.round(wide * scale));
  const height = Math.max(1, Math.round(tall * scale));
  const out = new Uint8ClampedArray(width * height * 4);
  const land = squareTo(quad);
  const from = source.data;
  const lastX = source.width - 1;
  const lastY = source.height - 1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const p = land((x + 0.5) / width, (y + 0.5) / height);
      const px = Math.min(lastX, Math.max(0, p.x));
      const py = Math.min(lastY, Math.max(0, p.y));
      const x0 = Math.floor(px);
      const y0 = Math.floor(py);
      const fx = px - x0;
      const fy = py - y0;
      const top = (y0 * source.width + x0) * 4;
      const right = x0 < lastX ? 4 : 0;
      const down = y0 < lastY ? source.width * 4 : 0;
      const to = (y * width + x) * 4;
      for (let k = 0; k < 3; k++) {
        const i = top + k;
        out[to + k] =
          (from[i]! * (1 - fx) + from[i + right]! * fx) * (1 - fy) +
          (from[i + down]! * (1 - fx) + from[i + down + right]! * fx) * fy;
      }
      out[to + 3] = 255;
    }
  }
  return { data: out, width, height };
}

/**
 * The paper made white and the ink kept: each part of the page is compared with the brightest
 * tone around it, which is the paper there, in light or in shadow.
 */
export function cleanPage({ data, width, height }: Pixels): Pixels {
  const cell = Math.max(8, Math.round(Math.max(width, height) / 48));
  const cols = Math.ceil(width / cell);
  const rows = Math.ceil(height / cell);
  const paper = new Float32Array(cols * rows);
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const tones: number[] = [];
      for (let y = r * cell; y < Math.min(height, (r + 1) * cell); y += 2) {
        for (let x = c * cell; x < Math.min(width, (c + 1) * cell); x += 2) tones.push(luma(data, (y * width + x) * 4));
      }
      tones.sort((p, q) => p - q);
      paper[r * cols + c] = tones[Math.floor(tones.length * 0.9)] ?? 255;
    }
  }
  // A cell full of ink takes its paper from the cells beside it; then the steps are smoothed.
  const around = (values: Float32Array, pick: (near: number[]) => number) =>
    values.map((_, i) => {
      const c = i % cols;
      const r = Math.floor(i / cols);
      const near: number[] = [];
      for (let y = Math.max(0, r - 1); y <= Math.min(rows - 1, r + 1); y++) {
        for (let x = Math.max(0, c - 1); x <= Math.min(cols - 1, c + 1); x++) near.push(values[y * cols + x]!);
      }
      return pick(near);
    });
  const smooth = around(
    around(paper, (near) => Math.max(...near)),
    (near) => near.reduce((sum, n) => sum + n, 0) / near.length,
  );

  const out = new Uint8ClampedArray(data.length);
  for (let y = 0; y < height; y++) {
    const gy = Math.min(rows - 1, Math.max(0, y / cell - 0.5));
    const r0 = Math.floor(gy);
    const r1 = Math.min(rows - 1, r0 + 1);
    for (let x = 0; x < width; x++) {
      const gx = Math.min(cols - 1, Math.max(0, x / cell - 0.5));
      const c0 = Math.floor(gx);
      const c1 = Math.min(cols - 1, c0 + 1);
      const fx = gx - c0;
      const fy = gy - r0;
      const white =
        (smooth[r0 * cols + c0]! * (1 - fx) + smooth[r0 * cols + c1]! * fx) * (1 - fy) +
        (smooth[r1 * cols + c0]! * (1 - fx) + smooth[r1 * cols + c1]! * fx) * fy;
      const i = (y * width + x) * 4;
      for (let k = 0; k < 3; k++) {
        // Paper ends at white; ink gets a little darker.
        const tone = data[i + k]! / Math.max(48, white);
        out[i + k] = 255 * Math.min(1, Math.max(0, (tone - 0.12) / 0.8));
      }
      out[i + 3] = 255;
    }
  }
  return { data: out, width, height };
}

/** A quarter turn to the right. */
export function turnPage({ data, width, height }: Pixels): Pixels {
  const from = new Uint32Array(data.buffer, data.byteOffset, width * height);
  const out = new Uint32Array(width * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) out[x * height + (height - 1 - y)] = from[y * width + x]!;
  }
  return { data: new Uint8ClampedArray(out.buffer), width: height, height: width };
}
