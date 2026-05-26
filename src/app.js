import { DEFAULT_TAXA, classifyPlankton, completenessScore, latinNameForLabel, qualityFlags } from "./classifier.js";
import {
  candidateSpeciesForPrediction,
  isSpeciesRank,
  loadDatasetLibrary,
  loadSampleFeatureLibrary,
  loadSpeciesLibrary,
  manualLabelLatinName,
  speciesRankCandidatesForPrediction,
  speciesDisplayName
} from "./speciesLibrary.js";
import { featureSimilarity, removeDuplicateObjects } from "./visionUtils.js";

const state = {
  images: [],
  selectedImageId: null,
  selectedObjectId: null,
  taxa: [...DEFAULT_TAXA],
  species: [],
  ifcbDataset: null,
  sampleFeatures: [],
  speciesSearch: "",
  settings: {
    sensitivity: 58,
    minArea: 35,
    blurRadius: 2,
    duplicateSuppression: 72,
    includeBorder: true,
    speciesMode: "candidate",
    modelEndpoint: "http://127.0.0.1:8000/predict"
  }
};

const els = {
  imageInput: document.querySelector("#imageInput"),
  sensitivity: document.querySelector("#sensitivity"),
  minArea: document.querySelector("#minArea"),
  blurRadius: document.querySelector("#blurRadius"),
  duplicateSuppression: document.querySelector("#duplicateSuppression"),
  includeBorder: document.querySelector("#includeBorder"),
  speciesMode: document.querySelector("#speciesMode"),
  autoTuneBtn: document.querySelector("#autoTuneBtn"),
  addTaxonBtn: document.querySelector("#addTaxonBtn"),
  modelEndpoint: document.querySelector("#modelEndpoint"),
  runModelBtn: document.querySelector("#runModelBtn"),
  modelStatus: document.querySelector("#modelStatus"),
  taxonList: document.querySelector("#taxonList"),
  exportCsvBtn: document.querySelector("#exportCsvBtn"),
  exportJsonBtn: document.querySelector("#exportJsonBtn"),
  imageCount: document.querySelector("#imageCount"),
  objectCount: document.querySelector("#objectCount"),
  reviewCount: document.querySelector("#reviewCount"),
  viewImageBtn: document.querySelector("#viewImageBtn"),
  viewTableBtn: document.querySelector("#viewTableBtn"),
  viewLibraryBtn: document.querySelector("#viewLibraryBtn"),
  emptyState: document.querySelector("#emptyState"),
  imageView: document.querySelector("#imageView"),
  tableView: document.querySelector("#tableView"),
  libraryView: document.querySelector("#libraryView"),
  imageSelect: document.querySelector("#imageSelect"),
  imageQueue: document.querySelector("#imageQueue"),
  objectGrid: document.querySelector("#objectGrid"),
  resultTable: document.querySelector("#resultTable"),
  libraryStats: document.querySelector("#libraryStats"),
  datasetPanel: document.querySelector("#datasetPanel"),
  speciesSearch: document.querySelector("#speciesSearch"),
  speciesList: document.querySelector("#speciesList"),
  mainCanvas: document.querySelector("#mainCanvas"),
  canvasPlaceholder: document.querySelector("#canvasPlaceholder"),
  cardTemplate: document.querySelector("#objectCardTemplate")
};

const mainCtx = els.mainCanvas.getContext("2d", { willReadFrequently: true });
const SPECIES_CANDIDATE_MIN_SCORE = 0.84;
const SPECIES_AUTO_PROMOTE_SCORE = 0.92;

bindEvents();
renderTaxa();
render();
loadSpeciesLibrary().then((species) => {
  state.species = species;
  renderTaxa();
  render();
});
loadDatasetLibrary().then((dataset) => {
  state.ifcbDataset = dataset;
  render();
});
loadSampleFeatureLibrary().then((library) => {
  state.sampleFeatures = library.samples || [];
  reclassifySimilarity();
  render();
});

function bindEvents() {
  els.imageInput.addEventListener("change", async (event) => {
    const files = [...event.target.files].filter((file) => file.type.startsWith("image/"));
    await loadFiles(files);
  });

  for (const input of [els.sensitivity, els.minArea, els.blurRadius, els.duplicateSuppression, els.includeBorder, els.speciesMode]) {
    input.addEventListener("input", () => {
      state.settings.sensitivity = Number(els.sensitivity.value);
      state.settings.minArea = Number(els.minArea.value);
      state.settings.blurRadius = Number(els.blurRadius.value);
      state.settings.duplicateSuppression = Number(els.duplicateSuppression.value);
      state.settings.includeBorder = els.includeBorder.checked;
      state.settings.speciesMode = els.speciesMode.value;
      reprocessAll();
    });
  }

  els.modelEndpoint.addEventListener("input", () => {
    state.settings.modelEndpoint = els.modelEndpoint.value.trim();
  });

  els.runModelBtn.addEventListener("click", () => runModelOnCurrentImage());

  els.autoTuneBtn.addEventListener("click", () => {
    const image = currentImage();
    if (!image) return;
    const otsu = estimateOtsuThreshold(image.imageData);
    const sensitivity = Math.round((otsu / 255) * 100);
    state.settings.sensitivity = clamp(sensitivity + 14, 20, 92);
    els.sensitivity.value = state.settings.sensitivity;
    reprocessAll();
  });

  els.addTaxonBtn.addEventListener("click", () => {
    const name = prompt("输入新的复核标签");
    if (!name) return;
    const trimmed = name.trim();
    if (trimmed && !state.taxa.includes(trimmed)) {
      state.taxa.splice(Math.max(state.taxa.length - 1, 0), 0, trimmed);
      renderTaxa();
      render();
    }
  });

  els.imageSelect.addEventListener("change", () => {
    state.selectedImageId = els.imageSelect.value;
    state.selectedObjectId = null;
    render();
  });

  els.exportCsvBtn.addEventListener("click", () => download("flowcam-plankton-results.csv", toCsv(), "text/csv"));
  els.exportJsonBtn.addEventListener("click", () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      settings: state.settings,
      images: state.images.map((image) => ({
        id: image.id,
        name: image.name,
        width: image.width,
        height: image.height,
        objects: image.objects.map(serializeObject)
      }))
    };
    download("flowcam-plankton-results.json", JSON.stringify(payload, null, 2), "application/json");
  });

  els.viewImageBtn.addEventListener("click", () => setView("image"));
  els.viewTableBtn.addEventListener("click", () => setView("table"));
  els.viewLibraryBtn.addEventListener("click", () => setView("library"));
  els.speciesSearch.addEventListener("input", () => {
    state.speciesSearch = els.speciesSearch.value.trim();
    renderSpeciesList();
  });
}

async function loadFiles(files) {
  const shouldSelectFirstLoaded = !state.selectedImageId || files.length > 1;
  let firstLoadedId = null;
  for (const file of files) {
    const bitmap = await createImageBitmap(file);
    const imageData = readBitmap(bitmap);
    const image = {
      id: crypto.randomUUID(),
      name: file.name,
      width: bitmap.width,
      height: bitmap.height,
      bitmap,
      imageData,
      previewUrl: URL.createObjectURL(file),
      objects: []
    };
    image.objects = detectObjects(image);
    state.images.push(image);
    firstLoadedId ??= image.id;
  }
  if (firstLoadedId && shouldSelectFirstLoaded) {
    state.selectedImageId = firstLoadedId;
  } else if (!state.selectedImageId && state.images[0]) {
    state.selectedImageId = state.images[0].id;
  }
  render();
}

function readBitmap(bitmap) {
  const canvas = document.createElement("canvas");
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  ctx.drawImage(bitmap, 0, 0);
  return ctx.getImageData(0, 0, bitmap.width, bitmap.height);
}

function reprocessAll() {
  for (const image of state.images) {
    image.objects = detectObjects(image);
  }
  state.selectedObjectId = null;
  render();
}

function reclassifySimilarity() {
  for (const image of state.images) {
    for (const object of image.objects) {
      const similarity = matchIfcbSample(object.features, object.prediction);
      object.similarity = similarity;
      applySimilarityPrediction(object.prediction, similarity);
    }
  }
}

async function runModelOnCurrentImage() {
  const image = currentImage();
  const endpoint = state.settings.modelEndpoint;
  if (!image || !endpoint) return;
  els.modelStatus.textContent = `正在识别 ${image.objects.length} 个目标...`;
  els.runModelBtn.disabled = true;
  let ok = 0;
  let failed = 0;
  for (const object of image.objects) {
    try {
      const blob = await objectCropBlob(image, object);
      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "X-Object-Id": String(object.index) },
        body: blob
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      object.modelPrediction = normalizeModelPrediction(await response.json());
      ok += 1;
    } catch (error) {
      object.modelPrediction = { error: error.message || String(error), predictions: [] };
      failed += 1;
    }
  }
  els.runModelBtn.disabled = false;
  els.modelStatus.textContent = `模型返回 ${ok} 个，失败 ${failed} 个`;
  renderObjectGrid();
  renderTable();
}

function detectObjects(image) {
  const { width, height, imageData } = image;
  const gray = toGrayscale(imageData.data, width, height);
  const smooth = boxBlur(gray, width, height, state.settings.blurRadius);
  const threshold = thresholdFromSensitivity(smooth, width, height, state.settings.sensitivity);
  const mask = createForegroundMask(smooth, width, height, threshold);
  morphClose(mask, width, height);
  removeSparseNoise(mask, width, height);

  const components = connectedComponents(mask, width, height);
  const objects = [];

  for (const component of components) {
    if (component.area < state.settings.minArea) continue;
    const edgeTouch = component.minX <= 1 || component.minY <= 1 || component.maxX >= width - 2 || component.maxY >= height - 2;
    if (edgeTouch && !state.settings.includeBorder) continue;

    const features = measureComponent(component, mask, gray, width, height, edgeTouch);
    const completeness = completenessScore(features);
    const prediction = classifyPlankton(features);
    const similarity = matchIfcbSample(features, prediction);
    applySimilarityPrediction(prediction, similarity);
    const flags = qualityFlags(features, completeness);
    objects.push({
      bbox: {
        x: component.minX,
        y: component.minY,
        width: component.maxX - component.minX + 1,
        height: component.maxY - component.minY + 1
      },
      pixels: component.pixels,
      features,
      prediction,
      similarity,
      completeness,
      flags,
      manualLabel: ""
    });
  }

  return removeDuplicateObjects(objects, state.settings.duplicateSuppression)
    .sort((a, b) => a.bbox.y - b.bbox.y || a.bbox.x - b.bbox.x)
    .map((object, index) => ({
      ...object,
      id: `${image.id}-${index + 1}`,
      index: index + 1
    }));
}

function toGrayscale(data, width, height) {
  const gray = new Uint8ClampedArray(width * height);
  for (let i = 0, j = 0; i < data.length; i += 4, j += 1) {
    gray[j] = Math.round(data[i] * 0.299 + data[i + 1] * 0.587 + data[i + 2] * 0.114);
  }
  return gray;
}

function boxBlur(src, width, height, radius) {
  if (radius <= 0) return src.slice();
  const tmp = new Float32Array(width * height);
  const dst = new Uint8ClampedArray(width * height);
  const diameter = radius * 2 + 1;

  for (let y = 0; y < height; y += 1) {
    let sum = 0;
    for (let x = -radius; x <= radius; x += 1) {
      sum += src[y * width + clamp(x, 0, width - 1)];
    }
    for (let x = 0; x < width; x += 1) {
      tmp[y * width + x] = sum / diameter;
      const removeX = clamp(x - radius, 0, width - 1);
      const addX = clamp(x + radius + 1, 0, width - 1);
      sum += src[y * width + addX] - src[y * width + removeX];
    }
  }

  for (let x = 0; x < width; x += 1) {
    let sum = 0;
    for (let y = -radius; y <= radius; y += 1) {
      sum += tmp[clamp(y, 0, height - 1) * width + x];
    }
    for (let y = 0; y < height; y += 1) {
      dst[y * width + x] = Math.round(sum / diameter);
      const removeY = clamp(y - radius, 0, height - 1);
      const addY = clamp(y + radius + 1, 0, height - 1);
      sum += tmp[addY * width + x] - tmp[removeY * width + x];
    }
  }
  return dst;
}

function thresholdFromSensitivity(gray, width, height, sensitivity) {
  const otsu = estimateOtsuThreshold({ data: gray, width, height, grayscale: true });
  const offset = (sensitivity - 50) * 1.15;
  return clamp(otsu + offset, 12, 245);
}

function estimateOtsuThreshold(imageData) {
  const histogram = new Array(256).fill(0);
  if (imageData.grayscale) {
    for (const value of imageData.data) histogram[value] += 1;
  } else {
    const data = imageData.data;
    for (let i = 0; i < data.length; i += 4) {
      const value = Math.round(data[i] * 0.299 + data[i + 1] * 0.587 + data[i + 2] * 0.114);
      histogram[value] += 1;
    }
  }

  const total = histogram.reduce((sum, count) => sum + count, 0);
  let sum = 0;
  for (let t = 0; t < 256; t += 1) sum += t * histogram[t];

  let sumB = 0;
  let wB = 0;
  let maxVariance = 0;
  let threshold = 128;

  for (let t = 0; t < 256; t += 1) {
    wB += histogram[t];
    if (wB === 0) continue;
    const wF = total - wB;
    if (wF === 0) break;
    sumB += t * histogram[t];
    const mB = sumB / wB;
    const mF = (sum - sumB) / wF;
    const variance = wB * wF * (mB - mF) ** 2;
    if (variance > maxVariance) {
      maxVariance = variance;
      threshold = t;
    }
  }

  return threshold;
}

function createForegroundMask(gray, width, height, threshold) {
  const darkCount = countByPredicate(gray, (value) => value < threshold);
  const lightCount = countByPredicate(gray, (value) => value > 255 - threshold * 0.45);
  const darkForeground = darkCount < lightCount || darkCount < width * height * 0.42;
  const mask = new Uint8Array(width * height);

  for (let i = 0; i < gray.length; i += 1) {
    mask[i] = darkForeground ? (gray[i] < threshold ? 1 : 0) : (gray[i] > threshold ? 1 : 0);
  }
  return mask;
}

function countByPredicate(values, predicate) {
  let count = 0;
  for (const value of values) {
    if (predicate(value)) count += 1;
  }
  return count;
}

function morphClose(mask, width, height) {
  const dilated = mask.slice();
  for (let y = 1; y < height - 1; y += 1) {
    for (let x = 1; x < width - 1; x += 1) {
      const index = y * width + x;
      if (mask[index]) continue;
      let neighbors = 0;
      for (let dy = -1; dy <= 1; dy += 1) {
        for (let dx = -1; dx <= 1; dx += 1) {
          neighbors += mask[(y + dy) * width + x + dx];
        }
      }
      if (neighbors >= 4) dilated[index] = 1;
    }
  }

  for (let y = 1; y < height - 1; y += 1) {
    for (let x = 1; x < width - 1; x += 1) {
      const index = y * width + x;
      if (!dilated[index]) continue;
      let neighbors = 0;
      for (let dy = -1; dy <= 1; dy += 1) {
        for (let dx = -1; dx <= 1; dx += 1) {
          neighbors += dilated[(y + dy) * width + x + dx];
        }
      }
      mask[index] = neighbors >= 3 ? 1 : 0;
    }
  }
}

function removeSparseNoise(mask, width, height) {
  const copy = mask.slice();
  for (let y = 1; y < height - 1; y += 1) {
    for (let x = 1; x < width - 1; x += 1) {
      const index = y * width + x;
      if (!copy[index]) continue;
      let neighbors = 0;
      for (let dy = -1; dy <= 1; dy += 1) {
        for (let dx = -1; dx <= 1; dx += 1) {
          neighbors += copy[(y + dy) * width + x + dx];
        }
      }
      if (neighbors <= 2) mask[index] = 0;
    }
  }
}

function connectedComponents(mask, width, height) {
  const visited = new Uint8Array(width * height);
  const components = [];
  const queue = [];
  const directions = [
    [-1, 0],
    [1, 0],
    [0, -1],
    [0, 1],
    [-1, -1],
    [1, 1],
    [-1, 1],
    [1, -1]
  ];

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const start = y * width + x;
      if (!mask[start] || visited[start]) continue;

      const component = {
        pixels: [],
        area: 0,
        minX: x,
        minY: y,
        maxX: x,
        maxY: y
      };
      queue.length = 0;
      queue.push(start);
      visited[start] = 1;

      for (let head = 0; head < queue.length; head += 1) {
        const index = queue[head];
        const px = index % width;
        const py = Math.floor(index / width);
        component.pixels.push(index);
        component.area += 1;
        component.minX = Math.min(component.minX, px);
        component.maxX = Math.max(component.maxX, px);
        component.minY = Math.min(component.minY, py);
        component.maxY = Math.max(component.maxY, py);

        for (const [dx, dy] of directions) {
          const nx = px + dx;
          const ny = py + dy;
          if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
          const next = ny * width + nx;
          if (mask[next] && !visited[next]) {
            visited[next] = 1;
            queue.push(next);
          }
        }
      }
      components.push(component);
    }
  }
  return components;
}

function measureComponent(component, mask, gray, width, height, edgeTouch) {
  const objectWidth = component.maxX - component.minX + 1;
  const objectHeight = component.maxY - component.minY + 1;
  const longAxis = Math.max(objectWidth, objectHeight);
  const shortAxis = Math.max(1, Math.min(objectWidth, objectHeight));
  const aspectRatio = longAxis / shortAxis;
  const boxArea = objectWidth * objectHeight;
  const extent = component.area / boxArea;
  let perimeter = 0;
  let intensitySum = 0;
  let squaredIntensitySum = 0;
  let boundaryTurns = 0;
  let darkPixels = 0;
  let veryDarkPixels = 0;

  for (const index of component.pixels) {
    const x = index % width;
    const y = Math.floor(index / width);
    const intensity = gray[index];
    intensitySum += intensity;
    squaredIntensitySum += intensity * intensity;
    if (intensity < 180) darkPixels += 1;
    if (intensity < 100) veryDarkPixels += 1;
    let exposed = 0;
    if (x === 0 || !mask[index - 1]) exposed += 1;
    if (x === width - 1 || !mask[index + 1]) exposed += 1;
    if (y === 0 || !mask[index - width]) exposed += 1;
    if (y === height - 1 || !mask[index + width]) exposed += 1;
    if (exposed) {
      perimeter += exposed;
      boundaryTurns += exposed > 1 ? 1 : 0;
    }
  }

  const circularity = perimeter ? (4 * Math.PI * component.area) / (perimeter * perimeter) : 0;
  const convexProxy = Math.PI * (objectWidth / 2) * (objectHeight / 2);
  const solidity = clamp(component.area / Math.max(component.area, convexProxy), 0, 1);
  const roughness = perimeter ? boundaryTurns / perimeter : 0;
  const holes = estimateHoles(component, mask, width, height);
  const meanIntensity = intensitySum / component.area;
  const variance = squaredIntensitySum / component.area - meanIntensity * meanIntensity;

  return {
    area: component.area,
    objectWidth,
    objectHeight,
    aspectRatio,
    extent,
    circularity: clamp(circularity, 0, 1),
    solidity,
    roughness,
    holes,
    meanIntensity,
    contrast: Math.sqrt(Math.max(0, variance)),
    darkFraction: darkPixels / component.area,
    veryDarkFraction: veryDarkPixels / component.area,
    thumbnail: componentThumbnail(component, gray, width),
    perimeter,
    edgeTouch
  };
}

function componentThumbnail(component, gray, imageWidth) {
  const size = 8;
  const objectWidth = component.maxX - component.minX + 1;
  const objectHeight = component.maxY - component.minY + 1;
  const bins = new Array(size * size).fill(255);
  const counts = new Array(size * size).fill(0);
  for (const index of component.pixels) {
    const x = index % imageWidth;
    const y = Math.floor(index / imageWidth);
    const bx = Math.min(size - 1, Math.floor(((x - component.minX) / Math.max(1, objectWidth)) * size));
    const by = Math.min(size - 1, Math.floor(((y - component.minY) / Math.max(1, objectHeight)) * size));
    const bin = by * size + bx;
    bins[bin] += gray[index];
    counts[bin] += 1;
  }
  return bins.map((sum, index) => {
    if (!counts[index]) return 1;
    return clamp((sum / counts[index]) / 255, 0, 1);
  });
}

function estimateHoles(component, mask, width, height) {
  const minX = Math.max(0, component.minX - 1);
  const minY = Math.max(0, component.minY - 1);
  const maxX = Math.min(width - 1, component.maxX + 1);
  const maxY = Math.min(height - 1, component.maxY + 1);
  let emptyInterior = 0;

  for (let y = minY + 1; y < maxY; y += 1) {
    for (let x = minX + 1; x < maxX; x += 1) {
      const index = y * width + x;
      if (!mask[index]) emptyInterior += 1;
    }
  }
  const boxArea = (maxX - minX + 1) * (maxY - minY + 1);
  return emptyInterior > boxArea * 0.08 ? 1 : 0;
}

function render() {
  const allObjects = state.images.flatMap((image) => image.objects);
  els.imageCount.textContent = String(state.images.length);
  els.objectCount.textContent = String(allObjects.length);
  els.reviewCount.textContent = String(allObjects.filter((object) => object.completeness < 0.62 || object.prediction.confidence < 0.55).length);
  els.emptyState.classList.toggle("hidden", state.images.length > 0);
  els.canvasPlaceholder.classList.toggle("hidden", state.images.length > 0);

  renderImageOptions();
  renderImageQueue();
  renderMainCanvas();
  renderObjectGrid();
  renderTable();
  renderLibrary();
}

function renderTaxa() {
  els.taxonList.innerHTML = "";
  if (state.species.length) {
    const summary = document.createElement("span");
    summary.className = "taxon-pill strong";
    summary.textContent = `本地库 ${state.species.length} 个属/阶段`;
    els.taxonList.append(summary);
  }
  for (const taxon of state.taxa) {
    const pill = document.createElement("span");
    pill.className = "taxon-pill";
    pill.textContent = taxon;
    els.taxonList.append(pill);
  }
}

function renderImageOptions() {
  const previous = els.imageSelect.value;
  els.imageSelect.innerHTML = "";
  for (const image of state.images) {
    const option = document.createElement("option");
    option.value = image.id;
    option.textContent = `${image.name} (${image.objects.length})`;
    els.imageSelect.append(option);
  }
  els.imageSelect.value = state.selectedImageId || previous;
}

function renderImageQueue() {
  els.imageQueue.innerHTML = "";
  if (!state.images.length) {
    els.imageQueue.classList.add("hidden");
    return;
  }
  els.imageQueue.classList.remove("hidden");

  for (const image of state.images) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = `image-queue-item${image.id === currentImage()?.id ? " active" : ""}`;
    button.innerHTML = `
      <img src="${image.previewUrl}" alt="" />
      <span>
        <strong>${escapeHtml(image.name)}</strong>
        <em>${image.objects.length} 个目标</em>
      </span>
    `;
    button.addEventListener("click", () => {
      state.selectedImageId = image.id;
      state.selectedObjectId = null;
      render();
    });
    els.imageQueue.append(button);
  }
}

function renderMainCanvas() {
  const image = currentImage();
  if (!image) {
    mainCtx.clearRect(0, 0, els.mainCanvas.width, els.mainCanvas.height);
    return;
  }

  els.mainCanvas.width = image.width;
  els.mainCanvas.height = image.height;
  mainCtx.drawImage(image.bitmap, 0, 0);
  mainCtx.lineWidth = Math.max(2, Math.round(Math.max(image.width, image.height) / 600));
  mainCtx.font = `${Math.max(12, Math.round(image.width / 80))}px system-ui`;
  mainCtx.textBaseline = "top";

  for (const object of image.objects) {
    const selected = object.id === state.selectedObjectId;
    const needsReview = object.completeness < 0.62 || object.prediction.confidence < 0.55;
    mainCtx.strokeStyle = selected ? "#f97316" : needsReview ? "#eab308" : "#0f766e";
    mainCtx.fillStyle = selected ? "rgba(249, 115, 22, 0.16)" : needsReview ? "rgba(234, 179, 8, 0.12)" : "rgba(15, 118, 110, 0.1)";
    mainCtx.fillRect(object.bbox.x, object.bbox.y, object.bbox.width, object.bbox.height);
    mainCtx.strokeRect(object.bbox.x, object.bbox.y, object.bbox.width, object.bbox.height);
    mainCtx.fillStyle = mainCtx.strokeStyle;
    mainCtx.fillText(String(object.index), object.bbox.x + 3, object.bbox.y + 3);
  }
}

function renderObjectGrid() {
  els.objectGrid.innerHTML = "";
  const image = currentImage();
  if (!image) return;

  for (const object of image.objects) {
    const card = els.cardTemplate.content.firstElementChild.cloneNode(true);
    const title = card.querySelector(".object-title");
    const flags = card.querySelector(".object-flags");
    const select = card.querySelector(".label-select");
    const meter = card.querySelector(".meter span");
    const cropCanvas = card.querySelector(".crop-canvas");
    const cropButton = card.querySelector(".crop-button");
    const speciesCandidate = object.similarity?.speciesCandidate;
    const modelTop = object.modelPrediction?.predictions?.[0];

    title.textContent = `#${object.index} ${object.prediction.label} ${Math.round(object.prediction.confidence * 100)}%`;
    flags.textContent = object.flags.length ? object.flags.join(" · ") : "完整";
    if (speciesCandidate) {
      flags.textContent = `${flags.textContent} · 种级候选 ${speciesCandidate.scientificName} ${Math.round(speciesCandidate.score * 100)}%`;
    } else if (object.similarity?.nearest) {
      flags.textContent = `${flags.textContent} · 最近${object.similarity.nearest.rankLabel} ${Math.round(object.similarity.nearest.score * 100)}%`;
    }
    if (modelTop) {
      flags.textContent = `${flags.textContent} · 模型 ${modelTop.scientificName || modelTop.label} ${Math.round(modelTop.score * 100)}%`;
    } else if (object.modelPrediction?.error) {
      flags.textContent = `${flags.textContent} · 模型失败`;
    }
    meter.style.width = `${Math.round(object.completeness * 100)}%`;
    meter.style.background = object.completeness < 0.62 ? "#eab308" : "#0f766e";

    addLabelOptions(select, object);
    select.value = object.manualLabel;
    select.addEventListener("change", () => {
      object.manualLabel = select.value;
      renderTable();
      renderLibrary();
    });

    cropButton.addEventListener("click", () => {
      state.selectedObjectId = object.id;
      renderMainCanvas();
      els.objectGrid.querySelectorAll(".object-card").forEach((node) => node.classList.remove("selected"));
      card.classList.add("selected");
    });

    drawCrop(cropCanvas, image, object);
    if (object.id === state.selectedObjectId) card.classList.add("selected");
    els.objectGrid.append(card);
  }
}

function addLabelOptions(select, object) {
  const empty = document.createElement("option");
  empty.value = "";
  empty.textContent = "待复核";
  select.append(empty);

  const candidates = candidateSpeciesForPrediction(state.species, object.prediction);
  const speciesCandidates = speciesRankCandidatesForPrediction(state.species, object.prediction);
  const nonSpeciesCandidates = candidates.filter((candidate) => !isSpeciesRank(candidate));
  if (speciesCandidates.length) {
    const group = document.createElement("optgroup");
    group.label = "种级候选（二名法）";
    for (const species of speciesCandidates) {
      const option = document.createElement("option");
      option.value = `species:${species.species_id}`;
      option.textContent = speciesDisplayName(species);
      group.append(option);
    }
    select.append(group);
  }

  if (nonSpeciesCandidates.length) {
    const group = document.createElement("optgroup");
    group.label = "属级/形态型候选";
    for (const species of nonSpeciesCandidates) {
      const option = document.createElement("option");
      option.value = `species:${species.species_id}`;
      option.textContent = speciesDisplayName(species);
      group.append(option);
    }
    select.append(group);
  }

  const taxonGroup = document.createElement("optgroup");
  taxonGroup.label = "形态大类";
  for (const taxon of state.taxa) {
    const option = document.createElement("option");
    option.value = `taxon:${taxon}`;
    option.textContent = taxon;
    taxonGroup.append(option);
  }
  select.append(taxonGroup);

  const otherSpecies = state.species.filter((species) => !candidates.includes(species));
  if (otherSpecies.length) {
    const allGroup = document.createElement("optgroup");
    allGroup.label = "其他库内标签";
    for (const species of otherSpecies) {
      const option = document.createElement("option");
      option.value = `species:${species.species_id}`;
      option.textContent = speciesDisplayName(species);
      allGroup.append(option);
    }
    select.append(allGroup);
  }
}

function drawCrop(canvas, image, object) {
  const ctx = canvas.getContext("2d");
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = "#f8fafc";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  const pad = 8;
  const sx = Math.max(0, object.bbox.x - pad);
  const sy = Math.max(0, object.bbox.y - pad);
  const sw = Math.min(image.width - sx, object.bbox.width + pad * 2);
  const sh = Math.min(image.height - sy, object.bbox.height + pad * 2);
  const scale = Math.min(canvas.width / sw, canvas.height / sh);
  const dw = sw * scale;
  const dh = sh * scale;
  const dx = (canvas.width - dw) / 2;
  const dy = (canvas.height - dh) / 2;
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(image.bitmap, sx, sy, sw, sh, dx, dy, dw, dh);
}

function objectCropBlob(image, object) {
  return new Promise((resolve, reject) => {
    const canvas = document.createElement("canvas");
    const pad = 8;
    const sx = Math.max(0, object.bbox.x - pad);
    const sy = Math.max(0, object.bbox.y - pad);
    const sw = Math.min(image.width - sx, object.bbox.width + pad * 2);
    const sh = Math.min(image.height - sy, object.bbox.height + pad * 2);
    canvas.width = sw;
    canvas.height = sh;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, sw, sh);
    ctx.drawImage(image.bitmap, sx, sy, sw, sh, 0, 0, sw, sh);
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error("无法生成目标裁剪图"));
    }, "image/png");
  });
}

function normalizeModelPrediction(payload) {
  const raw = Array.isArray(payload) ? payload : payload.predictions || payload.topk || payload.results || [];
  const predictions = raw
    .map((item) => ({
      label: item.label || item.class || item.name || item.taxon || "",
      scientificName: item.scientificName || item.scientific_name || item.latin || "",
      score: Number(item.score ?? item.probability ?? item.confidence ?? 0)
    }))
    .filter((item) => item.label || item.scientificName)
    .sort((a, b) => b.score - a.score);
  return {
    model: payload.model || payload.model_name || "",
    predictions
  };
}

function renderTable() {
  els.resultTable.innerHTML = "";
  for (const image of state.images) {
    for (const object of image.objects) {
      const row = document.createElement("tr");
      const status = object.flags.length ? object.flags.join("、") : "通过";
      const speciesCandidate = object.similarity?.speciesCandidate;
      const nearest = object.similarity?.nearest;
      const modelTop = object.modelPrediction?.predictions?.[0];
      row.innerHTML = `
        <td>${escapeHtml(image.name)}</td>
        <td>#${object.index}</td>
        <td>${escapeHtml(object.prediction.coarseLabel || object.prediction.label)}</td>
        <td>${escapeHtml(object.prediction.coarseLatinName || latinNameForLabel(object.prediction.label))}</td>
        <td>${escapeHtml(speciesCandidate?.label || "")}</td>
        <td>${escapeHtml(speciesCandidate?.scientificName || "")}</td>
        <td>${speciesCandidate ? `${Math.round(speciesCandidate.score * 100)}%` : ""}</td>
        <td>${escapeHtml(nearest?.label || "")}</td>
        <td>${escapeHtml(nearest?.rankLabel || "")}</td>
        <td>${escapeHtml(modelTop?.scientificName || modelTop?.label || object.modelPrediction?.error || "")}</td>
        <td>${modelTop ? `${Math.round(modelTop.score * 100)}%` : ""}</td>
        <td>${escapeHtml(displayManualLabel(object.manualLabel) || "待复核")}</td>
        <td>${escapeHtml(latinNameFromManualLabel(object.manualLabel))}</td>
        <td>${Math.round(object.prediction.confidence * 100)}%</td>
        <td>${Math.round(object.completeness * 100)}%</td>
        <td>${object.features.area}</td>
        <td>${object.features.aspectRatio.toFixed(2)}</td>
        <td>${object.features.circularity.toFixed(2)}</td>
        <td>${escapeHtml(status)}</td>
      `;
      els.resultTable.append(row);
    }
  }
}

function renderLibrary() {
  const counts = new Map();
  const reviewed = state.images.flatMap((image) => image.objects).filter((object) => object.manualLabel);
  for (const object of reviewed) {
    const label = displayManualLabel(object.manualLabel);
    counts.set(label, (counts.get(label) || 0) + 1);
  }
  els.libraryStats.innerHTML = "";
  for (const [label, count] of counts.entries()) {
    const stat = document.createElement("div");
    stat.className = "library-stat";
    stat.innerHTML = `<strong>${count}</strong><span>${escapeHtml(label)}</span>`;
    els.libraryStats.append(stat);
  }
  if (!counts.size) {
    els.libraryStats.innerHTML = '<div class="muted-box">还没有人工确认的标签。</div>';
  }
  renderDatasetPanel();
  renderSpeciesList();
}

function renderDatasetPanel() {
  if (!state.ifcbDataset) {
    els.datasetPanel.innerHTML = "";
    return;
  }

  const query = state.speciesSearch.toLowerCase();
  const classes = state.ifcbDataset.classes || [];
  const visibleClasses = classes.filter((item) => {
    if (!query) return true;
    return [
      item.label,
      item.scientific_name,
      item.major_group,
      item.taxonomic_rank,
      item.local_path
    ].some((value) => String(value || "").toLowerCase().includes(query));
  });
  const totalSamples = classes.reduce((sum, item) => sum + (item.sample_images?.length || 0), 0);
  const groupCounts = new Map();
  for (const item of classes) {
    groupCounts.set(item.major_group, (groupCounts.get(item.major_group) || 0) + 1);
  }
  const topGroups = [...groupCounts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "zh-Hans-CN"))
    .slice(0, 8);
  const yearSummary = (state.ifcbDataset.year_summaries || [])
    .map((item) => `${item.year}: ${formatInteger(item.image_count)}`)
    .join(" · ");

  els.datasetPanel.innerHTML = `
    <div class="dataset-summary">
      <div>
        <strong>IFCB ${state.ifcbDataset.years?.[0] || ""}-${state.ifcbDataset.years?.at(-1) || ""} 数据集</strong>
        <span>${state.ifcbDataset.class_count} 类 · ${formatInteger(state.ifcbDataset.image_count)} 张本地图片 · ${totalSamples} 张在线样本</span>
      </div>
      <p>${escapeHtml(yearSummary)}</p>
      <div class="dataset-groups">
        ${topGroups.map(([group, count]) => `<span>${escapeHtml(group)} ${count}</span>`).join("")}
      </div>
    </div>
    <div class="dataset-samples">
      ${visibleClasses.slice(0, 18).map(renderDatasetClassCard).join("")}
    </div>
  `;
}

function renderSpeciesList() {
  const query = state.speciesSearch.toLowerCase();
  const species = state.species.filter((item) => {
    if (!query) return true;
    return [
      item.species_id,
      item.scientific_name,
      item.chinese_name,
      item.major_group,
      item.diagnostic_features,
      item.similar_taxa,
      item.notes
    ].some((value) => value?.toLowerCase().includes(query));
  });

  els.speciesList.innerHTML = "";
  if (!species.length) {
    els.speciesList.innerHTML = '<div class="muted-box">没有匹配的物种库记录。</div>';
    return;
  }

  for (const item of species.slice(0, 24)) {
    const datasetClass = datasetClassForSpecies(item.species_id);
    const card = document.createElement("article");
    card.className = "species-card";
    card.innerHTML = `
      <div>
        <strong>${escapeHtml(speciesDisplayName(item))}</strong>
        <span>${escapeHtml(item.major_group || "未分组")} · ${escapeHtml(item.taxonomic_rank || "")}</span>
      </div>
      <p>${escapeHtml(item.diagnostic_features || "")}</p>
      ${datasetClass ? renderSampleStrip(datasetClass.sample_images) : ""}
    `;
    els.speciesList.append(card);
  }
}

function datasetClassForSpecies(speciesId) {
  return state.ifcbDataset?.classes?.find((item) => item.species_id === speciesId) || null;
}

function renderDatasetClassCard(item) {
  return `
    <article class="dataset-card">
      <div>
        <strong>${escapeHtml(item.label)}</strong>
        <span>${escapeHtml(item.major_group || "未分组")} · ${formatInteger(item.image_count)} 张</span>
      </div>
      ${renderSampleStrip(item.sample_images)}
    </article>
  `;
}

function renderSampleStrip(paths = []) {
  if (!paths.length) return '<div class="sample-strip empty">无在线样本</div>';
  return `
    <div class="sample-strip">
      ${paths.map((path) => `<img src="${encodeURI(path)}" alt="" loading="lazy" />`).join("")}
    </div>
  `;
}

function setView(view) {
  const panels = {
    image: els.imageView,
    table: els.tableView,
    library: els.libraryView
  };
  const buttons = {
    image: els.viewImageBtn,
    table: els.viewTableBtn,
    library: els.viewLibraryBtn
  };
  Object.values(panels).forEach((panel) => panel.classList.remove("active"));
  Object.values(buttons).forEach((button) => button.classList.remove("active"));
  panels[view].classList.add("active");
  buttons[view].classList.add("active");
}

function currentImage() {
  return state.images.find((image) => image.id === state.selectedImageId) || state.images[0] || null;
}

function toCsv() {
  const header = [
    "image",
    "object_id",
    "coarse_prediction",
    "coarse_latin_name",
    "prediction_rank",
    "ifcb_species_candidate_label",
    "ifcb_species_candidate_latin_name",
    "ifcb_species_candidate_score",
    "ifcb_nearest_label",
    "ifcb_nearest_latin_name",
    "ifcb_nearest_rank",
    "ifcb_nearest_score",
    "model_label",
    "model_latin_name",
    "model_score",
    "model_name",
    "manual_label",
    "manual_species_latin_name",
    "manual_value",
    "manual_species_id",
    "confidence",
    "completeness",
    "flags",
    "x",
    "y",
    "width",
    "height",
    "area",
    "aspect_ratio",
    "circularity",
    "solidity",
    "extent",
    "mean_intensity"
  ];
  const rows = [header];
  for (const image of state.images) {
    for (const object of image.objects) {
      const speciesCandidate = object.similarity?.speciesCandidate;
      const nearest = object.similarity?.nearest;
      const modelTop = object.modelPrediction?.predictions?.[0];
      rows.push([
        image.name,
        object.index,
        object.prediction.coarseLabel || object.prediction.label,
        object.prediction.coarseLatinName || latinNameForLabel(object.prediction.label),
        object.prediction.taxonomicRank || "",
        speciesCandidate?.label || "",
        speciesCandidate?.scientificName || "",
        speciesCandidate?.score?.toFixed(4) || "",
        nearest?.label || "",
        nearest?.scientificName || "",
        nearest?.taxonomicRank || "",
        nearest?.score?.toFixed(4) || "",
        modelTop?.label || "",
        modelTop?.scientificName || "",
        modelTop?.score?.toFixed(4) || "",
        object.modelPrediction?.model || "",
        displayManualLabel(object.manualLabel),
        latinNameFromManualLabel(object.manualLabel),
        object.manualLabel,
        speciesIdFromManualLabel(object.manualLabel),
        object.prediction.confidence.toFixed(4),
        object.completeness.toFixed(4),
        object.flags.join("|"),
        object.bbox.x,
        object.bbox.y,
        object.bbox.width,
        object.bbox.height,
        object.features.area,
        object.features.aspectRatio.toFixed(4),
        object.features.circularity.toFixed(4),
        object.features.solidity.toFixed(4),
        object.features.extent.toFixed(4),
        object.features.meanIntensity.toFixed(2)
      ]);
    }
  }
  return rows.map((row) => row.map(csvCell).join(",")).join("\n");
}

function serializeObject(object) {
  return {
    id: object.index,
    bbox: object.bbox,
    prediction: object.prediction,
    similarity: object.similarity,
    modelPrediction: object.modelPrediction || null,
    manualLabel: object.manualLabel,
    manualLabelDisplay: displayManualLabel(object.manualLabel),
    manualSpeciesLatinName: latinNameFromManualLabel(object.manualLabel),
    manualSpeciesId: speciesIdFromManualLabel(object.manualLabel),
    completeness: object.completeness,
    flags: object.flags,
    features: object.features
  };
}

function displayManualLabel(value) {
  if (!value) return "";
  if (value.startsWith("taxon:")) return value.slice("taxon:".length);
  if (value.startsWith("species:")) {
    const species = state.species.find((item) => item.species_id === value.slice("species:".length));
    return species ? speciesDisplayName(species) : value.slice("species:".length);
  }
  return value;
}

function speciesIdFromManualLabel(value) {
  return value?.startsWith("species:") ? value.slice("species:".length) : "";
}

function latinNameFromManualLabel(value) {
  return manualLabelLatinName(value, state.species);
}

function matchIfcbSample(features, prediction) {
  if (!state.sampleFeatures.length || prediction.label === "碎片/残体") return null;
  const candidateGroups = groupsForSimilarity(prediction);
  if (!candidateGroups.length) return null;
  const candidates = state.sampleFeatures.filter((sample) => {
    return candidateGroups.some((group) => sample.major_group?.includes(group));
  });
  if (!candidates.length) return null;
  const pool = candidates;
  const nearest = bestFeatureMatch(features, pool, 0.5);
  const speciesPool = pool.filter(isSpeciesRank);
  const minSpeciesScore = state.settings.speciesMode === "conservative" ? 0.9 : SPECIES_CANDIDATE_MIN_SCORE;
  const speciesCandidate = bestFeatureMatch(
    features,
    speciesPool,
    minSpeciesScore
  );
  if (!nearest && !speciesCandidate) return null;
  return {
    nearest,
    speciesCandidate,
  };
}

function bestFeatureMatch(features, samples, minScore) {
  let best = null;
  for (const sample of samples) {
    const score = featureSimilarity(features, sample.features);
    if (!best || score > best.score) {
      best = { ...sample, score };
    }
  }
  if (!best || best.score < minScore) return null;
  return {
    speciesId: best.species_id,
    label: best.label,
    scientificName: best.scientific_name,
    taxonomicRank: best.taxonomic_rank,
    rankLabel: rankLabel(best.taxonomic_rank),
    majorGroup: best.major_group,
    image: best.image,
    score: best.score
  };
}

function applySimilarityPrediction(prediction, similarity) {
  const nearest = similarity?.nearest || null;
  const speciesCandidate = similarity?.speciesCandidate || null;
  prediction.label = prediction.coarseLabel || prediction.label;
  prediction.group = prediction.coarseGroup || prediction.group;
  prediction.ifcbLabel = nearest?.label || "";
  prediction.ifcbScientificName = nearest?.scientificName || "";
  prediction.ifcbRank = nearest?.taxonomicRank || "";
  prediction.ifcbScore = nearest?.score || 0;
  prediction.ifcbSpeciesLabel = speciesCandidate?.label || "";
  prediction.ifcbSpeciesScientificName = speciesCandidate?.scientificName || "";
  prediction.ifcbSpeciesScore = speciesCandidate?.score || 0;
  prediction.scientificName = "";
  prediction.taxonomicRank ||= "coarse";
  if (state.settings.speciesMode === "auto" && speciesCandidate && speciesCandidate.score >= SPECIES_AUTO_PROMOTE_SCORE) {
    prediction.label = speciesCandidate.label;
    prediction.group = speciesCandidate.majorGroup || prediction.group;
    prediction.scientificName = speciesCandidate.scientificName;
    prediction.taxonomicRank = "species";
    prediction.confidence = clamp(Math.max(prediction.confidence, speciesCandidate.score), 0.05, 0.95);
    if (!prediction.reasons.includes("IFCB 样本相似度种级候选")) {
      prediction.reasons.push("IFCB 样本相似度种级候选");
    }
  }
}

function groupsForSimilarity(prediction) {
  const text = `${prediction.group || ""} ${prediction.label || ""}`;
  if (text.includes("硅藻")) return ["硅藻"];
  if (text.includes("甲藻")) return ["甲藻"];
  if (text.includes("绿藻")) return ["绿藻", "裸藻", "鞭毛藻", "定鞭藻", "颗石藻"];
  if (text.includes("蓝藻")) return ["蓝藻"];
  if (text.includes("原生") || text.includes("纤毛")) return ["纤毛虫", "变形虫"];
  if (text.includes("鞭毛")) return ["鞭毛藻"];
  if (text.includes("浮游动物") || text.includes("动物幼体")) return ["浮游动物"];
  return [];
}

function rankLabel(rank) {
  const labels = {
    species: "种级",
    genus_or_morphotype: "属/形态型",
    morphotype: "形态型",
    mixed: "混合",
    non_taxon: "非生物",
    non_plankton: "非浮游生物",
    order_or_morphotype: "目/形态型"
  };
  return labels[rank] || rank || "未知层级";
}

function download(filename, content, type) {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

function csvCell(value) {
  const text = String(value ?? "");
  if (/[",\n]/.test(text)) return `"${text.replaceAll('"', '""')}"`;
  return text;
}

function formatInteger(value) {
  return new Intl.NumberFormat("zh-CN").format(Number(value || 0));
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}
