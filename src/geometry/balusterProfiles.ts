import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {
  type BalusterProfileId,
  type BalusterSpec,
  type CodeComplianceMetrics,
  DECK_CONSTANTS,
  type OvalOrientation,
  type RailingConfig,
} from '../types';

export const BALUSTER_SPECS: Record<BalusterProfileId, BalusterSpec> = {
  'square-1-3-8-turned': {
    id: 'square-1-3-8-turned',
    label: '1-3/8" Square Turned (Current Existing)',
    shortLabel: '1-3/8" × 1-3/8"',
    blockMajor: 1.375,
    blockMinor: 1.375,
    neckMajor: 0.75,
    neckMinor: 0.75,
    bellyMajor: 1.25,
    bellyMinor: 1.25,
    isOval: false,
    latheVariant: 'colonial-vase',
  },
  'square-1-3-8-plain': {
    id: 'square-1-3-8-plain',
    label: '1-3/8" Square Plain (Straight Spindle)',
    shortLabel: '1-3/8" × 1-3/8" Plain',
    blockMajor: 1.375,
    blockMinor: 1.375,
    neckMajor: 1.375,
    neckMinor: 1.375,
    bellyMajor: 1.375,
    bellyMinor: 1.375,
    isOval: false,
    latheVariant: 'plain-square',
  },
  'square-1-5-8': {
    id: 'square-1-5-8',
    label: '1-5/8" Square Turned (Colonial/Vase)',
    shortLabel: '1-5/8" × 1-5/8"',
    blockMajor: 1.625,
    blockMinor: 1.625,
    neckMajor: 0.875,
    neckMinor: 0.875,
    bellyMajor: 1.50,
    bellyMinor: 1.50,
    isOval: false,
    latheVariant: 'colonial-vase',
  },
  'square-1-3-4': {
    id: 'square-1-3-4',
    label: '1-3/4" Square Turned (Colonial)',
    shortLabel: '1-3/4" × 1-3/4"',
    blockMajor: 1.75,
    blockMinor: 1.75,
    neckMajor: 0.9375,
    neckMinor: 0.9375,
    bellyMajor: 1.60,
    bellyMinor: 1.60,
    isOval: false,
    latheVariant: 'colonial',
  },
  'square-2-0': {
    id: 'square-2-0',
    label: '2.0" Square Turned (Colonial)',
    shortLabel: '2.0" × 2.0"',
    blockMajor: 2.0,
    blockMinor: 2.0,
    neckMajor: 1.0625,
    neckMinor: 1.0625,
    bellyMajor: 1.84,
    bellyMinor: 1.84,
    isOval: false,
    latheVariant: 'colonial',
  },
  'ms-designer-3': {
    id: 'ms-designer-3',
    label: 'MS-Designer 3" (2-1/4" actual — Vintage Woodworks)',
    shortLabel: '2-1/4" × 2-1/4" (MS-Designer)',
    blockMajor: 2.25,
    blockMinor: 2.25,
    neckMajor: 1.25,
    neckMinor: 1.25,
    bellyMajor: 2.12,
    bellyMinor: 2.12,
    isOval: false,
    topBlockHeight: 6.0,
    bottomBlockHeight: 6.0,
    latheVariant: 'ms-designer',
  },
  'square-2-1-2': {
    id: 'square-2-1-2',
    label: '2-1/2" Square Turned (Estate)',
    shortLabel: '2-1/2" × 2-1/2"',
    blockMajor: 2.5,
    blockMinor: 2.5,
    neckMajor: 1.375,
    neckMinor: 1.375,
    bellyMajor: 2.32,
    bellyMinor: 2.32,
    isOval: false,
    latheVariant: 'estate',
  },
  'oval-2x3': {
    id: 'oval-2x3',
    label: '2×3 Oval Turned (2-1/8" × 1-1/2")',
    shortLabel: '2-1/8" × 1-1/2" Oval',
    blockMajor: 2.125,
    blockMinor: 1.5,
    neckMajor: 1.1875, // 2.125 * 0.5588
    neckMinor: 0.8382, // 1.500 * 0.5588
    bellyMajor: 1.96,
    bellyMinor: 1.3835,
    isOval: true,
    latheVariant: 'oval-colonial',
  },
};

/**
 * Formats an inch dimension cleanly with decimal and nearest 1/16" fraction when helpful.
 */
export function formatInches(val: number, decimals = 2): string {
  return `${val.toFixed(decimals)}"`;
}

/**
 * Computes the active baluster's neck width measured ALONG the railing axis
 * (which governs the 4" sphere code test between adjacent balusters).
 */
export function getActiveNeckAlongRail(
  spec: BalusterSpec,
  ovalOrientation: OvalOrientation
): { alongRail: number; depth: number; blockAlongRail: number; blockDepth: number } {
  if (!spec.isOval) {
    return {
      alongRail: spec.neckMajor,
      depth: spec.neckMinor,
      blockAlongRail: spec.blockMajor,
      blockDepth: spec.blockMinor,
    };
  }
  if (ovalOrientation === 'wide-out') {
    return {
      alongRail: spec.neckMajor,
      depth: spec.neckMinor,
      blockAlongRail: spec.blockMajor,
      blockDepth: spec.blockMinor,
    };
  }
  return {
    alongRail: spec.neckMinor,
    depth: spec.neckMajor,
    blockAlongRail: spec.blockMinor,
    blockDepth: spec.blockMajor,
  };
}

export interface FacetSpacingResult {
  count: number;
  clearGap: number;
  centerToCenter: number;
  /** Offsets along the clear span (0 .. clearSpan) for each baluster center */
  positions: number[];
}

/**
 * Automatically calculates baluster count and equal-gap spacing across `clearSpan`
 * so the clear gap between adjacent narrowest turned necks (and between end necks
 * and posts) NEVER exceeds MAX_CODE_GAP (3.875", strictly under 4" IRC sphere limit).
 */
export function computeCodeCompliantSpacing(
  clearSpan: number,
  neckAlongRail: number
): FacetSpacingResult {
  const maxGap = DECK_CONSTANTS.MAX_CODE_GAP;
  if (clearSpan <= maxGap) {
    return { count: 0, clearGap: clearSpan, centerToCenter: 0, positions: [] };
  }

  // Equal clear gap formula: clearSpan = N * neck + (N + 1) * gap
  // Require gap <= maxGap => N >= (clearSpan - maxGap) / (maxGap + neck)
  const count = Math.max(1, Math.ceil((clearSpan - maxGap) / (maxGap + neckAlongRail)));
  const clearGap = (clearSpan - count * neckAlongRail) / (count + 1);
  const centerToCenter = clearGap + neckAlongRail;

  const positions: number[] = [];
  for (let i = 0; i < count; i++) {
    positions.push((i + 1) * clearGap + (i + 0.5) * neckAlongRail);
  }

  return { count, clearGap, centerToCenter, positions };
}

/**
 * Evaluates a smooth normalized turned lathe profile radius r(t) in [neckRatio, 1.0]
 * for t in [0, 1] along the turned mid-section of the baluster.
 * Guarantees the minimum radius strictly equals `neckRatio` at the narrowest necks.
 */
function sampleTurnedProfile(
  tMin: number,
  tMax: number,
  neckRatio: number,
  bellyRatio: number,
  variant: BalusterSpec['latheVariant']
): THREE.Vector2[] {
  // Define control keypoints [normalized height u in 0..1, normalized radius r in neckRatio..1.0]
  // u = 0 is bottom pommel shoulder, u = 1 is top pommel shoulder
  const nr = neckRatio;
  const br = bellyRatio;
  const mid = (a: number, b: number, w: number) => a + (b - a) * w;

  type KeyPt = [number, number];
  let keys: KeyPt[];

  if (variant === 'ms-designer') {
    // Vintage Woodworks 3" MS-Designer (2-1/4" actual, 15-3/4" turning between 6" top/bottom blocks):
    // Signature crisp stepped collar transitions, deep symmetrical coves, double beaded center rings,
    // and bold architectural urn/spool swelling
    keys = [
      [0.0, 0.96],
      [0.025, 0.98],
      [0.055, 0.72], // crisp lower pommel cove
      [0.085, 0.90], // stepped lower architectural ring
      [0.115, 0.70],
      [0.155, nr], // lower narrowest neck (1.25")
      [0.195, mid(nr, br, 0.35)],
      [0.24, mid(nr, br, 0.80)],
      [0.29, br], // bold lower urn swell
      [0.345, br * 0.97],
      [0.40, mid(nr, br, 0.62)],
      [0.445, mid(nr, br, 0.36)],
      [0.475, mid(nr, br, 0.72)], // lower center astragal collar
      [0.50, mid(nr, br, 0.44)], // crisp center groove
      [0.525, mid(nr, br, 0.72)], // upper center astragal collar
      [0.555, mid(nr, br, 0.36)],
      [0.615, mid(nr, br, 0.68)], // upper symmetrical spool swell
      [0.675, mid(nr, br, 0.86)],
      [0.735, mid(nr, br, 0.48)],
      [0.79, nr + 0.03],
      [0.835, nr], // upper narrowest neck (1.25")
      [0.875, 0.70],
      [0.91, 0.90], // stepped upper architectural ring
      [0.945, 0.72],
      [0.975, 0.98],
      [1.0, 0.96],
    ];
  } else if (variant === 'estate') {
    // Rich Estate profile: bolder double astragal rings, deep scotia coves, fuller urn belly
    keys = [
      [0.0, 0.96],
      [0.025, 0.98],
      [0.045, 0.78], // pommel chamfer
      [0.065, 0.88], // lower torus bead
      [0.088, 0.74],
      [0.115, nr + 0.04], // lower cove
      [0.145, nr], // lower narrowest neck
      [0.175, mid(nr, br, 0.25)],
      [0.205, mid(nr, br, 0.62)],
      [0.235, mid(nr, br, 0.88)],
      [0.275, br], // bold urn lower belly
      [0.32, br * 0.99],
      [0.37, mid(nr, br, 0.82)],
      [0.43, mid(nr, br, 0.52)],
      [0.49, mid(nr, br, 0.30)],
      [0.54, mid(nr, br, 0.44)], // mid collar ring
      [0.57, mid(nr, br, 0.32)],
      [0.64, mid(nr, br, 0.14)],
      [0.72, nr + 0.02],
      [0.78, nr], // upper narrowest neck
      [0.82, mid(nr, br, 0.22)],
      [0.855, 0.82], // upper astragal bead 1
      [0.88, 0.68],
      [0.91, 0.88], // upper astragal bead 2
      [0.935, 0.75],
      [0.965, 0.97], // top pommel transition
      [1.0, 0.96],
    ];
  } else if (variant === 'colonial-vase') {
    // Classic slender Colonial Vase profile with graceful ogee urn
    keys = [
      [0.0, 0.95],
      [0.03, 0.97],
      [0.055, 0.74], // pommel fillet
      [0.08, 0.84], // lower bead
      [0.105, 0.66],
      [0.145, nr], // lower narrowest neck
      [0.185, mid(nr, br, 0.26)],
      [0.23, mid(nr, br, 0.70)],
      [0.285, br], // urn belly peak
      [0.34, br * 0.96],
      [0.40, mid(nr, br, 0.72)],
      [0.47, mid(nr, br, 0.42)],
      [0.55, mid(nr, br, 0.22)],
      [0.63, mid(nr, br, 0.12)],
      [0.71, nr + 0.03],
      [0.78, nr], // upper narrowest neck
      [0.83, mid(nr, br, 0.20)],
      [0.875, 0.84], // upper astragal bead
      [0.91, 0.70],
      [0.95, 0.96], // top pommel transition
      [1.0, 0.95],
    ];
  } else {
    // Classic balanced Colonial & 2x3 Oval Colonial profile
    keys = [
      [0.0, 0.96],
      [0.028, 0.98],
      [0.05, 0.76],
      [0.075, 0.86], // lower bead
      [0.10, 0.69],
      [0.14, nr], // lower narrowest neck
      [0.18, mid(nr, br, 0.30)],
      [0.225, mid(nr, br, 0.76)],
      [0.28, br], // urn belly
      [0.335, br * 0.98],
      [0.395, mid(nr, br, 0.76)],
      [0.465, mid(nr, br, 0.46)],
      [0.52, mid(nr, br, 0.56)], // subtle center fillet bead
      [0.555, mid(nr, br, 0.36)],
      [0.64, mid(nr, br, 0.14)],
      [0.74, nr], // upper narrowest neck
      [0.80, mid(nr, br, 0.18)],
      [0.85, 0.85], // upper bead
      [0.885, 0.70],
      [0.925, 0.82], // upper collar
      [0.955, 0.97],
      [1.0, 0.96],
    ];
  }

  // Smoothly interpolate segments using cosine/Catmull-like subdivs while keeping crisp bead transitions
  const pts: THREE.Vector2[] = [];
  const totalSpan = tMax - tMin;
  const subSteps = 3;

  for (let i = 0; i < keys.length - 1; i++) {
    const [u0, r0] = keys[i];
    const [u1, r1] = keys[i + 1];
    const steps = i === keys.length - 2 ? subSteps + 1 : subSteps;
    for (let s = 0; s < steps; s++) {
      const f = s / subSteps;
      // Smoothstep blend preserves extrema (exact neckRatio & bellyRatio) without overshooting
      const sf = f * f * (3 - 2 * f);
      const u = u0 + (u1 - u0) * f;
      const r = r0 + (r1 - r0) * sf;
      pts.push(new THREE.Vector2(r, tMin + u * totalSpan));
    }
  }

  return pts;
}

/**
 * Generates a single merged BufferGeometry for a complete architectural turned baluster
 * extending from `y = 0` to `y = height`:
 * - Crisp square (or rectangular for 2x3 oval) bottom block with chamfered pommel cap
 * - Smooth high-segment THREE.LatheGeometry (40 radial segments) with beads, coves, urn/vase,
 *   non-uniformly scaled into an elliptical profile for the 2x3 oval baluster
 * - Crisp square (or rectangular) top block with chamfered pommel base
 *
 * Orientation convention in local space:
 * - Local X = axis ALONG the railing (`blockAlongRail`)
 * - Local Z = axis PERPENDICULAR to railing (`blockDepth`)
 * - Local Y = vertical from `0` to `height`
 */
export function createBalusterGeometry(
  spec: BalusterSpec,
  ovalOrientation: OvalOrientation,
  height: number
): THREE.BufferGeometry {
  const { blockAlongRail, blockDepth } = getActiveNeckAlongRail(spec, ovalOrientation);
  const embed = 0.35;

  // Straight plain square spindle (with subtle 1/16" chamfered edges for realistic highlights)
  if (spec.latheVariant === 'plain-square') {
    const hw = blockAlongRail / 2;
    const hd = blockDepth / 2;
    const e = 0.06;
    const shape = new THREE.Shape();
    shape.moveTo(-(hw - e), -hd);
    shape.lineTo(hw - e, -hd);
    shape.lineTo(hw, -(hd - e));
    shape.lineTo(hw, hd - e);
    shape.lineTo(hw - e, hd);
    shape.lineTo(-(hw - e), hd);
    shape.lineTo(-hw, hd - e);
    shape.lineTo(-hw, -(hd - e));
    shape.closePath();

    const geo = new THREE.ExtrudeGeometry(shape, {
      depth: height + embed * 2,
      bevelEnabled: false,
    });
    geo.rotateX(-Math.PI / 2);
    geo.translate(0, -embed, 0);
    geo.computeVertexNormals();
    return geo;
  }

  const rx = blockAlongRail / 2;
  const rz = blockDepth / 2;

  // Square/rectangular top and bottom blocks (use exact manufacturer flat heights when specified)
  const bottomBlockH = spec.bottomBlockHeight
    ? Math.min(spec.bottomBlockHeight, height * 0.28)
    : Math.min(4.75, Math.max(3.0, height * 0.17));
  const topBlockH = spec.topBlockHeight
    ? Math.min(spec.topBlockHeight, height * 0.28)
    : Math.min(4.0, Math.max(2.6, height * 0.14));
  const pommelH = 0.55;

  const latheBottomY = bottomBlockH + pommelH * 0.4;
  const latheTopY = height - topBlockH - pommelH * 0.4;

  const neckRatio = spec.neckMajor / spec.blockMajor;
  const bellyRatio = spec.bellyMajor / spec.blockMajor;

  // 1. Turned central spindle using high-segment THREE.LatheGeometry
  const unitProfile = sampleTurnedProfile(
    latheBottomY,
    latheTopY,
    neckRatio,
    bellyRatio,
    spec.latheVariant
  );
  // Close ends slightly inward so there are no open edges
  const fullProfile: THREE.Vector2[] = [
    new THREE.Vector2(0.01, latheBottomY),
    ...unitProfile,
    new THREE.Vector2(0.01, latheTopY),
  ];

  const radialSegments = 40;
  const latheGeo = new THREE.LatheGeometry(fullProfile, radialSegments);
  // Non-uniformly scale unit lathe radius into exact (rx, rz) — circular for square balusters,
  // true elliptical 2-1/8" x 1-1/2" lathe cross-section for 2x3 oval balusters!
  latheGeo.scale(rx, 1, rz);
  latheGeo.computeVertexNormals();

  // 2. Bottom square/rectangular block (slightly oversized into bottom rail by 0.35" for zero gap)
  const botBox = new THREE.BoxGeometry(blockAlongRail, bottomBlockH + embed, blockDepth);
  botBox.translate(0, (bottomBlockH - embed) / 2, 0);

  // Bottom pommel transition (4-sided frustum tapering from block to inscribed circle/ellipse)
  const botPommel = new THREE.CylinderGeometry(0.95, Math.SQRT2, pommelH, 4, 1);
  botPommel.rotateY(Math.PI / 4);
  botPommel.scale(rx, 1, rz);
  botPommel.translate(0, bottomBlockH + pommelH / 2, 0);
  botPommel.computeVertexNormals();

  // 3. Top square/rectangular block (embedded slightly into top sub-rail)
  const topBox = new THREE.BoxGeometry(blockAlongRail, topBlockH + embed, blockDepth);
  topBox.translate(0, height - topBlockH / 2 + embed / 2, 0);

  // Top pommel transition
  const topPommel = new THREE.CylinderGeometry(Math.SQRT2, 0.95, pommelH, 4, 1);
  topPommel.rotateY(Math.PI / 4);
  topPommel.scale(rx, 1, rz);
  topPommel.translate(0, height - topBlockH - pommelH / 2, 0);
  topPommel.computeVertexNormals();

  // Convert all parts to non-indexed so mergeGeometries preserves crisp flat shading on square
  // blocks and smooth shading on the turned lathe body!
  const parts = [latheGeo, botBox, botPommel, topBox, topPommel].map((g) => {
    const nonIndexed = g.index ? g.toNonIndexed() : g;
    if (!nonIndexed.getAttribute('uv')) {
      const count = nonIndexed.getAttribute('position').count;
      nonIndexed.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(count * 2), 2));
    }
    return nonIndexed;
  });

  const merged = mergeGeometries(parts, false);
  for (const p of parts) p.dispose();
  if (!merged) {
    throw new Error('Failed to merge baluster geometry');
  }
  return merged;
}

/**
 * Computes full live HUD code-compliance readout metrics from active config and layout spans.
 */
export function computeComplianceMetrics(
  config: RailingConfig,
  mainFacetClearSpan: number,
  allFacetClearSpans: number[]
): CodeComplianceMetrics {
  const spec = BALUSTER_SPECS[config.balusterProfile];
  const { alongRail, depth, blockDepth } = getActiveNeckAlongRail(spec, config.ovalOrientation);

  const mainSpacing = computeCodeCompliantSpacing(mainFacetClearSpan, alongRail);

  let totalBalusters = 0;
  let overallMaxGap = 0;
  for (const span of allFacetClearSpans) {
    const res = computeCodeCompliantSpacing(span, alongRail);
    totalBalusters += res.count;
    if (res.count > 0 && res.clearGap > overallMaxGap) {
      overallMaxGap = res.clearGap;
    }
  }

  const capOverhangPerSide =
    config.railingStyle === 'continuous-cap'
      ? Math.max(0, (config.capWidth - DECK_CONSTANTS.POST_SIZE) / 2)
      : 0;
  const capOverhangSubRail =
    config.railingStyle === 'continuous-cap'
      ? Math.max(0, (config.capWidth - config.subRailWidth) / 2)
      : 0;

  const activeDeckPostW =
    config.railingStyle === 'proud-posts' ? config.proudPostSize : DECK_CONSTANTS.POST_SIZE;
  const postRevealPerSide = Math.max(0, (activeDeckPostW - config.subRailWidth) / 2);
  const balusterShoulder = (config.subRailWidth - blockDepth) / 2;

  const blockSizeLabel = spec.isOval
    ? config.ovalOrientation === 'wide-out'
      ? `2-1/8" × 1-1/2" (Wide Out)`
      : `1-1/2" × 2-1/8" (Narrow Out)`
    : spec.shortLabel;

  const neckDiameterLabel = spec.isOval
    ? `${alongRail.toFixed(3)}" face × ${depth.toFixed(3)}" depth`
    : `${alongRail.toFixed(3)}" dia.`;

  const postDiagMin = DECK_CONSTANTS.POST_SIZE * Math.SQRT2; // 4.95" diagonal of 3.5" square post
  const cornerExposedOverhang =
    config.railingStyle === 'continuous-cap' && config.capWidth < postDiagMin - 1e-3
      ? (postDiagMin - config.capWidth) / 2
      : 0;
  const cornerNote =
    cornerExposedOverhang > 0
      ? ` · ⚠ 45° corner +${cornerExposedOverhang.toFixed(2)}" exposed`
      : '';
  const capOverhangLabel =
    config.railingStyle === 'continuous-cap'
      ? `${capOverhangPerSide.toFixed(2)}" post · ${capOverhangSubRail.toFixed(2)}" sub-rail${cornerNote}`
      : config.proudPostSize === 5.5
        ? `0.00" (3.5" rail into 5.5" sleeve)`
        : `0.00" (Flush 3.5" between posts)`;

  const shoulderText =
    balusterShoulder >= 0
      ? `${balusterShoulder.toFixed(2)}" baluster shelf`
      : `⚠ ${Math.abs(balusterShoulder).toFixed(2)}" wider than rail`;

  const subRailRevealLabel = `${postRevealPerSide.toFixed(2)}" post step · ${shoulderText}`;

  return {
    blockSizeLabel,
    neckDiameterLabel,
    neckAlongRail: alongRail,
    centerToCenter: mainSpacing.centerToCenter,
    maxClearGap: mainSpacing.clearGap,
    overallMaxClearGap: overallMaxGap,
    capOverhangPerSide,
    capOverhangLabel,
    cornerExposedOverhang,
    subRailRevealLabel,
    totalBalusters,
    compliant: overallMaxGap <= DECK_CONSTANTS.MAX_CODE_GAP + 1e-4,
  };
}
