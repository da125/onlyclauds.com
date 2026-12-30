"""Convert an uploaded photo to WebP and add it to public/posts.json."""
import io
import json
import os
import re
import subprocess
import sys
import time
import urllib.error
import urllib.request

from PIL import Image, ImageOps
from pillow_heif import register_heif_opener

register_heif_opener()

WEBP_QUALITY = 80
MAX_WIDTH = 1600
POSTS = "public/posts.json"
ALLOWED_ORIGINS = {"https://onlyclauds.com", "https://www.onlyclauds.com"}


def http(url, method="GET"):
    req = urllib.request.Request(url, method=method, headers={"User-Agent": "onlyclauds-publisher"})
    with urllib.request.urlopen(req, timeout=60) as r:
        return r.read()


def download(url):
    # KV can take up to a minute to reach another region.
    last = None
    for _ in range(18):
        try:
            return http(url)
        except (urllib.error.URLError, TimeoutError) as e:
            last = e
            time.sleep(10)
    sys.exit(f"Could not download the uploaded photo: {last}")


def to_webp(data):
    img = Image.open(io.BytesIO(data))
    icc = img.info.get("icc_profile")
    img = ImageOps.exif_transpose(img)
    if img.mode in ("RGBA", "LA") or (img.mode == "P" and "transparency" in img.info):
        img = img.convert("RGBA")
    elif img.mode != "RGB":
        img = img.convert("RGB")
        icc = None
    if img.width > MAX_WIDTH:
        height = round(img.height * MAX_WIDTH / img.width)
        img = img.resize((MAX_WIDTH, height), Image.LANCZOS)
    out = io.BytesIO()
    # EXIF (including GPS) is not passed on, so it is stripped.
    kwargs = {"icc_profile": icc} if icc else {}
    img.save(out, "WEBP", quality=WEBP_QUALITY, method=4, **kwargs)
    return out.getvalue()


def dump_posts(posts):
    text = json.dumps(posts, indent=2, ensure_ascii=False)
    return re.sub(
        r'("tags": )\[([^\]]*)\]',
        lambda m: m.group(1) + json.dumps(json.loads("[" + m.group(2) + "]"), ensure_ascii=False),
        text,
    ) + "\n"


def git(*args, check=True):
    return subprocess.run(["git", *args], check=check, capture_output=True, text=True)


def publish(post, webp):
    date = post["date"]
    if not re.fullmatch(r"\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d", date):
        sys.exit("Invalid date")
    image = "images/post_" + date.replace(":", "-") + ".webp"
    entry = {"date": date, "caption": post["caption"], "image": image, "tags": post.get("tags", [])}
    if post.get("location"):
        entry["location"] = post["location"]

    git("config", "user.name", "onlyclauds-post-bot")
    git("config", "user.email", "41898282+github-actions[bot]@users.noreply.github.com")

    for attempt in range(5):
        git("fetch", "--depth", "1", "origin", "main")
        git("reset", "--hard", "FETCH_HEAD")
        with open(POSTS, encoding="utf-8") as f:
            posts = json.load(f)
        if any(p.get("date") == date for p in posts):
            print("Post already exists, skipping.")
            return
        os.makedirs("public/images", exist_ok=True)
        with open("public/" + image, "wb") as f:
            f.write(webp)
        posts.insert(0, entry)
        with open(POSTS, "w", encoding="utf-8") as f:
            f.write(dump_posts(posts))
        git("add", POSTS, "public/" + image)
        git("commit", "-m", "Add post: " + " ".join(post["caption"].split())[:50])
        result = git("push", "origin", "HEAD:main", check=False)
        if result.returncode == 0:
            print("Published", image)
            return
        print("Push failed, retrying:", result.stderr)
        time.sleep(3 + attempt * 3)
    sys.exit("Could not push the new post.")


def main():
    with open(os.environ["GITHUB_EVENT_PATH"], encoding="utf-8") as f:
        payload = json.load(f)["client_payload"]
    upload_id = payload["id"]
    origin = payload["origin"]
    if origin not in ALLOWED_ORIGINS or not re.fullmatch(r"[0-9a-f]{64}", upload_id):
        sys.exit("Invalid upload reference")
    post = json.loads(payload["post"])
    url = f"{origin}/api/post?id={upload_id}"

    data = download(url)
    webp = to_webp(data)
    print(f"Converted {len(data)} bytes to {len(webp)} bytes")
    publish(post, webp)
    try:
        http(url, "DELETE")
    except Exception as e:
        print("Cleanup skipped (upload expires on its own):", e)


if __name__ == "__main__":
    main()
