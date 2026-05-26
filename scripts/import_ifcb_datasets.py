#!/usr/bin/env python3
"""Import local IFCB plankton datasets as metadata and compact web samples."""

from __future__ import annotations

import argparse
import csv
import json
import math
import re
import shutil
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
DATASET_BASE = ROOT / "数据集"
SPECIES_CSV = ROOT / "data" / "species.csv"
DATASET_INDEX_JSON = ROOT / "data" / "ifcb_datasets.json"
SAMPLE_FEATURES_JSON = ROOT / "data" / "ifcb_sample_features.json"
DATASET_YEAR_TEMPLATE = "ifcb_dataset_{year}.json"
SAMPLE_BASE = ROOT / "public" / "dataset_samples"
DEFAULT_YEARS = tuple(str(year) for year in range(2006, 2015))
MAX_SAMPLES_PER_CLASS_YEAR = 1
IMAGE_EXTENSIONS = {".png", ".jpg", ".jpeg", ".tif", ".tiff", ".bmp", ".gif"}

SPECIES_FIELDS = [
    "species_id",
    "scientific_name",
    "chinese_name",
    "major_group",
    "taxonomic_rank",
    "diagnostic_features",
    "habitat_notes",
    "similar_taxa",
    "references",
    "external_ids",
    "notes",
]

GROUP_RULES = [
    ("detritus", "碎片/残体", "non_taxon"),
    ("bad", "低质量/排除", "non_taxon"),
    ("bubble", "气泡/伪影", "non_taxon"),
    ("bead", "校准珠/伪影", "non_taxon"),
    ("mix", "混合类群", "mixed"),
    ("pollen", "花粉/陆源颗粒", "non_plankton"),
    ("spore", "孢子", "non_plankton"),
    ("diatom", "硅藻", "genus_or_morphotype"),
    ("pennate", "硅藻", "morphotype"),
    ("chaetoceros", "硅藻", "genus_or_morphotype"),
    ("thalassiosira", "硅藻", "genus_or_morphotype"),
    ("leptocylindrus", "硅藻", "genus_or_morphotype"),
    ("guinardia", "硅藻", "genus_or_morphotype"),
    ("rhizosolenia", "硅藻", "genus_or_morphotype"),
    ("pseudonitzschia", "硅藻", "genus_or_morphotype"),
    ("cylindrotheca", "硅藻", "genus_or_morphotype"),
    ("corethron", "硅藻", "genus_or_morphotype"),
    ("dactyliosolen", "硅藻", "genus_or_morphotype"),
    ("skeletonema", "硅藻", "genus_or_morphotype"),
    ("coscinodiscus", "硅藻", "genus_or_morphotype"),
    ("asterionellopsis", "硅藻", "genus_or_morphotype"),
    ("cerataulina", "硅藻", "genus_or_morphotype"),
    ("ditylum", "硅藻", "genus_or_morphotype"),
    ("eucampia", "硅藻", "genus_or_morphotype"),
    ("hemiaulus", "硅藻", "genus_or_morphotype"),
    ("odontella", "硅藻", "genus_or_morphotype"),
    ("paralia", "硅藻", "genus_or_morphotype"),
    ("stephanopyxis", "硅藻", "genus_or_morphotype"),
    ("thalassionema", "硅藻", "genus_or_morphotype"),
    ("bacillaria", "硅藻", "genus_or_morphotype"),
    ("bidulphia", "硅藻", "genus_or_morphotype"),
    ("pleurosigma", "硅藻", "genus_or_morphotype"),
    ("delphineis", "硅藻", "genus_or_morphotype"),
    ("licmophora", "硅藻", "genus_or_morphotype"),
    ("dinobryon", "金藻/硅鞭藻", "genus_or_morphotype"),
    ("dictyocha", "硅鞭藻", "genus_or_morphotype"),
    ("chrysochromulina", "金藻/定鞭藻", "genus_or_morphotype"),
    ("emiliania", "颗石藻", "species"),
    ("phaeocystis", "定鞭藻", "genus_or_morphotype"),
    ("pseudochattonella", "针胞藻/异鞭藻", "species"),
    ("pyramimonas", "绿藻/鞭毛藻", "species"),
    ("euglena", "裸藻", "genus_or_morphotype"),
    ("flagellate", "鞭毛藻", "morphotype"),
    ("dino", "甲藻", "morphotype"),
    ("akashiwo", "甲藻", "genus_or_morphotype"),
    ("amphidinium", "甲藻", "genus_or_morphotype"),
    ("ceratium", "甲藻", "genus_or_morphotype"),
    ("cochlodinium", "甲藻", "genus_or_morphotype"),
    ("dinophysis", "甲藻", "genus_or_morphotype"),
    ("gonyaulax", "甲藻", "genus_or_morphotype"),
    ("gyrodinium", "甲藻", "genus_or_morphotype"),
    ("heterocapsa", "甲藻", "species"),
    ("karenia", "甲藻", "genus_or_morphotype"),
    ("katodinium", "甲藻", "genus_or_morphotype"),
    ("prorocentrum", "甲藻", "genus_or_morphotype"),
    ("protoperidinium", "甲藻", "genus_or_morphotype"),
    ("ciliate", "纤毛虫", "morphotype"),
    ("didinium", "纤毛虫", "genus_or_morphotype"),
    ("euplotes", "纤毛虫", "genus_or_morphotype"),
    ("laboea", "纤毛虫", "species"),
    ("leegaardiella", "纤毛虫", "species"),
    ("mesodinium", "纤毛虫", "genus_or_morphotype"),
    ("parvicorbicula", "纤毛虫", "species"),
    ("pleuronema", "纤毛虫", "genus_or_morphotype"),
    ("strobilidium", "纤毛虫", "morphotype"),
    ("strombidium", "纤毛虫", "genus_or_morphotype"),
    ("tiarina", "纤毛虫", "species"),
    ("tintinnid", "纤毛虫", "order_or_morphotype"),
    ("tontonia", "纤毛虫", "species"),
    ("amoeba", "变形虫", "morphotype"),
    ("proterythropsis", "浮游动物", "genus_or_morphotype"),
    ("ephemera", "浮游动物", "morphotype"),
    ("zooplankton", "浮游动物", "morphotype"),
]

SPECIES_RANK_OVERRIDES = {
    "Chaetoceros_didymus": "species",
    "Emiliania_huxleyi": "species",
    "Guinardia_delicatula": "species",
    "Guinardia_flaccida": "species",
    "Guinardia_striata": "species",
    "Heterocapsa_triquetra": "species",
    "Laboea_strobila": "species",
    "Leegaardiella_ovalis": "species",
    "Leptocylindrus_mediterraneus": "species",
    "Parvicorbicula_socialis": "species",
    "Pseudochattonella_farcimen": "species",
    "Pyramimonas_longicauda": "species",
    "Strombidium_capitatum": "species",
    "Strombidium_conicum": "species",
    "Strombidium_inclinatum": "species",
    "Strombidium_oculatum": "species",
    "Strombidium_wulffi": "species",
    "Tiarina_fusus": "species",
    "Tontonia_appendiculariformis": "species",
    "Tontonia_gracillima": "species",
}


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--years", nargs="*", default=list(DEFAULT_YEARS), help="Dataset years to import.")
    parser.add_argument(
        "--samples-per-class-year",
        type=int,
        default=MAX_SAMPLES_PER_CLASS_YEAR,
        help="Representative images copied per class per year for web display.",
    )
    return parser.parse_args()


def slugify(value: str) -> str:
    slug = re.sub(r"[^a-zA-Z0-9]+", "_", value.strip().lower()).strip("_")
    return slug or "unknown"


def scientific_name(label: str) -> str:
    if label == "detritus":
        return "Detritus"
    if label == "bad":
        return "Low-quality image"
    if label == "mix":
        return "Mixed plankton"
    if label == "zooplankton":
        return "Zooplankton"
    return label.replace("_or_", " / ").replace("_", " ")


def local_dataset_path(path: Path) -> str:
    return str(path.relative_to(ROOT))


def infer_group(label: str) -> tuple[str, str]:
    if label in SPECIES_RANK_OVERRIDES:
        group, _rank = infer_group_without_override(label)
        return group, SPECIES_RANK_OVERRIDES[label]
    return infer_group_without_override(label)


def infer_group_without_override(label: str) -> tuple[str, str]:
    text = label.lower()
    for pattern, group, rank in GROUP_RULES:
        if pattern in text:
            return group, rank
    return "IFCB 类群", "morphotype"


def read_species() -> list[dict[str, str]]:
    with SPECIES_CSV.open("r", encoding="utf-8", newline="") as handle:
        return list(csv.DictReader(handle))


def write_species(rows: list[dict[str, str]]) -> None:
    with SPECIES_CSV.open("w", encoding="utf-8", newline="\n") as handle:
        writer = csv.DictWriter(handle, fieldnames=SPECIES_FIELDS)
        writer.writeheader()
        writer.writerows(rows)


def image_files(folder: Path) -> list[Path]:
    return sorted(
        path for path in folder.iterdir()
        if path.is_file() and path.suffix.lower() in IMAGE_EXTENSIONS
    )


def copy_samples(files: list[Path], year: str, label: str, limit: int) -> list[str]:
    sample_dir = SAMPLE_BASE / year / slugify(label)
    if sample_dir.exists():
        shutil.rmtree(sample_dir)
    sample_dir.mkdir(parents=True, exist_ok=True)
    sample_paths: list[str] = []
    for index, source in enumerate(files[:limit], start=1):
        destination = sample_dir / f"{index:02d}{source.suffix.lower()}"
        shutil.copy2(source, destination)
        sample_paths.append(str(destination.relative_to(ROOT)))
    return sample_paths


def image_features(path: Path) -> dict[str, float] | None:
    try:
        from PIL import Image, ImageFilter
    except ImportError:
        return None

    with Image.open(path).convert("L") as image:
        width, height = image.size
        if width == 0 or height == 0:
            return None
        small = image.copy()
        small.thumbnail((64, 64))
        blurred = small.filter(ImageFilter.BoxBlur(1))
        pixels = list(blurred.getdata())
        if not pixels:
            return None
        mean = sum(pixels) / len(pixels)
        variance = sum((value - mean) ** 2 for value in pixels) / len(pixels)
        dark = sum(1 for value in pixels if value < 180) / len(pixels)
        very_dark = sum(1 for value in pixels if value < 100) / len(pixels)
        bbox = blurred.point(lambda value: 255 if value < 230 else 0).getbbox()
        if bbox:
            box_width = max(1, bbox[2] - bbox[0])
            box_height = max(1, bbox[3] - bbox[1])
            extent = (box_width * box_height) / (small.width * small.height)
            bbox_aspect = max(box_width, box_height) / max(1, min(box_width, box_height))
        else:
            extent = 0
            bbox_aspect = 1
        thumb = []
        thumb_image = image.copy()
        thumb_image.thumbnail((64, 64))
        if bbox:
            cropped = blurred.crop(bbox).resize((8, 8))
        else:
            cropped = thumb_image.resize((8, 8))
        thumb = [value / 255 for value in cropped.getdata()]
        return {
            "width": width,
            "height": height,
            "aspect_ratio": max(width, height) / max(1, min(width, height)),
            "mean_intensity": mean,
            "contrast": math.sqrt(variance),
            "dark_fraction": dark,
            "very_dark_fraction": very_dark,
            "bbox_extent": extent,
            "bbox_aspect_ratio": bbox_aspect,
            "thumbnail": thumb,
        }


def import_year(year: str, samples_per_class_year: int) -> dict:
    dataset_root = DATASET_BASE / year
    if not dataset_root.exists():
        raise SystemExit(f"Dataset folder not found: {dataset_root}")

    classes = []
    for folder in sorted([path for path in dataset_root.iterdir() if path.is_dir()], key=lambda p: p.name.lower()):
        files = image_files(folder)
        label = folder.name
        group, rank = infer_group(label)
        sample_paths = copy_samples(files, year, label, samples_per_class_year) if files else []
        sample_features = []
        for sample_path in sample_paths:
            features = image_features(ROOT / sample_path)
            if features:
                sample_features.append({"image": sample_path, "features": features})
        classes.append(
            {
                "label": label,
                "species_id": f"ifcb_{slugify(label)}",
                "scientific_name": scientific_name(label),
                "major_group": group,
                "taxonomic_rank": rank,
                "image_count": len(files),
                "local_path": local_dataset_path(folder),
                "sample_images": sample_paths,
                "sample_features": sample_features,
            }
        )

    year_record = {
        "dataset_id": f"ifcb_{year}",
        "year": year,
        "name": f"IFCB {year} plankton image dataset",
        "local_root": local_dataset_path(dataset_root),
        "class_count": len(classes),
        "image_count": sum(item["image_count"] for item in classes),
        "sample_policy": f"up to {samples_per_class_year} representative image(s) per class per year copied for web display",
        "classes": classes,
    }
    (ROOT / "data" / DATASET_YEAR_TEMPLATE.format(year=year)).write_text(
        json.dumps(year_record, ensure_ascii=False, indent=2),
        encoding="utf-8",
    )
    return year_record


def merge_class_records(year_records: list[dict]) -> list[dict]:
    by_label: dict[str, dict] = {}
    for year_record in year_records:
        for item in year_record["classes"]:
            key = slugify(item["label"])
            merged = by_label.setdefault(
                key,
                {
                    "label": item["label"],
                    "species_id": item["species_id"],
                    "scientific_name": item["scientific_name"],
                    "major_group": item["major_group"],
                    "taxonomic_rank": item["taxonomic_rank"],
                    "image_count": 0,
                    "years": [],
                    "year_counts": {},
                    "local_paths": {},
                    "sample_images": [],
                },
            )
            merged["image_count"] += item["image_count"]
            merged["years"].append(year_record["year"])
            merged["year_counts"][year_record["year"]] = item["image_count"]
            merged["local_paths"][year_record["year"]] = item["local_path"]
            merged["sample_images"].extend(item["sample_images"])
            merged.setdefault("sample_features", []).extend(item.get("sample_features", []))
    return sorted(by_label.values(), key=lambda item: item["label"].lower())


def update_species(year_records: list[dict]) -> None:
    existing_rows = read_species()
    non_dataset_rows = [
        row for row in existing_rows
        if not row.get("species_id", "").startswith("ifcb2014_")
        and not row.get("species_id", "").startswith("ifcb_")
    ]

    dataset_rows = []
    for item in merge_class_records(year_records):
        years = ",".join(item["years"])
        dataset_rows.append(
            {
                "species_id": item["species_id"],
                "scientific_name": item["scientific_name"],
                "chinese_name": f"{item['label']}（IFCB {item['years'][0]}-{item['years'][-1]}）",
                "major_group": item["major_group"],
                "taxonomic_rank": item["taxonomic_rank"],
                "diagnostic_features": f"IFCB 图像数据库类别：{item['label']}；累计样本数 {item['image_count']}；覆盖年份 {years}。",
                "habitat_notes": "IFCB 本地图像数据集；在线端仅展示代表样本，完整图片保留在本地数据集路径。",
                "similar_taxa": "",
                "references": "IFCB local datasets",
                "external_ids": "",
                "notes": f"years={years}; sample_count={len(item['sample_images'])}",
            }
        )
    write_species(non_dataset_rows + dataset_rows)


def write_index(year_records: list[dict]) -> None:
    merged_classes = merge_class_records(year_records)
    payload = {
        "dataset_id": "ifcb_2006_2014",
        "name": "IFCB 2006-2014 plankton image datasets",
        "years": [record["year"] for record in year_records],
        "class_count": len(merged_classes),
        "image_count": sum(record["image_count"] for record in year_records),
        "sample_policy": year_records[0]["sample_policy"] if year_records else "",
        "year_summaries": [
            {
                "year": record["year"],
                "dataset_id": record["dataset_id"],
                "local_root": record["local_root"],
                "class_count": record["class_count"],
                "image_count": record["image_count"],
                "json_path": f"data/{DATASET_YEAR_TEMPLATE.format(year=record['year'])}",
            }
            for record in year_records
        ],
        "classes": merged_classes,
    }
    DATASET_INDEX_JSON.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")
    # Backward-compatible alias for the web app until all callers use ifcb_datasets.json.
    (ROOT / "data" / "dataset_2014.json").write_text(
        json.dumps(payload, ensure_ascii=False, indent=2),
        encoding="utf-8",
    )
    feature_payload = {
        "feature_version": 1,
        "dataset_id": payload["dataset_id"],
        "samples": [
            {
                "species_id": item["species_id"],
                "label": item["label"],
                "scientific_name": item["scientific_name"],
                "taxonomic_rank": item["taxonomic_rank"],
                "major_group": item["major_group"],
                "image": sample["image"],
                "features": sample["features"],
            }
            for item in merged_classes
            for sample in item.get("sample_features", [])
        ],
    }
    SAMPLE_FEATURES_JSON.write_text(json.dumps(feature_payload, ensure_ascii=False, indent=2), encoding="utf-8")


def main() -> None:
    args = parse_args()
    year_records = [import_year(str(year), args.samples_per_class_year) for year in args.years]
    update_species(year_records)
    write_index(year_records)
    print(f"Imported years: {', '.join(record['year'] for record in year_records)}")
    print(f"Merged classes: {len(merge_class_records(year_records))}")
    print(f"Indexed images: {sum(record['image_count'] for record in year_records)}")
    print(f"Web sample images: {sum(len(item['sample_images']) for record in year_records for item in record['classes'])}")
    print(f"Wrote: {DATASET_INDEX_JSON}")
    print(f"Wrote: {SAMPLE_FEATURES_JSON}")


if __name__ == "__main__":
    main()
