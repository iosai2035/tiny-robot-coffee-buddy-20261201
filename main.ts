// Tiny Robot Coffee Buddy — zero-dependency Node entrypoint.
//
// Draws the same picture as the shipped entry.png: a cute tiny cream
// robot holding a steaming terracotta coffee mug — big glossy eyes,
// rosy cheeks, smile, glowing antenna tip, bolt ears, warm peach
// background, soft glow, bokeh, floating hearts, wooden table.
//
// The picture is rendered with a hand-rolled pixel rasteriser
// (supersampled 2x, then box-downsampled for anti-aliased edges) and
// the PNG is encoded by hand: signature, IHDR, IDAT (zlib deflate of
// per-row filtered scanlines), IEND, CRC-32 over each chunk's type
// and data. Only node: built-ins are used (fs, path, zlib).
//
// Deterministic: no network, no randomness, no wall-clock time —
// two runs produce byte-identical output.
//
// Run:  node main.ts
// Writes: $MAKEFUN_OUTPUT_DIR/entry.png (default /output/entry.png)

import * as fs from "node:fs";
import * as path from "node:path";
import * as zlib from "node:zlib";

const SIZE = 1024; // final image edge
const SS = 2; // supersampling factor
const W = SIZE * SS; // working canvas edge (2048)

type RGB = [number, number, number];

// ---- warm palette: cream / peach / terracotta / warm brown ----
const BG_TOP: RGB = [255, 232, 201];
const BG_BOT: RGB = [255, 196, 143];
const GLOW: RGB = [255, 246, 220];
const BOKEH: RGB = [255, 250, 235];
const OUTLINE: RGB = [107, 74, 47];
const BODY: RGB = [255, 246, 232];
const BODY_SHADE: RGB = [242, 213, 176];
const CHEEK: RGB = [255, 158, 138];
const EYE: RGB = [58, 42, 30];
const CUP: RGB = [224, 120, 64];
const CUP_BAND: RGB = [255, 240, 214];
const COFFEE: RGB = [90, 50, 32];
const TABLE: RGB = [176, 122, 74];
const TABLE_DARK: RGB = [146, 96, 56];
const ANTENNA_TIP: RGB = [255, 190, 60];
const TIP_HALO: RGB = [255, 200, 80];
const HEART: RGB = [235, 90, 90];
const WHITE: RGB = [255, 255, 255];
const BOLT_CORE: RGB = [255, 220, 120];
const CUP_GLOSS: RGB = [255, 200, 150];
const COFFEE_GLOSS: RGB = [150, 100, 60];
const SHADOW: RGB = [90, 50, 25];
const VIGNETTE: RGB = [120, 60, 20];

// ---- working canvas: opaque RGB, W x W ----
const px = new Uint8Array(W * W * 3);

// ---------------------------------------------------------------- helpers
function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function smoothstep(a: number, b: number, x: number): number {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/** Source-over blend of one pixel (a in 0..1). */
function blendPixel(x: number, y: number, c: RGB, a: number): void {
  if (a <= 0 || x < 0 || y < 0 || x >= W || y >= W) return;
  const i = (y * W + x) * 3;
  if (a >= 1) {
    px[i] = c[0];
    px[i + 1] = c[1];
    px[i + 2] = c[2];
    return;
  }
  const ia = 1 - a;
  px[i] = c[0] * a + px[i] * ia;
  px[i + 1] = c[1] * a + px[i + 1] * ia;
  px[i + 2] = c[2] * a + px[i + 2] * ia;
}

function fillRect(
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  c: RGB,
  a = 1,
): void {
  const xa = Math.max(0, Math.floor(x0));
  const xb = Math.min(W - 1, Math.ceil(x1));
  const ya = Math.max(0, Math.floor(y0));
  const yb = Math.min(W - 1, Math.ceil(y1));
  for (let y = ya; y <= yb; y++) {
    let i = (y * W + xa) * 3;
    for (let x = xa; x <= xb; x++, i += 3) {
      if (a >= 1) {
        px[i] = c[0];
        px[i + 1] = c[1];
        px[i + 2] = c[2];
      } else {
        const ia = 1 - a;
        px[i] = c[0] * a + px[i] * ia;
        px[i + 1] = c[1] * a + px[i + 1] * ia;
        px[i + 2] = c[2] * a + px[i + 2] * ia;
      }
    }
  }
}

/** Solid ellipse; per-row x-range solved from the ellipse equation. */
function fillEllipse(
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  c: RGB,
  a = 1,
): void {
  const y0 = Math.max(0, Math.floor(cy - ry));
  const y1 = Math.min(W - 1, Math.ceil(cy + ry));
  for (let y = y0; y <= y1; y++) {
    const dy = (y - cy) / ry;
    const rem = 1 - dy * dy;
    if (rem < 0) continue;
    const dxMax = Math.sqrt(rem) * rx;
    const xa = Math.max(0, Math.ceil(cx - dxMax));
    const xb = Math.min(W - 1, Math.floor(cx + dxMax));
    let i = (y * W + xa) * 3;
    for (let x = xa; x <= xb; x++, i += 3) {
      if (a >= 1) {
        px[i] = c[0];
        px[i + 1] = c[1];
        px[i + 2] = c[2];
      } else {
        const ia = 1 - a;
        px[i] = c[0] * a + px[i] * ia;
        px[i + 1] = c[1] * a + px[i + 1] * ia;
        px[i + 2] = c[2] * a + px[i + 2] * ia;
      }
    }
  }
}

/**
 * Ellipse with an outline centred on its boundary: an outer ellipse in
 * the outline colour, then an inner ellipse in the fill colour.
 */
function ellipse(
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  fill: RGB,
  outline: RGB | null,
  ow = 0,
): void {
  if (outline !== null && ow > 0) {
    fillEllipse(cx, cy, rx + ow / 2, ry + ow / 2, outline, 1);
    fillEllipse(cx, cy, rx - ow / 2, ry - ow / 2, fill, 1);
  } else {
    fillEllipse(cx, cy, rx, ry, fill, 1);
  }
}

/**
 * Soft-edged ellipse (a blurred disc): full alpha inside, falling to
 * zero across a band of relative width `soft` around the edge.
 */
function softEllipse(
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  c: RGB,
  a: number,
  soft: number,
): void {
  const s = clamp(soft, 0.05, 1);
  const ex = rx * (1 + s);
  const ey = ry * (1 + s);
  const x0 = Math.max(0, Math.floor(cx - ex));
  const x1 = Math.min(W - 1, Math.ceil(cx + ex));
  const y0 = Math.max(0, Math.floor(cy - ey));
  const y1 = Math.min(W - 1, Math.ceil(cy + ey));
  for (let y = y0; y <= y1; y++) {
    const qy = (y - cy) / ry;
    let i = (y * W + x0) * 3;
    for (let x = x0; x <= x1; x++, i += 3) {
      const qx = (x - cx) / rx;
      const d = Math.sqrt(qx * qx + qy * qy);
      const t = 1 - smoothstep(1 - s, 1 + s, d);
      if (t <= 0) continue;
      const alpha = a * t;
      const ia = 1 - alpha;
      px[i] = c[0] * alpha + px[i] * ia;
      px[i + 1] = c[1] * alpha + px[i + 1] * ia;
      px[i + 2] = c[2] * alpha + px[i + 2] * ia;
    }
  }
}

function fillRoundRectRaw(
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  r: number,
  c: RGB,
  a = 1,
): void {
  const rr = Math.max(0, Math.min(r, (x1 - x0) / 2, (y1 - y0) / 2));
  const ix0 = x0 + rr;
  const ix1 = x1 - rr;
  const iy0 = y0 + rr;
  const iy1 = y1 - rr;
  const xa = Math.max(0, Math.floor(x0));
  const xb = Math.min(W - 1, Math.ceil(x1));
  const ya = Math.max(0, Math.floor(y0));
  const yb = Math.min(W - 1, Math.ceil(y1));
  const r2 = rr * rr;
  for (let y = ya; y <= yb; y++) {
    const qy = Math.max(iy0 - y, 0, y - iy1);
    const qy2 = qy * qy;
    let i = (y * W + xa) * 3;
    for (let x = xa; x <= xb; x++, i += 3) {
      const qx = Math.max(ix0 - x, 0, x - ix1);
      if (qx * qx + qy2 > r2) continue;
      if (a >= 1) {
        px[i] = c[0];
        px[i + 1] = c[1];
        px[i + 2] = c[2];
      } else {
        const ia = 1 - a;
        px[i] = c[0] * a + px[i] * ia;
        px[i + 1] = c[1] * a + px[i + 1] * ia;
        px[i + 2] = c[2] * a + px[i + 2] * ia;
      }
    }
  }
}

/** Rounded rectangle with an outline centred on its boundary. */
function roundRect(
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  r: number,
  fill: RGB,
  outline: RGB | null,
  ow = 0,
): void {
  if (outline !== null && ow > 0) {
    fillRoundRectRaw(x0 - ow / 2, y0 - ow / 2, x1 + ow / 2, y1 + ow / 2, r + ow / 2, outline, 1);
    fillRoundRectRaw(x0 + ow / 2, y0 + ow / 2, x1 - ow / 2, y1 - ow / 2, r - ow / 2, fill, 1);
  } else {
    fillRoundRectRaw(x0, y0, x1, y1, r, fill, 1);
  }
}

/** Stamp a solid disc (used to build thick lines and arcs). */
function stampDisc(cx: number, cy: number, r: number, c: RGB, a = 1): void {
  fillEllipse(cx, cy, r, r, c, a);
}

/** Thick polyline with round joins/caps, drawn as stamped discs. */
function polyline(pts: Array<[number, number]>, width: number, c: RGB, a = 1): void {
  const r = width / 2;
  const step = Math.max(2, width / 6);
  for (let s = 0; s + 1 < pts.length; s++) {
    const x0 = pts[s][0];
    const y0 = pts[s][1];
    const x1 = pts[s + 1][0];
    const y1 = pts[s + 1][1];
    const len = Math.hypot(x1 - x0, y1 - y0);
    const n = Math.max(1, Math.ceil(len / step));
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      stampDisc(lerp(x0, x1, t), lerp(y0, y1, t), r, c, a);
    }
  }
}

/**
 * Elliptical arc, angles in degrees, y-down so angles grow clockwise.
 * `endDeg` may exceed 360 (e.g. 270 -> 450) to sweep through 0 degrees.
 */
function arc(
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  startDeg: number,
  endDeg: number,
  width: number,
  c: RGB,
  a = 1,
): void {
  let end = endDeg;
  while (end < startDeg) end += 360;
  const span = end - startDeg;
  const n = Math.max(8, Math.ceil(span / 2));
  const pts: Array<[number, number]> = [];
  for (let i = 0; i <= n; i++) {
    const th = ((startDeg + (span * i) / n) * Math.PI) / 180;
    pts.push([cx + rx * Math.cos(th), cy + ry * Math.sin(th)]);
  }
  polyline(pts, width, c, a);
}

/** Even-odd scanline polygon fill. */
function fillPolygon(pts: Array<[number, number]>, c: RGB, a = 1): void {
  let yMin = Infinity;
  let yMax = -Infinity;
  for (const p of pts) {
    yMin = Math.min(yMin, p[1]);
    yMax = Math.max(yMax, p[1]);
  }
  for (let y = Math.ceil(yMin); y <= Math.floor(yMax); y++) {
    const xs: number[] = [];
    for (let i = 0; i < pts.length; i++) {
      const x0 = pts[i][0];
      const y0 = pts[i][1];
      const x1 = pts[(i + 1) % pts.length][0];
      const y1 = pts[(i + 1) % pts.length][1];
      if ((y0 <= y && y1 > y) || (y1 <= y && y0 > y)) {
        xs.push(x0 + ((y - y0) * (x1 - x0)) / (y1 - y0));
      }
    }
    xs.sort((p, q) => p - q);
    for (let k = 0; k + 1 < xs.length; k += 2) {
      const xa = Math.max(0, Math.ceil(xs[k]));
      const xb = Math.min(W - 1, Math.floor(xs[k + 1]));
      for (let x = xa; x <= xb; x++) blendPixel(x, y, c, a);
    }
  }
}

function quadBezier(
  p0: [number, number],
  p1: [number, number],
  p2: [number, number],
  n = 24,
): Array<[number, number]> {
  const pts: Array<[number, number]> = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const u = 1 - t;
    pts.push([
      u * u * p0[0] + 2 * u * t * p1[0] + t * t * p2[0],
      u * u * p0[1] + 2 * u * t * p1[1] + t * t * p2[1],
    ]);
  }
  return pts;
}

// ---- steam: accumulated into a float mask, composited once ----
const steamMask = new Float32Array(W * W);

function stampSoftDisc(
  mask: Float32Array,
  cx: number,
  cy: number,
  r: number,
  a: number,
): void {
  const x0 = Math.max(0, Math.floor(cx - r));
  const x1 = Math.min(W - 1, Math.ceil(cx + r));
  const y0 = Math.max(0, Math.floor(cy - r));
  const y1 = Math.min(W - 1, Math.ceil(cy + r));
  for (let y = y0; y <= y1; y++) {
    const qy = (y - cy) / r;
    for (let x = x0; x <= x1; x++) {
      const qx = (x - cx) / r;
      const d = Math.sqrt(qx * qx + qy * qy);
      if (d >= 1) continue;
      const v = a * (1 - smoothstep(0.55, 1, d));
      const i = y * W + x;
      const sum = mask[i] + v;
      mask[i] = sum > 1 ? 1 : sum;
    }
  }
}

function steamCurve(
  x0: number,
  y0: number,
  height: number,
  amplitude: number,
  width: number,
  alpha: number,
): void {
  const steps = 40;
  const r = width / 2;
  const step = Math.max(2, r / 2);
  let prevX = x0;
  let prevY = y0;
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const x = x0 + Math.sin(t * Math.PI * 2.2) * amplitude * (0.4 + 0.6 * t);
    const y = y0 - t * height;
    const len = Math.hypot(x - prevX, y - prevY);
    const n = Math.max(1, Math.ceil(len / step));
    for (let j = 0; j <= n; j++) {
      const s = j / n;
      stampSoftDisc(steamMask, lerp(prevX, x, s), lerp(prevY, y, s), r, alpha);
    }
    prevX = x;
    prevY = y;
  }
}

function compositeSteam(x0: number, y0: number, x1: number, y1: number, maxA: number): void {
  const xa = Math.max(0, Math.floor(x0));
  const xb = Math.min(W - 1, Math.ceil(x1));
  const ya = Math.max(0, Math.floor(y0));
  const yb = Math.min(W - 1, Math.ceil(y1));
  for (let y = ya; y <= yb; y++) {
    let i = (y * W + xa) * 3;
    let m = y * W + xa;
    for (let x = xa; x <= xb; x++, i += 3, m++) {
      const mask = steamMask[m];
      if (mask <= 0) continue;
      const a = mask * maxA;
      const ia = 1 - a;
      px[i] = 255 * a + px[i] * ia;
      px[i + 1] = 255 * a + px[i + 1] * ia;
      px[i + 2] = 255 * a + px[i + 2] * ia;
    }
  }
}

// ---------------------------------------------------------------- the picture
function draw(): void {
  const cx = W / 2;
  const ow = 10 * SS; // outline width (20 at working scale)

  // ---- vertical background gradient ----
  for (let y = 0; y < W; y++) {
    const t = y / (W - 1);
    const r = lerp(BG_TOP[0], BG_BOT[0], t);
    const g = lerp(BG_TOP[1], BG_BOT[1], t);
    const b = lerp(BG_TOP[2], BG_BOT[2], t);
    let i = (y * W) * 3;
    for (let x = 0; x < W; x++, i += 3) {
      px[i] = r;
      px[i + 1] = g;
      px[i + 2] = b;
    }
  }

  // ---- warm radial glow behind the robot ----
  softEllipse(cx, W * 0.47, W * 0.44, W * 0.44, GLOW, 1, 0.41);

  // ---- soft bokeh dots ----
  const bokeh: Array<[number, number, number, number]> = [
    [0.1, 0.16, 0.022, 55],
    [0.88, 0.12, 0.028, 50],
    [0.93, 0.42, 0.018, 45],
    [0.06, 0.52, 0.016, 45],
    [0.82, 0.8, 0.02, 40],
    [0.16, 0.84, 0.018, 38],
    [0.72, 0.06, 0.014, 40],
    [0.24, 0.07, 0.015, 42],
  ];
  for (const b of bokeh) {
    softEllipse(b[0] * W, b[1] * W, b[2] * W, b[2] * W, BOKEH, b[3] / 255, 1);
  }

  // ---- wooden table ----
  fillRect(0, W * 0.86, W, W, TABLE);
  fillRect(0, W * 0.86, W, W * 0.865, TABLE_DARK);
  for (const fx of [0.25, 0.55, 0.82]) {
    fillRect(fx * W - 4 * SS, W * 0.865, fx * W + 4 * SS, W, TABLE_DARK);
  }

  // ---- soft ground shadow ----
  softEllipse(cx, W * 0.875, W * 0.3, W * 0.045, SHADOW, 110 / 255, 0.5);

  // ---- little feet peeking out under the body ----
  for (const sgn of [-1, 1]) {
    const fx = cx + sgn * W * 0.14;
    ellipse(fx, W * 0.855, W * 0.085, W * 0.05, BODY_SHADE, OUTLINE, ow);
    fillEllipse(fx, W * 0.848, W * 0.062, W * 0.03, BODY, 1);
  }

  // ---- antenna (behind the head) ----
  const antTop = W * 0.075;
  const headTop = W * 0.155;
  polyline(
    [
      [cx, headTop + 20],
      [cx, antTop + 30],
    ],
    14 * SS,
    OUTLINE,
  );
  softEllipse(cx, antTop, W * 0.055, W * 0.055, TIP_HALO, 120 / 255, 1);
  ellipse(cx, antTop, W * 0.032, W * 0.032, ANTENNA_TIP, OUTLINE, ow);
  fillEllipse(cx - W * 0.01, antTop - W * 0.01, W * 0.009, W * 0.009, WHITE, 1);

  // ---- body: round pear-shaped torso ----
  roundRect(
    cx - W * 0.235,
    W * 0.52,
    cx + W * 0.235,
    W * 0.87,
    W * 0.2,
    BODY,
    OUTLINE,
    ow,
  );
  // belly shading, soft crescent lower right
  softEllipse(cx + W * 0.05, W * 0.74, W * 0.2, W * 0.13, BODY_SHADE, 140 / 255, 0.55);
  // chest panel: little heart badge
  const hx = cx;
  const hy = W * 0.585;
  const chestHeart: Array<[number, number]> = [
    [hx, hy + 26],
    [hx - 30, hy - 8],
    [hx - 14, hy - 28],
    [hx, hy - 12],
    [hx + 14, hy - 28],
    [hx + 30, hy - 8],
  ];
  const chestClosed = chestHeart.concat([chestHeart[0]]);
  polyline(chestClosed, 5 * SS, OUTLINE);
  fillPolygon(chestHeart, HEART, 1);

  // ---- head: big round dome ----
  const headCy = W * 0.335;
  const headR = W * 0.215;
  ellipse(cx, headCy, headR, headR, BODY, OUTLINE, ow);

  // ---- ear bolts ----
  for (const sgn of [-1, 1]) {
    const ex = cx + sgn * (headR + W * 0.012);
    ellipse(ex, headCy, W * 0.035, W * 0.035, BODY_SHADE, OUTLINE, ow);
    fillEllipse(ex, headCy, W * 0.013, W * 0.013, BOLT_CORE, 1);
  }

  // ---- face ----
  const eyeY = headCy - W * 0.01;
  const eyeDx = W * 0.085;
  const eyeRx = W * 0.042;
  const eyeRy = W * 0.058;
  for (const sgn of [-1, 1]) {
    const ex = cx + sgn * eyeDx;
    fillEllipse(ex, eyeY, eyeRx, eyeRy, EYE, 1);
    // big white highlight (top) + small one (bottom)
    fillEllipse(ex - W * 0.012, eyeY - W * 0.024, W * 0.016, W * 0.02, WHITE, 1);
    fillEllipse(ex + W * 0.016, eyeY + W * 0.028, W * 0.008, W * 0.008, WHITE, 1);
    // happy lower lid arc
    arc(ex, eyeY, eyeRx, eyeRy, 20, 160, 6 * SS, OUTLINE);
  }
  // rosy cheeks
  for (const sgn of [-1, 1]) {
    fillEllipse(cx + sgn * W * 0.145, headCy + W * 0.075, W * 0.032, W * 0.02, CHEEK, 220 / 255);
  }
  // small open smile
  arc(cx, headCy + W * 0.08, W * 0.045, W * 0.035, 15, 165, 9 * SS, OUTLINE);
  // tiny nose dot above the smile
  fillEllipse(cx, headCy + W * 0.045, W * 0.008, W * 0.006, OUTLINE, 1);

  // ---- arms reaching forward to hold the cup ----
  const cupCx = cx;
  const cupTop = W * 0.665;
  for (const sgn of [-1, 1]) {
    const shoulder: [number, number] = [cx + sgn * W * 0.215, W * 0.6];
    const ctrl: [number, number] = [cx + sgn * W * 0.245, W * 0.72];
    const hand: [number, number] = [cx + sgn * W * 0.148, W * 0.74];
    const pts = quadBezier(shoulder, ctrl, hand);
    polyline(pts, 52 * SS, OUTLINE);
    polyline(pts, 36 * SS, BODY);
    ellipse(hand[0], hand[1], W * 0.03, W * 0.03, BODY, OUTLINE, 6 * SS);
  }

  // ---- the coffee cup, held front and centre ----
  const cupW = W * 0.3;
  const cupH = W * 0.155;
  const cupX0 = cupCx - cupW / 2;
  const cupX1 = cupCx + cupW / 2;
  // handle (right side): outline band, then cup-coloured inner band
  arc(cupCx + cupW / 2 - W * 0.02, cupTop + cupH / 2, W * 0.0475, cupH / 2 - W * 0.02, 270, 450, 26 * SS, OUTLINE);
  arc(cupCx + cupW / 2 - W * 0.02, cupTop + cupH / 2, W * 0.0475, cupH / 2 - W * 0.02, 270, 450, 16 * SS, CUP);
  // mug body: slightly tapered rounded rectangle
  roundRect(cupX0, cupTop, cupX1, cupTop + cupH, W * 0.035, CUP, OUTLINE, ow);
  // glossy highlight stripe on the mug's left side
  fillRoundRectRaw(
    cupX0 + W * 0.012,
    cupTop + W * 0.018,
    cupX0 + W * 0.03,
    cupTop + cupH - W * 0.018,
    W * 0.008,
    CUP_GLOSS,
    160 / 255,
  );
  // cream band with a tiny heart
  fillRect(cupX0 + ow, cupTop + W * 0.055, cupX1 - ow, cupTop + W * 0.105, CUP_BAND);
  const bx = cupCx;
  const by = cupTop + W * 0.08;
  fillPolygon(
    [
      [bx, by + 13],
      [bx - 15, by - 4],
      [bx - 7, by - 14],
      [bx, by - 6],
      [bx + 7, by - 14],
      [bx + 15, by - 4],
    ],
    HEART,
    1,
  );
  // coffee surface
  ellipse(cupCx, cupTop + W * 0.012, cupW / 2 - W * 0.02, W * 0.018, COFFEE, OUTLINE, 5 * SS);
  fillEllipse(cupCx - W * 0.05, cupTop + W * 0.01, W * 0.03, W * 0.006, COFFEE_GLOSS, 1);

  // ---- steam: bright thin wisps rising just above the cup ----
  // Softer than the raw line alpha: the reference steam is a faint,
  // greyish wisp, not a stark white stroke — the blur in the original
  // spreads and dims the line, so keep the mask pale and the peak low.
  steamCurve(cupCx - W * 0.06, cupTop - W * 0.005, W * 0.11, W * 0.016, 10 * SS, 0.55);
  steamCurve(cupCx + W * 0.06, cupTop - W * 0.005, W * 0.14, W * 0.02, 9 * SS, 0.5);
  compositeSteam(cupCx - W * 0.15, cupTop - W * 0.16, cupCx + W * 0.15, cupTop, 0.6);

  // ---- floating hearts (tiny, warm) ----
  const hearts: Array<[number, number, number]> = [
    [0.2, 0.3, 1],
    [0.8, 0.28, 0.85],
    [0.86, 0.58, 0.7],
  ];
  for (const h of hearts) {
    const hx2 = h[0] * W;
    const hy2 = h[1] * W;
    const k = W * 0.016 * h[2];
    fillPolygon(
      [
        [hx2, hy2 + k],
        [hx2 - k, hy2 - k / 3],
        [hx2 - k / 2, hy2 - k],
        [hx2, hy2 - k / 2],
        [hx2 + k / 2, hy2 - k],
        [hx2 + k, hy2 - k / 3],
      ],
      HEART,
      200 / 255,
    );
  }

  // ---- gentle vignette: darken the edges ----
  const vigDepth = Math.floor(W * 0.12);
  for (let y = 0; y < W; y++) {
    const ey = Math.min(y, W - 1 - y);
    let i = (y * W) * 3;
    for (let x = 0; x < W; x++, i += 3) {
      const e = Math.min(ey, Math.min(x, W - 1 - x));
      if (e >= vigDepth) continue;
      const a = (60 / 255) * (1 - smoothstep(0, vigDepth, e));
      const ia = 1 - a;
      px[i] = VIGNETTE[0] * a + px[i] * ia;
      px[i + 1] = VIGNETTE[1] * a + px[i + 1] * ia;
      px[i + 2] = VIGNETTE[2] * a + px[i + 2] * ia;
    }
  }
}

// ---------------------------------------------------------------- downsample
function downsample(): Buffer {
  const out = Buffer.alloc(SIZE * SIZE * 3);
  for (let y = 0; y < SIZE; y++) {
    const sy = y * 2;
    for (let x = 0; x < SIZE; x++) {
      const sx = x * 2;
      let r = 0;
      let g = 0;
      let b = 0;
      for (let dy = 0; dy < 2; dy++) {
        let i = ((sy + dy) * W + sx) * 3;
        for (let dx = 0; dx < 2; dx++, i += 3) {
          r += px[i];
          g += px[i + 1];
          b += px[i + 2];
        }
      }
      const o = (y * SIZE + x) * 3;
      out[o] = (r + 2) >> 2;
      out[o + 1] = (g + 2) >> 2;
      out[o + 2] = (b + 2) >> 2;
    }
  }
  return out;
}

// ---------------------------------------------------------------- PNG encoder
// CRC-32 (IEEE, polynomial 0xEDB88320), computed over chunk type + data.
const CRC_TABLE: Uint32Array = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(data: Buffer): number {
  let crc = 0xffffffff;
  for (let i = 0; i < data.length; i++) {
    crc = CRC_TABLE[(crc ^ data[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function chunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, "ascii");
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crc]);
}

/** Paeth predictor (PNG filter type 4). */
function paeth(a: number, b: number, c: number): number {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  if (pb <= pc) return b;
  return c;
}

/**
 * Filter one scanline: try all five filter types and keep the one whose
 * signed bytes sum to the smallest absolute total (best for deflate).
 */
function filterRow(row: Buffer, prev: Buffer | null): Buffer {
  const w = row.length;
  let best: Buffer = Buffer.alloc(w + 1);
  let bestScore = Infinity;
  for (let f = 0; f <= 4; f++) {
    const out = Buffer.alloc(w + 1);
    out[0] = f;
    let score = 0;
    for (let i = 0; i < w; i++) {
      const x = row[i];
      const a = i >= 3 ? row[i - 3] : 0;
      const b = prev !== null ? prev[i] : 0;
      const cc = prev !== null && i >= 3 ? prev[i - 3] : 0;
      let pred = 0;
      if (f === 1) pred = a;
      else if (f === 2) pred = b;
      else if (f === 3) pred = (a + b) >> 1;
      else if (f === 4) pred = paeth(a, b, cc);
      const v = (x - pred) & 0xff;
      out[i + 1] = v;
      score += v < 128 ? v : 256 - v;
    }
    if (score < bestScore) {
      bestScore = score;
      best = out;
    }
  }
  return best;
}

function encodePng(rgb: Buffer): Buffer {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(SIZE, 0);
  ihdr.writeUInt32BE(SIZE, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // colour type 2: truecolour RGB
  ihdr[10] = 0; // compression method (zlib)
  ihdr[11] = 0; // filter method
  ihdr[12] = 0; // no interlace

  const rowBytes = SIZE * 3;
  const raw = Buffer.alloc(SIZE * (rowBytes + 1));
  let prev: Buffer | null = null;
  for (let y = 0; y < SIZE; y++) {
    const row = rgb.subarray(y * rowBytes, (y + 1) * rowBytes);
    const filtered = filterRow(row, prev);
    filtered.copy(raw, y * (rowBytes + 1));
    prev = row;
  }
  const idat = zlib.deflateSync(raw, { level: 9 });

  const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  return Buffer.concat([
    signature,
    chunk("IHDR", ihdr),
    chunk("IDAT", idat),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

// ---------------------------------------------------------------- main
function main(): void {
  draw();
  const rgb = downsample();
  const png = encodePng(rgb);
  const outDir = process.env.MAKEFUN_OUTPUT_DIR || "/output";
  fs.mkdirSync(outDir, { recursive: true });
  const dest = path.join(outDir, "entry.png");
  fs.writeFileSync(dest, png);
  console.log(`wrote ${dest} ${SIZE}x${SIZE} ${png.length} bytes`);
}

main();
