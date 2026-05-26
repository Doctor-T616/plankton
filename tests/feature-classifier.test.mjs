import assert from "node:assert/strict";
import { classifyPlankton, completenessScore, qualityFlags } from "../src/classifier.js";
import { candidateSpeciesForPrediction, manualLabelLatinName, parseSpeciesCsv, speciesRankCandidatesForPrediction } from "../src/speciesLibrary.js";
import { featureSimilarity, removeDuplicateObjects, thumbnailSimilarity } from "../src/visionUtils.js";

const filament = classifyPlankton({
  area: 900,
  aspectRatio: 12,
  circularity: 0.12,
  solidity: 0.7,
  extent: 0.32,
  edgeTouch: false,
  meanIntensity: 120,
  roughness: 0.08,
  holes: 0,
  objectWidth: 240,
  objectHeight: 20
});
assert.equal(filament.label, "蓝藻丝状体");
assert.equal(filament.group, "蓝藻");
assert.ok(filament.confidence > 0.6);

const roundCell = classifyPlankton({
  area: 1200,
  aspectRatio: 1.1,
  circularity: 0.82,
  solidity: 0.9,
  extent: 0.72,
  edgeTouch: false,
  meanIntensity: 170,
  roughness: 0.05,
  holes: 0,
  objectWidth: 42,
  objectHeight: 40
});
assert.equal(roundCell.label, "绿藻/群体藻");

const partial = {
  area: 700,
  aspectRatio: 1.7,
  circularity: 0.3,
  solidity: 0.4,
  extent: 0.16,
  edgeTouch: true,
  meanIntensity: 115,
  roughness: 0.22,
  holes: 0,
  objectWidth: 70,
  objectHeight: 48
};
assert.equal(classifyPlankton(partial).label, "碎片/残体");
assert.ok(completenessScore(partial) < 0.5);
assert.ok(qualityFlags(partial, completenessScore(partial)).includes("需复核"));

const fishLarva = classifyPlankton({
  area: 8500,
  aspectRatio: 9.2,
  circularity: 0.08,
  solidity: 0.46,
  extent: 0.31,
  edgeTouch: false,
  meanIntensity: 160,
  roughness: 0.18,
  holes: 0,
  objectWidth: 460,
  objectHeight: 50
});
assert.equal(fishLarva.label, "仔稚鱼/大型线形幼体");
assert.equal(fishLarva.scientificName, "");
assert.equal(fishLarva.coarseLatinName, "Teleostei larva");

const decapodLarva = classifyPlankton({
  area: 4200,
  aspectRatio: 2.1,
  circularity: 0.26,
  solidity: 0.54,
  extent: 0.34,
  edgeTouch: false,
  meanIntensity: 125,
  roughness: 0.24,
  holes: 1,
  objectWidth: 120,
  objectHeight: 58
});
assert.equal(decapodLarva.label, "十足目/甲壳类幼体");
assert.equal(decapodLarva.scientificName, "");
assert.equal(decapodLarva.coarseLatinName, "Decapoda larvae");

const nauplius = classifyPlankton({
  area: 480,
  aspectRatio: 1.35,
  circularity: 0.48,
  solidity: 0.7,
  extent: 0.42,
  edgeTouch: false,
  meanIntensity: 130,
  roughness: 0.16,
  holes: 1,
  objectWidth: 34,
  objectHeight: 25
});
assert.equal(nauplius.label, "桡足类无节幼体");
assert.equal(nauplius.scientificName, "");
assert.equal(nauplius.coarseLatinName, "Copepoda nauplius");

const radiolarianLike = classifyPlankton({
  area: 7300,
  aspectRatio: 1.2,
  circularity: 0.13,
  solidity: 0.8,
  extent: 0.63,
  edgeTouch: false,
  meanIntensity: 156,
  roughness: 0.29,
  holes: 1,
  objectWidth: 116,
  objectHeight: 98
});
assert.equal(radiolarianLike.label, "放射虫/有孔虫");
assert.equal(radiolarianLike.scientificName, "");
assert.equal(radiolarianLike.coarseLatinName, "Radiolaria / Foraminifera");

const species = parseSpeciesCsv(`species_id,scientific_name,chinese_name,major_group,taxonomic_rank,diagnostic_features
navicula_sp,Navicula sp.,舟形藻属,硅藻,genus,舟形
anabaena_sp,Anabaena sp.,鱼腥藻类群,蓝藻,genus_complex,丝状
fish_larva,Teleostei larva,硬骨鱼仔稚鱼,鱼类,life_stage,长体轴和眼点`);
assert.equal(species.length, 3);
assert.equal(candidateSpeciesForPrediction(species, filament)[0].species_id, "anabaena_sp");
assert.equal(candidateSpeciesForPrediction(species, fishLarva)[0].species_id, "fish_larva");
assert.equal(speciesRankCandidatesForPrediction(species, fishLarva).length, 0);
assert.equal(manualLabelLatinName("species:navicula_sp", species), "");

const speciesLevelRows = parseSpeciesCsv(`species_id,scientific_name,chinese_name,major_group,taxonomic_rank,diagnostic_features
ifcb_chaetoceros_didymus,Chaetoceros didymus,角毛藻,硅藻,species,刚毛
ifcb_chaetoceros,Chaetoceros,角毛藻属,硅藻,genus_or_morphotype,角毛藻属`);
assert.equal(speciesRankCandidatesForPrediction(speciesLevelRows, { group: "硅藻", label: "硅藻" }).length, 1);
assert.equal(manualLabelLatinName("species:ifcb_chaetoceros_didymus", speciesLevelRows), "Chaetoceros didymus");
assert.equal(manualLabelLatinName("species:ifcb_chaetoceros", speciesLevelRows), "");

const duplicateObjects = removeDuplicateObjects([
  { bbox: { x: 10, y: 10, width: 120, height: 42 }, features: { area: 4200 } },
  { bbox: { x: 30, y: 18, width: 35, height: 16 }, features: { area: 520 } },
  { bbox: { x: 180, y: 10, width: 40, height: 40 }, features: { area: 900 } }
], 72);
assert.equal(duplicateObjects.length, 2);
assert.equal(removeDuplicateObjects([
  { bbox: { x: 10, y: 10, width: 60, height: 40 }, features: { area: 1900 } },
  { bbox: { x: 76, y: 10, width: 58, height: 40 }, features: { area: 1800 } }
], 100).length, 2);

const darkThumb = new Array(64).fill(0.12);
const lightThumb = new Array(64).fill(0.9);
assert.ok(thumbnailSimilarity(darkThumb, lightThumb) < 0.12);
assert.ok(featureSimilarity({
  aspectRatio: 4,
  meanIntensity: 140,
  contrast: 30,
  darkFraction: 0.4,
  veryDarkFraction: 0.08,
  extent: 0.5,
  thumbnail: darkThumb
}, {
  aspect_ratio: 4,
  mean_intensity: 140,
  contrast: 30,
  dark_fraction: 0.4,
  very_dark_fraction: 0.08,
  bbox_extent: 0.5,
  bbox_aspect_ratio: 4,
  thumbnail: lightThumb
}) < 0.7);

console.log("feature classifier tests passed");
