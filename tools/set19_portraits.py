#!/usr/bin/env python3
"""Portraits du Set 19 : remplace assets/champions/<id>.png par l'image du set (tft.ninja).

CommunityDragon n'a pas encore extrait le Set 19 (2/12/2026, toujours au Set 18) : sans cet
outil, les portraits sont des icônes de League of Legends ou d'anciens sets, difficiles à
reconnaître en partie. Les WebP téléchargés sont convertis en PNG avec `sips` (macOS) ; un
fichier qui n'est pas une image valide est ignoré et l'ancien portrait reste en place.
build_assets.py ne retélécharge pas un portrait existant : il garde donc ceux-ci.

    python3 tools/set19_portraits.py
"""
import json, pathlib, subprocess, sys, tempfile, urllib.request

ROOT = pathlib.Path(__file__).resolve().parent.parent
URL = "https://tft.ninja/img/sets/19/champions/{}.webp"
SLUG = {"ksante": "k-sante", "kaisa": "kai-sa", "akali-kda": "akali-k-da"}  # orthographe tft.ninja


def main():
    champs = json.loads((ROOT / "data/champions.json").read_text())
    failed = []
    with tempfile.TemporaryDirectory() as tmp:
        for c in champs:
            src = pathlib.Path(tmp) / f"{c['id']}.webp"
            dest = ROOT / f"assets/champions/{c['id']}.png"
            try:
                req = urllib.request.Request(URL.format(SLUG.get(c["id"], c["id"])), headers={"User-Agent": "tft-quick-coach/1.0 (usage personnel)"})
                with urllib.request.urlopen(req, timeout=60) as r:
                    if r.headers.get_content_type() != "image/webp":
                        raise ValueError(r.headers.get_content_type())
                    src.write_bytes(r.read())
                out = pathlib.Path(tmp) / f"{c['id']}.png"
                subprocess.run(["sips", "-s", "format", "png", str(src), "--out", str(out)], check=True, capture_output=True)
                dest.write_bytes(out.read_bytes())
                c["icon"] = f"assets/champions/{c['id']}.png"
            except Exception as e:
                failed.append(f"{c['id']} ({e})")
    (ROOT / "data/champions.json").write_text(json.dumps(champs, ensure_ascii=False, indent=1))
    print(len(champs) - len(failed), "portraits du Set 19")
    if failed:
        print("ancien portrait gardé :", ", ".join(failed))
        sys.exit(1)


if __name__ == "__main__":
    main()
