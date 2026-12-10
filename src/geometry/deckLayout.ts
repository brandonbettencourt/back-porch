import * as THREE from 'three';
import { DECK_CONSTANTS, type PostOrientation } from '../types';

export interface Vec2 {
  x: number;
  z: number;
}

export interface FacetInfo {
  index: number;
  name: string;
  start: Vec2;
  end: Vec2;
  /** Unit tangent along facet from start to end */
  tangent: Vec2;
  /** Unit outward normal (pointing away from deck interior) */
  normal: Vec2;
  /** Length along post centerline */
  length: number;
  /** Miter angle in radians at start (positive = outer edge extends along -T) */
  startMiterAngle: number;
  /** Miter angle in radians at end (positive = outer edge extends along +T) */
  endMiterAngle: number;
  /** Start vertex index (0..5) */
  startPostIndex: number;
  /** End vertex index (0..5) */
  endPostIndex: number;
}

export interface PostPlacement {
  id: string;
  kind: 'wall' | 'corner' | 'corner-stair' | 'stair-bottom';
  pos: Vec2;
  /** Outward bisector angle in radians (in XZ plane, atan2(z, x)) */
  bisectorAngle: number;
  /** Rotation around Y axis (radians) in Three.js */
  rotationY: number;
  /** Base Y elevation (0 for ground/pier posts) */
  baseY: number;
}

export interface HouseBayData {
  /** Z of the center French-door wall */
  frontZ: number;
  /** Half-width of center French-door wall */
  frontHalfW: number;
  /** Z where the 45-degree angled bay walls reach the outer deck side width */
  outerCornerZ: number;
  /** Outer side half-width of the 5-sided house bay (matching outer deck edge) */
  outerHalfW: number;
  /** Main rear house wall Z behind the 5-sided bay */
  mainWallZ: number;
  /** 6 ordered XZ vertices of the 5-sided octagonal house bay (left main -> left corner -> front-left -> front-right -> right corner -> right main) */
  bayVertices: Vec2[];
}

export interface DeckGeometryData {
  /** Post centerline vertices P0..P5 (P0 & P5 are freestanding a few inches off the house bay wall) */
  postVertices: Vec2[];
  /** Outer perimeter of the deck boards (meeting the 5-sided house bay walls at ends) */
  outerVertices: Vec2[];
  /** Inner perimeter of the picture-frame border (meeting the 5-sided house bay walls at ends) */
  innerBorderVertices: Vec2[];
  /** Rim joist outer perimeter */
  rimOuterVertices: Vec2[];
  /** Rim joist inner perimeter */
  rimInnerVertices: Vec2[];
  /** The 5 perimeter facets along post centerline */
  facets: FacetInfo[];
  /** Front facet Z coordinate along post centerline */
  frontPostZ: number;
  /** Outer deck front edge Z coordinate */
  frontOuterZ: number;
  /** Stair newel center X coordinates (left < 0, right > 0) */
  stairLeftX: number;
  stairRightX: number;
  /** Bottom stair newel Z coordinate */
  stairBottomPostZ: number;
  /** Total house-wall span of outer deck */
  outerHalfWidth: number;
  /** Matching 5-sided octagonal house bay geometry */
  houseBay: HouseBayData;
}

const MITER_RAD = Math.PI / 8; // 22.5 degrees

function normalize2(v: Vec2): Vec2 {
  const len = Math.hypot(v.x, v.z) || 1;
  return { x: v.x / len, z: v.z / len };
}

/**
 * Evaluates the Z coordinate of the 45-degree angled house bay wall for a given |x|
 * (where |x| >= HOUSE_BAY_FRONT_HALF_W).
 */
export function getHouseBayWallZ(absX: number): number {
  const { HOUSE_BAY_FRONT_Z, HOUSE_BAY_FRONT_HALF_W } = DECK_CONSTANTS;
  if (absX <= HOUSE_BAY_FRONT_HALF_W) return HOUSE_BAY_FRONT_Z;
  return HOUSE_BAY_FRONT_Z - (absX - HOUSE_BAY_FRONT_HALF_W);
}

/**
 * Offsets the 5-sided open polyline outward by `offset` inches along each facet's outward normal,
 * preserving exact 135-degree mitered corners. When `trimToHouseBay` is true, start and end
 * points extend cleanly to intersect the 45-degree angled house bay wall.
 */
export function offsetBayPolyline(
  basePts: Vec2[],
  offset: number,
  trimToHouseBay = false
): Vec2[] {
  const n = basePts.length; // 6 points, 5 facets
  const normals: Vec2[] = [];
  for (let i = 0; i < n - 1; i++) {
    const dx = basePts[i + 1].x - basePts[i].x;
    const dz = basePts[i + 1].z - basePts[i].z;
    // Going P0->P1 (+Z) has outward normal (-1, 0), so outward normal is (-dz, dx)
    normals.push(normalize2({ x: -dz, z: dx }));
  }

  const out: Vec2[] = [];
  const x0 = basePts[0].x + normals[0].x * offset;
  out.push({
    x: x0,
    z: trimToHouseBay ? getHouseBayWallZ(Math.abs(x0)) : basePts[0].z + normals[0].z * offset,
  });

  // Interior vertices P1..P4: intersect adjacent offset lines along bisector
  const sec225 = 1 / Math.cos(MITER_RAD);
  for (let i = 1; i < n - 1; i++) {
    const bisector = normalize2({
      x: normals[i - 1].x + normals[i].x,
      z: normals[i - 1].z + normals[i].z,
    });
    out.push({
      x: basePts[i].x + bisector.x * offset * sec225,
      z: basePts[i].z + bisector.z * offset * sec225,
    });
  }

  const x5 = basePts[n - 1].x + normals[n - 2].x * offset;
  out.push({
    x: x5,
    z: trimToHouseBay
      ? getHouseBayWallZ(Math.abs(x5))
      : basePts[n - 1].z + normals[n - 2].z * offset,
  });

  return out;
}

export function computeDeckLayout(): DeckGeometryData {
  const {
    FRONT_SPAN,
    SIDE_SPAN,
    POST_INSET,
    PICTURE_FRAME_WIDTH,
    POST_SIZE,
    STAIR_RISERS,
    STAIR_TREAD_RUN,
    HOUSE_BAY_FRONT_Z,
    HOUSE_BAY_FRONT_HALF_W,
    END_POST_Z,
  } = DECK_CONSTANTS;

  const halfFront = FRONT_SPAN / 2; // 48"
  const diagProj = SIDE_SPAN * Math.SQRT1_2; // 50.9117"
  const halfWidth = halfFront + diagProj; // 98.9117"
  const frontPostZ = SIDE_SPAN + diagProj; // 122.9117"

  // Post centerline vertices P0..P5:
  // P0 and P5 are freestanding a few inches clear of the 45° house bay wall (< 4" code gap)
  const postVertices: Vec2[] = [
    { x: -halfWidth, z: END_POST_Z },
    { x: -halfWidth, z: SIDE_SPAN },
    { x: -halfFront, z: frontPostZ },
    { x: halfFront, z: frontPostZ },
    { x: halfWidth, z: SIDE_SPAN },
    { x: halfWidth, z: END_POST_Z },
  ];

  // Outer deck perimeter, picture-frame border, and rim joists trim cleanly to the 45° house bay walls
  const outerVertices = offsetBayPolyline(postVertices, POST_INSET, true);
  const innerBorderVertices = offsetBayPolyline(
    postVertices,
    POST_INSET - PICTURE_FRAME_WIDTH,
    true
  );
  const rimOuterVertices = offsetBayPolyline(postVertices, -0.75, true);
  const rimInnerVertices = offsetBayPolyline(postVertices, -2.5, true);

  const outerHalfWidth = Math.abs(outerVertices[0].x);
  const outerCornerZ = getHouseBayWallZ(outerHalfWidth);
  const mainWallZ = outerCornerZ - 54;

  const houseBay: HouseBayData = {
    frontZ: HOUSE_BAY_FRONT_Z,
    frontHalfW: HOUSE_BAY_FRONT_HALF_W,
    outerCornerZ,
    outerHalfW: outerHalfWidth,
    mainWallZ,
    bayVertices: [
      { x: -outerHalfWidth, z: mainWallZ },
      { x: -outerHalfWidth, z: outerCornerZ },
      { x: -HOUSE_BAY_FRONT_HALF_W, z: HOUSE_BAY_FRONT_Z },
      { x: HOUSE_BAY_FRONT_HALF_W, z: HOUSE_BAY_FRONT_Z },
      { x: outerHalfWidth, z: outerCornerZ },
      { x: outerHalfWidth, z: mainWallZ },
    ],
  };

  const facetNames = [
    'Left Return',
    'Left Diagonal',
    'Center Front',
    'Right Diagonal',
    'Right Return',
  ];

  const facets: FacetInfo[] = [];
  for (let i = 0; i < 5; i++) {
    const start = postVertices[i];
    const end = postVertices[i + 1];
    const dx = end.x - start.x;
    const dz = end.z - start.z;
    const length = Math.hypot(dx, dz);
    const tangent = { x: dx / length, z: dz / length };
    const normal = { x: -dz / length, z: dx / length };
    facets.push({
      index: i,
      name: facetNames[i],
      start,
      end,
      tangent,
      normal,
      length,
      startMiterAngle: i === 0 ? 0 : MITER_RAD,
      endMiterAngle: i === 4 ? 0 : MITER_RAD,
      startPostIndex: i,
      endPostIndex: i + 1,
    });
  }

  const frontOuterZ = outerVertices[2].z;
  // Stairs span the entire front octagonal face directly between corner posts P2 and P3
  const stairLeftX = -halfFront;
  const stairRightX = halfFront;
  const numTreads = STAIR_RISERS - 1; // 2 treads descending to landing
  const stairBottomPostZ = frontOuterZ + numTreads * STAIR_TREAD_RUN - POST_SIZE / 2;

  return {
    postVertices,
    outerVertices,
    innerBorderVertices,
    rimOuterVertices,
    rimInnerVertices,
    facets,
    frontPostZ,
    frontOuterZ,
    stairLeftX,
    stairRightX,
    stairBottomPostZ,
    outerHalfWidth,
    houseBay,
  };
}

/**
 * Computes all structural 4x4 post placements:
 * - Freestanding end posts near house bay (wall-0, wall-5)
 * - Side octagonal corner posts (corner-1, corner-4)
 * - Front octagonal corner posts that also serve as upper stair newels (corner-2, corner-3)
 * - Bottom stair newel posts at foot of full-width stairs
 */
export function computePostPlacements(
  layout: DeckGeometryData,
  postOrientation: PostOrientation
): PostPlacement[] {
  const posts: PostPlacement[] = [];
  const { postVertices, facets, stairLeftX, stairRightX, stairBottomPostZ } = layout;

  for (let i = 0; i < postVertices.length; i++) {
    const isWall = i === 0 || i === 5;
    const isFrontStairCorner = i === 2 || i === 3;
    let bisector: Vec2;
    if (i === 0) {
      bisector = facets[0].normal; // (-1, 0)
    } else if (i === 5) {
      bisector = facets[4].normal; // (+1, 0)
    } else if (i === 2) {
      // Bisector between Left Diagonal (-0.707, 0.707) and Left Stair outward normal (-1, 0)
      bisector = normalize2({
        x: facets[1].normal.x - 1,
        z: facets[1].normal.z,
      });
    } else if (i === 3) {
      // Bisector between Right Diagonal (0.707, 0.707) and Right Stair outward normal (+1, 0)
      bisector = normalize2({
        x: facets[3].normal.x + 1,
        z: facets[3].normal.z,
      });
    } else {
      bisector = normalize2({
        x: facets[i - 1].normal.x + facets[i].normal.x,
        z: facets[i - 1].normal.z + facets[i].normal.z,
      });
    }

    const bisectorAngle = Math.atan2(bisector.z, bisector.x);
    let rotationY = 0;
    if (!isWall && postOrientation === 'bisected') {
      rotationY = -bisectorAngle;
    }

    posts.push({
      id: isWall ? `wall-${i}` : `corner-${i}`,
      kind: isWall ? 'wall' : isFrontStairCorner ? 'corner-stair' : 'corner',
      pos: postVertices[i],
      bisectorAngle,
      rotationY,
      baseY: 0,
    });
  }

  // Two bottom stair newel posts at foot of full-width front stairs
  posts.push({
    id: 'stair-bottom-left',
    kind: 'stair-bottom',
    pos: { x: stairLeftX, z: stairBottomPostZ },
    bisectorAngle: Math.PI,
    rotationY: 0,
    baseY: 0,
  });
  posts.push({
    id: 'stair-bottom-right',
    kind: 'stair-bottom',
    pos: { x: stairRightX, z: stairBottomPostZ },
    bisectorAngle: 0,
    rotationY: 0,
    baseY: 0,
  });

  return posts;
}

/**
 * Computes the distance from a square 4x4 post's center to its perimeter along a
 * rail ray direction `dir` (unit vector in XZ), accounting for the post's Y rotation.
 * For a square rotated by `rotationY`, the support distance along `dir` is:
 *   halfSize / max(|cos(phi)|, |sin(phi)|) -- wait: that's ray-box intersection along centerline!
 * Specifically, for a centerline ray from post center in direction `dir`:
 *   t_center = halfSize / max(|dir_local.x|, |dir_local.z|)
 * And for a full-width rail (`railWidth`), to make sure the rail penetrates cleanly
 * into an angled post face without leaving a wedge gap on the short side, we can
 * compute both the centerline intersection (for baluster clearance) and the max/min face extents!
 */
export function getPostExtentAlongDirection(
  postRotationY: number,
  dir: Vec2,
  postSize: number = DECK_CONSTANTS.POST_SIZE
): { centerHit: number; maxCornerExtent: number } {
  const half = postSize / 2;
  // Convert world dir (dx, dz) into post local frame rotated by postRotationY:
  // Local X axis in world is (cos(r), -sin(r)), Local Z axis is (sin(r), cos(r)).
  const c = Math.cos(postRotationY);
  const s = Math.sin(postRotationY);
  const lx = Math.abs(dir.x * c - dir.z * s);
  const lz = Math.abs(dir.x * s + dir.z * c);

  // Distance along centerline to the post's face
  const centerHit = half / Math.max(lx, lz, 1e-6);
  // Furthest corner projection along dir (support function of the rotated square)
  const maxCornerExtent = half * (lx + lz);
  return { centerHit, maxCornerExtent };
}

export interface ProfilePoint2D {
  /** Lateral offset across rail width: positive = outward (toward yard), negative = inward (toward deck) */
  u: number;
  /** Vertical elevation Y (inches, relative to rail datum or world Y) */
  y: number;
}

/**
 * Builds a clean, non-overlapping 3D mitered prism from a closed 2D cross-section profile
 * `(u, y)` swept along a horizontal segment from `start` to `end` with exact miter cuts
 * at both ends!
 *
 * At `start`: point `(u, y)` maps to `start + u * N - u * tan(startMiter) * T + y * Up`
 * At `end`:   point `(u, y)` maps to `end   + u * N + u * tan(endMiter)   * T + y * Up`
 *
 * Notice the sign convention:
 * - Positive `startMiter` (e.g. +22.5° at an outer convex corner) pushes the outer edge (`u > 0`)
 *   backward along `-T` so it meets the incoming facet's extended outer edge right on the bisector!
 * - Positive `endMiter` (e.g. +22.5° at an outer convex corner) pushes the outer edge (`u > 0`)
 *   forward along `+T` so it meets the outgoing facet's outer edge right on the bisector!
 */
export function createMiteredProfileGeometry(
  profile: ProfilePoint2D[],
  start: Vec2,
  end: Vec2,
  startMiterAngle: number,
  endMiterAngle: number,
  uvScale = 1 / 24,
  baseYOffset = 0,
  endCapSeamInset = 0
): THREE.BufferGeometry {
  const dx = end.x - start.x;
  const dz = end.z - start.z;
  const segLen = Math.hypot(dx, dz);
  const T = { x: dx / segLen, z: dz / segLen };
  // Outward normal consistent with facet convention: (-dz, dx)
  const N = { x: -T.z, z: T.x };

  const tanStart = Math.tan(startMiterAngle);
  const tanEnd = Math.tan(endMiterAngle);

  // Optionally inset the ends along T by a tiny seam amount so miter joint lines read crisply
  const sInset = startMiterAngle !== 0 ? endCapSeamInset : 0;
  const eInset = endMiterAngle !== 0 ? endCapSeamInset : 0;

  const pStart = (pt: ProfilePoint2D): THREE.Vector3 => {
    const tOffset = sInset - pt.u * tanStart;
    return new THREE.Vector3(
      start.x + pt.u * N.x + tOffset * T.x,
      pt.y + baseYOffset,
      start.z + pt.u * N.z + tOffset * T.z
    );
  };

  const pEnd = (pt: ProfilePoint2D): THREE.Vector3 => {
    const tOffset = -eInset + pt.u * tanEnd;
    return new THREE.Vector3(
      end.x + pt.u * N.x + tOffset * T.x,
      pt.y + baseYOffset,
      end.z + pt.u * N.z + tOffset * T.z
    );
  };

  // Ensure profile is ordered counter-clockwise in (u, y) so outward normals face out
  let signedArea = 0;
  for (let i = 0; i < profile.length; i++) {
    const a = profile[i];
    const b = profile[(i + 1) % profile.length];
    signedArea += a.u * b.y - b.u * a.y;
  }
  const ordered = signedArea >= 0 ? profile : [...profile].reverse();

  const positions: number[] = [];
  const uvs: number[] = [];

  const pushTri = (
    a: THREE.Vector3,
    b: THREE.Vector3,
    c: THREE.Vector3,
    ua: [number, number],
    ub: [number, number],
    uc: [number, number]
  ) => {
    positions.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
    uvs.push(ua[0], ua[1], ub[0], ub[1], uc[0], uc[1]);
  };

  // Side quads along the swept profile (flat-shaded per segment edge for crisp architectural bevels!)
  let perimeterV = 0;
  const m = ordered.length;
  for (let i = 0; i < m; i++) {
    const a2 = ordered[i];
    const b2 = ordered[(i + 1) % m];
    const edgeLen = Math.hypot(b2.u - a2.u, b2.y - a2.y);

    const aS = pStart(a2);
    const bS = pStart(b2);
    const aE = pEnd(a2);
    const bE = pEnd(b2);

    const v0 = perimeterV * uvScale;
    const v1 = (perimeterV + edgeLen) * uvScale;
    const uS = 0;
    const uE = segLen * uvScale;

    // Verify winding: cross(bS - aS, aE - aS) should point outward.
    // Profile is CCW in (u, y): edge vector is (du, dy). Outward normal in (u, y) is (dy, -du).
    // Since N x Up = (N.x,0,N.z) x (0,1,0) = (-N.z, 0, N.x) = (T.x, 0, T.z) = +T,
    // (aS -> aE -> bE) has normal (aE - aS) x (bE - aS) = T x (du*N + dy*Up) = du*(T x N) + dy*(T x Up)
    // T x N = (0, -1, 0) = -Up; T x Up = (-T.z, 0, T.x) = +N.
    // So T x edge = (dy)*N + (-du)*Up = OUTWARD NORMAL!
    pushTri(aS, aE, bE, [uS, v0], [uE, v0], [uE, v1]);
    pushTri(aS, bE, bS, [uS, v0], [uE, v1], [uS, v1]);

    perimeterV += edgeLen;
  }

  // Triangulate end caps using THREE.ShapeUtils.triangulateShape
  const contour = ordered.map((p) => new THREE.Vector2(p.u, p.y));
  const capTris = THREE.ShapeUtils.triangulateShape(contour, []);

  // Start cap (normal points outward along -T).
  // Since N x Up = (-T.z, 0, T.x) x (0, 1, 0) = (-T.x, 0, -T.z) = -T,
  // CCW (v0, v1, v2) in (u, y) already faces -T (outward for the start cap)!
  for (const [i0, i1, i2] of capTris) {
    const v0 = pStart(ordered[i0]);
    const v1 = pStart(ordered[i1]);
    const v2 = pStart(ordered[i2]);
    pushTri(
      v0,
      v1,
      v2,
      [ordered[i0].u * uvScale, ordered[i0].y * uvScale],
      [ordered[i1].u * uvScale, ordered[i1].y * uvScale],
      [ordered[i2].u * uvScale, ordered[i2].y * uvScale]
    );
  }

  // End cap (normal points outward along +T -> reverse CCW winding)
  for (const [i0, i1, i2] of capTris) {
    const v0 = pEnd(ordered[i0]);
    const v1 = pEnd(ordered[i1]);
    const v2 = pEnd(ordered[i2]);
    pushTri(
      v0,
      v2,
      v1,
      [ordered[i0].u * uvScale, ordered[i0].y * uvScale],
      [ordered[i2].u * uvScale, ordered[i2].y * uvScale],
      [ordered[i1].u * uvScale, ordered[i1].y * uvScale]
    );
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds a sloped/raked 3D profile prism (for stair handrails, sub-rails, and bottom rails)
 * sweeping a 2D cross-section `(u, y)` along a 3D line from `start3` to `end3`, with vertical
 * plumb cuts at both ends (standard carpentry plumb cuts!).
 */
export function createRakedProfileGeometry(
  profile: ProfilePoint2D[],
  start3: THREE.Vector3,
  end3: THREE.Vector3,
  uvScale = 1 / 24
): THREE.BufferGeometry {
  const delta = new THREE.Vector3().subVectors(end3, start3);
  const segLen = delta.length();
  const horiz = new THREE.Vector2(delta.x, delta.z);
  const horizLen = horiz.length() || 1;
  // Horizontal outward normal (perpendicular to stair run in XZ)
  const N = new THREE.Vector3(-delta.z / horizLen, 0, delta.x / horizLen);

  // Ensure profile is CCW in (u, y)
  let signedArea = 0;
  for (let i = 0; i < profile.length; i++) {
    const a = profile[i];
    const b = profile[(i + 1) % profile.length];
    signedArea += a.u * b.y - b.u * a.y;
  }
  const ordered = signedArea >= 0 ? profile : [...profile].reverse();

  const pStart = (pt: ProfilePoint2D) =>
    new THREE.Vector3(start3.x + pt.u * N.x, start3.y + pt.y, start3.z + pt.u * N.z);
  const pEnd = (pt: ProfilePoint2D) =>
    new THREE.Vector3(end3.x + pt.u * N.x, end3.y + pt.y, end3.z + pt.u * N.z);

  const positions: number[] = [];
  const uvs: number[] = [];
  const pushTri = (
    a: THREE.Vector3,
    b: THREE.Vector3,
    c: THREE.Vector3,
    ua: [number, number],
    ub: [number, number],
    uc: [number, number]
  ) => {
    positions.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
    uvs.push(ua[0], ua[1], ub[0], ub[1], uc[0], uc[1]);
  };

  let perimeterV = 0;
  const m = ordered.length;
  for (let i = 0; i < m; i++) {
    const a2 = ordered[i];
    const b2 = ordered[(i + 1) % m];
    const edgeLen = Math.hypot(b2.u - a2.u, b2.y - a2.y);

    const aS = pStart(a2);
    const bS = pStart(b2);
    const aE = pEnd(a2);
    const bE = pEnd(b2);

    const v0 = perimeterV * uvScale;
    const v1 = (perimeterV + edgeLen) * uvScale;
    const uE = segLen * uvScale;

    pushTri(aS, aE, bE, [0, v0], [uE, v0], [uE, v1]);
    pushTri(aS, bE, bS, [0, v0], [uE, v1], [0, v1]);
    perimeterV += edgeLen;
  }

  const contour = ordered.map((p) => new THREE.Vector2(p.u, p.y));
  const capTris = THREE.ShapeUtils.triangulateShape(contour, []);
  for (const [i0, i1, i2] of capTris) {
    // Start cap faces outward along -T (N x Up = -T -> CCW (s0, s1, s2))
    const s0 = pStart(ordered[i0]);
    const s1 = pStart(ordered[i1]);
    const s2 = pStart(ordered[i2]);
    pushTri(
      s0,
      s1,
      s2,
      [ordered[i0].u * uvScale, ordered[i0].y * uvScale],
      [ordered[i1].u * uvScale, ordered[i1].y * uvScale],
      [ordered[i2].u * uvScale, ordered[i2].y * uvScale]
    );

    // End cap faces outward along +T (reverse winding -> (e0, e2, e1))
    const e0 = pEnd(ordered[i0]);
    const e1 = pEnd(ordered[i1]);
    const e2 = pEnd(ordered[i2]);
    pushTri(
      e0,
      e2,
      e1,
      [ordered[i0].u * uvScale, ordered[i0].y * uvScale],
      [ordered[i2].u * uvScale, ordered[i2].y * uvScale],
      [ordered[i1].u * uvScale, ordered[i1].y * uvScale]
    );
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.computeVertexNormals();
  return geo;
}
