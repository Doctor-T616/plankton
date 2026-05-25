#!/usr/bin/env python3
"""Initialize the local plankton identification library database."""

from __future__ import annotations

import csv
import sqlite3
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
DATA_DIR = ROOT / "data"
DB_PATH = ROOT / "build" / "plankton_library.sqlite"
SCHEMA_PATH = ROOT / "sql" / "schema.sql"


def read_csv(path: Path) -> list[dict[str, str]]:
    if not path.exists():
        return []
    with path.open("r", encoding="utf-8", newline="") as handle:
        return list(csv.DictReader(handle))


def insert_species(conn: sqlite3.Connection) -> int:
    rows = read_csv(DATA_DIR / "species.csv")
    if not rows:
        return 0

    fields = [
        "species_id",
        "scientific_name",
        "chinese_name",
        "major_group",
        "taxonomic_rank",
        "diagnostic_features",
        "habitat_notes",
        "similar_taxa",
        "reference_sources",
        "external_ids",
        "notes",
    ]
    placeholders = ", ".join("?" for _ in fields)
    conn.executemany(
        f"""
        INSERT OR REPLACE INTO species ({", ".join(fields)})
        VALUES ({placeholders})
        """,
        [
            [
                row.get("references", "") if field == "reference_sources" else row.get(field, "")
                for field in fields
            ]
            for row in rows
        ],
    )

    conn.execute("DELETE FROM species_fts")
    conn.executemany(
        """
        INSERT INTO species_fts (
          species_id, scientific_name, chinese_name, major_group,
          diagnostic_features, habitat_notes, similar_taxa, notes
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        """,
        [
            [
                row.get("species_id", ""),
                row.get("scientific_name", ""),
                row.get("chinese_name", ""),
                row.get("major_group", ""),
                row.get("diagnostic_features", ""),
                row.get("habitat_notes", ""),
                row.get("similar_taxa", ""),
                row.get("notes", ""),
            ]
            for row in rows
        ],
    )
    return len(rows)


def insert_observations(conn: sqlite3.Connection) -> int:
    rows = read_csv(DATA_DIR / "observations.csv")
    if not rows:
        return 0

    fields = [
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
    placeholders = ", ".join("?" for _ in fields)
    conn.executemany(
        f"""
        INSERT OR REPLACE INTO observations ({", ".join(fields)})
        VALUES ({placeholders})
        """,
        [[row.get(field, "") or None for field in fields] for row in rows],
    )
    return len(rows)


def main() -> None:
    DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(DB_PATH)
    try:
        with SCHEMA_PATH.open("r", encoding="utf-8") as handle:
            conn.executescript(handle.read())
        conn.execute("DELETE FROM observations")
        conn.execute("DELETE FROM species")
        species_count = insert_species(conn)
        observation_count = insert_observations(conn)
        conn.commit()
    finally:
        conn.close()

    print(f"Database: {DB_PATH}")
    print(f"Species loaded: {species_count}")
    print(f"Observations loaded: {observation_count}")


if __name__ == "__main__":
    main()
