#!/usr/bin/env python3
"""Generate the Study Malawi icon set from one set of curves.

    python3 tools/make-icons.py [--font /path/to/PublicSans-SemiBold.ttf]

Writes into ``public/assets/img/`` (Vite/Next static ``public/`` folder; the
build copies it to ``web/``):

    icon.svg                  the mark on the blaqua tile (any size)
    safari-pinned-tab.svg     the mark alone, for Safari's pinned tabs
    favicon.ico               16, 32 and 48 px, for tabs and old crawlers
    icon-16/48/96/144/192/512.png
    apple-touch-icon.png      180 px, square: iOS rounds it itself
    icon-maskable-192/512.png full bleed, mark at 72% (Android's safe zone)
    og-1200x630.png           the card that shows when a link is shared

Needs Pillow (``pip install pillow``). The SVG is written from the same
numbers the PNGs are drawn from, so the two cannot drift apart. Nothing here
runs at request time — the output is committed, and this script is only for
changing the mark.

The mark is the Study Malawi brand: a rising sun over an open book, drawn in
the Amrata palette — blaqua tile (#013330), froth book (#f8fcff), aquatic sun
(#79d7d4). Flat design: no gradients, no shadows. ``public/favicon.svg`` holds
the same curves as hand-written SVG for the browser tab.
"""

import argparse
import os
import struct
import sys

try:
    from PIL import Image, ImageDraw, ImageFont
except ImportError:  # pragma: no cover - tooling, not the site
    sys.exit("Pillow is not installed: pip install pillow")

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "..", "public", "assets", "img")
FONTS = os.path.join(HERE, "..", "src", "app", "fonts")
WEB = os.path.join(HERE, "..", "web")

BLAQUA = "#013330"
FROTH = "#f8fcff"
AQUATIC = "#79d7d4"
AMBER = "#c49172"
INSET = 0.219  # the tile's corner radius, as a share of its side

# ---------------------------------------------------------------------------
# The mark, in a 64 x 64 box (same numbers as public/favicon.svg).
# The rising sun is Malawi's national symbol; here it rises over an open book.
# Everything below — SVG and every PNG — is drawn from these.
# ---------------------------------------------------------------------------
SUN_CX, SUN_CY, SUN_R = 32.0, 34.7, 8.7
SUN_RAYS = (
    ((32.0, 22.7), (32.0, 17.9)),
    ((26.0, 24.3), (23.6, 20.1)),
    ((38.0, 24.3), (40.4, 20.1)),
    ((21.6, 28.7), (17.5, 26.3)),
    ((42.4, 28.7), (46.5, 26.3)),
)
RAY_W = 3.0
# open book — left page outline (mirrored about x = 32 in the SVG via a
# symmetric path; we draw the full symmetric shape as a polygon)
BOOK = (
    (32.0, 39.4), (26.8, 36.1), (19.5, 34.7), (12.1, 35.6),
    (12.1, 51.9), (19.6, 50.4), (26.8, 50.3), (32.0, 53.3),
    (37.2, 50.3), (44.4, 50.4), (51.9, 51.9), (51.9, 35.6),
    (44.5, 34.7), (37.2, 36.1),
)


def mark_svg(colour=FROTH, sun=AQUATIC, mono=False):
    """The mark alone, in the 64 box. ``mono`` paints one silhouette colour."""
    if mono:
        colour, sun = FROTH, FROTH
    rays = "".join(
        '<line x1="%s" y1="%s" x2="%s" y2="%s"/>' % (a[0], a[1], b[0], b[1])
        for a, b in SUN_RAYS
    )
    book = " ".join("%s %s" % (x, y) for x, y in BOOK)
    return (
        '<path d="M23.3 34.7a8.7 8.7 0 0 1 17.4 0Z" fill="%s"/>'
        '<g stroke="%s" stroke-width="3" stroke-linecap="round">%s</g>'
        '<path d="M%sZ" fill="%s"/>'
        % (sun, sun, rays, book, colour)
    )


def f(v):
    return ("%.2f" % v).rstrip("0").rstrip(".")


def icon_svg(size=512, mark_scale=1.0, rounded=True):
    radius = ' rx="%s"' % f(size * INSET) if rounded else ""
    k = (size / 64.0) * mark_scale
    offset = (size - 64 * k) / 2
    return (
        '<svg xmlns="http://www.w3.org/2000/svg" width="%d" height="%d" viewBox="0 0 %d %d">'
        '<rect width="%d" height="%d"%s fill="%s"/>'
        '<g transform="translate(%s %s) scale(%s)">%s</g></svg>\n'
        % (size, size, size, size, size, size, radius, BLAQUA,
           f(offset), f(offset), f(k), mark_svg())
    )


def pinned_svg():
    return (
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">%s</svg>\n'
        % mark_svg(mono=True)
    )


# ---------------------------------------------------------------------------
# PNG
# ---------------------------------------------------------------------------
SS = 4  # supersampling: draw big, shrink once


def render(size, mark_scale=1.0, rounded=True, background=BLAQUA, detail="full"):
    """Draw the icon at ``size`` px.

    ``detail`` is how much of the mark survives: at 16 px the rays turn into
    grey mud, so the smallest sizes keep only the sun and the book.
    """
    big = size * SS
    img = Image.new("RGBA", (big, big), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    if rounded:
        d.rounded_rectangle([0, 0, big - 1, big - 1], radius=int(big * INSET), fill=background)
    else:
        d.rectangle([0, 0, big, big], fill=background)

    k = (size / 64.0) * mark_scale * SS
    ox = (big - 64 * k) / 2
    oy = (big - 64 * k) / 2

    def P(x, y):
        return (x * k + ox, y * k + oy)

    def stroke(seg, width, colour):
        a, b = P(*seg[0]), P(*seg[1])
        d.line([a, b], fill=colour, width=max(1, int(round(width * k))))
        r = width * k / 2
        for x, y in (a, b):
            d.ellipse([x - r, y - r, x + r, y + r], fill=colour)

    # rising sun: a half-disc sitting on the horizon line y = 34.7
    cx, cy = P(SUN_CX, SUN_CY)
    r = SUN_R * k
    d.pieslice([cx - r, cy - r, cx + r, cy + r], 180, 360, fill=AQUATIC)
    if detail != "plain":
        for seg in SUN_RAYS:
            stroke(seg, RAY_W, AQUATIC)

    # open book
    d.polygon([P(x, y) for x, y in BOOK], fill=FROTH)

    return img.resize((size, size), Image.LANCZOS)


def ico_bytes(frames):
    """A small ICO writer: PNG-compressed frames, exact pixels, no resampling."""
    header = struct.pack("<HHH", 0, 1, len(frames))
    entries, blobs, offset = b"", b"", 6 + 16 * len(frames)
    for size, png in frames:
        side = 0 if size >= 256 else size
        entries += struct.pack("<BBBBHHII", side, side, 0, 0, 1, 32, len(png), offset)
        blobs += png
        offset += len(png)
    return header + entries + blobs


def png_bytes(img):
    import io

    buf = io.BytesIO()
    img.save(buf, format="PNG", optimize=True)
    return buf.getvalue()


def load_font(path, size):
    for candidate in (path,
                      os.path.join(FONTS, "public-sans-latin-wght-normal.woff2"),
                      "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
                      "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"):
        if candidate and os.path.exists(candidate) and not candidate.endswith(".woff2"):
            try:
                return ImageFont.truetype(candidate, size)
            except OSError:
                continue
    return ImageFont.load_default()


def spaced(d, xy, text, font, fill, tracking=0, weight=0):
    x, y = xy
    for ch in text:
        d.text((x, y), ch, font=font, fill=fill, stroke_width=weight, stroke_fill=fill)
        x += d.textlength(ch, font=font) + tracking
    return x


def og_card(font_path):
    W, H = 1200, 630
    img = Image.new("RGB", (W, H), BLAQUA)
    d = ImageDraw.Draw(img)
    # A big, quiet copy of the mark fills the right half without competing with
    # the words: at 13% it reads as texture, and the card still looks right in a
    # 120x63 thumbnail.
    ghost = render(380, rounded=False).convert("RGBA")
    ghost.putalpha(ghost.getchannel("A").point(lambda a: int(a * 0.12)))
    img.paste(ghost, (780, 210), ghost)
    mark = render(200, rounded=False)
    img.paste(mark, (88, 72), mark)

    small = load_font(font_path, 30)
    bold = load_font(font_path, 76)
    body = load_font(font_path, 38)

    spaced(d, (88, 302), "STUDY MALAWI", bold, FROTH, tracking=6, weight=1)
    d.text((88, 420), "Books, notes, marking keys and past papers", font=body, fill=FROTH)
    d.text((88, 474), "for Primary and Secondary learners.", font=body, fill=AQUATIC)
    d.text((88, 550), "studymw.netlibrary.dpdns.org", font=small, fill=AQUATIC)
    return img


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--font", default=None, help="TTF for the share card")
    args = ap.parse_args()

    os.makedirs(OUT, exist_ok=True)
    written = []

    def write(name, data):
        path = os.path.join(OUT, name)
        mode = "wb" if isinstance(data, bytes) else "w"
        with open(path, mode) as fh:
            fh.write(data)
        written.append(name)

    write("icon.svg", icon_svg())
    write("safari-pinned-tab.svg", pinned_svg())

    for size, detail, scale in ((16, "plain", 1.16), (48, "full", 1.0), (96, "full", 1.0),
                                (144, "full", 1.0), (192, "full", 1.0),
                                (512, "full", 1.0)):
        write("icon-%d.png" % size, png_bytes(render(size, mark_scale=scale, detail=detail)))

    # At the root of public/ (copied to the root of web/): a browser that has
    # never seen the page asks for /favicon.ico on its own.
    root_ico = os.path.join(HERE, "..", "public", "favicon.ico")
    with open(root_ico, "wb") as fh:
        fh.write(ico_bytes([(s, png_bytes(render(s, mark_scale=1.16, detail="plain"))) for s in (16,)] +
                           [(32, png_bytes(render(32, mark_scale=1.06, detail="simple"))),
                            (48, png_bytes(render(48)))]))
    written.append("favicon.ico (public root)")

    # iOS rounds the corners itself and dislikes transparency: square, full bleed.
    write("apple-touch-icon.png", png_bytes(render(180, mark_scale=0.78, rounded=False)))

    # Android masks to any shape and only guarantees a circle of 80% width:
    # the mark keeps clear of it.
    for size in (192, 512):
        write("icon-maskable-%d.png" % size, png_bytes(render(size, mark_scale=0.72, rounded=False)))

    write("og-1200x630.png", png_bytes(og_card(args.font)))

    for name in sorted(written):
        path = os.path.join(OUT, name)
        if not os.path.exists(path):
            path = os.path.join(HERE, "..", "public", "favicon.ico")
        print("%-26s %8d bytes" % (name, os.path.getsize(path)))


if __name__ == "__main__":
    main()
