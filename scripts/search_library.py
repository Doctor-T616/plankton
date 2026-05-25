#!/usr/bin/env python3
"""Search the local plankton identification library."""

from __future__ import annotations

import argparse
import sqlite3
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
DB_PATH = ROOT / "build" / "plankton_library.sqlite"


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--query", default="", help="Keyword query across names and morphology.")
    parser.add_argument("--group", default="", help="Filter by major group, such as 硅藻 or 轮虫.")
    parser.add_argument("--limit", type=int, default=20, help="Maximum records to show.")
    parser.add_argument(
        "--observations",
        action="store_true",
        help="Also show observation counts and example image paths.",
    )
    return parser.parse_args()


def ensure_db() -> None:
    if DB_PATH.exists():
        return
    raise SystemExit("Database not found. Run `python3 scripts/init_db.py` first.")


def tokenize_query(query: str) -> str:
    terms = [term.strip() for term in query.replace("，", " ").split() if term.strip()]
    return " OR ".join(terms)


def like_filters_for_query(query: str) -> tuple[str, list[str]]:
    terms = [term.strip() for term in query.replace("，", " ").split() if term.strip()]
    if not terms:
        return "", []

    searchable_columns = [
        "s.species_id",
        "s.scientific_name",
        "s.chinese_name",
        "s.major_group",
        "s.diagnostic_features",
        "s.habitat_notes",
        "s.similar_taxa",
        "s.notes",
    ]
    clauses: list[str] = []
    params: list[str] = []
    for term in terms:
        clauses.append("(" + " OR ".join(f"{column} LIKE ?" for column in searchable_columns) + ")")
        params.extend([f"%{term}%"] * len(searchable_columns))
    return " AND ".join(clauses), params


def search_species(conn: sqlite3.Connection, args: argparse.Namespace) -> list[sqlite3.Row]:
    filters: list[str] = []
    params: list[str | int] = []
    query = args.query.strip()
    if query:
        like_clause, like_params = like_filters_for_query(query)
        filters.append(
            f"""
            (
              s.species_id IN (
                SELECT species_id FROM species_fts WHERE species_fts MATCH ?
              )
              OR ({like_clause})
            )
            """
        )
        params.extend([tokenize_query(query), *like_params])
    if args.group:
        filters.append("s.major_group LIKE ?")
        params.append(f"%{args.group}%")

    where = f"WHERE {' AND '.join(filters)}" if filters else ""
    params.append(args.limit)
    return conn.execute(
        f"""
        SELECT
          s.species_id,
          s.scientific_name,
          s.chinese_name,
          s.major_group,
          s.diagnostic_features,
          s.similar_taxa,
          COUNT(o.observation_id) AS observation_count,
          MIN(o.image_path) AS example_image
        FROM species s
        LEFT JOIN observations o ON o.species_id = s.species_id
        {where}
        GROUP BY s.species_id
        ORDER BY s.major_group, s.chinese_name, s.scientific_name
        LIMIT ?
        """,
        params,
    ).fetchall()


def print_results(rows: list[sqlite3.Row], show_observations: bool) -> None:
    if not rows:
        print("No records found.")
        return

    for row in rows:
        print(f"{row['species_id']} | {row['chinese_name']} | {row['scientific_name']} | {row['major_group']}")
        print(f"  Features: {row['diagnostic_features']}")
        if row["similar_taxa"]:
            print(f"  Similar taxa: {row['similar_taxa']}")
        if show_observations:
            print(f"  Observations: {row['observation_count']}")
            if row["example_image"]:
                print(f"  Example image: {row['example_image']}")


def main() -> None:
    args = parse_args()
    ensure_db()
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    try:
        rows = search_species(conn, args)
    finally:
        conn.close()
    print_results(rows, args.observations)


if __name__ == "__main__":
    main()
