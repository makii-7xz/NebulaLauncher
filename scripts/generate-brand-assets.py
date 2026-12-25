"""Generate Windows and renderer assets from the official source PNG (Pillow required)."""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[1]
source = Image.open(ROOT / "assets/nebula-logo.png").convert("RGBA")
if source.width != source.height:
    raise ValueError("A logo oficial deve ser quadrada.")

resampling = Image.Resampling.LANCZOS
source.resize((512, 512), resampling).save(ROOT / "apps/desktop/public/brand/nebula.png", optimize=True)
source.save(ROOT / "assets/nebula.ico", format="ICO", sizes=[(n, n) for n in (16, 24, 32, 48, 64, 128, 256)])

sidebar = Image.new("RGB", (164, 314), "#000000")
logo = source.resize((144, 144), resampling)
sidebar.paste(logo, (10, 52), logo)
draw = ImageDraw.Draw(sidebar)
font_dir = Path("C:/Windows/Fonts")
try:
    title = ImageFont.truetype(str(font_dir / "segoeuib.ttf"), 17)
    subtitle = ImageFont.truetype(str(font_dir / "segoeui.ttf"), 11)
except OSError:
    title = subtitle = ImageFont.load_default()
draw.text((82, 209), "NEBULA", font=title, fill="#f5f3fa", anchor="mm")
draw.text((82, 229), "LAUNCHER", font=subtitle, fill="#c278ff", anchor="mm")
sidebar.save(ROOT / "assets/installer-sidebar.bmp", format="BMP")
