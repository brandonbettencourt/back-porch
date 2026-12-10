import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { type BottomRailProfile, DECK_CONSTANTS, type PostCapStyle } from '../types';
import type { ProfilePoint2D } from './deckLayout';

/**
 * Option 1: 3.5" wide molded architectural top rail profile (classic Colonial breadloaf/ogee).
 * Returned Y coordinates are relative to the BOTTOM of the top rail assembly (height = 2.75").
 */
export function getMoldedTopRailProfile(): ProfilePoint2D[] {
  const h = DECK_CONSTANTS.MOLDED_RAIL_HEIGHT; // 2.75"
  // Counter-clockwise 2D cross-section in (u, y)
  return [
    { u: -1.45, y: 0.0 },
    { u: 1.45, y: 0.0 },
    { u: 1.55, y: 0.12 },
    { u: 1.55, y: 0.65 }, // lower sub-rail neck
    { u: 1.72, y: 0.80 }, // lower fillet lip
    { u: 1.72, y: 1.02 },
    { u: 1.52, y: 1.24 }, // finger-grip side cove (inward)
    { u: 1.50, y: 1.54 },
    { u: 1.75, y: 1.82 }, // upper shoulder bullnose
    { u: 1.75, y: 2.18 },
    { u: 1.58, y: 2.42 }, // upper ogee bevel
    { u: 1.15, y: 2.62 },
    { u: 0.55, y: 2.72 },
    { u: 0.0, y: h }, // crowned center top
    { u: -0.55, y: 2.72 },
    { u: -1.15, y: 2.62 },
    { u: -1.58, y: 2.42 },
    { u: -1.75, y: 2.18 },
    { u: -1.75, y: 1.82 },
    { u: -1.50, y: 1.54 },
    { u: -1.52, y: 1.24 },
    { u: -1.72, y: 1.02 },
    { u: -1.72, y: 0.80 },
    { u: -1.55, y: 0.65 },
    { u: -1.55, y: 0.12 },
  ];
}

/**
 * Option 2: Continuous Over-the-Top Cap Rail profile (`capWidth` from 3.5" to 6.0").
 * Y = 0 is the underside bearing surface sitting flush on top of the cut posts & 2x4 sub-rail.
 *
 * When `crownedWithKerfs` is true:
 * - Top surface pitches upward at 3 degrees from both outer edges to a crisp center crown ridge
 * - Underside has two 0.16" x 0.18" water-shedding drip kerfs inset 0.35" from each outer edge
 */
export function getContinuousCapRailProfile(
  capWidth: number,
  crownedWithKerfs: boolean
): ProfilePoint2D[] {
  const hw = capWidth / 2;
  const edgeT = DECK_CONSTANTS.CAP_EDGE_THICKNESS; // 1.25"
  const ease = 0.08;

  if (!crownedWithKerfs) {
    return [
      { u: -(hw - ease), y: 0.0 },
      { u: hw - ease, y: 0.0 },
      { u: hw, y: ease },
      { u: hw, y: edgeT - ease },
      { u: hw - ease, y: edgeT },
      { u: -(hw - ease), y: edgeT },
      { u: -hw, y: edgeT - ease },
      { u: -hw, y: ease },
    ];
  }

  // Exact 3-degree water-shedding center crown rise
  const crownRise = hw * Math.tan((3 * Math.PI) / 180);
  const topEdgeY = edgeT - ease;
  const topCrownY = edgeT + crownRise;

  // Underside drip kerfs (only place inside overhang if width > 3.7", or inset near edges)
  const kerfInset = Math.min(0.36, hw * 0.22);
  const kerfW = 0.16;
  const kerfD = 0.18;
  const kOuter = hw - kerfInset;
  const kInner = kOuter - kerfW;

  return [
    // Bottom face from left edge -> left drip kerf -> flat post bearing -> right drip kerf -> right edge
    { u: -(hw - ease), y: 0.0 },
    { u: -kOuter, y: 0.0 },
    { u: -kOuter, y: kerfD },
    { u: -kInner, y: kerfD },
    { u: -kInner, y: 0.0 },
    { u: kInner, y: 0.0 },
    { u: kInner, y: kerfD },
    { u: kOuter, y: kerfD },
    { u: kOuter, y: 0.0 },
    { u: hw - ease, y: 0.0 },
    // Right vertical edge with eased corners
    { u: hw, y: ease },
    { u: hw, y: topEdgeY },
    { u: hw - ease, y: edgeT },
    // 3-degree water-shedding center crown
    { u: 0.0, y: topCrownY },
    // Left top slope back to left edge
    { u: -(hw - ease), y: edgeT },
    { u: -hw, y: topEdgeY },
    { u: -hw, y: ease },
  ];
}

/**
 * Option 2: Structural Sub-Rail (`width` from 2.5" to 3.5" x `1.5"` tall) sitting flush beneath the cap rail.
 * Making width narrower than the 3.5" post creates a crisp architectural reveal at square post joints!
 */
export function getSubRailProfile(width: number = DECK_CONSTANTS.POST_SIZE): ProfilePoint2D[] {
  const hw = width / 2;
  const h = DECK_CONSTANTS.SUB_RAIL_HEIGHT; // 1.5"
  const e = 0.06;
  return [
    { u: -(hw - e), y: 0 },
    { u: hw - e, y: 0 },
    { u: hw, y: e },
    { u: hw, y: h - e },
    { u: hw - e, y: h },
    { u: -(hw - e), y: h },
    { u: -hw, y: h - e },
    { u: -hw, y: e },
  ];
}

/**
 * Bottom Rail Profile (`width` from 2.5" to 3.5", matching the sub-rail width for consistent post & baluster reveals):
 * - `flat`: flat top with eased edges
 * - `crowned-12`: 12-degree beveled water-shedding top shoulders shedding water away from balusters
 */
export function getBottomRailProfile(
  style: BottomRailProfile,
  width: number = DECK_CONSTANTS.POST_SIZE
): ProfilePoint2D[] {
  const hw = width / 2;
  const e = 0.08;

  if (style === 'flat') {
    const h = DECK_CONSTANTS.BOTTOM_RAIL_HEIGHT; // 1.75"
    return [
      { u: -(hw - e), y: 0 },
      { u: hw - e, y: 0 },
      { u: hw, y: e },
      { u: hw, y: h - e },
      { u: hw - e, y: h },
      { u: -(hw - e), y: h },
      { u: -hw, y: h - e },
      { u: -hw, y: e },
    ];
  }

  // 12-degree beveled / crowned water-shedding top
  const sideH = 1.45;
  const crownRise = hw * Math.tan((12 * Math.PI) / 180);
  const peakH = sideH + crownRise;
  const ridgeHalf = 0.14; // slightly eased crest

  return [
    { u: -(hw - e), y: 0 },
    { u: hw - e, y: 0 },
    { u: hw, y: e },
    { u: hw, y: sideH },
    { u: ridgeHalf, y: peakH },
    { u: -ridgeHalf, y: peakH },
    { u: -hw, y: sideH },
    { u: -hw, y: e },
  ];
}

/**
 * Builds a single closed, deeply sculpted wooden artichoke bract/petal centered in X,
 * rising from Y = 0 to `height`, with a fleshy outward belly, carved central spine/keel,
 * beveled leaf edges, and a pronounced outwardly flared pointed tip so raking daylight
 * cleanly defines every overlapping artichoke scale.
 */
function createArtichokePetalGeometry(
  width: number,
  height: number,
  thickness: number,
  bellyBulge: number,
  tipFlare: number
): THREE.BufferGeometry {
  const segU = 4; // 5 columns across width (crisp central carved keel at u = 0)
  const segV = 6; // 7 rows along height for smooth belly + outward tip curl
  const cols = segU + 1;
  const rows = segV + 1;

  const frontVerts: number[] = [];
  const backVerts: number[] = [];
  const uvs: number[] = [];

  for (let iv = 0; iv <= segV; iv++) {
    const v = iv / segV;
    // Broad overlapping artichoke bract silhouette tapering to a crisp sculpted point
    const widthProfile =
      v < 0.38
        ? 0.62 + 0.38 * Math.sin(((v / 0.38) * Math.PI) / 2)
        : Math.pow(Math.max(0, Math.cos(((v - 0.38) / 0.62) * (Math.PI / 2))), 0.78);
    const halfW = (width / 2) * widthProfile;

    // Outward fleshy belly through mid-leaf + distinct outward flare right at the pointed apex
    const belly = bellyBulge * Math.sin(v * Math.PI);
    const curl = tipFlare * Math.pow(Math.max(0, (v - 0.55) / 0.45), 1.85);
    const zBase = -0.06 * (1 - v) + belly + curl;
    const y = v * height;

    for (let iu = 0; iu <= segU; iu++) {
      const u = (iu / segU) * 2 - 1; // -1 to +1
      const x = u * halfW;

      // Chunky carved bevel + pronounced central keel ridge
      const edgeTaper = Math.max(0, 1 - u * u);
      const ridge = Math.pow(Math.max(0, 1 - Math.abs(u)), 1.15);
      const vBody = 0.28 + 0.72 * Math.sin(v * Math.PI);
      const localThick = thickness * vBody * (0.42 * edgeTaper + 0.58 * ridge);

      // Gentle concave wrap around the circular artichoke core
      const wrapBack = -0.18 * width * (u * u) * (0.35 + 0.65 * widthProfile);

      frontVerts.push(x, y, zBase + wrapBack + localThick * 0.72);
      backVerts.push(x, y, zBase + wrapBack - localThick * 0.55);
      uvs.push((u + 1) * 0.5, v);
    }
  }

  const positions = new Float32Array(frontVerts.length + backVerts.length);
  positions.set(frontVerts, 0);
  positions.set(backVerts, frontVerts.length);

  const uvArray = new Float32Array(uvs.length * 2);
  uvArray.set(uvs, 0);
  uvArray.set(uvs, uvs.length);

  const backOffset = cols * rows;
  const indices: number[] = [];

  for (let iv = 0; iv < segV; iv++) {
    for (let iu = 0; iu < segU; iu++) {
      const a = iv * cols + iu;
      const b = a + 1;
      const c = a + cols + 1;
      const d = a + cols;

      // Front face (+Z outward)
      indices.push(a, b, c, a, c, d);

      // Back face (-Z outward)
      const ba = backOffset + a;
      const bb = backOffset + b;
      const bc = backOffset + c;
      const bd = backOffset + d;
      indices.push(ba, bc, bb, ba, bd, bc);
    }
  }

  // Bottom cap at v = 0 closing front to back
  for (let iu = 0; iu < segU; iu++) {
    const f0 = iu;
    const f1 = iu + 1;
    const b0 = backOffset + iu;
    const b1 = backOffset + iu + 1;
    indices.push(f0, b0, b1, f0, b1, f1);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvArray, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function mergeCapParts(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const nonIndexed = parts.map((g) => {
    const ni = g.index ? g.toNonIndexed() : g;
    if (!ni.getAttribute('uv')) {
      const c = ni.getAttribute('position').count;
      ni.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(c * 2), 2));
    }
    return ni;
  });

  const merged = mergeGeometries(nonIndexed, false);
  for (const g of nonIndexed) g.dispose();
  if (!merged) {
    throw new Error('Failed to merge post cap geometry');
  }
  return merged;
}

/**
 * Appends a turned colonial ball finial (2.12" dia, 2.03" tall above `baseY`) to `parts`.
 */
function addBallFinialParts(parts: THREE.BufferGeometry[], baseY: number): void {
  const dy = baseY - 1.75;
  const ballProfile = [
    new THREE.Vector2(0.01, 1.75 + dy),
    new THREE.Vector2(0.72, 1.75 + dy),
    new THREE.Vector2(0.76, 1.88 + dy),
    new THREE.Vector2(0.52, 2.02 + dy), // neck cove
    new THREE.Vector2(0.58, 2.18 + dy),
    new THREE.Vector2(0.88, 2.42 + dy),
    new THREE.Vector2(1.06, 2.74 + dy), // ball equator (2.12" dia)
    new THREE.Vector2(1.06, 2.98 + dy),
    new THREE.Vector2(0.92, 3.30 + dy),
    new THREE.Vector2(0.62, 3.58 + dy),
    new THREE.Vector2(0.24, 3.74 + dy),
    new THREE.Vector2(0.01, 3.78 + dy),
  ];
  parts.push(new THREE.LatheGeometry(ballProfile, 28));
}

/**
 * Appends a bold carved architectural artichoke finial (~3.35" dia, ~4.36" tall above `baseY`)
 * with turned pedestal collar, recessed core, and 6 staggered rings of overlapping bracts.
 */
function addArtichokeFinialParts(parts: THREE.BufferGeometry[], baseY: number): void {
  const dy = baseY - 1.66;
  const coreProfile = [
    new THREE.Vector2(0.01, 1.66 + dy),
    new THREE.Vector2(1.02, 1.66 + dy),
    new THREE.Vector2(1.06, 1.82 + dy), // turned base plinth
    new THREE.Vector2(0.86, 1.96 + dy),
    new THREE.Vector2(0.72, 2.10 + dy), // graceful concave neck cove
    new THREE.Vector2(0.84, 2.24 + dy),
    new THREE.Vector2(1.08, 2.34 + dy), // bold astragal bead collar
    new THREE.Vector2(1.10, 2.44 + dy),
    new THREE.Vector2(0.86, 2.54 + dy), // deep calyx shadow groove
    // Recessed inner ovoid core so every overlapping bract stands proudly in relief
    new THREE.Vector2(1.04, 2.90 + dy),
    new THREE.Vector2(1.14, 3.40 + dy),
    new THREE.Vector2(1.08, 3.95 + dy),
    new THREE.Vector2(0.88, 4.52 + dy),
    new THREE.Vector2(0.58, 5.06 + dy),
    new THREE.Vector2(0.28, 5.56 + dy),
    new THREE.Vector2(0.10, 5.88 + dy),
    new THREE.Vector2(0.01, 6.02 + dy), // pointed carved central bud apex
  ];
  parts.push(new THREE.LatheGeometry(coreProfile, 32));

  const tiers: Array<{
    count: number;
    phase: number;
    baseY: number;
    baseR: number;
    width: number;
    height: number;
    thickness: number;
    tiltX: number;
    bellyBulge: number;
    tipFlare: number;
  }> = [
    {
      count: 8,
      phase: 0,
      baseY: 2.44 + dy,
      baseR: 0.88,
      width: 1.06,
      height: 1.16,
      thickness: 0.30,
      tiltX: 0.24,
      bellyBulge: 0.20,
      tipFlare: 0.18,
    },
    {
      count: 8,
      phase: Math.PI / 8,
      baseY: 2.86 + dy,
      baseR: 1.08,
      width: 1.20,
      height: 1.32,
      thickness: 0.34,
      tiltX: 0.14,
      bellyBulge: 0.26,
      tipFlare: 0.22,
    },
    {
      count: 8,
      phase: 0,
      baseY: 3.42 + dy,
      baseR: 1.14,
      width: 1.12,
      height: 1.28,
      thickness: 0.32,
      tiltX: -0.08,
      bellyBulge: 0.24,
      tipFlare: 0.22,
    },
    {
      count: 8,
      phase: Math.PI / 8,
      baseY: 3.98 + dy,
      baseR: 1.04,
      width: 0.96,
      height: 1.16,
      thickness: 0.28,
      tiltX: -0.24,
      bellyBulge: 0.20,
      tipFlare: 0.19,
    },
    {
      count: 6,
      phase: 0,
      baseY: 4.54 + dy,
      baseR: 0.82,
      width: 0.78,
      height: 1.00,
      thickness: 0.24,
      tiltX: -0.34,
      bellyBulge: 0.16,
      tipFlare: 0.14,
    },
    {
      count: 5,
      phase: Math.PI / 5,
      baseY: 5.04 + dy,
      baseR: 0.52,
      width: 0.54,
      height: 0.82,
      thickness: 0.18,
      tiltX: -0.38,
      bellyBulge: 0.10,
      tipFlare: 0.08,
    },
  ];

  for (const tier of tiers) {
    const basePetal = createArtichokePetalGeometry(
      tier.width,
      tier.height,
      tier.thickness,
      tier.bellyBulge,
      tier.tipFlare
    );
    for (let i = 0; i < tier.count; i++) {
      const theta = tier.phase + (i / tier.count) * Math.PI * 2;
      const petal = basePetal.clone();
      petal.rotateX(tier.tiltX);
      petal.translate(0, tier.baseY, tier.baseR);
      petal.rotateY(theta);
      parts.push(petal);
    }
    basePetal.dispose();
  }
}

/**
 * Builds an architectural Post Cap centered on (0, 0, 0) where Y = 0 is the top of the
 * post shaft (`postWidth` = 3.5" bare 4x4 or 5.5" boxed sleeve newel):
 * - `standard`: Classic low-profile overhanging pyramid post cap (no tall finial)
 * - `ball-finial`: Multi-tiered architectural pyramid cap topped with a turned colonial ball finial
 * - `artichoke-finial`: Classic carved architectural artichoke finial (larger/fuller than the ball)
 */
export function createPostCapGeometry(
  capStyle: PostCapStyle = 'standard',
  postWidth: number = DECK_CONSTANTS.POST_SIZE
): THREE.BufferGeometry {
  const postW = postWidth;
  const parts: THREE.BufferGeometry[] = [];

  if (capStyle === 'standard') {
    // 1. Clean skirt collar hugging the post top
    const skirt = new THREE.BoxGeometry(postW + 0.5, 0.45, postW + 0.5);
    skirt.translate(0, -0.12, 0);
    parts.push(skirt);

    // 2. Classic overhanging flat-fascia cap ledge
    const ledge = new THREE.BoxGeometry(postW + 1.05, 0.48, postW + 1.05);
    ledge.translate(0, 0.34, 0);
    parts.push(ledge);

    // 3. Low-profile water-shedding 4-sided pyramid bevel top
    const pyrH = postW > 4.5 ? 0.85 : 0.62;
    const pyrBaseR = ((postW + 1.02) / 2) * Math.SQRT2;
    const pyrTopR = (0.38 / 2) * Math.SQRT2;
    const pyramid = new THREE.CylinderGeometry(pyrTopR, pyrBaseR, pyrH, 4, 1);
    pyramid.rotateY(Math.PI / 4);
    pyramid.translate(0, 0.58 + pyrH / 2, 0);
    parts.push(pyramid);
  } else if (capStyle === 'ball-finial') {
    const skirt = new THREE.BoxGeometry(postW + 0.55, 0.55, postW + 0.55);
    skirt.translate(0, -0.15, 0);
    parts.push(skirt);

    const plinth = new THREE.BoxGeometry(postW + 1.1, 0.45, postW + 1.1);
    plinth.translate(0, 0.35, 0);
    parts.push(plinth);

    const step = new THREE.BoxGeometry(postW + 0.65, 0.25, postW + 0.65);
    step.translate(0, 0.70, 0);
    parts.push(step);

    const pyrH = postW > 4.5 ? 1.15 : 0.95;
    const pyrBaseRadius = ((postW + 0.55) / 2) * Math.SQRT2;
    const pyrTopRadius = (1.55 / 2) * Math.SQRT2;
    const pyramid = new THREE.CylinderGeometry(pyrTopRadius, pyrBaseRadius, pyrH, 4, 1);
    pyramid.rotateY(Math.PI / 4);
    pyramid.translate(0, 0.825 + pyrH / 2, 0);
    parts.push(pyramid);

    addBallFinialParts(parts, 0.825 + pyrH - 0.02);
  } else {
    // `artichoke-finial`: Bold carved architectural artichoke finial
    const skirt = new THREE.BoxGeometry(postW + 0.55, 0.55, postW + 0.55);
    skirt.translate(0, -0.15, 0);
    parts.push(skirt);

    const plinth = new THREE.BoxGeometry(postW + 1.20, 0.46, postW + 1.20);
    plinth.translate(0, 0.35, 0);
    parts.push(plinth);

    const step = new THREE.BoxGeometry(postW + 0.78, 0.24, postW + 0.78);
    step.translate(0, 0.70, 0);
    parts.push(step);

    const pyrH = postW > 4.5 ? 1.10 : 0.88;
    const pyrBaseRadius = ((postW + 0.68) / 2) * Math.SQRT2;
    const pyrTopRadius = (2.06 / 2) * Math.SQRT2;
    const pyramid = new THREE.CylinderGeometry(pyrTopRadius, pyrBaseRadius, pyrH, 4, 1);
    pyramid.rotateY(Math.PI / 4);
    pyramid.translate(0, 0.82 + pyrH / 2, 0);
    parts.push(pyramid);

    addArtichokeFinialParts(parts, 0.82 + pyrH - 0.04);
  }

  return mergeCapParts(parts);
}

/**
 * Builds a scribed square plinth block + turned Ball or carved Artichoke finial designed to sit
 * cleanly on top of the flat horizontal bottom stair return cap in Continuous Throughout mode.
 * Y = 0 aligns with the outer top edge of the cap rail (`yBotCap + CAP_EDGE_THICKNESS`); the base
 * extends 0.08" below Y = 0 so there is zero gap even when the 3-degree water-shedding crown is on.
 */
export function createRailMountedFinialGeometry(
  finialStyle: 'ball-finial' | 'artichoke-finial',
  capWidth: number,
  crowned: boolean
): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const crownRise = crowned ? (capWidth / 2) * Math.tan((3 * Math.PI) / 180) : 0;

  // Square plinth pad sized cleanly inside the cap rail width (max 3.5" matching post below)
  const plinthW = Math.max(2.9, Math.min(3.5, capWidth - 0.35));
  const plinthTopY = crownRise + 0.34;
  const plinthH = plinthTopY + 0.08;
  const plinth = new THREE.BoxGeometry(plinthW, plinthH, plinthW);
  plinth.translate(0, -0.08 + plinthH / 2, 0);
  parts.push(plinth);

  // Subtle beveled upper transition fillet cradling the finial's turned pedestal
  const topPadW = finialStyle === 'artichoke-finial' ? 2.25 : 1.70;
  const bevelH = 0.28;
  const bevel = new THREE.CylinderGeometry(
    (topPadW / 2) * Math.SQRT2,
    ((plinthW - 0.14) / 2) * Math.SQRT2,
    bevelH,
    4,
    1
  );
  bevel.rotateY(Math.PI / 4);
  bevel.translate(0, plinthTopY + bevelH / 2, 0);
  parts.push(bevel);

  const finialBaseY = plinthTopY + bevelH - 0.02;
  if (finialStyle === 'ball-finial') {
    addBallFinialParts(parts, finialBaseY);
  } else {
    addArtichokeFinialParts(parts, finialBaseY);
  }

  return mergeCapParts(parts);
}

/**
 * Simple deck board / rim joist / picture-frame border profile (rectangular with slight edge easing).
 */
export function getFlatBoardProfile(width: number, thickness: number, ease = 0.06): ProfilePoint2D[] {
  const hw = width / 2;
  return [
    { u: -(hw - ease), y: 0 },
    { u: hw - ease, y: 0 },
    { u: hw, y: ease },
    { u: hw, y: thickness - ease },
    { u: hw - ease, y: thickness },
    { u: -(hw - ease), y: thickness },
    { u: -hw, y: thickness - ease },
    { u: -hw, y: ease },
  ];
}
