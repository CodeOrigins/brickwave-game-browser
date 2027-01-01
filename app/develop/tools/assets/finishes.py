"""Paint the lacquered cabinet and the wet workshop glass. No runtime assets as inputs."""
from math import cos, pi, sin
from pathlib import Path
from random import Random

from PIL import Image, ImageChops, ImageDraw, ImageFilter, ImageOps


ROOT = Path(__file__).resolve().parents[3] / "core" / "styles"
rng = Random(1403)
ri = rng.randint


def wash(im, x, y, rx, ry, color, intensity):
    """Soft elliptical pool of light, clipped at the edge of the surface."""
    falloff = ImageOps.invert(Image.radial_gradient("L")).point(
        lambda v: round(intensity * (v / 255) ** 2))
    im.paste(color, (x - rx, y - ry, x + rx, y + ry), falloff.resize((2 * rx, 2 * ry)))


def grain(im, strength):
    field = Image.frombytes("L", im.size, rng.randbytes(im.width * im.height))
    field = field.point(lambda v: 128 + round((v - 128) * strength / 128))
    return ImageChops.add(im, field.convert("RGB"), offset=-128)


def save(im, style, name):
    path = ROOT / style / "backgrounds" / f"{name}.png"
    path.parent.mkdir(parents=True, exist_ok=True)
    im.quantize(256, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE).save(path, optimize=True)


def walnut():
    w, h = 1440, 900
    im = Image.new("RGB", (w, h), "#27150f")
    pen = ImageDraw.Draw(im, "RGBA")
    for i in range(-32, w + 32):
        tint = rng.choice([(230, 129, 51, ri(5, 18)), (9, 6, 4, ri(12, 65))])
        points = []
        for y in range(0, h + 12, 12):
            knot = 16 * sin(i / 63 + y / 155) + 5 * cos(i / 27 - y / 72)
            points.append((i + knot + rng.random() * 2, y))
        pen.line(points, tint, ri(1, 3))
    for i in range(8000):
        x, y = ri(0, w), ri(0, h)
        pen.line((x, y, x + ri(-1, 1), y + ri(1, 34)), (230, 142, 68, ri(2, 15)))
    wash(im, 392, -45, 1120, 830, "#b76731", 73)
    wash(im, 1050, h, 1050, h, "#060913", 180)
    for x in (28, 34, w - 34, w - 28):
        pen.line((x, 0, x, h), "#0e0b07", 3)
        pen.line((x - 2, 0, x - 2, h), "#705030")
    save(im, "realistic", "walnut")


def lacquer():
    n = 960
    im = Image.new("RGB", (n, n), "#0c2225")
    pen = ImageDraw.Draw(im, "RGBA")
    wash(im, 342, 160, 950, 1250, "#306566", 190)
    wash(im, 780, 640, 780, 670, "#11232e", 140)
    brass, copper, black = (246, 195, 111, 69), (221, 77, 36, 75), (3, 9, 14, 80)
    # Faded screen print, under the lacquer and its scratches.
    for sign in (-1, 1):
        def mirror(points):
            return [(480 + sign * dx, y) for dx, y in points]

        for i, color in enumerate((brass, copper, brass)):
            d = 425 - 13 * i
            pen.line(mirror([(d, 80), (d, 620 - i * 18), (211, 811 - i * 4), (100, 811 - i * 4)]),
                     color, (3, 12, 2)[i])
        for i in range(6):
            x, y = 425 - 35 * i, 710 + 29 * i
            pen.polygon(mirror([(x, y), (x, y + 18), (x - 38, y + 51), (x - 38, y + 33)]), brass)
        for i in range(3):
            y = 494 + i * 33
            feather = mirror([(78, y + 7), (292 - i * 39, y - 37),
                              (260 - i * 39, y - 9), (102, y + 23)])
            pen.polygon(feather, (227, 188, 112, 56))
            pen.line(feather[:2], (255, 239, 181, 65), 2)
        pen.line(mirror([(111, 458), (111, 420), (65, 456), (60, 456)]), copper, 5)
    for rad, width, color in [(165, 2, brass), (154, 9, copper), (143, 2, brass), (131, 8, black)]:
        pen.arc((480 - rad, 555 - rad, 480 + rad, 555 + rad), 8, 172, color, width)
    for i in range(9):
        y = i * 14
        extent = round((134 ** 2 - y ** 2) ** .5)
        pen.rectangle((480 - extent, 555 - y, 480 + extent, 560 - y + i // 2), fill=(255, 153, 56, 39))
    for offset, color in ((12, black), (0, (251, 213, 139, 63))):
        pen.polygon([(393, 610 + offset), (498, 474 + offset), (480, 557 + offset),
                     (568, 532 + offset), (455, 663 + offset), (486, 589 + offset)], color)
    for i in range(10):
        pen.line((105 + 74 * i, 44, 151 + 74 * i, 44), brass, 2)
    for x in (25, n - 25):
        for y in (61, 478, 898):
            pen.ellipse((x - 6, y - 5, x + 6, y + 7), black)
            pen.ellipse((x - 5, y - 6, x + 5, y + 4), "#475552", "#897c55")
            pen.line((x - 3, y + 1, x + 3, y - 3), "#1b2624", 2)
    for i in range(5500):
        x, y = ri(0, n), ri(0, n)
        pen.line((x, y, x + ri(-5, 5), y + ri(0, 2)), rng.choice([(9, 23, 19, 45), (242, 210, 157, 20)]))
    for i in range(128):
        x, y, r = ri(0, n), ri(0, n), ri(160, 630)
        a = ri(0, 360)
        pen.arc((x - r, y - r, x + r, y + r), a, a + ri(4, 23), (240, 224, 192, ri(5, 23)))
    wash(im, 170, 18, 700, 320, "#ffe197", 21)
    for i in range(44):
        pen.rectangle((i, i, n - i - 1, n - i - 1), outline=(0, 5, 7, round(198 * (1 - i / 44) ** 3)))
    save(grain(im, 5), "realistic", "lacquer")


def tower(pen, x, y):
    iron = "#101c20"
    # Height, outside and inside of each bowed leg. Leave sky between the struts.
    sections = [(37, 7, 0), (77, 9, 1), (116, 12, 2), (153, 16, 4), (186, 21, 6),
                (215, 28, 10), (240, 35, 14), (268, 45, 22), (298, 59, 32),
                (330, 76, 45), (361, 97, 62), (390, 120, 79)]
    for (a, outer, inner), (b, foot, toe) in zip(sections, sections[1:]):
        for side in (-1, 1):
            u, v = x + side * outer, x + side * inner
            s, t = x + side * foot, x + side * toe
            pen.line((u, y + a, s, y + b), iron, 6)
            pen.line((v, y + a, t, y + b), iron, 4)
            pen.line((u, y + a, t, y + b), iron, 3)
            pen.line((v, y + a, s, y + b), iron, 3)
            pen.line((s, y + b, t, y + b), iron, 3)
            if a < 298:
                pen.line((v, y + a, 2 * x - t, y + b), iron, 3)
        if b < 298:
            pen.line((x - foot, y + b, x + foot, y + b), iron, 3)
    for radius in (83, 72):
        pen.arc((x - radius, y + 390 - radius, x + radius, y + 390 + radius), 180, 360, iron, 5)
    for i in range(1, 16):
        theta = pi * i / 16
        pen.line([(x + r * cos(theta), y + 390 - r * sin(theta)) for r in (71, 84)], iron, 3)
    for top, span in ((38, 13), (215, 36), (298, 70)):
        pen.rectangle((x - span, y + top - 4, x + span, y + top + 6), iron)
        pen.line((x - span, y + top - 9, x + span, y + top - 9), iron, 2)
        for u in range(x - span, x + span, 9):
            pen.line((u, y + top - 9, u, y + top), iron, 2)
            pen.line((u + 2, y + top, u + 5, y + top), "#aa733c", 2)
    pen.rectangle((x - 6, y + 22, x + 6, y + 35), iron)
    pen.line((x, y, x, y + 24), iron, 4)
    pen.ellipse((x - 3, y - 2, x + 3, y + 4), "#ff6334")


def skyline(im, court):
    w, h = im.size
    base = round(h * .79)
    x = w // 4 if court else w - 192
    wash(im, w // 2, base - 150, w, h, "#5795a0", 255)
    wash(im, x, base - 163, 490, 465, "#ffbf6b", 213)
    wash(im, w * 3 // 4, base - 111, 410, 315, "#b4ece5", 167)
    pen = ImageDraw.Draw(im, "RGBA")
    for u in range(-12, w, 34):
        top = base - ri(34, 112)
        pen.rectangle((u, top, u + 36, h), "#354951")
        if not ri(0, 3):
            pen.rectangle((u + 5, top - ri(50, 129), u + 16, top), "#40545a")
    im = im.filter(ImageFilter.GaussianBlur(5))
    wash(im, x, base - 64, 389, 216, "#ffad58", 188)
    pen = ImageDraw.Draw(im, "RGBA")
    tower(pen, x, base - 390)
    plant = int(w * .72) if court else 160
    for dx, height, radius in [(-172, 211, 9), (-67, 249, 13), (0, 320, 16), (46, 281, 14), (134, 190, 10)]:
        u, top = plant + dx, base - height
        pen.polygon([(u - radius, base), (u - radius + 4, top), (u + radius - 4, top),
                     (u + radius, base)], "#17282d")
        pen.line((u - radius + 5, top, u - radius, base), "#99693e", 3)
        for dy in (0, 10, 41, 82):
            pen.rectangle((u - radius, top + dy, u + radius, top + dy + 4), "#101f28")
        pen.rectangle((u - radius + 4, top + 14, u + radius - 4, top + 29), "#633828")
        for i in range(14):
            wash(im, u + i * 5, top - 9 - i * 4, 18 + i * 3, 23 + i, "#27373c", 95 - 6 * i)
    for top in (base - 149, base - 131):
        pen.line((plant - 199, top, plant + 163, top), "#16252b", 5)
    for u in range(plant - 199, plant + 161, 30):
        pen.line((u, base - 149, u + 15, base - 131, u + 30, base - 149), "#152730", 4)
    for left, count, top in [(-54, 3, base - 65), (x - 173, 6, base + 5),
                             (plant - 299, 4, base - 54), (plant - 92, 6, base - 95)]:
        for u in range(left, left + count * 55, 55):
            pen.polygon([(u, top), (u + 53, top - 30), (u + 53, top), (u + 56, top),
                         (u + 56, h), (u, h)], "#111f26")
            pen.line((u, top, u + 53, top - 30), "#0c171b", 5)
            pen.line((u + 27, top - 6, u + 49, top - 18), "#996136", 4)
            for row in (9, 32):
                for k in range(5):
                    a = u + 6 + 9 * k
                    pen.rectangle((a, top + row, a + 5, top + row + 12), (245, 151, 63, ri(20, 154)))
    wash(im, plant - 90, base, 380, 144, "#cc6231", 83)
    return im.filter(ImageFilter.GaussianBlur(1.05))


def braces(pen, x, width, h):
    edge = x + width if x < width else x
    pen.line((edge, 0, edge, h), "#070e12", 15)
    pen.line((edge, 0, edge, h), "#253134", 9)
    pen.line((edge - 4, 0, edge - 4, h), "#69513b", 2)
    for top in range(-45, h, width * 2):
        bottom = top + width * 2
        for a, b in ((x, x + width), (x + width, x)):
            pen.line((a, top, b, bottom), "#060c10", 19)
            pen.line((a, top, b, bottom), "#1e2a2b", 13)
            pen.line((a - 6, top, b - 6, bottom), "#68533c", 2)
        for u, v in ((x + width // 2, top + width), (edge, bottom)):
            pen.rectangle((u - 13, v - 18, u + 13, v + 18), "#192528", "#080f14", 2)
            pen.line((u - 11, v + 14, u - 11, v - 16, u + 10, v - 16), "#4d4f43", 2)
            for a in (u - 6, u + 6):
                for b in (v - 10, v + 10):
                    pen.ellipse((a - 5, b - 5, a + 5, b + 5), "#070b0d")
                    pen.ellipse((a - 4, b - 4, a + 3, b + 3), "#3b3b30")
                    pen.arc((a - 4, b - 4, a + 3, b + 3), 165, 282, "#ac8757", 2)


def wet_glass(im):
    w, h = im.size
    pen = ImageDraw.Draw(im, "RGBA")
    for i in range(w // 4):
        x, y = ri(0, w), ri(0, h)
        path = [(x + sin(k * .12 + x) * 1.6 + sin(k * .031) * 3, y + k) for k in range(0, ri(30, 350), 4)]
        pen.line(path, (2, 19, 26, ri(20, 78)), 3)
        pen.line([(u + 1, v) for u, v in path], (189, 223, 212, ri(8, 48)))
    for i in range(w * 3):
        x, y, r = ri(0, w), ri(0, h), rng.choice((1, 1, 1, 2, 3))
        pen.ellipse((x - r, y - r * 2, x + r, y + r), (3, 10, 17, 76))
        pen.arc((x - r, y - r * 2, x + r, y + r), 50, 146, (151, 218, 215, ri(26, 95)))
    for i in range(90):
        x, y = ri(0, w), ri(0, h)
        pen.line((x, y, x - 8, y + ri(40, 95)), (194, 207, 222, ri(8, 25)))


def casing(pen, left, top, right, bottom):
    pen.rectangle((left, top, right, bottom), "#080f13")
    pen.rectangle((left + 4, top + 3, right - 5, bottom - 6), "#1e2a2b", "#634730", 2)
    pen.rectangle((left + 8, top + 6, right - 9, bottom - 9), "#121b1b")
    for x in (left + 9, right - 9):
        for y in (top + 9, bottom - 10):
            pen.ellipse((x - 4, y - 4, x + 4, y + 4), "#060b0d", "#4c4436")
            pen.line((x - 1, y + 1, x + 1, y - 1), "#89704a", 2)


def workshop(w, h, court):
    im = skyline(Image.new("RGB", (w, h), "#121d25"), court)
    wet_glass(im)
    pen = ImageDraw.Draw(im, "RGBA")
    pen.rectangle((0, 0, w, h), (2, 9, 15, 85 if court else 96))
    for y in range(15, h // 2, 62):
        pen.polygon([(0, y), (w, y + 95), (w, y + 127), (0, y + 32)], (5, 12, 14, 62))
    wash(im, 52, 347, 840, 490, "#ff861e", 65)
    for i in range(8):
        y = i * 51 - 27
        pen.polygon([(0, y), (w, y + 10), (w, y + 45), (0, y + 35)], (5, 11, 16, 195))
        pen.line((0, y, w, y + 10), (228, 154, 71, 80), 2)
        pen.line((0, y + 34, w, y + 44), (5, 8, 12, 165), 4)
        pen.line((0, y + 37, int(w * .56), y + 42), (247, 156, 35, 62), 3)
    for x in [w // 9, 8 * w // 9]:
        pen.line((x, 0, x, 375), "#0b1416", 5)
        for y in range(0, 380, 51):
            pen.line((x - 4, y, x + 4, y), "#6f522f", 3)
    for i in range(4):
        pts = []
        for x in range(-4, w + 6, 4):
            y = h * .81 + (i - 2) * 16 + sin(x / w * pi) * (77 - 10 * i)
            pts.append((x, y))
        pen.line(pts, "#081317", 3 + i)
    span = 73 if court else 142
    inset = 7 if court else 33
    for x in (inset, w - inset - span):
        braces(pen, x, span, h)
    for x in ([-42, w - 21] if court else [-15, 298, w - 352, w - 64]):
        casing(pen, x, -18, x + 64, h + 18)
        for k in range(10):
            y = 15 + k * 92
            pen.rectangle((x + 22, y, x + 43, y + 67), "#060c12", "#393a2e")
            pen.line((x + 27, y, x + 27, y + 65), "#66462b", 3)
    for x in (0, w - 180):
        casing(pen, x - 26, h - 105, x + 206, h + 40)
        for col in range(14):
            u = x + 4 + 12 * col
            pen.rectangle((u, h - 72, u + 7, h - 27), "#050a0c", "#31302a")
    casing(pen, -15, h - 38, w + 15, h + 20)
    for i in range(1900):
        x, y = ri(0, w), ri(0, h)
        if y < 388 or y > h - 79 or x < 45 or x > w - 45:
            pen.line((x, y, x + ri(1, 19), y + ri(-2, 2)), (199, 162, 121, ri(5, 34)))
    for i in range(52):
        pen.rectangle((i, i, w - i - 1, h - i - 1), outline=(0, 3, 9, round(118 * (1 - i / 52) ** 2)))
    save(grain(im, 3), "tech-noir", "glass" if court else "workshop")


if __name__ == "__main__":
    walnut()
    lacquer()
    workshop(960, 960, True)
    workshop(1440, 900, False)
