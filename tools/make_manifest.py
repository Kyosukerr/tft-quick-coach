#!/usr/bin/env python3
"""Écrit data/manifest.json : version et empreinte SHA-256 des six fichiers de données.

À relancer après toute modification de data/*.json (npm run manifest), puis publier les sept
fichiers ensemble. L'appli n'accepte un jeu de données que si les six fichiers correspondent
au manifeste et que meta.dataVersion est celle du manifeste ; sinon elle garde le précédent.
"""
import hashlib, json, pathlib

DATA = pathlib.Path(__file__).resolve().parent.parent / "data"
FILES = ["meta", "champions", "traits", "items", "augments", "comps"]

meta = json.loads((DATA / "meta.json").read_text())
manifest = {
    "dataVersion": meta["dataVersion"],
    "files": {f: hashlib.sha256((DATA / f"{f}.json").read_bytes()).hexdigest() for f in FILES},
}
(DATA / "manifest.json").write_text(json.dumps(manifest, indent=1) + "\n")
print("data/manifest.json :", manifest["dataVersion"])
