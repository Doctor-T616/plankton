#!/usr/bin/env python3
"""Register a plankton observation image in the local library."""

from __future__ import annotations

import argparse
import csv
import shutil
import sqlite3
import uuid
from datetime import datetime, timezone
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
OBSERVATIONS_CSV = ROOT / "data" / "observations.csv"
DB_PATH = ROOT / "build" / "plankton_library.sqlite"
CURATED_DIR = ROOT / "images" / "curated"

FIELDS = [
    "observation_id",
    "image_path",
    "sample_id",
    "species_id",
    "confidence",
    "magnification",
    "location",
    "collection_date",
    "observer",
    "preparation",
    "features_seen",
    "notes",
    "created_at",
]


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--image", required=True, help="Path to the source image.")
    parser.add_argument("--sample-id", default="", help="Sample identifier.")
    parser.add_argument("--species-id", default="", help="species_id from data/species.csv.")
    parser.add_argument(
        "--confidence",
        default="unknown",
        choices=["high", "medium", "low", "unknown"],
        help="Identification confidence.",
    )
    parser.add_argument("--magnification", default="", help="Microscope magnification.")
    parser.add_argument("--location", default="", help="Sampling location.")
    parser.add_argument("--collection-date", default="", help="Collection date, YYYY-MM-DD.")
    parser.add_argument("--observer", default="", help="Observer or identifier.")
    parser.add_argument("--preparation", default="", help="Slide or preservation method.")
    parser.add_argument("--features-seen", default="", help="Observed diagnostic features.")
    parser.add_argument("--notes", default="", help="Free-text notes.")
    parser.add_argument(
        "--copy-to-curated",
        action="store_true",
        help="Copy the image into images/curated/<species_id or unknown>/.",
    )
    return parser.parse_args()


def ensure_header(path: Path) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    if path.exists() and path.stat().st_size > 0:
        return
    with path.open("w", encoding="utf-8", newline="") as handle:
        writer = csv.DictWriter(handle, fieldnames=FIELDS)
        writer.writeheader()


def relative_image_path(source: Path, species_id: str, copy_to_curated: bool) -> str:
    if not source.exists():
        raise FileNotFoundError(source)
    if not copy_to_curated:
        return str(source.resolve().relative_to(ROOT)) if source.resolve().is_relative_to(ROOT) else str(source.resolve())

    folder = CURATED_DIR / (species_id or "unknown")
    folder.mkdir(parents=True, exist_ok=True)
    destination = folder / source.name
    if destination.exists():
        destination = folder / f"{destination.stem}_{uuid.uuid4().hex[:8]}{destination.suffix}"
    shutil.copy2(source, destination)
    return str(destination.relative_to(ROOT))


def species_exists(species_id: str) -> bool:
    if not species_id:
        return True
    if not DB_PATH.exists():
        return True
    conn = sqlite3.connect(DB_PATH)
    try:
        row = conn.execute(
            "SELECT 1 FROM species WHERE species_id = ? LIMIT 1", (species_id,)
        ).fetchone()
    finally:
        conn.close()
    return row is not None


def append_observation(row: dict[str, str]) -> None:
    ensure_header(OBSERVATIONS_CSV)
    with OBSERVATIONS_CSV.open("a", encoding="utf-8", newline="") as handle:
        writer = csv.DictWriter(handle, fieldnames=FIELDS)
        writer.writerow(row)


def main() -> None:
    args = parse_args()
    if not species_exists(args.species_id):
        raise SystemExit(
            f"Unknown species_id: {args.species_id}. Add it to data/species.csv first."
        )

    observation_id = f"obs_{datetime.now(timezone.utc).strftime('%Y%m%d%H%M%S')}_{uuid.uuid4().hex[:8]}"
    image_path = relative_image_path(Path(args.image), args.species_id, args.copy_to_curated)
    row = {
        "observation_id": observation_id,
        "image_path": image_path,
        "sample_id": args.sample_id,
        "species_id": args.species_id,
        "confidence": args.confidence,
        "magnification": args.magnification,
        "location": args.location,
        "collection_date": args.collection_date,
        "observer": args.observer,
        "preparation": args.preparation,
        "features_seen": args.features_seen,
        "notes": args.notes,
        "created_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
    }
    append_observation(row)
    print(f"Added observation: {observation_id}")
    print(f"Image path: {image_path}")
    print("Run `python3 scripts/init_db.py` to refresh the SQLite index.")


if __name__ == "__main__":
    main()
