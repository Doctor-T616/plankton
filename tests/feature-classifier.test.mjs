import assert from "node:assert/strict";
import { classifyPlankton, completenessScore, qualityFlags } from "../src/classifier.js";
import { candidateSpeciesForPrediction, parseSpeciesCsv } from "../src/speciesLibrary.js";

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
assert.equal(fishLarva.scientificName, "Teleostei larva");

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
assert.equal(decapodLarva.scientificName, "Decapoda larvae");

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
assert.equal(nauplius.scientificName, "Copepoda nauplius");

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
assert.equal(radiolarianLike.scientificName, "Radiolaria / Foraminifera");

const species = parseSpeciesCsv(`species_id,scientific_name,chinese_name,major_group,taxonomic_rank,diagnostic_features
navicula_sp,Navicula sp.,舟形藻属,硅藻,genus,舟形
anabaena_sp,Anabaena sp.,鱼腥藻类群,蓝藻,genus_complex,丝状
fish_larva,Teleostei larva,硬骨鱼仔稚鱼,鱼类,life_stage,长体轴和眼点`);
assert.equal(species.length, 3);
assert.equal(candidateSpeciesForPrediction(species, filament)[0].species_id, "anabaena_sp");
assert.equal(candidateSpeciesForPrediction(species, fishLarva)[0].species_id, "fish_larva");

console.log("feature classifier tests passed");
