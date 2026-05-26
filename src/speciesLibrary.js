export async function loadSpeciesLibrary(path = "./data/species.csv") {
  try {
    const response = await fetch(path);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const text = await response.text();
    return parseSpeciesCsv(text);
  } catch {
    return [];
  }
}

export async function loadDatasetLibrary(path = "./data/ifcb_datasets.json") {
  try {
    const response = await fetch(path);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return await response.json();
  } catch {
    return null;
  }
}

export async function loadSampleFeatureLibrary(path = "./data/ifcb_sample_features.json") {
  try {
    const response = await fetch(path);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return await response.json();
  } catch {
    return { samples: [] };
  }
}

export function parseSpeciesCsv(text) {
  const rows = parseCsv(text.trim());
  if (rows.length < 2) return [];
  const [header, ...records] = rows;
  return records
    .map((row) => Object.fromEntries(header.map((key, index) => [key, row[index] ?? ""])))
    .filter((record) => record.species_id && record.scientific_name);
}

export function speciesDisplayName(species) {
  if (!species) return "";
  const chinese = species.chinese_name ? `${species.chinese_name}` : species.species_id;
  return `${chinese} / ${species.scientific_name}`;
}

export function isSpeciesRank(record) {
  return record?.taxonomic_rank === "species" && isBinomialScientificName(record.scientific_name);
}

export function isBinomialScientificName(value) {
  return /^[A-Z][a-z]+ [a-z][a-z-]+$/.test(String(value || "").trim());
}

export function candidateSpeciesForPrediction(species, prediction) {
  const groups = groupsForPrediction(prediction);
  if (!groups.length) return [];
  return species.filter((item) => groups.some((group) => taxonMatches(item, group)));
}

export function speciesRankCandidatesForPrediction(species, prediction) {
  return candidateSpeciesForPrediction(species, prediction).filter(isSpeciesRank);
}

export function groupsForPrediction(prediction) {
  const group = prediction.group || prediction.label || "";
  if (group.includes("硅藻")) return ["硅藻"];
  if (group.includes("甲藻")) return ["甲藻"];
  if (group.includes("绿藻")) return ["绿藻"];
  if (group.includes("蓝藻")) return ["蓝藻"];
  if (group.includes("无节")) return ["桡足类"];
  if (group.includes("桡足")) return ["桡足类"];
  if (group.includes("枝角")) return ["枝角类"];
  if (group.includes("十足")) return ["十足目幼体", "甲壳类幼体"];
  if (group.includes("甲壳")) return ["甲壳类幼体", "十足目幼体", "桡足类", "枝角类", "介形虫"];
  if (group.includes("节肢")) return ["桡足类", "枝角类"];
  if (group.includes("轮虫")) return ["轮虫"];
  if (group.includes("鱼类") || group.includes("仔稚鱼") || group.includes("鱼卵")) return ["鱼类"];
  if (group.includes("毛颚") || group.includes("箭虫")) return ["毛颚动物"];
  if (group.includes("贝类") || group.includes("面盘")) return ["贝类幼体"];
  if (group.includes("介形")) return ["介形虫"];
  if (group.includes("放射") || group.includes("有孔")) return ["原生动物"];
  if (group.includes("水母") || group.includes("胶质")) return ["刺胞动物", "栉水母"];
  if (group.includes("动物幼体")) return ["环节动物幼体", "贝类幼体", "甲壳类幼体"];
  if (group.includes("原生")) return ["原生动物"];
  return [];
}

export function manualLabelLatinName(value, species) {
  if (!value) return "";
  if (value.startsWith("species:")) {
    const speciesId = value.slice("species:".length);
    const record = species.find((item) => item.species_id === speciesId);
    return isSpeciesRank(record) ? record.scientific_name : "";
  }
  return "";
}

export function latinNameForTaxon(label) {
  const text = label || "";
  if (text.includes("硅藻")) return "Bacillariophyta";
  if (text.includes("甲藻")) return "Dinoflagellata";
  if (text.includes("绿藻")) return "Chlorophyta";
  if (text.includes("蓝藻")) return "Cyanobacteria";
  if (text.includes("无节")) return "Copepoda nauplius";
  if (text.includes("桡足")) return "Copepoda";
  if (text.includes("枝角")) return "Cladocera";
  if (text.includes("十足")) return "Decapoda larvae";
  if (text.includes("甲壳")) return "Crustacea larvae";
  if (text.includes("轮虫")) return "Rotifera";
  if (text.includes("仔稚鱼") || text.includes("鱼类")) return "Teleostei larva";
  if (text.includes("鱼卵")) return "Teleostei egg";
  if (text.includes("毛颚") || text.includes("箭虫")) return "Chaetognatha";
  if (text.includes("贝类") || text.includes("面盘")) return "Mollusca veliger";
  if (text.includes("介形")) return "Ostracoda";
  if (text.includes("放射") || text.includes("有孔")) return "Radiolaria / Foraminifera";
  if (text.includes("水母") || text.includes("胶质")) return "Cnidaria / gelatinous zooplankton";
  if (text.includes("动物幼体")) return "Metazoa larva";
  if (text.includes("原生")) return "Protista";
  if (text.includes("碎片")) return "Detritus";
  return "";
}

function taxonMatches(item, group) {
  return [item.major_group, item.chinese_name, item.scientific_name, item.diagnostic_features]
    .some((value) => value?.includes(group));
}

function parseCsv(text) {
  const rows = [];
  let row = [];
  let cell = "";
  let quoted = false;

  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    const next = text[i + 1];

    if (quoted) {
      if (char === '"' && next === '"') {
        cell += '"';
        i += 1;
      } else if (char === '"') {
        quoted = false;
      } else {
        cell += char;
      }
      continue;
    }

    if (char === '"') {
      quoted = true;
    } else if (char === ",") {
      row.push(cell);
      cell = "";
    } else if (char === "\n") {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else if (char !== "\r") {
      cell += char;
    }
  }

  row.push(cell);
  rows.push(row);
  return rows;
}
