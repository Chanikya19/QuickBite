"""Copy generated food photography and fetch missing dish/restaurant assets into frontend/public/images."""

from __future__ import annotations

import shutil
from pathlib import Path
import requests
from PIL import Image

ARTIFACT_DIR = Path(r"C:\Users\HP\.gemini\antigravity-cli\brain\3b8d80d5-f5e9-464d-a428-69e8ce06a7db")
PUBLIC_IMAGES = Path(r"C:\Users\HP\Downloads\QB\frontend\public\images")
REST_DIR = PUBLIC_IMAGES / "restaurants"
DISH_DIR = PUBLIC_IMAGES / "dishes"
REST_DIR.mkdir(parents=True, exist_ok=True)
DISH_DIR.mkdir(parents=True, exist_ok=True)

GENERATED_RESTAURANTS = {
    "saffron-ember.png": ARTIFACT_DIR / "saffron_ember_1795602900362.jpg",
    "osteria-verde.png": ARTIFACT_DIR / "osteria_verde_1795602898469.jpg",
    "kuro-ramen.png": ARTIFACT_DIR / "kuro_ramen_1795602918040.jpg",
    "brioche-grill.png": ARTIFACT_DIR / "brioche_grill_1795602903592.jpg",
    "baan-thai.png": ARTIFACT_DIR / "pad_thai_emerald_green_curry_1795602960183.jpg",
    "verde-bowl.png": ARTIFACT_DIR / "miso_salmon_grain_bowl_1795602961276.jpg",
    "taco-masa.png": ARTIFACT_DIR / "blue_corn_birria_tacos_1795602964028.jpg",
    "cedar-pizza.png": ARTIFACT_DIR / "neapolitan_pepperoni_basil_pizza_1795602963222.jpg",
    "lotus-dumpling.png": ARTIFACT_DIR / "xiao_long_bao_editorial_1795602966057.jpg",
}

UNSPLASH_URLS = {
    "restaurants/mezze-olive.png": "https://images.unsplash.com/photo-1540189549336-e6e99c3679fe?auto=format&fit=crop&w=900&q=80",
    "restaurants/seoul-fire.png": "https://images.unsplash.com/photo-1553163147-622ab57be1c7?auto=format&fit=crop&w=900&q=80",
    "restaurants/crumb-cocoa.png": "https://images.unsplash.com/photo-1551024601-bec78aea704b?auto=format&fit=crop&w=900&q=80",
    "dishes/butter-chicken.png": "https://images.unsplash.com/photo-1603894584373-5ac82b2ae398?auto=format&fit=crop&w=700&q=80",
    "dishes/garlic-naan.png": "https://images.unsplash.com/photo-1601050690597-df0568f70950?auto=format&fit=crop&w=700&q=80",
    "dishes/paneer-bowl.png": "https://images.unsplash.com/photo-1565557623262-b51c2513a641?auto=format&fit=crop&w=700&q=80",
    "dishes/chaat.png": "https://images.unsplash.com/photo-1606491956689-2ea866880c84?auto=format&fit=crop&w=700&q=80",
    "dishes/risotto.png": "https://images.unsplash.com/photo-1476124369491-e7addf5db371?auto=format&fit=crop&w=700&q=80",
    "dishes/burrata.png": "https://images.unsplash.com/photo-1541529086526-db283c563270?auto=format&fit=crop&w=700&q=80",
    "dishes/tiramisu.png": "https://images.unsplash.com/photo-1571877227200-a0d98ea607e9?auto=format&fit=crop&w=700&q=80",
    "dishes/karaage.png": "https://images.unsplash.com/photo-1562967914-608f82629710?auto=format&fit=crop&w=700&q=80",
    "dishes/fries.png": "https://images.unsplash.com/photo-1573080496219-bb080dd4f877?auto=format&fit=crop&w=700&q=80",
    "dishes/curry.png": "https://images.unsplash.com/photo-1455619452474-d2be8b1e70cd?auto=format&fit=crop&w=700&q=80",
    "dishes/dessert.png": "https://images.unsplash.com/photo-1551024601-bec78aea704b?auto=format&fit=crop&w=700&q=80",
    "dishes/korean-bowl.png": "https://images.unsplash.com/photo-1553163147-622ab57be1c7?auto=format&fit=crop&w=700&q=80",
    "dishes/mezze.png": "https://images.unsplash.com/photo-1540189549336-e6e99c3679fe?auto=format&fit=crop&w=700&q=80",
}

FALLBACK_DISH_FROM_REST = {
    "dishes/pasta.png": "osteria-verde.png",
    "dishes/ramen.png": "kuro-ramen.png",
    "dishes/dumplings.png": "lotus-dumpling.png",
    "dishes/burger.png": "brioche-grill.png",
    "dishes/pad-thai.png": "baan-thai.png",
    "dishes/salad-bowl.png": "verde-bowl.png",
    "dishes/tacos.png": "taco-masa.png",
    "dishes/pizza.png": "cedar-pizza.png",
}


def save_resized_png(src: Path, dest: Path, max_w: int = 960) -> None:
    with Image.open(src) as img:
        img = img.convert("RGB")
        if img.width > max_w:
            ratio = max_w / img.width
            img = img.resize((max_w, int(img.height * ratio)), Image.Resampling.LANCZOS)
        img.save(dest, format="PNG", optimize=True)


def main() -> None:
    for target_name, src_path in GENERATED_RESTAURANTS.items():
        if src_path.exists():
            save_resized_png(src_path, REST_DIR / target_name, max_w=960)
            print("Converted generated:", target_name)

    for rel_dest, dish_src in FALLBACK_DISH_FROM_REST.items():
        src = REST_DIR / dish_src
        if src.exists():
            shutil.copyfile(src, PUBLIC_IMAGES / rel_dest)
            print("Copied dish from generated:", rel_dest)

    for rel_dest, url in UNSPLASH_URLS.items():
        dest = PUBLIC_IMAGES / rel_dest
        try:
            resp = requests.get(url, timeout=15)
            resp.raise_for_status()
            tmp = dest.with_suffix(".tmp.jpg")
            tmp.write_bytes(resp.content)
            save_resized_png(tmp, dest, max_w=900)
            tmp.unlink(missing_ok=True)
            print("Downloaded:", rel_dest)
        except Exception as exc:
            print("Fallback for", rel_dest, "because:", exc)
            # Fallback to one of our generated high-res images
            fallback_src = REST_DIR / "saffron-ember.png"
            if "crumb" in rel_dest or "dessert" in rel_dest or "tiramisu" in rel_dest:
                fallback_src = REST_DIR / "osteria-verde.png"
            elif "mezze" in rel_dest:
                fallback_src = REST_DIR / "verde-bowl.png"
            elif "seoul" in rel_dest or "korean" in rel_dest:
                fallback_src = REST_DIR / "kuro-ramen.png"
            shutil.copyfile(fallback_src, dest)


if __name__ == "__main__":
    main()
