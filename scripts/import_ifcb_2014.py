#!/usr/bin/env python3
"""Import the local IFCB 2014 plankton dataset as library metadata and web samples."""

from __future__ import annotations

import csv
import json
import re
import shutil
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
DATASET_ROOT = ROOT / "数据集" / "2014"
SPECIES_CSV = ROOT / "data" / "species.csv"
DATASET_JSON = ROOT / "data" / "dataset_2014.json"
SAMPLE_ROOT = ROOT / "public" / "dataset_samples" / "2014"
MAX_SAMPLES_PER_CLASS = 3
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
    text = label.lower()
    for pattern, group, rank in GROUP_RULES:
        if pattern in text:
            return group, rank
    return "2014 IFCB 类群", "morphotype"


def read_species() -> list[dict[str, str]]:
    with SPECIES_CSV.open("r", encoding="utf-8", newline="") as handle:
        return list(csv.DictReader(handle))


def write_species(rows: list[dict[str, str]]) -> None:
    with SPECIES_CSV.open("w", encoding="utf-8", newline="") as handle:
        writer = csv.DictWriter(handle, fieldnames=SPECIES_FIELDS)
        writer.writeheader()
        writer.writerows(rows)


def copy_samples(files: list[Path], label: str) -> list[str]:
    sample_dir = SAMPLE_ROOT / slugify(label)
    if sample_dir.exists():
        shutil.rmtree(sample_dir)
    sample_dir.mkdir(parents=True, exist_ok=True)
    sample_paths: list[str] = []
    for index, source in enumerate(files[:MAX_SAMPLES_PER_CLASS], start=1):
        destination = sample_dir / f"{index:02d}{source.suffix.lower()}"
        shutil.copy2(source, destination)
        sample_paths.append(str(destination.relative_to(ROOT)))
    return sample_paths


def main() -> None:
    if not DATASET_ROOT.exists():
        raise SystemExit(f"Dataset folder not found: {DATASET_ROOT}")

    existing_rows = read_species()
    non_dataset_rows = [
        row for row in existing_rows if not row.get("species_id", "").startswith("ifcb2014_")
    ]

    classes = []
    species_rows = []
    for folder in sorted([path for path in DATASET_ROOT.iterdir() if path.is_dir()], key=lambda p: p.name.lower()):
        files = sorted(
            [path for path in folder.iterdir() if path.is_file() and path.suffix.lower() in IMAGE_EXTENSIONS]
        )
        label = folder.name
        group, rank = infer_group(label)
        species_id = f"ifcb2014_{slugify(label)}"
        sample_paths = copy_samples(files, label) if files else []
        class_record = {
            "label": label,
            "species_id": species_id,
            "scientific_name": scientific_name(label),
            "major_group": group,
            "taxonomic_rank": rank,
            "image_count": len(files),
            "local_path": local_dataset_path(folder),
            "sample_images": sample_paths,
        }
        classes.append(class_record)
        species_rows.append(
            {
                "species_id": species_id,
                "scientific_name": class_record["scientific_name"],
                "chinese_name": f"{label}（2014 IFCB）",
                "major_group": group,
                "taxonomic_rank": rank,
                "diagnostic_features": f"2014 IFCB 图像数据库类别：{label}；样本数 {len(files)}。",
                "habitat_notes": "IFCB 2014 本地图像数据集；在线端仅展示代表样本，完整图片保留在本地数据集路径。",
                "similar_taxa": "",
                "references": "IFCB 2014 local dataset",
                "external_ids": "",
                "notes": f"local_path={local_dataset_path(folder)}; sample_count={len(sample_paths)}",
            }
        )

    DATASET_JSON.parent.mkdir(parents=True, exist_ok=True)
    DATASET_JSON.write_text(
        json.dumps(
            {
                "dataset_id": "ifcb_2014",
                "name": "IFCB 2014 plankton image dataset",
                "local_root": local_dataset_path(DATASET_ROOT),
                "class_count": len(classes),
                "image_count": sum(item["image_count"] for item in classes),
                "sample_policy": f"up to {MAX_SAMPLES_PER_CLASS} representative images per class copied for web display",
                "classes": classes,
            },
            ensure_ascii=False,
            indent=2,
        ),
        encoding="utf-8",
    )
    write_species(non_dataset_rows + species_rows)
    print(f"Imported classes: {len(classes)}")
    print(f"Indexed images: {sum(item['image_count'] for item in classes)}")
    print(f"Web sample images: {sum(len(item['sample_images']) for item in classes)}")
    print(f"Wrote: {DATASET_JSON}")


if __name__ == "__main__":
    main()
