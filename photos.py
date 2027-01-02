"""Photo site tool.

  python photos.py add        prepare new photos from originals/
  python photos.py preview    look at the site on this PC
  python photos.py publish    put it online
  python photos.py build      only write the site to _site/
"""
import argparse
import functools
import http.server
import io
import os
import re
import shutil
import subprocess
import sys
import threading
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta
from pathlib import Path

import yaml
from jinja2 import Environment, FileSystemLoader, StrictUndefined
from PIL import Image, ImageChops, ImageCms, ImageEnhance, ImageOps

ROOT = Path(__file__).resolve().parent
ORIGINALS = ROOT / "originals"
CONTENT = ROOT / "content" / "photos"
IMAGES = ROOT / "images"
OUT = ROOT / "_site"

TILE_SIZES = (480, 960)  # widths of the copies shown on the wall
FULL_SIZE = 2048  # longest edge of the large copy
PORTRAIT = "portrait"  # originals/portrait.jpg is for the About page, not the wall
READABLE = {".jpg", ".jpeg", ".png", ".webp", ".tif", ".tiff"}

NEW_TEXT = """---
title: Untitled
series:
place:
year:
alt:
added: {added}
---
"""


class SiteError(Exception):
    """A problem the photographer can fix; shown without a traceback."""


# ---------- add ----------

def slugify(name):
    return re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")


def image_path(slug, size):
    return IMAGES / f"{slug}-{size}.webp"


def to_srgb(im):
    profile = im.info.get("icc_profile")
    if profile:
        try:
            im = ImageCms.profileToProfile(
                im, ImageCms.ImageCmsProfile(io.BytesIO(profile)),
                ImageCms.createProfile("sRGB"), outputMode="RGB")
        except ImageCms.PyCMSError:
            pass  # unusable profile: treat the pixels as sRGB
    return im.convert("RGB")


def make_copies(source, slug):
    with Image.open(source) as opened:
        im = to_srgb(ImageOps.exif_transpose(opened))
    im.info.clear()  # drops location, camera data and everything else embedded
    w, h = im.size
    scales = {s: s / w for s in TILE_SIZES}
    scales[FULL_SIZE] = FULL_SIZE / max(w, h)
    for size, scale in scales.items():
        scale = min(scale, 1)
        copy = im.resize((max(1, round(w * scale)), max(1, round(h * scale))),
                         Image.Resampling.LANCZOS)
        copy.save(image_path(slug, size), "WEBP", method=6,
                  quality=86 if size == FULL_SIZE else 80)


def taken_at(path):
    """Capture time, used only to put a batch in order. It is never published."""
    try:
        with Image.open(path) as im:
            exif = im.getexif()
            stamp = exif.get_ifd(0x8769).get(36867) or exif.get(306)
        return datetime.strptime(str(stamp).strip("\0 "), "%Y:%m:%d %H:%M:%S")
    except (OSError, ValueError):
        return datetime.fromtimestamp(path.stat().st_mtime)


def add(redo=False):
    for folder in (ORIGINALS, CONTENT, IMAGES):
        folder.mkdir(parents=True, exist_ok=True)
    files, seen = [], {}
    for path in sorted(ORIGINALS.iterdir()):
        if not path.is_file() or path.name.startswith(".") or path.name == "Thumbs.db":
            continue
        if path.suffix.lower() not in READABLE:
            print(f"  skipped  {path.name} (save it as JPG first)")
            continue
        slug = slugify(path.stem)
        if not slug:
            raise SiteError(f"Rename {path.name} using English letters or numbers; "
                            "the name becomes the photo's web address.")
        if slug in seen:
            raise SiteError(f"{seen[slug]} and {path.name} would get the same web "
                            "address. Rename one of them.")
        seen[slug] = path.name
        files.append((path, slug))
    if not files:
        print("No photos found in the originals folder.")
        return

    files.sort(key=lambda f: taken_at(f[0]))
    now = datetime.now().replace(microsecond=0) - timedelta(seconds=len(files))

    def has_copies(slug):
        return all(image_path(slug, s).exists() for s in (*TILE_SIZES, FULL_SIZE))

    # Several at once, but never enough to slow the PC down or fill its memory
    made = 0
    with ThreadPoolExecutor(max(1, min(4, (os.cpu_count() or 2) // 2))) as pool:
        copying = {slug: pool.submit(make_copies, path, slug)
                   for path, slug in files if redo or not has_copies(slug)}
        for i, (path, slug) in enumerate(files):
            text = CONTENT / f"{slug}.md"
            if slug not in copying and (text.exists() or slug == PORTRAIT):
                continue
            try:
                if slug in copying:
                    copying[slug].result()
            except (OSError, Image.DecompressionBombError) as e:
                print(f"  skipped  {path.name} (could not read it: {e})")
                continue
            made += 1
            if slug == PORTRAIT:
                print(f"  ready    {path.name}  ->  About page")
                continue
            if not text.exists():
                text.write_text(NEW_TEXT.format(added=now + timedelta(seconds=i)),
                                encoding="utf-8")
            print(f"  ready    {path.name}  ->  content/photos/{slug}.md")
    print(f"{made} prepared, {len(files) - made} already done or skipped.")


# ---------- build ----------

def paragraphs(text):
    return [p.strip() for p in re.split(r"\n\s*\n", text) if p.strip()]


def glow(slug):
    """The colour of the light in each quarter of a photo, for the wall behind it."""
    with Image.open(image_path(slug, TILE_SIZES[0])) as opened:
        im = ImageEnhance.Color(opened.convert("RGB")).enhance(1.8)
    quarters = Image.Resampling.BOX
    plain = im.resize((2, 2), quarters).tobytes()
    squared = ImageChops.multiply(im, im).resize((2, 2), quarters).tobytes()
    # Bright parts count for more than dark ones, as they would for a real lamp
    values = [min(255, round(255 * s / max(p, 1))) for p, s in zip(plain, squared)]
    return ["rgb({} {} {})".format(*values[i:i + 3]) for i in range(0, 12, 3)]


def read_photo(path):
    """Front matter is read line by line so titles may contain colons or quotes."""
    where = path.relative_to(ROOT).as_posix()
    lines = path.read_text(encoding="utf-8-sig").splitlines()
    marks = [i for i, line in enumerate(lines) if line.strip() == "---"]
    if len(marks) < 2 or marks[0] != 0:
        raise SiteError(f"{where}: the details at the top need a --- line above and below.")
    meta = {}
    for line in lines[1:marks[1]]:
        if not line.strip() or line.lstrip().startswith("#"):
            continue
        key, colon, value = line.partition(":")
        if not colon:
            raise SiteError(f'{where}: "{line.strip()}" should look like "title: Something".')
        meta[key.strip().lower()] = value.strip()
    if not meta.get("title"):
        raise SiteError(f"{where}: the title is empty.")
    try:
        added = datetime.fromisoformat(meta.get("added", "")).replace(tzinfo=None)
    except ValueError:
        raise SiteError(f"{where}: added should look like 2026-12-25 or "
                        "2026-12-25 14:30:00.") from None

    slug = path.stem
    if slug != slugify(slug):
        raise SiteError(f"{where}: use only small letters, numbers and hyphens in the file name.")
    for size in (*TILE_SIZES, FULL_SIZE):
        if not image_path(slug, size).exists():
            raise SiteError(f"{where}: images/{slug}-{size}.webp is missing. "
                            "Run: python photos.py add")
    with Image.open(image_path(slug, FULL_SIZE)) as im:
        width, height = im.size
    body = "\n".join(lines[marks[1] + 1:]).strip()
    return {
        "slug": slug, "title": meta["title"], "series": meta.get("series", ""),
        "place": meta.get("place", ""), "year": meta.get("year", ""),
        "alt": meta.get("alt") or meta["title"], "added": added,
        "words": paragraphs(body),
        "width": width, "height": height, "glow": glow(slug),
    }


# ---------- the wall ----------

# Measured in hundredths of a column, so the page can scale it to any screen.
WALL_GAP = 7
WALL_STARTS = {2: [0, 24], 3: [56, 0, 30], 4: [40, 0, 62, 18]}  # uneven top edge
WALL_HANG = [(100, 0), (86, 14), (100, 0), (92, 0), (100, 0), (80, 8), (94, 6)]  # width, inset
SLIP_HEIGHT = 72
SLIP_EVERY = 5  # at least this many photos between two paper slips
NOTE_HEIGHT = 104  # the note that says how the wall works, in the same units
SLIP_LENGTH = 80  # longest sentence that fits on a slip


def opening_line(photo):
    """The first sentence behind a photo, when it is short enough for a slip."""
    if not photo["words"]:
        return None
    line = re.split(r"(?<=[.!?…])\s", " ".join(photo["words"][0].split()))[0]
    return line if len(line) <= SLIP_LENGTH else None


def hang(photos):
    """Place photos and slips, newest first, each in the shortest column."""
    # The first slip waits for the fourth photo, so it never hangs beside the note
    items, since = [], SLIP_EVERY - min(4, len(photos))
    for i, photo in enumerate(photos):
        width, inset = WALL_HANG[i % len(WALL_HANG)]
        items.append({"photo": photo, "line": None, "width": width, "inset": inset,
                      "span": round(width * photo["height"] / photo["width"])})
        since += 1
        line = opening_line(photo)
        if line and since >= SLIP_EVERY:
            items.append({"photo": photo, "line": line, "width": 100, "inset": 0,
                          "span": SLIP_HEIGHT})
            since = 0
    # Second, so it is on the first screen but the newest photo still leads
    items[1:1] = [{"photo": None, "line": None, "width": 100, "inset": 0, "span": NOTE_HEIGHT}] if items else []
    for columns, starts in WALL_STARTS.items():
        filled = list(starts)
        for item in items:
            c = filled.index(min(filled))
            item[f"at{columns}"] = (c + 1, filled[c] + 1)
            filled[c] += item["span"] + WALL_GAP
    return items


def load_series():
    path = ROOT / "content" / "series.yaml"
    series = (yaml.safe_load(path.read_text(encoding="utf-8")) or {}) if path.exists() else {}
    for slug, one in series.items():
        if slug != slugify(slug):
            raise SiteError(f'content/series.yaml: "{slug}" should use only small letters, '
                            "numbers and hyphens.")
        if not isinstance(one, dict) or not one.get("title"):
            raise SiteError(f'content/series.yaml: "{slug}" needs a title.')
    return series


def load_site():
    site = yaml.safe_load((ROOT / "site.yaml").read_text(encoding="utf-8"))
    site["address"] = site["address"].rstrip("/") + "/"
    site["links"] = {label: f"mailto:{to}" if "@" in to and ":" not in to else to
                     for label, to in (site.get("links") or {}).items()}
    return site


def share_picture(slug):
    """A JPG for link previews, because some apps cannot show WebP."""
    source, target = image_path(slug, FULL_SIZE), OUT / "share" / f"{slug}.jpg"
    if not target.exists() or target.stat().st_mtime < source.stat().st_mtime:
        target.parent.mkdir(parents=True, exist_ok=True)
        with Image.open(source) as im:
            im.thumbnail((1200, 1200), Image.Resampling.LANCZOS)
            im.convert("RGB").save(target, "JPEG", quality=82)
    return target


def build():
    site = load_site()
    series = load_series()
    photos = [read_photo(p) for p in sorted(CONTENT.glob("*.md"))]
    for p in photos:
        if p["series"] and p["series"] not in series:
            known = ", ".join(series) or "none yet"
            raise SiteError(f'content/photos/{p["slug"]}.md: there is no series called '
                            f'"{p["series"]}" in content/series.yaml (known: {known}).')
    photos.sort(key=lambda p: (p["added"], p["slug"]), reverse=True)

    env = Environment(loader=FileSystemLoader(ROOT / "templates"), autoescape=True,
                      undefined=StrictUndefined, trim_blocks=True, lstrip_blocks=True)
    written = {share_picture(p["slug"]) for p in photos}
    newest = photos[0]["slug"] if photos else None

    def page(at, template, **data):
        target = OUT / at / "index.html"
        depth = len(Path(at).parts)
        html = env.get_template(template).render(
            **{"site": site, "root": "../" * depth or "./", "where": at, "share": newest, **data})
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(html, encoding="utf-8")
        written.add(target)

    def gallery(home, shown, wall_at=None, **data):
        """A wall and its photo pages; next and previous stay on that wall."""
        wall_at = home if wall_at is None else wall_at
        page(wall_at, "feed.html", home=home, wall=hang(shown), **data)
        for i, p in enumerate(shown):
            page(f"{home}photo/{p['slug']}/", "photo.html", home=home, wall_at=wall_at, photo=p, share=p["slug"],
                 where=f"photo/{p['slug']}/",  # the one address search engines should keep
                 number=i + 1, total=len(shown), series=series.get(p["series"]),
                 previous=shown[i - 1] if i else None,
                 next=shown[i + 1] if i + 1 < len(shown) else None)

    used = []
    for slug, one in series.items():
        members = [p for p in photos if p["series"] == slug]
        if members:
            used.append({"slug": slug, "title": one["title"]})
            gallery(f"series/{slug}/", members, title=one["title"], intro=one.get("intro") or "",
                    share=members[0]["slug"])

    about = paragraphs((ROOT / "content" / "about.md").read_text(encoding="utf-8-sig"))
    page("", "front.html")
    gallery("", photos, "gallery/", title="Gallery", intro=site["tagline"], all_series=used)

    portrait = image_path(PORTRAIT, 960)
    size = None
    if portrait.exists():
        with Image.open(portrait) as im:
            size = im.size
    page("about/", "about.html", words=about, portrait=size)

    copies = [image_path(p["slug"], s) for p in photos for s in (*TILE_SIZES, FULL_SIZE)]
    copies += [portrait] if size else []
    copies += [f for f in (ROOT / "static").rglob("*") if f.is_file()]
    for source in copies:
        target = OUT / source.relative_to(ROOT)
        old = target.stat() if target.exists() else None
        new = source.stat()
        if not old or (old.st_size, old.st_mtime) != (new.st_size, new.st_mtime):
            target.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(source, target)
        written.add(target)
    for stale in [f for f in OUT.rglob("*") if f.is_file() and f not in written]:
        stale.unlink()
    return photos


# ---------- preview ----------

def fingerprint():
    found = [ROOT / "site.yaml"]
    for folder in ("content", "images", "templates", "static"):
        found += (ROOT / folder).rglob("*")
    return {(str(f), f.stat().st_mtime_ns) for f in found if f.is_file()}


class PreviewHandler(http.server.SimpleHTTPRequestHandler):
    """Rebuilds when something changed, so refreshing the browser is enough."""
    lock = threading.Lock()
    built = None

    def do_GET(self):
        if self.path.split("?")[0].endswith("/"):
            try:
                with self.lock:
                    now = fingerprint()
                    if now != PreviewHandler.built:
                        build()
                        PreviewHandler.built = now
            except SiteError as e:
                body = f"This needs fixing:\n\n{e}\n\nSave the file, then refresh.".encode()
                self.send_response(500)
                self.send_header("Content-Type", "text/plain; charset=utf-8")
                self.send_header("Content-Length", str(len(body)))
                self.end_headers()
                self.wfile.write(body)
                return
        super().do_GET()

    def end_headers(self):
        self.send_header("Cache-Control", "no-cache")
        super().end_headers()

    def log_message(self, *args):
        pass


def preview(port):
    OUT.mkdir(exist_ok=True)
    handler = functools.partial(PreviewHandler, directory=str(OUT))
    http.server.ThreadingHTTPServer.request_queue_size = 64  # the front page asks for many pictures at once
    with http.server.ThreadingHTTPServer(("127.0.0.1", port), handler) as server:
        print(f"Open http://localhost:{port}/  (Ctrl+C to stop)", flush=True)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass


# ---------- publish ----------

def git(*args):
    done = subprocess.run(["git", *args], cwd=ROOT, text=True, encoding="utf-8",
                          capture_output=True)
    if done.returncode:
        raise SiteError(f"git {args[0]} did not work:\n{(done.stderr or done.stdout).strip()}")
    return done.stdout


def publish():
    photos = build()
    if any("example.com" in to for to in load_site()["links"].values()):
        raise SiteError("Stopped: site.yaml still has example.com contact links. "
                        "Put your real ones in, or delete those lines.")
    git("add", "-A")
    if git("ls-files", "originals").strip():
        git("reset", "-q", "--", "originals")
        raise SiteError("Stopped: files from originals/ were about to be made public.")
    changes = git("diff", "--cached", "--name-status").strip()
    if changes:
        print(changes)
        git("commit", "-m", "Update photos")
    if git("ls-remote", "--heads", "origin", "main").strip():
        git("pull", "--rebase", "origin", "main")  # picks up words edited on GitHub
    git("push", "-u", "origin", "HEAD:main")
    print(f"Sent. {len(photos)} photos will be online once GitHub finishes building.")


def main():
    parser = argparse.ArgumentParser(description=__doc__,
                                     formatter_class=argparse.RawDescriptionHelpFormatter)
    commands = parser.add_subparsers(dest="command", required=True)
    commands.add_parser("add").add_argument(
        "--redo", action="store_true", help="remake the web copies of every photo")
    commands.add_parser("preview").add_argument("--port", type=int, default=4000)
    commands.add_parser("build")
    commands.add_parser("publish")
    args = parser.parse_args()
    try:
        if args.command == "add":
            add(args.redo)
        elif args.command == "preview":
            preview(args.port)
        elif args.command == "publish":
            publish()
        else:
            print(f"Built {len(build())} photos into _site/")
    except SiteError as e:
        sys.exit(f"\n{e}")


if __name__ == "__main__":
    main()
