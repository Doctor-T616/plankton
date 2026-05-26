export const DEFAULT_TAXA = [
  "硅藻",
  "甲藻",
  "绿藻/群体藻",
  "蓝藻丝状体",
  "桡足类成体",
  "桡足类无节幼体",
  "枝角类",
  "轮虫",
  "十足目/甲壳类幼体",
  "仔稚鱼/大型线形幼体",
  "毛颚动物/箭虫",
  "贝类面盘幼体",
  "介形虫",
  "放射虫/有孔虫",
  "水母/胶质浮游动物",
  "小型动物幼体",
  "原生动物",
  "碎片/残体",
  "未知"
];

export const TAXON_LATIN_NAMES = {
  "硅藻": "Bacillariophyta",
  "甲藻": "Dinoflagellata",
  "绿藻/群体藻": "Chlorophyta",
  "绿藻": "Chlorophyta",
  "蓝藻丝状体": "Cyanobacteria",
  "蓝藻": "Cyanobacteria",
  "桡足类成体": "Copepoda",
  "桡足类无节幼体": "Copepoda nauplius",
  "桡足类": "Copepoda",
  "枝角类": "Cladocera",
  "轮虫": "Rotifera",
  "十足目/甲壳类幼体": "Decapoda larvae",
  "甲壳类幼体": "Crustacea larvae",
  "仔稚鱼/大型线形幼体": "Teleostei larva",
  "仔稚鱼": "Teleostei larva",
  "鱼卵/球形动物胚胎": "Teleostei egg / planktonic embryo",
  "毛颚动物/箭虫": "Chaetognatha",
  "毛颚动物": "Chaetognatha",
  "贝类面盘幼体": "Mollusca veliger",
  "介形虫": "Ostracoda",
  "放射虫/有孔虫": "Radiolaria / Foraminifera",
  "水母/胶质浮游动物": "Cnidaria / gelatinous zooplankton",
  "小型动物幼体": "Metazoa larva",
  "原生动物": "Protista",
  "碎片/残体": "Detritus",
  "未知": ""
};

export function latinNameForLabel(label) {
  return TAXON_LATIN_NAMES[label] || "";
}

export function classifyPlankton(features) {
  const {
    area,
    aspectRatio,
    circularity,
    solidity,
    extent,
    edgeTouch,
    meanIntensity,
    roughness,
    holes,
    objectWidth,
    objectHeight
  } = features;

  let label = "未知";
  let group = "未知";
  let scientificName = "";
  let confidence = 0.38;
  const reasons = [];
  const longAxis = Math.max(objectWidth, objectHeight);
  const shortAxis = Math.max(1, Math.min(objectWidth, objectHeight));
  const animalTexture = roughness > 0.1 || holes > 0 || solidity < 0.82 || extent < 0.58;
  const smallLinear = area < 1800 || shortAxis <= 12;
  const largeLinear = area >= 2200 && aspectRatio > 4.8 && shortAxis >= 14;

  if (
    area < 45 ||
    ((edgeTouch || solidity < 0.38 || extent < 0.14) && area < 550) ||
    (edgeTouch && area < 1000 && (extent < 0.22 || solidity < 0.45))
  ) {
    label = "碎片/残体";
    group = "碎片/残体";
    confidence = area < 45 ? 0.55 : 0.58;
    reasons.push(area < 45 ? "面积过小" : "小型破碎或贴边目标");
  }

  if (label === "碎片/残体") {
    // Keep very small or clearly truncated fragments from being reclassified by broad animal rules.
  } else if (largeLinear) {
    if (roughness < 0.11 && solidity > 0.5) {
      label = "毛颚动物/箭虫";
      group = "毛颚动物";
      confidence = clamp(0.55 + Math.min(area / 22000, 0.18), 0.55, 0.82);
      reasons.push("大型透明线形个体");
    } else {
      label = "仔稚鱼/大型线形幼体";
      group = "鱼类";
      confidence = clamp(0.58 + Math.min(area / 26000, 0.18) + roughness * 0.16, 0.58, 0.86);
      reasons.push("大型线形体轴");
    }
  } else if (area > 2200 && aspectRatio < 4.8 && roughness > 0.16 && (solidity < 0.78 || extent < 0.5)) {
    label = "十足目/甲壳类幼体";
    group = "十足目幼体";
    confidence = clamp(0.56 + Math.min(area / 18000, 0.18) + roughness * 0.45, 0.56, 0.88);
    reasons.push("大型不规则附肢轮廓");
  } else if (
    area > 650 &&
    aspectRatio > 1.35 &&
    aspectRatio < 5.2 &&
    circularity < 0.74 &&
    animalTexture &&
    (area > 1800 || extent >= 0.22) &&
    (solidity >= 0.45 || area > 3200)
  ) {
    label = "桡足类成体";
    group = "桡足类";
    confidence = clamp(0.54 + Math.min(area / 12000, 0.2) + roughness * 0.36, 0.54, 0.86);
    reasons.push("节肢动物体形和附肢轮廓");
  } else if (
    area >= 70 &&
    area <= 1800 &&
    aspectRatio < 2.5 &&
    circularity > 0.25 &&
    animalTexture &&
    !edgeTouch &&
    extent >= 0.2 &&
    solidity >= 0.48
  ) {
    label = "桡足类无节幼体";
    group = "桡足类";
    confidence = clamp(0.5 + circularity * 0.18 + roughness * 0.25, 0.5, 0.78);
    reasons.push("小型卵圆体和附肢轮廓");
  } else if (area > 1300 && aspectRatio < 2.4 && circularity > 0.38 && (holes > 0 || solidity < 0.78 || meanIntensity < 155)) {
    label = objectWidth > 65 || objectHeight > 65 ? "枝角类" : "轮虫";
    group = label;
    confidence = clamp(0.5 + circularity * 0.16 + Math.min(area / 10000, 0.14), 0.52, 0.82);
    reasons.push(label === "枝角类" ? "透明壳瓣和内部结构" : "中等体型和内部结构");
  } else if (area > 2600 && aspectRatio < 2.2 && holes > 0 && roughness > 0.16) {
    label = solidity > 0.72 && extent > 0.5 ? "放射虫/有孔虫" : "水母/胶质浮游动物";
    group = label === "放射虫/有孔虫" ? "原生动物" : "胶质浮游动物";
    confidence = clamp(0.5 + roughness * 0.45 + Math.min(area / 22000, 0.12), 0.52, 0.8);
    reasons.push(label === "放射虫/有孔虫" ? "粗糙近圆壳体或放射结构" : "大型透明胶质结构");
  } else if (aspectRatio > 8 && area > 60 && smallLinear) {
    label = "蓝藻丝状体";
    group = "蓝藻";
    confidence = clamp(0.58 + (aspectRatio - 8) * 0.025, 0.58, 0.86);
    reasons.push("长丝状轮廓");
  } else if (area >= 70 && area <= 1500 && !edgeTouch && animalTexture && extent >= 0.16) {
    label = aspectRatio > 2.4 ? "小型动物幼体" : "贝类面盘幼体";
    group = label === "小型动物幼体" ? "动物幼体" : "贝类幼体";
    confidence = clamp(0.44 + roughness * 0.42 + Math.min(area / 3000, 0.16), 0.46, 0.72);
    reasons.push(label === "小型动物幼体" ? "小型透明幼体轮廓" : "小型圆形透明幼体");
  } else if (aspectRatio > 3.2 && circularity < 0.38 && solidity > 0.52 && !animalTexture) {
    label = "硅藻";
    group = "硅藻";
    confidence = clamp(0.52 + aspectRatio * 0.04 + solidity * 0.12, 0.5, 0.84);
    reasons.push("长椭圆或舟形");
  } else if (circularity > 0.68 && aspectRatio < 1.65 && solidity > 0.72 && area < 1800) {
    label = meanIntensity < 142 || holes > 0 ? "甲藻" : "绿藻/群体藻";
    group = meanIntensity < 142 || holes > 0 ? "甲藻" : "绿藻";
    confidence = clamp(0.5 + circularity * 0.22 + solidity * 0.12, 0.54, 0.86);
    reasons.push("近圆形完整个体");
  } else if (area > 2000 && circularity > 0.55 && aspectRatio < 1.8 && (holes > 0 || meanIntensity < 160)) {
    label = "鱼卵/球形动物胚胎";
    group = "鱼类";
    confidence = clamp(0.5 + circularity * 0.16 + Math.min(longAxis / 260, 0.12), 0.52, 0.8);
    reasons.push("大型近圆形透明结构");
  } else if (objectWidth > 35 && objectHeight > 35 && circularity > 0.35 && solidity < 0.78) {
    label = "轮虫";
    group = "轮虫";
    confidence = 0.53;
    reasons.push("中等体型且内部结构复杂");
  }

  if (edgeTouch) {
    confidence *= 0.72;
    reasons.push("边界截断降低置信度");
  }

  const coarseLatinName = latinNameForLabel(label) || latinNameForLabel(group);

  return {
    label,
    coarseLabel: label,
    group,
    coarseGroup: group,
    scientificName: "",
    coarseLatinName,
    taxonomicRank: "coarse",
    confidence: clamp(confidence, 0.05, 0.95),
    reasons
  };
}

export function completenessScore(features) {
  let score = 1;
  if (features.edgeTouch) score -= 0.34;
  if (features.solidity < 0.58) score -= (0.58 - features.solidity) * 0.55;
  if (features.extent < 0.28) score -= (0.28 - features.extent) * 0.75;
  if (features.area < 60) score -= 0.18;
  return clamp(score, 0, 1);
}

export function qualityFlags(features, completeness) {
  const flags = [];
  if (features.edgeTouch) flags.push("贴边");
  if (features.solidity < 0.55) flags.push("破碎");
  if (features.extent < 0.24) flags.push("稀疏");
  if (features.area < 60) flags.push("过小");
  if (completeness < 0.62) flags.push("需复核");
  return flags;
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}
