from pathlib import Path
import os

from PIL import Image, ImageDraw


root = Path(
    os.environ.get(
        "REPORT_RENDER_DIR",
        str(Path(__file__).resolve().parent.parent / "deliverables" / "render"),
    )
)
pages = sorted(root.glob("page-*.png"), key=lambda path: int(path.stem.split("-")[1]))
width = 340
height = 440
padding = 16
columns = 5
rows = (len(pages) + columns - 1) // columns
sheet = Image.new(
    "RGB",
    (columns * (width + padding) + padding, rows * (height + padding) + padding),
    "#D9DDE3",
)
draw = ImageDraw.Draw(sheet)
for index, page in enumerate(pages):
    image = Image.open(page).convert("RGB")
    image.thumbnail((width, height - 24))
    x = padding + (index % columns) * (width + padding)
    y = padding + (index // columns) * (height + padding)
    sheet.paste(image, (x, y))
    draw.text((x, y + height - 20), page.stem, fill="black")
sheet.save(root / "contact.png")
