import * as THREE from 'three';
import type { FinishOption } from '../types';

export interface MaterialLibrary {
  sapeleDeck: THREE.MeshStandardMaterial;
  sapeleBorder: THREE.MeshStandardMaterial;
  sapeleRim: THREE.MeshStandardMaterial;
  sapeleSkirt: THREE.MeshStandardMaterial;
  railingFinishes: Record<FinishOption, THREE.MeshStandardMaterial>;
  seamAccent: THREE.LineBasicMaterial;
  cornerWarning: THREE.MeshStandardMaterial;
  lawn: THREE.MeshStandardMaterial;
  boxwoodLight: THREE.MeshStandardMaterial;
  boxwoodDark: THREE.MeshStandardMaterial;
  mulch: THREE.MeshStandardMaterial;
  siding: THREE.MeshStandardMaterial;
  houseTrim: THREE.MeshStandardMaterial;
  houseRoof: THREE.MeshStandardMaterial;
  foundation: THREE.MeshStandardMaterial;
  bluestone: THREE.MeshStandardMaterial;
  concretePier: THREE.MeshStandardMaterial;
  glass: THREE.MeshPhysicalMaterial;
  brass: THREE.MeshStandardMaterial;
  shadowSubdeck: THREE.MeshStandardMaterial;
}

/** Deterministic pseudo-random helper for repeatable procedural textures */
function seededRandom(seed: number): () => number {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

/**
 * Generates procedural ribbon-stripe Sapele / Mahogany color + bump/roughness textures.
 */
function createSapeleTextures(
  seed: number,
  warmShift = 0,
  repeatX = 1,
  repeatY = 1
): { map: THREE.CanvasTexture; roughnessMap: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture } {
  const w = 512;
  const h = 512;
  const rand = seededRandom(seed);

  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = w;
  colorCanvas.height = h;
  const cctx = colorCanvas.getContext('2d')!;

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = w;
  roughCanvas.height = h;
  const rctx = roughCanvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = w;
  bumpCanvas.height = h;
  const bctx = bumpCanvas.getContext('2d')!;

  // Base warm Sapele reddish-mahogany tone
  const baseR = Math.min(255, Math.max(0, 124 + warmShift));
  const baseG = Math.min(255, Math.max(0, 62 + Math.round(warmShift * 0.55)));
  const baseB = Math.min(255, Math.max(0, 36 + Math.round(warmShift * 0.3)));

  cctx.fillStyle = `rgb(${baseR},${baseG},${baseB})`;
  cctx.fillRect(0, 0, w, h);

  rctx.fillStyle = 'rgb(112,112,112)';
  rctx.fillRect(0, 0, w, h);

  bctx.fillStyle = 'rgb(128,128,128)';
  bctx.fillRect(0, 0, w, h);

  // Characteristic Sapele interlocked ribbon bands running horizontally (along U / board length)
  const ribbonCount = 18;
  for (let i = 0; i < ribbonCount; i++) {
    const y = (i / ribbonCount) * h;
    const bandH = h / ribbonCount + 6;
    const isLight = i % 2 === 0;
    const grad = cctx.createLinearGradient(0, y, 0, y + bandH);
    const delta = isLight ? 18 : -16;
    grad.addColorStop(0, `rgba(${baseR + delta},${baseG + Math.round(delta * 0.65)},${baseB + Math.round(delta * 0.4)},0)`);
    grad.addColorStop(0.5, `rgba(${baseR + delta},${baseG + Math.round(delta * 0.65)},${baseB + Math.round(delta * 0.4)},0.34)`);
    grad.addColorStop(1, `rgba(${baseR + delta},${baseG + Math.round(delta * 0.65)},${baseB + Math.round(delta * 0.4)},0)`);
    cctx.fillStyle = grad;
    cctx.fillRect(0, y, w, bandH);
  }

  // Fine longitudinal wood fibers and pores
  for (let i = 0; i < 1600; i++) {
    const y = rand() * h;
    const x = rand() * w;
    const len = 35 + rand() * 190;
    const dark = rand() > 0.42;
    const alpha = 0.06 + rand() * 0.14;
    const lineW = 0.7 + rand() * 1.6;

    cctx.strokeStyle = dark
      ? `rgba(42, 16, 8, ${alpha})`
      : `rgba(176, 108, 62, ${alpha * 0.85})`;
    cctx.lineWidth = lineW;
    cctx.beginPath();
    cctx.moveTo(x, y);
    cctx.bezierCurveTo(
      x + len * 0.33,
      y + (rand() - 0.5) * 3,
      x + len * 0.66,
      y + (rand() - 0.5) * 3,
      x + len,
      y + (rand() - 0.5) * 2
    );
    cctx.stroke();

    const rv = dark ? 148 : 88;
    rctx.strokeStyle = `rgba(${rv},${rv},${rv},${alpha * 0.9})`;
    rctx.lineWidth = lineW;
    rctx.beginPath();
    rctx.moveTo(x, y);
    rctx.lineTo(x + len, y);
    rctx.stroke();

    const bv = dark ? 96 : 152;
    bctx.strokeStyle = `rgba(${bv},${bv},${bv},${alpha * 1.1})`;
    bctx.lineWidth = lineW;
    bctx.beginPath();
    bctx.moveTo(x, y);
    bctx.lineTo(x + len, y);
    bctx.stroke();
  }

  const configure = (canvas: HTMLCanvasElement, isColor: boolean) => {
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
    tex.anisotropy = 8;
    if (isColor) {
      tex.colorSpace = THREE.SRGBColorSpace;
    }
    return tex;
  };

  return {
    map: configure(colorCanvas, true),
    roughnessMap: configure(roughCanvas, false),
    bumpMap: configure(bumpCanvas, false),
  };
}

/**
 * Generates subtle satin painted millwork micro-brush roughness & bump maps so
 * painted white / cream railings read with crisp realistic highlights rather than flat plastic.
 */
function createSatinPaintMaps(): {
  roughnessMap: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
} {
  const size = 256;
  const rand = seededRandom(4021);

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rctx = roughCanvas.getContext('2d')!;
  rctx.fillStyle = 'rgb(96,96,96)';
  rctx.fillRect(0, 0, size, size);

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bctx = bumpCanvas.getContext('2d')!;
  bctx.fillStyle = 'rgb(128,128,128)';
  bctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 900; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const len = 24 + rand() * 80;
    const v = 86 + Math.floor(rand() * 24);
    rctx.strokeStyle = `rgba(${v},${v},${v},0.22)`;
    rctx.lineWidth = 1;
    rctx.beginPath();
    rctx.moveTo(x, y);
    rctx.lineTo(x + len, y);
    rctx.stroke();

    const bv = 122 + Math.floor(rand() * 14);
    bctx.strokeStyle = `rgba(${bv},${bv},${bv},0.16)`;
    bctx.beginPath();
    bctx.moveTo(x, y);
    bctx.lineTo(x + len, y);
    bctx.stroke();
  }

  const mk = (c: HTMLCanvasElement) => {
    const t = new THREE.CanvasTexture(c);
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(3, 3);
    t.anisotropy = 4;
    return t;
  };

  return { roughnessMap: mk(roughCanvas), bumpMap: mk(bumpCanvas) };
}

/**
 * Generates a realistic sunlit mowed grass lawn texture with subtle stripe & organic dapple.
 */
function createLawnTexture(): { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture } {
  const size = 512;
  const rand = seededRandom(9901);

  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const bump = document.createElement('canvas');
  bump.width = size;
  bump.height = size;
  const bctx = bump.getContext('2d')!;

  ctx.fillStyle = '#5f7b44';
  ctx.fillRect(0, 0, size, size);
  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, size, size);

  // Subtle alternating lawn-mow bands
  for (let i = 0; i < 4; i++) {
    ctx.fillStyle = i % 2 === 0 ? 'rgba(132, 162, 86, 0.08)' : 'rgba(62, 84, 42, 0.08)';
    ctx.fillRect((i * size) / 4, 0, size / 4, size);
  }

  // Organic grass blades & tonal speckles
  for (let i = 0; i < 14000; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const shade = rand();
    if (shade < 0.35) {
      ctx.fillStyle = 'rgba(72, 98, 48, 0.35)';
    } else if (shade < 0.78) {
      ctx.fillStyle = 'rgba(116, 146, 76, 0.32)';
    } else {
      ctx.fillStyle = 'rgba(148, 166, 92, 0.24)';
    }
    ctx.fillRect(x, y, 1.8, 3.6);

    const bv = 100 + Math.floor(rand() * 56);
    bctx.fillStyle = `rgb(${bv},${bv},${bv})`;
    bctx.fillRect(x, y, 2, 3);
  }

  const map = new THREE.CanvasTexture(canvas);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(22, 22);
  map.anisotropy = 8;
  map.colorSpace = THREE.SRGBColorSpace;

  const bumpMap = new THREE.CanvasTexture(bump);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(22, 22);

  return { map, bumpMap };
}

/**
 * Generates horizontal architectural clapboard siding texture for the back house wall.
 */
function createClapboardTexture(): { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture } {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const bump = document.createElement('canvas');
  bump.width = size;
  bump.height = size;
  const bctx = bump.getContext('2d')!;

  const planks = 8;
  const plankH = size / planks;
  for (let i = 0; i < planks; i++) {
    const y = i * plankH;
    const grad = ctx.createLinearGradient(0, y, 0, y + plankH);
    grad.addColorStop(0, '#a9a59b');
    grad.addColorStop(0.84, '#bab6ac');
    grad.addColorStop(0.92, '#8b877d');
    grad.addColorStop(1, '#757168');
    ctx.fillStyle = grad;
    ctx.fillRect(0, y, size, plankH);

    const bgrad = bctx.createLinearGradient(0, y, 0, y + plankH);
    bgrad.addColorStop(0, '#787878');
    bgrad.addColorStop(0.86, '#dedede');
    bgrad.addColorStop(0.92, '#404040');
    bgrad.addColorStop(1, '#686868');
    bctx.fillStyle = bgrad;
    bctx.fillRect(0, y, size, plankH);
  }

  const map = new THREE.CanvasTexture(canvas);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(6, 3.2);
  map.anisotropy = 8;
  map.colorSpace = THREE.SRGBColorSpace;

  const bumpMap = new THREE.CanvasTexture(bump);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(6, 3.2);

  return { map, bumpMap };
}

/**
 * Generates a rich leafy evergreen boxwood foliage texture & bump map for shrub clusters.
 */
function createBoxwoodTextures(
  seed: number,
  brightShift: number
): { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture } {
  const size = 256;
  const rand = seededRandom(seed);

  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const bump = document.createElement('canvas');
  bump.width = size;
  bump.height = size;
  const bctx = bump.getContext('2d')!;

  ctx.fillStyle = brightShift > 0 ? '#325427' : '#26421f';
  ctx.fillRect(0, 0, size, size);
  bctx.fillStyle = '#555555';
  bctx.fillRect(0, 0, size, size);

  // Overlapping small oval boxwood leaves in layered evergreen tones
  for (let i = 0; i < 2400; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const rx = 2.6 + rand() * 3.4;
    const ry = 1.6 + rand() * 2.2;
    const rot = rand() * Math.PI;
    const tone = rand();

    let r: number;
    let g: number;
    let b: number;
    let bv: number;
    if (tone < 0.28) {
      // Deep inner shadow leaf
      r = 28;
      g = 52;
      b = 24;
      bv = 55;
    } else if (tone < 0.72) {
      // Mature mid boxwood green
      r = 52 + brightShift;
      g = 89 + brightShift;
      b = 40 + Math.round(brightShift * 0.5);
      bv = 135;
    } else {
      // Sunlit outer leaf tips
      r = 84 + brightShift;
      g = 124 + brightShift;
      b = 58 + Math.round(brightShift * 0.6);
      bv = 210;
    }

    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    ctx.fillStyle = `rgb(${r},${g},${b})`;
    ctx.beginPath();
    ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    bctx.save();
    bctx.translate(x, y);
    bctx.rotate(rot);
    bctx.fillStyle = `rgb(${bv},${bv},${bv})`;
    bctx.beginPath();
    bctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
    bctx.fill();
    bctx.restore();
  }

  const map = new THREE.CanvasTexture(canvas);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(2, 2);
  map.anisotropy = 4;
  map.colorSpace = THREE.SRGBColorSpace;

  const bumpMap = new THREE.CanvasTexture(bump);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(2, 2);

  return { map, bumpMap };
}

export function createMaterialLibrary(): MaterialLibrary {
  const deckWood = createSapeleTextures(101, 4, 1, 1);
  const borderWood = createSapeleTextures(207, -4, 1, 1);
  const railingWood = createSapeleTextures(309, 2, 1.5, 1.5);
  const satinMaps = createSatinPaintMaps();
  const lawnTex = createLawnTexture();
  const sidingTex = createClapboardTexture();
  const boxLightTex = createBoxwoodTextures(7701, 10);
  const boxDarkTex = createBoxwoodTextures(7709, -4);

  const sapeleDeck = new THREE.MeshStandardMaterial({
    map: deckWood.map,
    roughnessMap: deckWood.roughnessMap,
    bumpMap: deckWood.bumpMap,
    bumpScale: 0.14,
    roughness: 0.44,
    metalness: 0.03,
  });

  const sapeleBorder = new THREE.MeshStandardMaterial({
    map: borderWood.map,
    roughnessMap: borderWood.roughnessMap,
    bumpMap: borderWood.bumpMap,
    bumpScale: 0.14,
    roughness: 0.4,
    metalness: 0.04,
  });

  const sapeleRim = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#6a351e'),
    map: borderWood.map,
    roughnessMap: borderWood.roughnessMap,
    roughness: 0.58,
    metalness: 0.02,
  });

  // Painted vertical 1x6 porch skirting & trim matching the posts/rails (defaults to Monterey White HC-27)
  const sapeleSkirt = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#e9e5d0'),
    roughnessMap: satinMaps.roughnessMap,
    bumpMap: satinMaps.bumpMap,
    bumpScale: 0.035,
    roughness: 0.38,
    metalness: 0.02,
  });

  const railingFinishes: Record<FinishOption, THREE.MeshStandardMaterial> = {
    'crisp-white': new THREE.MeshStandardMaterial({
      color: new THREE.Color('#f6f5f1'),
      roughnessMap: satinMaps.roughnessMap,
      bumpMap: satinMaps.bumpMap,
      bumpScale: 0.03,
      roughness: 0.34,
      metalness: 0.02,
    }),
    'warm-cream': new THREE.MeshStandardMaterial({
      // Exact Benjamin Moore Monterey White (HC-27): RGB(233, 229, 208) -> #E9E5D0
      color: new THREE.Color('#e9e5d0'),
      roughnessMap: satinMaps.roughnessMap,
      bumpMap: satinMaps.bumpMap,
      bumpScale: 0.035,
      roughness: 0.36,
      metalness: 0.02,
    }),
    'natural-sapele': new THREE.MeshStandardMaterial({
      color: new THREE.Color('#d8b6a4'),
      map: railingWood.map,
      roughnessMap: railingWood.roughnessMap,
      bumpMap: railingWood.bumpMap,
      bumpScale: 0.16,
      roughness: 0.44,
      metalness: 0.02,
    }),
  };

  return {
    sapeleDeck,
    sapeleBorder,
    sapeleRim,
    sapeleSkirt,
    railingFinishes,
    seamAccent: new THREE.LineBasicMaterial({
      color: 0x3b352f,
      transparent: true,
      opacity: 0.42,
    }),
    lawn: new THREE.MeshStandardMaterial({
      map: lawnTex.map,
      bumpMap: lawnTex.bumpMap,
      bumpScale: 0.45,
      roughness: 0.92,
      metalness: 0.0,
    }),
    boxwoodLight: new THREE.MeshStandardMaterial({
      map: boxLightTex.map,
      bumpMap: boxLightTex.bumpMap,
      bumpScale: 1.15,
      roughness: 0.86,
      metalness: 0.0,
    }),
    boxwoodDark: new THREE.MeshStandardMaterial({
      map: boxDarkTex.map,
      bumpMap: boxDarkTex.bumpMap,
      bumpScale: 1.15,
      roughness: 0.9,
      metalness: 0.0,
    }),
    mulch: new THREE.MeshStandardMaterial({
      color: new THREE.Color('#3b2b20'),
      roughness: 0.96,
      metalness: 0.0,
    }),
    siding: new THREE.MeshStandardMaterial({
      map: sidingTex.map,
      bumpMap: sidingTex.bumpMap,
      bumpScale: 0.45,
      roughness: 0.72,
      metalness: 0.02,
    }),
    houseTrim: new THREE.MeshStandardMaterial({
      color: new THREE.Color('#eae6d4'),
      roughness: 0.42,
      metalness: 0.02,
    }),
    houseRoof: new THREE.MeshStandardMaterial({
      color: new THREE.Color('#474c52'),
      roughness: 0.85,
      metalness: 0.06,
    }),
    foundation: new THREE.MeshStandardMaterial({
      color: new THREE.Color('#8e8a82'),
      roughness: 0.9,
      metalness: 0.0,
    }),
    bluestone: new THREE.MeshStandardMaterial({
      color: new THREE.Color('#7a8288'),
      roughness: 0.82,
      metalness: 0.04,
    }),
    concretePier: new THREE.MeshStandardMaterial({
      color: new THREE.Color('#b4afa6'),
      roughness: 0.88,
      metalness: 0.0,
    }),
    glass: new THREE.MeshPhysicalMaterial({
      color: new THREE.Color('#273b49'),
      roughness: 0.08,
      metalness: 0.12,
      reflectivity: 0.85,
      clearcoat: 1.0,
    }),
    brass: new THREE.MeshStandardMaterial({
      color: new THREE.Color('#b58d4b'),
      roughness: 0.32,
      metalness: 0.82,
    }),
    shadowSubdeck: new THREE.MeshStandardMaterial({
      color: new THREE.Color('#201914'),
      roughness: 0.95,
      metalness: 0.0,
    }),
    cornerWarning: new THREE.MeshStandardMaterial({
      color: new THREE.Color('#d9480f'),
      emissive: new THREE.Color('#b83a10'),
      emissiveIntensity: 0.28,
      roughness: 0.36,
      metalness: 0.05,
      transparent: true,
      opacity: 0.9,
    }),
  };
}
