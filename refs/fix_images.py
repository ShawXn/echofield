import os
from PIL import Image

os.chdir(os.path.dirname(os.path.abspath(__file__)))

def sniff(path):
    with open(path, "rb") as f:
        head = f.read(16)
    if head.startswith(b"\x89PNG"):
        return "png"
    if head.startswith(b"\xff\xd8\xff"):
        return "jpg"
    if head.startswith(b"GIF8"):
        return "gif"
    if head.startswith(b"RIFF") and head[8:12] == b"WEBP":
        return "webp"
    return None

for name in sorted(os.listdir(".")):
    if not name.lower().endswith((".png", ".jpg", ".jpeg", ".webp", ".gif")):
        continue
    real = sniff(name)
    if real is None:
        print(f"SKIP  {name}")
        continue
    ext = name.rsplit(".", 1)[1].lower().replace("jpeg", "jpg")
    if real != ext:
        target = name.rsplit(".", 1)[0] + "." + real
        if os.path.exists(target):
            os.remove(target)
        os.rename(name, target)
        print(f"RENAME {name} -> {target}")
        name = target
    if real == "gif":
        im = Image.open(name)
        print(f"  gif frames={getattr(im, 'n_frames', 1)} size={im.size}")
        im.seek(0)
        frame = im.convert("RGB")
        out = name.rsplit(".", 1)[0] + "-frame.png"
        frame.save(out, "PNG")
        print(f"  wrote {out} {frame.size}")

print("--- final listing ---")
for name in sorted(os.listdir(".")):
    if name.lower().endswith((".png", ".jpg", ".webp", ".gif")):
        im = Image.open(name)
        print(f"{name:32s} {im.size[0]}x{im.size[1]}  {os.path.getsize(name)//1024} KB")
