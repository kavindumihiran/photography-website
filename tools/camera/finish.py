"""Turns what render.py kept into the pictures in static/camera/.

  python tools/camera/finish.py     needs numpy, opencv-python and Pillow
"""
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import cv2
import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent.parent
RAW, OUT = ROOT / ".scratch" / "camera", ROOT / "static" / "camera"
OUT.mkdir(parents=True, exist_ok=True)


def load(name):
    return np.load(RAW / f"{name}.npy").astype(np.float32)[..., :3]


def shape(name):
    """Where the camera is, from 0 to 1, so the page can cut it out of its background."""
    return np.clip(np.load(RAW / f"{name}.npy")[0, ..., 3].astype(np.float32), 0, 1)


def solid(light, cover):
    """Edge pixels are part camera, part empty room: give them the full colour of the camera."""
    return light / np.maximum(cover, 0.08)[..., None]


def cut(picture, cover):
    return np.dstack([picture, np.round(cover * 255).astype(np.uint8)])


def tone(x, exposure=2.1):
    x = np.maximum(x * exposure - 0.002, 0)
    x = x * (2.51 * x + 0.03) / (x * (2.43 * x + 0.59) + 0.14)
    return np.clip(x, 0, 1) ** (1 / 2.2)


def calm(x, strength):
    """8-bit picture with the grain of the renderer taken out."""
    x = np.round(np.clip(x, 0, 1) * 255).astype(np.uint8)
    if not strength:
        return x
    x = cv2.medianBlur(x, 3) if strength > 6 else x
    return cv2.fastNlMeansDenoisingColored(x, None, strength, strength, 5, 15)


def save(name, picture, width=None, quality=82):
    im = Image.fromarray(picture)
    if width:
        im = im.resize((width, round(im.height * width / im.width)), Image.Resampling.LANCZOS)
    im.save(OUT / f"{name}.webp", "WEBP", quality=quality, method=6)


def front():
    """Three pictures of one camera, each lit by one lamp; added together they are the whole."""
    cover = shape("front")
    light = solid(load("front")[:3], cover)
    total = light.sum(0)
    whole = tone(total)
    for i, name in enumerate(("key", "rim", "fill")):
        part = calm(whole * light[i] / np.maximum(total, 1e-6), 4)
        save(f"{name}-2400", part)
        save(f"{name}-1200", part, 1200)
    for name, width in (("shape", None), ("shape-1200", 1200)):
        save(name, cut(np.zeros((*cover.shape, 3), np.uint8), cover), width)
    # Its shadow on the wall, small because it is only a blur
    room = np.pad(cv2.resize(cover, (300, 240), interpolation=cv2.INTER_AREA), 60)
    save("shadow", cut(np.zeros((*room.shape, 3), np.uint8), cv2.GaussianBlur(room, (0, 0), 14)))


def lens():
    save("lens", calm(tone(load("lens")[:3].sum(0)), 10))


def back():
    cover = shape("back")
    save("turn-36", cut(calm(tone(solid(load("back")[:3].sum(0), cover)), 7), cover), quality=72)


def iris(i):
    save(f"iris-{i}", calm(tone(load(f"iris-{i}")[3] * BLADES), 16), quality=82)


def turn(i):
    light, cover = load(f"turn-{i}"), shape(f"turn-{i}")
    save(f"turn-{i}", cut(calm(tone(solid(light[:3].sum(0) + light[3] * BLADES, cover)), 10), cover), quality=60)


def still():
    """The whole camera in one picture, for browsers without JavaScript."""
    def light(name):
        return np.asarray(Image.open(OUT / f"{name}.webp").convert("RGB")).astype(np.float32)
    whole = light("key-1200") * 0.88 + light("rim-1200") * 0.88 + light("fill-1200") * 0.85
    blades = cv2.resize(light("iris-4"), (422, 422), interpolation=cv2.INTER_AREA)
    whole[333:755, 415:837] += blades  # round the middle of the lens
    cover = np.asarray(Image.open(OUT / "shape-1200.webp"))[..., 3] / 255
    save("still", cut(np.clip(whole, 0, 255).astype(np.uint8), cover))


BLADES = 0.32  # brightness of the aperture blades
jobs = {"front": front, "lens": lens, "back": back}
jobs |= {f"iris-{i}": lambda i=i: iris(i) for i in range(16)}
jobs |= {f"turn-{i}": lambda i=i: turn(i) for i in range(36)}
wanted = sys.argv[1:] or jobs  # name some to make only those
with ThreadPoolExecutor(3) as pool:
    for done in [pool.submit(jobs[n]) for n in wanted if (RAW / f"{n}.npy").exists()]:
        done.result()
still()
print(sum(f.stat().st_size for f in OUT.iterdir()) // 1024, "KB in", OUT)
