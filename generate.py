#!/usr/bin/env python3
"""
Tiny Robot Coffee Buddy — procedural picture generator.

Draws a square 1024x1024 PNG of a tiny round robot buddy holding a
steaming cup of coffee, using only Python + Pillow (no network, no
external assets). Everything is drawn from primitives: rounded shapes,
layered gradients, soft shadows and highlights, rendered at 2x and
downscaled with LANCZOS for clean anti-aliased edges.

Run:  python3 generate.py            -> writes entry.png next to the script
      python3 generate.py out.png    -> writes to the given path
When /output exists (the make.fun harness sandbox) it also writes
/output/entry.png.

Design notes (from research before building):
- Circles dominate the shape language: round = friendly, safe, cute.
- Big head, big eyes, short limbs -> young, cute, readable at icon size.
- Silhouette first: the whole character reads even filled black.
- A small warm palette (cream, peach, terracotta, warm brown) with
  strong value contrast so the character pops off the background.
"""

import math
import os
import sys

from PIL import Image, ImageDraw, ImageFilter

# ---------------------------------------------------------------- constants
SIZE = 1024          # final image size (square)
SS = 2               # supersampling factor for anti-aliasing
W = SIZE * SS        # working canvas size

# Warm cozy palette
BG_TOP = (255, 232, 201)
BG_BOT = (255, 196, 143)
GLOW = (255, 246, 220)
OUTLINE = (107, 74, 47)        # warm dark brown outlines
BODY = (255, 246, 232)         # robot cream
BODY_SHADE = (242, 213, 176)
BODY_DARK = (226, 190, 150)
CHEEK = (255, 158, 138)
EYE = (58, 42, 30)
CUP = (224, 120, 64)           # terracotta mug
CUP_DARK = (178, 88, 44)
CUP_BAND = (255, 240, 214)
COFFEE = (90, 50, 32)
TABLE = (176, 122, 74)
TABLE_DARK = (146, 96, 56)
ANTENNA_TIP = (255, 190, 60)
HEART = (235, 90, 90)


def lerp(a, b, t):
    return tuple(int(a[i] + (b[i] - a[i]) * t) for i in range(3))


def vertical_gradient(size, top, bottom):
    """Smooth vertical gradient, RGB."""
    img = Image.new("RGB", (size, size))
    d = ImageDraw.Draw(img)
    for y in range(size):
        d.line([(0, y), (size, y)], fill=lerp(top, bottom, y / max(size - 1, 1)))
    return img


def rr(d, box, radius, **kw):
    d.rounded_rectangle(box, radius=radius, **kw)


def ellipse_c(d, cx, cy, rx, ry, **kw):
    d.ellipse([cx - rx, cy - ry, cx + rx, cy + ry], **kw)


def capsule(d, p1, p2, width, fill, outline=None, outline_w=0):
    """Thick rounded line between two points (a limb)."""
    d.line([p1, p2], fill=fill, width=width)
    r = width // 2
    ellipse_c(d, p1[0], p1[1], r, r, fill=fill)
    ellipse_c(d, p2[0], p2[1], r, r, fill=fill)
    if outline is not None:
        d.line([p1, p2], fill=outline, width=width + outline_w * 2)
        # re-draw inner capsule on top so outline only shows at the edges
        d.line([p1, p2], fill=fill, width=width)
        ellipse_c(d, p1[0], p1[1], r, r, fill=fill)
        ellipse_c(d, p2[0], p2[1], r, r, fill=fill)


def steam_curve(d, x0, y0, height, amplitude, color, width):
    """A gentle S-shaped steam wisp drawn as a smooth polyline."""
    pts = []
    steps = 40
    for i in range(steps + 1):
        t = i / steps
        x = x0 + math.sin(t * math.pi * 2.2) * amplitude * (0.4 + 0.6 * t)
        y = y0 - t * height
        pts.append((x, y))
    d.line(pts, fill=color, width=width, joint="curve")


def build():
    img = vertical_gradient(W, BG_TOP, BG_BOT).convert("RGBA")

    # ---- warm radial glow behind the robot -------------------------------
    glow = Image.new("RGBA", (W, W), (0, 0, 0, 0))
    gd = ImageDraw.Draw(glow)
    ellipse_c(gd, W // 2, int(W * 0.47), int(W * 0.44), int(W * 0.44),
              fill=GLOW + (255,))
    glow = glow.filter(ImageFilter.GaussianBlur(int(W * 0.06)))
    img.alpha_composite(glow)

    # ---- soft bokeh dots ---------------------------------------------------
    bok = Image.new("RGBA", (W, W), (0, 0, 0, 0))
    bd = ImageDraw.Draw(bok)
    bokeh = [
        (0.10, 0.16, 0.022, 55), (0.88, 0.12, 0.028, 50),
        (0.93, 0.42, 0.018, 45), (0.06, 0.52, 0.016, 45),
        (0.82, 0.80, 0.020, 40), (0.16, 0.84, 0.018, 38),
        (0.72, 0.06, 0.014, 40), (0.24, 0.07, 0.015, 42),
    ]
    for fx, fy, fr, a in bokeh:
        ellipse_c(bd, int(fx * W), int(fy * W), int(fr * W), int(fr * W),
                  fill=(255, 250, 235, a))
    bok = bok.filter(ImageFilter.GaussianBlur(int(W * 0.012)))
    img.alpha_composite(bok)

    d = ImageDraw.Draw(img)
    cx = W // 2
    ow = int(10 * SS)  # outline width

    # ---- wooden table ------------------------------------------------------
    d.rectangle([0, int(W * 0.86), W, W], fill=TABLE)
    d.rectangle([0, int(W * 0.86), W, int(W * 0.865)], fill=TABLE_DARK)
    # plank seams
    for fx in (0.25, 0.55, 0.82):
        d.line([(int(fx * W), int(W * 0.865)), (int(fx * W), W)],
               fill=TABLE_DARK, width=int(4 * SS))

    # ---- soft ground shadow ------------------------------------------------
    sh = Image.new("RGBA", (W, W), (0, 0, 0, 0))
    sd = ImageDraw.Draw(sh)
    ellipse_c(sd, cx, int(W * 0.875), int(W * 0.30), int(W * 0.045),
              fill=(90, 50, 25, 110))
    sh = sh.filter(ImageFilter.GaussianBlur(int(W * 0.02)))
    img.alpha_composite(sh)
    d = ImageDraw.Draw(img)

    # ---- little feet (peeking out under the body, on the table) -----------
    for sgn in (-1, 1):
        fx = cx + sgn * int(W * 0.14)
        ellipse_c(d, fx, int(W * 0.855), int(W * 0.085), int(W * 0.05),
                  fill=BODY_SHADE, outline=OUTLINE, width=ow)
        ellipse_c(d, fx, int(W * 0.848), int(W * 0.062), int(W * 0.03),
                  fill=BODY, outline=None)

    # ---- antenna (behind head top) -----------------------------------------
    ant_x = cx
    ant_top = int(W * 0.075)
    head_top = int(W * 0.155)
    d.line([(ant_x, head_top + 20), (ant_x, ant_top + 30)],
           fill=OUTLINE, width=int(14 * SS))
    # glowing tip
    tip = Image.new("RGBA", (W, W), (0, 0, 0, 0))
    td = ImageDraw.Draw(tip)
    ellipse_c(td, ant_x, ant_top, int(W * 0.055), int(W * 0.055),
              fill=(255, 200, 80, 120))
    tip = tip.filter(ImageFilter.GaussianBlur(int(W * 0.03)))
    img.alpha_composite(tip)
    d = ImageDraw.Draw(img)
    ellipse_c(d, ant_x, ant_top, int(W * 0.032), int(W * 0.032),
              fill=ANTENNA_TIP, outline=OUTLINE, width=ow)
    ellipse_c(d, ant_x - int(W * 0.010), ant_top - int(W * 0.010),
              int(W * 0.009), int(W * 0.009), fill=(255, 255, 255))

    # ---- body: round pear-shaped torso -------------------------------------
    body_box = [cx - int(W * 0.235), int(W * 0.52),
                cx + int(W * 0.235), int(W * 0.87)]
    rr(d, body_box, radius=int(W * 0.20), fill=BODY, outline=OUTLINE, width=ow)
    # belly shading (soft crescent on the lower right)
    shade = Image.new("RGBA", (W, W), (0, 0, 0, 0))
    shd = ImageDraw.Draw(shade)
    ellipse_c(shd, cx + int(W * 0.05), int(W * 0.74), int(W * 0.20),
              int(W * 0.13), fill=BODY_SHADE + (140,))
    shade = shade.filter(ImageFilter.GaussianBlur(int(W * 0.03)))
    img.alpha_composite(shade)
    d = ImageDraw.Draw(img)
    # chest panel: little heart badge (clear of the steam, above the cup)
    hx, hy = cx, int(W * 0.585)
    d.polygon([(hx, hy + 26), (hx - 30, hy - 8), (hx - 14, hy - 28),
               (hx, hy - 12), (hx + 14, hy - 28), (hx + 30, hy - 8)],
              fill=HEART, outline=OUTLINE, width=int(5 * SS))

    # ---- head: big round dome ----------------------------------------------
    head_cy = int(W * 0.335)
    head_r = int(W * 0.215)
    ellipse_c(d, cx, head_cy, head_r, head_r, fill=BODY,
              outline=OUTLINE, width=ow)
    # (no forehead shine: a blurred white patch read as a smudge on the
    #  cream head. The clean dome + outline carries the form instead.)
    d = ImageDraw.Draw(img)

    # ---- ear bolts ----------------------------------------------------------
    for sgn in (-1, 1):
        ex = cx + sgn * (head_r + int(W * 0.012))
        ellipse_c(d, ex, head_cy, int(W * 0.035), int(W * 0.035),
                  fill=BODY_SHADE, outline=OUTLINE, width=ow)
        ellipse_c(d, ex, head_cy, int(W * 0.013), int(W * 0.013),
                  fill=(255, 220, 120))

    # ---- face ---------------------------------------------------------------
    eye_y = head_cy - int(W * 0.01)
    eye_dx = int(W * 0.085)
    eye_rx, eye_ry = int(W * 0.042), int(W * 0.058)
    for sgn in (-1, 1):
        ex = cx + sgn * eye_dx
        # happy eye: tall dark oval
        ellipse_c(d, ex, eye_y, eye_rx, eye_ry, fill=EYE)
        # big white highlight (top) + small one (bottom)
        ellipse_c(d, ex - int(W * 0.012), eye_y - int(W * 0.024),
                  int(W * 0.016), int(W * 0.020), fill=(255, 255, 255))
        ellipse_c(d, ex + int(W * 0.016), eye_y + int(W * 0.028),
                  int(W * 0.008), int(W * 0.008), fill=(255, 255, 255))
        # happy lower lid arc
        d.arc([ex - eye_rx, eye_y - eye_ry, ex + eye_rx, eye_y + eye_ry],
              start=20, end=160, fill=OUTLINE, width=int(6 * SS))
    # rosy cheeks
    for sgn in (-1, 1):
        ellipse_c(d, cx + sgn * int(W * 0.145), head_cy + int(W * 0.075),
                  int(W * 0.032), int(W * 0.020), fill=CHEEK + (220,))
    # small open smile
    d.arc([cx - int(W * 0.045), head_cy + int(W * 0.045),
           cx + int(W * 0.045), head_cy + int(W * 0.115)],
          start=15, end=165, fill=OUTLINE, width=int(9 * SS))
    # tiny nose dot above the smile
    ellipse_c(d, cx, head_cy + int(W * 0.045), int(W * 0.008),
              int(W * 0.006), fill=OUTLINE)

    # ---- arms reaching forward to hold the cup ------------------------------
    # Smooth quadratic-bezier arms (many points -> no elbow kink), drawn
    # outline-first then fill so the outline hugs the curve cleanly.
    def bezier(p0, p1, p2, n=24):
        pts = []
        for i in range(n + 1):
            t = i / n
            x = (1 - t) ** 2 * p0[0] + 2 * (1 - t) * t * p1[0] + t ** 2 * p2[0]
            y = (1 - t) ** 2 * p0[1] + 2 * (1 - t) * t * p1[1] + t ** 2 * p2[1]
            pts.append((x, y))
        return pts

    cup_cx, cup_top = cx, int(W * 0.665)
    for sgn in (-1, 1):
        shoulder = (cx + sgn * int(W * 0.215), int(W * 0.60))
        ctrl = (cx + sgn * int(W * 0.245), int(W * 0.72))
        hand = (cx + sgn * int(W * 0.148), int(W * 0.74))
        pts = bezier(shoulder, ctrl, hand)
        d.line(pts, fill=OUTLINE, width=int(52 * SS), joint="curve")
        d.line(pts, fill=BODY, width=int(36 * SS), joint="curve")
        ellipse_c(d, hand[0], hand[1], int(W * 0.030), int(W * 0.030),
                  fill=BODY, outline=OUTLINE, width=int(6 * SS))

    # ---- the coffee cup (held front and centre) -----------------------------
    cup_w = int(W * 0.30)
    cup_h = int(W * 0.155)
    cup_box = [cup_cx - cup_w // 2, cup_top,
               cup_cx + cup_w // 2, cup_top + cup_h]
    # handle (right side)
    d.arc([cup_cx + cup_w // 2 - int(W * 0.02), cup_top + int(W * 0.02),
           cup_cx + cup_w // 2 + int(W * 0.075), cup_top + cup_h - int(W * 0.02)],
          start=270, end=90, fill=CUP, width=int(20 * SS))
    d.arc([cup_cx + cup_w // 2 - int(W * 0.02), cup_top + int(W * 0.02),
           cup_cx + cup_w // 2 + int(W * 0.075), cup_top + cup_h - int(W * 0.02)],
          start=270, end=90, fill=OUTLINE, width=int(26 * SS))
    d.arc([cup_cx + cup_w // 2 - int(W * 0.02), cup_top + int(W * 0.02),
           cup_cx + cup_w // 2 + int(W * 0.075), cup_top + cup_h - int(W * 0.02)],
          start=270, end=90, fill=CUP, width=int(16 * SS))
    # mug body: slightly tapered rounded rectangle
    rr(d, cup_box, radius=int(W * 0.035), fill=CUP, outline=OUTLINE, width=ow)
    # glossy highlight stripe on the mug's left side
    rr(d, [cup_box[0] + int(W * 0.012), cup_top + int(W * 0.018),
            cup_box[0] + int(W * 0.030), cup_top + cup_h - int(W * 0.018)],
       radius=int(W * 0.008), fill=(255, 200, 150, 160))
    # cream band with a tiny heart
    d.rectangle([cup_box[0] + ow, cup_top + int(W * 0.055),
                 cup_box[2] - ow, cup_top + int(W * 0.105)], fill=CUP_BAND)
    bx, by = cup_cx, cup_top + int(W * 0.080)
    d.polygon([(bx, by + 13), (bx - 15, by - 4), (bx - 7, by - 14),
               (bx, by - 6), (bx + 7, by - 14), (bx + 15, by - 4)],
              fill=HEART)
    # coffee surface
    ellipse_c(d, cup_cx, cup_top + int(W * 0.012), cup_w // 2 - int(W * 0.02),
              int(W * 0.018), fill=COFFEE, outline=OUTLINE, width=int(5 * SS))
    ellipse_c(d, cup_cx - int(W * 0.05), cup_top + int(W * 0.010),
              int(W * 0.03), int(W * 0.006), fill=(150, 100, 60))

    # ---- steam (bright, thin wisps rising just above the cup) ---------------
    st = Image.new("RGBA", (W, W), (0, 0, 0, 0))
    std = ImageDraw.Draw(st)
    steam_curve(std, cup_cx - int(W * 0.06), cup_top - int(W * 0.005),
                int(W * 0.11), int(W * 0.016), (255, 255, 255, 235),
                int(10 * SS))
    steam_curve(std, cup_cx + int(W * 0.06), cup_top - int(W * 0.005),
                int(W * 0.14), int(W * 0.020), (255, 255, 255, 225),
                int(9 * SS))
    st = st.filter(ImageFilter.GaussianBlur(int(W * 0.005)))
    img.alpha_composite(st)

    # ---- floating hearts (tiny, warm) ---------------------------------------
    d = ImageDraw.Draw(img)
    for fx, fy, s in [(0.20, 0.30, 1.0), (0.80, 0.28, 0.85), (0.86, 0.58, 0.7)]:
        hx, hy = int(fx * W), int(fy * W)
        k = int(W * 0.016 * s)
        d.polygon([(hx, hy + k), (hx - k, hy - k // 3), (hx - k // 2, hy - k),
                   (hx, hy - k // 2), (hx + k // 2, hy - k), (hx + k, hy - k // 3)],
                  fill=HEART + (200,))

    # ---- gentle vignette -----------------------------------------------------
    vig = Image.new("RGBA", (W, W), (0, 0, 0, 0))
    vd = ImageDraw.Draw(vig)
    vd.rectangle([0, 0, W, W], outline=(120, 60, 20, 60), width=int(W * 0.03))
    vig = vig.filter(ImageFilter.GaussianBlur(int(W * 0.03)))
    img.alpha_composite(vig)

    # ---- downscale to final size ---------------------------------------------
    out = img.convert("RGB").resize((SIZE, SIZE), Image.LANCZOS)
    return out


def main(argv):
    out_img = build()
    dests = []
    if argv:
        dests.append(argv[0])
    else:
        dests.append(os.path.join(os.path.dirname(os.path.abspath(__file__)),
                                  "entry.png"))
    if os.path.isdir("/output"):
        dests.append("/output/entry.png")
    for path in dests:
        out_img.save(path, format="PNG", optimize=True)
        print("wrote", path, out_img.size,
              os.path.getsize(path), "bytes")


if __name__ == "__main__":
    main(sys.argv[1:])
