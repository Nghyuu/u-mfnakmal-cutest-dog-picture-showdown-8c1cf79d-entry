// "Pup in the Sun" — a cute golden-retriever puppy portrait, drawn procedurally.
// Node 22, stdlib only. Writes ONE 1024x1024 PNG to $MAKEFUN_OUTPUT_DIR/entry.png.
// No network, no external files, no copied images: every pixel is computed here.

import { mkdirSync, writeFileSync, chmodSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { deflateSync } from "node:zlib";

const W = 1024;
const H = 1024;

// ---------------------------------------------------------------------------
// PNG encoder (hand-written: CRC32 + zlib deflate, stdlib only)
// ---------------------------------------------------------------------------

const CRC_TABLE: Uint32Array = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type: string, data: Buffer): Buffer {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4, "ascii");
  data.copy(out, 8);
  out.writeUInt32BE(crc32(out.subarray(4, 8 + data.length)), 8 + data.length);
  return out;
}

function encodePng(rgba: Uint8ClampedArray, width: number, height: number): Buffer {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // color type RGBA
  ihdr[10] = 0; // compression
  ihdr[11] = 0; // filter
  ihdr[12] = 0; // interlace
  // Raw scanlines: one filter byte (0 = none) per row, then RGBA pixels.
  const raw = Buffer.alloc(height * (1 + width * 4));
  for (let y = 0; y < height; y++) {
    const rowStart = y * (1 + width * 4);
    raw[rowStart] = 0;
    Buffer.from(rgba.buffer, y * width * 4, width * 4).copy(raw, rowStart + 1);
  }
  const idat = deflateSync(raw, { level: 9 });
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", idat),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

// ---------------------------------------------------------------------------
// Tiny RGBA canvas with soft-edged shape painting
// ---------------------------------------------------------------------------

type RGB = [number, number, number];

const canvas = new Uint8ClampedArray(W * H * 4);

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function smoothstep(a: number, b: number, x: number): number {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

// Source-over blend of a colour at coverage `alpha` onto pixel (x, y).
function blend(x: number, y: number, r: number, g: number, b: number, alpha: number): void {
  if (alpha <= 0 || x < 0 || y < 0 || x >= W || y >= H) return;
  if (alpha > 1) alpha = 1;
  const i = (y * W + x) * 4;
  const inv = 1 - alpha;
  canvas[i] = Math.round(r * alpha + canvas[i] * inv);
  canvas[i + 1] = Math.round(g * alpha + canvas[i + 1] * inv);
  canvas[i + 2] = Math.round(b * alpha + canvas[i + 2] * inv);
  canvas[i + 3] = 255;
}

// Soft ellipse: alpha fades from 1 inside to 0 across a ~2% rim.
function ellipse(cx: number, cy: number, rx: number, ry: number, color: RGB, alpha: number, rot = 0): void {
  const cos = Math.cos(rot);
  const sin = Math.sin(rot);
  const x0 = Math.max(0, Math.floor(cx - rx - 4));
  const x1 = Math.min(W - 1, Math.ceil(cx + rx + 4));
  const y0 = Math.max(0, Math.floor(cy - ry - 4));
  const y1 = Math.min(H - 1, Math.ceil(cy + ry + 4));
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const dx = x + 0.5 - cx;
      const dy = y + 0.5 - cy;
      const lx = dx * cos + dy * sin;
      const ly = -dx * sin + dy * cos;
      const t = Math.sqrt((lx / rx) * (lx / rx) + (ly / ry) * (ly / ry));
      const a = alpha * (1 - smoothstep(0.985, 1.0, t));
      blend(x, y, color[0], color[1], color[2], a);
    }
  }
}

// Soft circle (ellipse with equal radii).
function circle(cx: number, cy: number, r: number, color: RGB, alpha: number): void {
  ellipse(cx, cy, r, r, color, alpha);
}

// Soft triangle with anti-aliased edges (barycentric sign test + edge distance).
function triangle(ax: number, ay: number, bx: number, by: number, cx: number, cy: number, color: RGB, alpha: number): void {
  const x0 = Math.max(0, Math.floor(Math.min(ax, bx, cx) - 3));
  const x1 = Math.min(W - 1, Math.ceil(Math.max(ax, bx, cx) + 3));
  const y0 = Math.max(0, Math.floor(Math.min(ay, by, cy) - 3));
  const y1 = Math.min(H - 1, Math.ceil(Math.max(ay, by, cy) + 3));
  const d = (ax - cx) * (by - cy) - (bx - cx) * (ay - cy);
  const feather = 2.5;
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const px = x + 0.5;
      const py = y + 0.5;
      const s = ((px - cx) * (by - cy) - (bx - cx) * (py - cy)) / d;
      const t = ((ax - cx) * (py - cy) - (px - cx) * (ay - cy)) / d;
      const u = 1 - s - t;
      if (s < 0 || t < 0 || u < 0) continue;
      // Distance to the nearest edge (approx: barycentric * opposite altitude).
      const hA = Math.abs((bx - cx) * (ay - cy) - (ax - cx) * (by - cy)) / Math.hypot(bx - cx, by - cy);
      const hB = Math.abs((ax - cx) * (by - cy) - (bx - cx) * (ay - cy)) / Math.hypot(ax - cx, ay - cy);
      const hC = Math.abs((bx - ax) * (cy - ay) - (cx - ax) * (by - ay)) / Math.hypot(bx - ax, by - ay);
      const edge = Math.min(s * hA, t * hB, u * hC);
      blend(x, y, color[0], color[1], color[2], alpha * smoothstep(0, feather, edge));
    }
  }
}

// Thick arc segment: distance to a circle of radius r, within an angle window.
function arc(cx: number, cy: number, r: number, thick: number, a0: number, a1: number, color: RGB, alpha: number): void {
  const x0 = Math.max(0, Math.floor(cx - r - thick));
  const x1 = Math.min(W - 1, Math.ceil(cx + r + thick));
  const y0 = Math.max(0, Math.floor(cy - r - thick));
  const y1 = Math.min(H - 1, Math.ceil(cy + r + thick));
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const dx = x + 0.5 - cx;
      const dy = y + 0.5 - cy;
      let ang = Math.atan2(dy, dx);
      if (ang < 0) ang += Math.PI * 2;
      if (ang < a0 || ang > a1) continue;
      const dist = Math.abs(Math.hypot(dx, dy) - r);
      blend(x, y, color[0], color[1], color[2], alpha * (1 - smoothstep(thick / 2 - 1.5, thick / 2, dist)));
    }
  }
}

// ---------------------------------------------------------------------------
// Background: warm vertical gradient + soft bokeh dots
// ---------------------------------------------------------------------------

function drawBackground(): void {
  const top: RGB = [255, 247, 234]; // pale cream
  const bottom: RGB = [255, 219, 186]; // soft peach
  for (let y = 0; y < H; y++) {
    const t = y / (H - 1);
    const r = lerp(top[0], bottom[0], t);
    const g = lerp(top[1], bottom[1], t);
    const b = lerp(top[2], bottom[2], t);
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 4;
      canvas[i] = r;
      canvas[i + 1] = g;
      canvas[i + 2] = b;
      canvas[i + 3] = 255;
    }
  }
  // Gentle sun glow behind the head.
  ellipse(512, 470, 430, 400, [255, 252, 244], 0.55);
  // Soft bokeh dots, low contrast so the dog stays the subject.
  const bokeh: Array<[number, number, number, RGB, number]> = [
    [140, 150, 46, [255, 255, 255], 0.35],
    [880, 120, 58, [255, 236, 210], 0.4],
    [920, 420, 34, [255, 255, 255], 0.3],
    [90, 480, 30, [255, 228, 200], 0.35],
    [830, 830, 52, [255, 255, 255], 0.3],
    [180, 850, 40, [255, 236, 210], 0.35],
    [700, 90, 26, [255, 255, 255], 0.3],
    [300, 90, 22, [255, 228, 200], 0.3],
  ];
  for (const [bx, by, br, bc, ba] of bokeh) circle(bx, by, br, bc, ba);
}

// ---------------------------------------------------------------------------
// The dog: a golden-retriever puppy, front-facing, filling most of the frame
// ---------------------------------------------------------------------------

const GOLD: RGB = [232, 169, 79]; // main golden coat
const GOLD_LIGHT: RGB = [244, 198, 122]; // lighter top fur
const GOLD_DARK: RGB = [184, 122, 46]; // darker ears / shading
const GOLD_DEEP: RGB = [158, 100, 32]; // deepest ear shadow
const MUZZLE: RGB = [248, 220, 168]; // pale muzzle
const DARK: RGB = [46, 31, 20]; // eyes / nose
const BLUSH: RGB = [242, 150, 140];
const BANDANA: RGB = [217, 79, 61];
const BANDANA_DARK: RGB = [178, 58, 44];

function drawDog(): void {
  // Floppy ears first (behind the head): long, drooping, darker golden-brown.
  ellipse(238, 560, 92, 210, GOLD_DARK, 1, 0.22);
  ellipse(786, 560, 92, 210, GOLD_DARK, 1, -0.22);
  ellipse(258, 600, 62, 160, GOLD_DEEP, 0.55, 0.22);
  ellipse(766, 600, 62, 160, GOLD_DEEP, 0.55, -0.22);

  // Head: large rounded shape, slightly wider than tall.
  ellipse(512, 520, 305, 285, GOLD, 1);
  // Lighter crown highlight, like sunlight from above.
  ellipse(512, 380, 220, 130, GOLD_LIGHT, 0.55);
  // Cheek shading at the lower sides.
  ellipse(300, 640, 130, 110, GOLD_DARK, 0.18);
  ellipse(724, 640, 130, 110, GOLD_DARK, 0.18);

  // Muzzle: pale, wide, soft.
  ellipse(512, 648, 178, 112, MUZZLE, 1);

  // Fur texture: short darker strokes around the head edge.
  for (let i = 0; i < 26; i++) {
    const ang = (i / 26) * Math.PI * 2;
    const ex = 512 + Math.cos(ang) * 292;
    const ey = 520 + Math.sin(ang) * 272;
    if (ey > 780) continue; // keep the chin clean
    ellipse(ex, ey, 26, 9, GOLD_DARK, 0.28, ang + Math.PI / 2);
  }

  // Eyes: big, dark brown, glossy, with white catchlights.
  for (const ex of [398, 626]) {
    ellipse(ex, 478, 44, 54, DARK, 1);
    ellipse(ex, 478, 30, 38, [58, 38, 24], 0.6); // warm iris glow
    circle(ex - 14, 458, 13, [255, 255, 255], 0.95); // main catchlight
    circle(ex + 13, 496, 6, [255, 255, 255], 0.8); // small sparkle
  }
  // Gentle brow shading above the eyes.
  ellipse(398, 408, 52, 16, GOLD_DARK, 0.25);
  ellipse(626, 408, 52, 16, GOLD_DARK, 0.25);

  // Nose: dark rounded shape with a highlight.
  ellipse(512, 592, 58, 40, DARK, 1);
  ellipse(512, 596, 42, 26, [74, 50, 34], 0.5);
  circle(494, 580, 10, [255, 255, 255], 0.85);
  // Nose shine line.
  ellipse(512, 578, 30, 8, [255, 255, 255], 0.25);

  // Smile: a gentle curve under the nose, plus the centre line down from it.
  arc(512, 560, 96, 9, Math.PI * 0.18, Math.PI * 0.82, [122, 74, 44], 0.9);
  ellipse(512, 636, 5, 26, [122, 74, 44], 0.85);
  // Tiny tongue peeking out, for charm.
  ellipse(512, 706, 34, 26, [232, 120, 120], 1);
  ellipse(512, 698, 34, 20, [240, 140, 140], 1);

  // Blush spots on the cheeks.
  ellipse(330, 600, 42, 26, BLUSH, 0.45);
  ellipse(694, 600, 42, 26, BLUSH, 0.45);

  // Red bandana under the chin: a triangle with a knot and white polka dots.
  triangle(392, 776, 632, 776, 512, 928, BANDANA, 1);
  triangle(392, 776, 632, 776, 512, 928, BANDANA_DARK, 0.0); // (no-op guard)
  circle(512, 780, 26, BANDANA_DARK, 1); // knot
  circle(512, 780, 14, BANDANA, 1);
  // Polka dots on the bandana.
  const dots: Array<[number, number, number]> = [
    [452, 812, 9], [566, 812, 9], [512, 838, 10],
    [478, 862, 8], [546, 862, 8], [512, 892, 7],
  ];
  for (const [dx, dy, dr] of dots) circle(dx, dy, dr, [255, 255, 255], 0.85);
}

// ---------------------------------------------------------------------------
// Entry point
// ---------------------------------------------------------------------------

function main(): void {
  const outDir = process.env.MAKEFUN_OUTPUT_DIR;
  if (!outDir) {
    throw new Error("MAKEFUN_OUTPUT_DIR is not set");
  }
  void dirname(fileURLToPath(import.meta.url)); // resolve data via import.meta.url
  drawBackground();
  drawDog();
  mkdirSync(outDir, { recursive: true });
  const png = encodePng(canvas, W, H);
  const outPath = join(outDir, "entry.png");
  writeFileSync(outPath, png);
  try {
    chmodSync(outPath, 0o644);
  } catch {
    // File mode is best-effort; the PNG itself is what matters.
  }
}

main();
