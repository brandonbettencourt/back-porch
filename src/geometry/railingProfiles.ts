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

interface ArtichokeFinialSpec {
  /** Exact widest diameter (inches) */
  maxDiameter: number;
  /** Exact total finial height from base bottom to apex tip (inches) */
  totalHeight: number;
  /** Exact round turned base diameter (inches) */
  baseDiameter: number;
}

/** Exact Rockler / Bendix Artichoke Finial dimensions */
const ARTICHOKE_SPECS: Record<'artichoke-1738' | 'artichoke-1739', ArtichokeFinialSpec> = {
  'artichoke-1738': {
    // Bendix #1738 (Small): 3-1/8" dia x 5-1/8" tall, 2-1/2" round base
    maxDiameter: 3.125,
    totalHeight: 5.125,
    baseDiameter: 2.5,
  },
  'artichoke-1739': {
    // Bendix #1739 (Large): 4-1/4" dia x 6-1/4" tall, 3-1/2" round base
    maxDiameter: 4.25,
    totalHeight: 6.25,
    baseDiameter: 3.5,
  },
};

/**
 * Appends a dimension-accurate Bendix / Rockler carved artichoke finial (#1738 or #1739)
 * seated flush at `baseY` and rising to `baseY + spec.totalHeight`:
 * - Turned round molded base matching exact baseDiameter (2-1/2" for 1738, 3-1/2" for 1739)
 * - Concave pedestal neck + astragal bead collar
 * - Recessed ovoid core + 6 staggered rings of carved acanthus & artichoke bracts reaching exact maxDiameter
 */
function addArtichokeFinialParts(
  parts: THREE.BufferGeometry[],
  baseY: number,
  variant: 'artichoke-1738' | 'artichoke-1739'
): void {
  const spec = ARTICHOKE_SPECS[variant];
  const maxR = spec.maxDiameter / 2;
  const baseR = spec.baseDiameter / 2;
  const H = spec.totalHeight;
  const y = (frac: number) => baseY + frac * H;

  // 1. Turned circular base, neck cove, astragal bead collar, and recessed ovoid inner core
  const coreProfile = [
    new THREE.Vector2(0.01, y(0.0)),
    new THREE.Vector2(baseR, y(0.0)), // exact round base bottom
    new THREE.Vector2(baseR, y(0.045)), // lower base band
    new THREE.Vector2(baseR * 0.96, y(0.068)),
    new THREE.Vector2(baseR * 0.84, y(0.095)), // ogee step
    new THREE.Vector2(baseR * 0.65, y(0.135)), // graceful concave neck cove
    new THREE.Vector2(baseR * 0.68, y(0.165)),
    new THREE.Vector2(baseR * 0.86, y(0.192)), // astragal bead collar
    new THREE.Vector2(baseR * 0.87, y(0.215)),
    new THREE.Vector2(baseR * 0.72, y(0.238)), // deep calyx shadow groove
    // Recessed inner ovoid core so every overlapping bract stands boldly in relief
    new THREE.Vector2(maxR * 0.64, y(0.32)),
    new THREE.Vector2(maxR * 0.72, y(0.45)),
    new THREE.Vector2(maxR * 0.68, y(0.58)),
    new THREE.Vector2(maxR * 0.54, y(0.71)),
    new THREE.Vector2(maxR * 0.36, y(0.83)),
    new THREE.Vector2(maxR * 0.17, y(0.93)),
    new THREE.Vector2(maxR * 0.06, y(0.98)),
    new THREE.Vector2(0.01, y(1.0)), // exact top height H
  ];
  parts.push(new THREE.LatheGeometry(coreProfile, 32));

  // 2. Six staggered tiers of chunky carved acanthus calyx & artichoke bracts scaled cleanly to (maxR, H)
  const tiers: Array<{
    count: number;
    phase: number;
    baseYFrac: number;
    baseRFrac: number;
    widthFrac: number;
    heightFrac: number;
    thickFrac: number;
    tiltX: number;
    bellyFrac: number;
    flareFrac: number;
  }> = [
    {
      // Tier 1: Lower acanthus calyx leaves cupping up from the astragal collar
      count: 8,
      phase: 0,
      baseYFrac: 0.215,
      baseRFrac: 0.56,
      widthFrac: 0.65,
      heightFrac: 0.26,
      thickFrac: 0.18,
      tiltX: 0.24,
      bellyFrac: 0.12,
      flareFrac: 0.11,
    },
    {
      // Tier 2: Full lower-mid belly bracts establishing exact maxDiameter
      count: 8,
      phase: Math.PI / 8,
      baseYFrac: 0.305,
      baseRFrac: 0.68,
      widthFrac: 0.73,
      heightFrac: 0.295,
      thickFrac: 0.20,
      tiltX: 0.14,
      bellyFrac: 0.15,
      flareFrac: 0.13,
    },
    {
      // Tier 3: Mid-upper belly bracts overlapping Tier 2
      count: 8,
      phase: 0,
      baseYFrac: 0.43,
      baseRFrac: 0.71,
      widthFrac: 0.69,
      heightFrac: 0.285,
      thickFrac: 0.19,
      tiltX: -0.07,
      bellyFrac: 0.14,
      flareFrac: 0.13,
    },
    {
      // Tier 4: Upper shoulder bracts curving smoothly inward
      count: 8,
      phase: Math.PI / 8,
      baseYFrac: 0.56,
      baseRFrac: 0.64,
      widthFrac: 0.59,
      heightFrac: 0.255,
      thickFrac: 0.17,
      tiltX: -0.23,
      bellyFrac: 0.12,
      flareFrac: 0.11,
    },
    {
      // Tier 5: Crown bracts framing the upper bud
      count: 6,
      phase: 0,
      baseYFrac: 0.685,
      baseRFrac: 0.50,
      widthFrac: 0.48,
      heightFrac: 0.22,
      thickFrac: 0.14,
      tiltX: -0.33,
      bellyFrac: 0.095,
      flareFrac: 0.085,
    },
    {
      // Tier 6: Tight apex bud leaves cupping the pointed central crown
      count: 5,
      phase: Math.PI / 5,
      baseYFrac: 0.795,
      baseRFrac: 0.32,
      widthFrac: 0.33,
      heightFrac: 0.18,
      thickFrac: 0.11,
      tiltX: -0.37,
      bellyFrac: 0.06,
      flareFrac: 0.045,
    },
  ];

  for (const tier of tiers) {
    const basePetal = createArtichokePetalGeometry(
      maxR * tier.widthFrac,
      H * tier.heightFrac,
      maxR * tier.thickFrac,
      maxR * tier.bellyFrac,
      maxR * tier.flareFrac
    );
    for (let i = 0; i < tier.count; i++) {
      const theta = tier.phase + (i / tier.count) * Math.PI * 2;
      const petal = basePetal.clone();
      petal.rotateX(tier.tiltX);
      petal.translate(0, y(tier.baseYFrac), maxR * tier.baseRFrac);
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
 * - `artichoke-1738`: Bendix/Rockler #1738 Small Artichoke (3-1/8" dia x 5-1/8" H, 2-1/2" base)
 * - `artichoke-1739`: Bendix/Rockler #1739 Large Artichoke (4-1/4" dia x 6-1/4" H, 3-1/2" base)
 */
export function createPostCapGeometry(
  capStyle: PostCapStyle = 'standard',
  postWidth: number = DECK_CONSTANTS.POST_SIZE
): THREE.BufferGeometry {
  const postW = postWidth;
  const parts: THREE.BufferGeometry[] = [];

  if (capStyle === 'standard') {
    const skirt = new THREE.BoxGeometry(postW + 0.5, 0.45, postW + 0.5);
    skirt.translate(0, -0.12, 0);
    parts.push(skirt);

    const ledge = new THREE.BoxGeometry(postW + 1.05, 0.48, postW + 1.05);
    ledge.translate(0, 0.34, 0);
    parts.push(ledge);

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
    // Bendix/Rockler #1738 (2.5" base) or #1739 (3.5" base) Artichoke Finial on flat-topped pedestal cap
    const spec = ARTICHOKE_SPECS[capStyle];
    const minTopPad = spec.baseDiameter + 0.25; // clean margin outside round base
    const plinthW = Math.max(postW + 1.2, minTopPad + 0.85);
    const stepW = Math.max(postW + 0.78, minTopPad + 0.42);

    const skirt = new THREE.BoxGeometry(postW + 0.55, 0.55, postW + 0.55);
    skirt.translate(0, -0.15, 0);
    parts.push(skirt);

    const plinth = new THREE.BoxGeometry(plinthW, 0.46, plinthW);
    plinth.translate(0, 0.35, 0);
    parts.push(plinth);

    const step = new THREE.BoxGeometry(stepW, 0.24, stepW);
    step.translate(0, 0.70, 0);
    parts.push(step);

    // Crisp beveled hip rising to a flat square pad sized cleanly for the 2.5" or 3.5" round base
    const pyrBaseW = stepW - 0.1;
    const pyrTopW = Math.min(pyrBaseW - 0.24, Math.max(minTopPad, postW > 4.5 ? minTopPad + 0.35 : minTopPad));
    const pyrH = Math.max(0.42, (pyrBaseW - pyrTopW) * 0.42);
    const pyramid = new THREE.CylinderGeometry(
      (pyrTopW / 2) * Math.SQRT2,
      (pyrBaseW / 2) * Math.SQRT2,
      pyrH,
      4,
      1
    );
    pyramid.rotateY(Math.PI / 4);
    pyramid.translate(0, 0.82 + pyrH / 2, 0);
    parts.push(pyramid);

    addArtichokeFinialParts(parts, 0.82 + pyrH - 0.01, capStyle);
  }

  return mergeCapParts(parts);
}

/**
 * Builds a scribed square plinth block + turned Ball or Bendix/Rockler Artichoke (#1738 / #1739)
 * finial designed to sit cleanly on top of the flat horizontal bottom stair return cap in
 * Continuous Throughout mode.
 * Y = 0 aligns with the outer top edge of the cap rail (`yBotCap + CAP_EDGE_THICKNESS`).
 */
export function createRailMountedFinialGeometry(
  finialStyle: 'ball-finial' | 'artichoke-1738' | 'artichoke-1739',
  capWidth: number,
  crowned: boolean
): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const crownRise = crowned ? (capWidth / 2) * Math.tan((3 * Math.PI) / 180) : 0;

  const requiredBaseDia =
    finialStyle === 'ball-finial' ? 1.52 : ARTICHOKE_SPECS[finialStyle].baseDiameter;

  // Square plinth pad sized cleanly to cradle the finial's exact round base (with reveal inside cap rail)
  const desiredPadW = requiredBaseDia + 0.45;
  const plinthW = Math.max(requiredBaseDia + 0.16, Math.min(desiredPadW, capWidth - 0.25));
  const plinthTopY = crownRise + 0.34;
  const plinthH = plinthTopY + 0.08;
  const plinth = new THREE.BoxGeometry(plinthW, plinthH, plinthW);
  plinth.translate(0, -0.08 + plinthH / 2, 0);
  parts.push(plinth);

  // Crisp beveled upper transition fillet matching the finial's exact round base diameter
  const topPadW = Math.min(plinthW - 0.08, requiredBaseDia + 0.12);
  const bevelH = 0.24;
  const bevel = new THREE.CylinderGeometry(
    (topPadW / 2) * Math.SQRT2,
    ((plinthW - 0.06) / 2) * Math.SQRT2,
    bevelH,
    4,
    1
  );
  bevel.rotateY(Math.PI / 4);
  bevel.translate(0, plinthTopY + bevelH / 2, 0);
  parts.push(bevel);

  const finialBaseY = plinthTopY + bevelH - 0.01;
  if (finialStyle === 'ball-finial') {
    addBallFinialParts(parts, finialBaseY);
  } else {
    addArtichokeFinialParts(parts, finialBaseY, finialStyle);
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
