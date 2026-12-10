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
 * Builds an architectural Post Cap centered on (0, 0, 0) where Y = 0 is the top of the
 * bare 3.5" x 3.5" post shaft:
 * - `standard`: Classic low-profile overhanging 4x4 pyramid post cap (no tall ball finial)
 * - `ball-finial`: Multi-tiered architectural pyramid cap topped with a turned colonial ball finial
 */
export function createPostCapGeometry(capStyle: PostCapStyle = 'standard'): THREE.BufferGeometry {
  const postW = DECK_CONSTANTS.POST_SIZE; // 3.5"
  const parts: THREE.BufferGeometry[] = [];

  if (capStyle === 'standard') {
    // 1. Clean skirt collar hugging the post top
    const skirt = new THREE.BoxGeometry(postW + 0.5, 0.45, postW + 0.5);
    skirt.translate(0, -0.12, 0);
    parts.push(skirt);

    // 2. Classic overhanging flat-fascia cap ledge (4.55" x 4.55" x 0.48")
    const ledge = new THREE.BoxGeometry(postW + 1.05, 0.48, postW + 1.05);
    ledge.translate(0, 0.34, 0);
    parts.push(ledge);

    // 3. Low-profile water-shedding 4-sided pyramid bevel top (0.62" rise)
    const pyrBaseR = ((postW + 1.02) / 2) * Math.SQRT2;
    const pyrTopR = (0.35 / 2) * Math.SQRT2;
    const pyramid = new THREE.CylinderGeometry(pyrTopR, pyrBaseR, 0.62, 4, 1);
    pyramid.rotateY(Math.PI / 4);
    pyramid.translate(0, 0.58 + 0.31, 0);
    parts.push(pyramid);
  } else {
    // 1. Lower molded skirt / cove collar wrapping 0.55" down around the post top
    const skirt = new THREE.BoxGeometry(postW + 0.55, 0.55, postW + 0.55);
    skirt.translate(0, -0.15, 0);
    parts.push(skirt);

    // 2. Main overhanging crown molding plinth (4.6" x 4.6" x 0.45")
    const plinth = new THREE.BoxGeometry(postW + 1.1, 0.45, postW + 1.1);
    plinth.translate(0, 0.35, 0);
    parts.push(plinth);

    // 3. Stepped upper fillet
    const step = new THREE.BoxGeometry(postW + 0.65, 0.25, postW + 0.65);
    step.translate(0, 0.70, 0);
    parts.push(step);

    // 4. Crisp 4-sided architectural pyramid hip (rotated 45 deg so edges align with X/Z)
    const pyrBaseRadius = ((postW + 0.55) / 2) * Math.SQRT2;
    const pyrTopRadius = (1.35 / 2) * Math.SQRT2;
    const pyramid = new THREE.CylinderGeometry(pyrTopRadius, pyrBaseRadius, 0.95, 4, 1);
    pyramid.rotateY(Math.PI / 4);
    pyramid.translate(0, 0.825 + 0.475, 0);
    parts.push(pyramid);

    // 5. Turned neck + colonial ball finial via LatheGeometry
    const ballProfile = [
      new THREE.Vector2(0.01, 1.75),
      new THREE.Vector2(0.72, 1.75),
      new THREE.Vector2(0.76, 1.88),
      new THREE.Vector2(0.52, 2.02), // neck cove
      new THREE.Vector2(0.58, 2.18),
      new THREE.Vector2(0.88, 2.42),
      new THREE.Vector2(1.06, 2.74), // ball equator
      new THREE.Vector2(1.06, 2.98),
      new THREE.Vector2(0.92, 3.30),
      new THREE.Vector2(0.62, 3.58),
      new THREE.Vector2(0.24, 3.74),
      new THREE.Vector2(0.01, 3.78),
    ];
    const finial = new THREE.LatheGeometry(ballProfile, 28);
    parts.push(finial);
  }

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
