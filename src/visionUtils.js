export function removeDuplicateObjects(objects) {
  const sorted = [...objects].sort((a, b) => b.features.area - a.features.area);
  const kept = [];
  for (const object of sorted) {
    const duplicate = kept.some((other) => shouldSuppressObject(object, other));
    if (!duplicate) kept.push(object);
  }
  return kept;
}

export function shouldSuppressObject(candidate, kept) {
  const overlap = bboxIntersection(candidate.bbox, kept.bbox);
  if (!overlap) return false;
  const candidateArea = candidate.bbox.width * candidate.bbox.height;
  const keptArea = kept.bbox.width * kept.bbox.height;
  const contained = overlap / Math.max(1, candidateArea);
  const sizeRatio = candidateArea / Math.max(1, keptArea);
  if (contained > 0.88 && sizeRatio < 0.72) return true;
  if (contained > 0.72 && sizeRatio < 0.45) return true;
  return candidate.features.area < kept.features.area * 0.22 && contained > 0.55;
}

export function bboxIntersection(a, b) {
  const left = Math.max(a.x, b.x);
  const top = Math.max(a.y, b.y);
  const right = Math.min(a.x + a.width, b.x + b.width);
  const bottom = Math.min(a.y + a.height, b.y + b.height);
  if (right <= left || bottom <= top) return 0;
  return (right - left) * (bottom - top);
}

export function featureSimilarity(objectFeatures, sampleFeatures) {
  const objectVector = normalizeFeatureVector({
    aspect_ratio: objectFeatures.aspectRatio,
    mean_intensity: objectFeatures.meanIntensity,
    contrast: objectFeatures.contrast,
    dark_fraction: objectFeatures.darkFraction,
    very_dark_fraction: objectFeatures.veryDarkFraction,
    bbox_extent: objectFeatures.extent,
    bbox_aspect_ratio: objectFeatures.aspectRatio
  });
  const sampleVector = normalizeFeatureVector(sampleFeatures);
  let sum = 0;
  for (let index = 0; index < objectVector.length; index += 1) {
    const diff = objectVector[index] - sampleVector[index];
    sum += diff * diff;
  }
  const morphologyScore = Math.exp(-Math.sqrt(sum) * 1.8);
  const thumbnailScore = thumbnailSimilarity(objectFeatures.thumbnail, sampleFeatures.thumbnail);
  return morphologyScore * 0.62 + thumbnailScore * 0.38;
}

export function thumbnailSimilarity(objectThumbnail = [], sampleThumbnail = []) {
  if (!objectThumbnail.length || !sampleThumbnail.length) return 0.45;
  const length = Math.min(objectThumbnail.length, sampleThumbnail.length);
  let sum = 0;
  for (let index = 0; index < length; index += 1) {
    const diff = objectThumbnail[index] - sampleThumbnail[index];
    sum += diff * diff;
  }
  return Math.exp(-Math.sqrt(sum / length) * 3.2);
}

function normalizeFeatureVector(features) {
  return [
    clamp(Math.log1p(features.aspect_ratio || 1) / Math.log(12), 0, 1),
    clamp((features.mean_intensity || 0) / 255, 0, 1),
    clamp((features.contrast || 0) / 90, 0, 1),
    clamp(features.dark_fraction || 0, 0, 1),
    clamp(features.very_dark_fraction || 0, 0, 1),
    clamp(features.bbox_extent || 0, 0, 1),
    clamp(Math.log1p(features.bbox_aspect_ratio || 1) / Math.log(12), 0, 1)
  ];
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}
