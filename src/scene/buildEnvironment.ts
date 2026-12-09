import * as THREE from 'three';
import { DECK_CONSTANTS } from '../types';
import {
  createMiteredProfileGeometry,
  type DeckGeometryData,
  offsetBayPolyline,
  type Vec2,
} from '../geometry/deckLayout';
import { getFlatBoardProfile } from '../geometry/railingProfiles';
import type { MaterialLibrary } from './materials';

/**
 * Helper: creates an extruded flat horizontal deck board clipped cleanly between
 * left bounds `[xLeft0, xLeft1]` and right bounds `[xRight0, xRight1]` across `z0..z1`.
 */
function createQuadBoardGeometry(
  z0: number,
  z1: number,
  xLeft0: number,
  xRight0: number,
  xLeft1: number,
  xRight1: number,
  yBottom: number,
  thickness: number
): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(xLeft0, -z0);
  shape.lineTo(xRight0, -z0);
  shape.lineTo(xRight1, -z1);
  shape.lineTo(xLeft1, -z1);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: thickness,
    bevelEnabled: true,
    bevelThickness: 0.05,
    bevelSize: 0.04,
    bevelSegments: 1,
  });
  geo.rotateX(-Math.PI / 2);
  geo.translate(0, yBottom, 0);

  // Normalize UVs so Sapele ribbon grain runs horizontally along X (board length)
  const pos = geo.getAttribute('position');
  const uv = geo.getAttribute('uv');
  for (let i = 0; i < pos.count; i++) {
    const px = pos.getX(i);
    const pz = pos.getZ(i);
    uv.setXY(i, px / 64, pz / 18);
  }
  uv.needsUpdate = true;
  return geo;
}

/** Deterministic PRNG for organic boxwood cluster placement */
function seededRand(seed: number): () => number {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

/**
 * Builds the entire static architectural context:
 * - Grass lawn + soft contact shadow beneath deck + bluestone stair landing pad
 * - 5-sided half-octagon Sapele deck (field boards clipped against both outer picture-frame
 *   border AND the projecting 5-sided octagonal house bay)
 * - Recessed rim joists + vertical 1x6 skirting slats covering the underside perimeter
 * - Mature large boxwood hedges & mulch beds framing the sides and angled wings of the porch
 * - Lower 4-riser / 3-tread centered front stairs
 * - Matching 5-sided octagonal house bay with large French doors flanked by tall matching windows
 */
export function buildEnvironment(
  layout: DeckGeometryData,
  materials: MaterialLibrary
): THREE.Group {
  const root = new THREE.Group();
  root.name = 'StaticEnvironment';

  const {
    DECK_Y,
    DECK_BOARD_THICKNESS,
    RIM_HEIGHT,
    PICTURE_FRAME_WIDTH,
    POST_INSET,
    STAIR_CLEAR_WIDTH,
    STAIR_RISERS,
    STAIR_TREAD_RUN,
  } = DECK_CONSTANTS;

  const { houseBay } = layout;

  // 1. Grass Lawn Plane
  const lawnGeo = new THREE.CircleGeometry(1400, 64);
  lawnGeo.rotateX(-Math.PI / 2);
  const lawnMesh = new THREE.Mesh(lawnGeo, materials.lawn);
  lawnMesh.receiveShadow = true;
  root.add(lawnMesh);

  // Subtle dark ambient-occlusion contact shadow directly under the deck footprint on the lawn
  const shadowPoly = new THREE.Shape();
  const ov = layout.outerVertices;
  shadowPoly.moveTo(ov[0].x, -ov[0].z);
  for (let i = 1; i < ov.length; i++) {
    shadowPoly.lineTo(ov[i].x, -ov[i].z);
  }
  shadowPoly.lineTo(houseBay.bayVertices[3].x, -houseBay.bayVertices[3].z);
  shadowPoly.lineTo(houseBay.bayVertices[2].x, -houseBay.bayVertices[2].z);
  shadowPoly.closePath();
  const aoGeo = new THREE.ShapeGeometry(shadowPoly);
  aoGeo.rotateX(-Math.PI / 2);
  const aoMesh = new THREE.Mesh(
    aoGeo,
    new THREE.MeshBasicMaterial({
      color: 0x1e2816,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
    })
  );
  aoMesh.position.y = 0.08;
  root.add(aoMesh);

  // 2. Dark sub-deck backing plane (creates crisp dark gaps between Sapele deck boards)
  const subDeckShape = new THREE.Shape();
  const rimOut = layout.rimOuterVertices;
  subDeckShape.moveTo(rimOut[0].x, -rimOut[0].z);
  for (let i = 1; i < rimOut.length; i++) {
    subDeckShape.lineTo(rimOut[i].x, -rimOut[i].z);
  }
  subDeckShape.lineTo(houseBay.frontHalfW, -houseBay.frontZ);
  subDeckShape.lineTo(-houseBay.frontHalfW, -houseBay.frontZ);
  subDeckShape.closePath();
  const subDeckGeo = new THREE.ExtrudeGeometry(subDeckShape, {
    depth: 1.5,
    bevelEnabled: false,
  });
  subDeckGeo.rotateX(-Math.PI / 2);
  subDeckGeo.translate(0, DECK_Y - DECK_BOARD_THICKNESS - 1.52, 0);
  const subDeckMesh = new THREE.Mesh(subDeckGeo, materials.shadowSubdeck);
  subDeckMesh.receiveShadow = true;
  root.add(subDeckMesh);

  // 3. Rim Joists / Fascia Band around all 5 facets
  const rimCenter = offsetBayPolyline(layout.postVertices, -1.625, true);
  const rimProfile = getFlatBoardProfile(1.75, RIM_HEIGHT, 0.04);
  const rimY = DECK_Y - DECK_BOARD_THICKNESS - RIM_HEIGHT;
  for (let i = 0; i < 5; i++) {
    const f = layout.facets[i];
    const startMiter = i === 0 ? Math.PI / 4 : f.startMiterAngle;
    const endMiter = i === 4 ? Math.PI / 4 : f.endMiterAngle;
    const geo = createMiteredProfileGeometry(
      rimProfile,
      rimCenter[i],
      rimCenter[i + 1],
      startMiter,
      endMiter,
      1 / 36,
      rimY
    );
    const mesh = new THREE.Mesh(geo, materials.sapeleSkirt);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    root.add(mesh);
  }

  // 4. Vertical 1x6 Skirting Slats + Dark Backing Covering the Entire Underside of the Porch
  buildVerticalSkirting(root, layout, materials);

  // 5. 5-Sided Mitered Sapele Picture-Frame Border running along all 5 outer edges
  const borderCenterOffset = POST_INSET - PICTURE_FRAME_WIDTH / 2; // 2.5 - 2.75 = -0.25"
  const borderCenter = offsetBayPolyline(layout.postVertices, borderCenterOffset, true);
  const borderProfile = getFlatBoardProfile(PICTURE_FRAME_WIDTH, DECK_BOARD_THICKNESS, 0.07);
  const deckBoardY = DECK_Y - DECK_BOARD_THICKNESS;

  for (let i = 0; i < 5; i++) {
    const f = layout.facets[i];
    // At ends meeting the 45-degree house bay walls, miter cleanly at 45 degrees!
    const startMiter = i === 0 ? -Math.PI / 4 : f.startMiterAngle;
    const endMiter = i === 4 ? -Math.PI / 4 : f.endMiterAngle;
    const geo = createMiteredProfileGeometry(
      borderProfile,
      borderCenter[i],
      borderCenter[i + 1],
      startMiter,
      endMiter,
      1 / 36,
      deckBoardY,
      0.03
    );
    const mesh = new THREE.Mesh(geo, materials.sapeleBorder);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    root.add(mesh);
  }

  // 6. Sapele Field Deck Boards clipped cleanly between the 5-sided outer picture-frame border
  //    AND the projecting 5-sided octagonal house bay walls
  const innerVerts = layout.innerBorderVertices;
  const innerHalfW = Math.abs(innerVerts[0].x);
  const innerSideZ = innerVerts[1].z;
  const innerFrontZ = innerVerts[2].z;
  const minDeckZ = innerVerts[0].z; // Where inner border meets the 45° house wall (~ -1.9")
  const boardGap = 0.2;
  const boardWidth = 5.5;
  const boardPitch = boardWidth + boardGap;

  const getOuterBoundAtZ = (z: number): number => {
    if (z <= innerSideZ) return innerHalfW - 0.16;
    const t = (z - innerSideZ) / Math.max(0.001, innerFrontZ - innerSideZ);
    const frontHalf = Math.abs(innerVerts[2].x);
    return innerHalfW - t * (innerHalfW - frontHalf) - 0.16;
  };

  // House bay inner boundary X at any z < houseBay.frontZ:
  // Along 45° bay wall, |x| = frontHalfW + (frontZ - z)
  const getHouseCutoutHalfW = (z: number): number => {
    if (z >= houseBay.frontZ) return 0;
    return houseBay.frontHalfW + (houseBay.frontZ - z) + 0.35;
  };

  let boardIdx = 0;
  for (let z = minDeckZ + 0.35; z < innerFrontZ - 0.35; z += boardPitch) {
    const z0 = z;
    const z1 = Math.min(z + boardWidth, innerFrontZ - 0.2);
    if (z1 - z0 < 0.7) break;

    // Collect Z break points if this board row crosses houseBay.frontZ or innerSideZ
    const cuts = [z0];
    if (z0 < houseBay.frontZ && z1 > houseBay.frontZ) cuts.push(houseBay.frontZ);
    if (z0 < innerSideZ && z1 > innerSideZ) cuts.push(innerSideZ);
    cuts.push(z1);

    for (let c = 0; c < cuts.length - 1; c++) {
      const sz0 = cuts[c];
      const sz1 = cuts[c + 1];
      if (sz1 - sz0 < 0.15) continue;

      const out0 = getOuterBoundAtZ(sz0);
      const out1 = getOuterBoundAtZ(sz1);
      const midZ = (sz0 + sz1) / 2;

      const addBoardMesh = (
        xL0: number,
        xR0: number,
        xL1: number,
        xR1: number,
        uvSeedOffset: number
      ) => {
        if (Math.min(xR0 - xL0, xR1 - xL1) < 0.6 && Math.max(xR0 - xL0, xR1 - xL1) < 1.5) return;
        const bGeo = createQuadBoardGeometry(
          sz0,
          sz1,
          xL0,
          xR0,
          xL1,
          xR1,
          deckBoardY,
          DECK_BOARD_THICKNESS
        );
        const uv = bGeo.getAttribute('uv');
        const uShift = (((boardIdx + uvSeedOffset) * 0.37) % 1) * 1.5;
        const vShift = (((boardIdx + uvSeedOffset) * 0.23) % 1) * 0.8;
        for (let k = 0; k < uv.count; k++) {
          uv.setXY(k, uv.getX(k) + uShift, uv.getY(k) + vShift);
        }
        uv.needsUpdate = true;

        const mesh = new THREE.Mesh(bGeo, materials.sapeleDeck);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        root.add(mesh);
      };

      if (midZ < houseBay.frontZ) {
        // Split around the projecting 5-sided octagonal house bay into Left and Right wing boards
        const h0 = Math.min(out0, getHouseCutoutHalfW(sz0));
        const h1 = Math.min(out1, getHouseCutoutHalfW(sz1));
        if (out0 - h0 > 0.4 || out1 - h1 > 0.4) {
          addBoardMesh(-out0, -h0, -out1, -h1, 0);
          addBoardMesh(h0, out0, h1, out1, 0.5);
        }
      } else {
        // Continuous full-width deck board in front of the French doors
        addBoardMesh(-out0, out0, -out1, out1, 0);
      }
    }
    boardIdx++;
  }

  // 7. Front-Centered 48"-Wide Stairs (4 risers = 7.2" rise, 3 descending treads)
  buildStairs(root, layout, materials, STAIR_CLEAR_WIDTH, STAIR_RISERS, STAIR_TREAD_RUN);

  // 8. Matching 5-Sided Octagonal House Bay with French Doors & Large Adjacent Bay Windows
  buildOctagonalHouseFacade(root, layout, materials);

  // 9. Large Lush Boxwood Shrubs & Mulch Beds Surrounding the Sides of the Porch
  buildSideBoxwoods(root, layout, materials);

  return root;
}

/**
 * Builds vertical 1x6 skirting slats (5.5" wide x 0.75" thick, 0.5" vertical shadow reveals)
 * backed by a dark solid sub-skirt panel around all 5 perimeter facets (leaving the 48" stair
 * opening clear).
 */
function buildVerticalSkirting(
  root: THREE.Group,
  layout: DeckGeometryData,
  materials: MaterialLibrary
): void {
  const { DECK_Y, DECK_BOARD_THICKNESS, STAIR_CLEAR_WIDTH } = DECK_CONSTANTS;
  const skirtTopY = DECK_Y - DECK_BOARD_THICKNESS - 0.1; // ~27.7"
  const skirtBotY = 0.75; // 3/4" clearance above grade
  const skirtH = skirtTopY - skirtBotY;

  // Solid dark recessed backing wall behind the 1x6 slats so the underside is fully enclosed
  const backPoly = offsetBayPolyline(layout.postVertices, -1.85, true);
  const backProfile = getFlatBoardProfile(0.6, skirtH, 0.02);

  // Skirting slat centerline sits just in front of the dark backing (recessed behind outer deck edge)
  const slatPoly = offsetBayPolyline(layout.postVertices, -1.15, true);

  interface SkirtRun {
    start: Vec2;
    end: Vec2;
    startMiter: number;
    endMiter: number;
  }

  const stairClearHalf = STAIR_CLEAR_WIDTH / 2 + 0.5;
  const backFrontZ = backPoly[2].z;
  const slatFrontZ = slatPoly[2].z;

  const backRuns: SkirtRun[] = [
    { start: backPoly[0], end: backPoly[1], startMiter: -Math.PI / 4, endMiter: Math.PI / 8 },
    { start: backPoly[1], end: backPoly[2], startMiter: Math.PI / 8, endMiter: Math.PI / 8 },
    {
      start: backPoly[2],
      end: { x: -stairClearHalf, z: backFrontZ },
      startMiter: Math.PI / 8,
      endMiter: 0,
    },
    {
      start: { x: stairClearHalf, z: backFrontZ },
      end: backPoly[3],
      startMiter: 0,
      endMiter: Math.PI / 8,
    },
    { start: backPoly[3], end: backPoly[4], startMiter: Math.PI / 8, endMiter: Math.PI / 8 },
    { start: backPoly[4], end: backPoly[5], startMiter: Math.PI / 8, endMiter: -Math.PI / 4 },
  ];

  for (const run of backRuns) {
    const geo = createMiteredProfileGeometry(
      backProfile,
      run.start,
      run.end,
      run.startMiter,
      run.endMiter,
      1 / 36,
      skirtBotY
    );
    const mesh = new THREE.Mesh(geo, materials.shadowSubdeck);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    root.add(mesh);
  }

  // Vertical 1x6 slats (5.5" wide x 0.75" thick, 6.0" O.C.) instanced along all 6 skirt runs
  const slatRuns: Array<{ start: Vec2; end: Vec2 }> = [
    { start: slatPoly[0], end: slatPoly[1] },
    { start: slatPoly[1], end: slatPoly[2] },
    { start: slatPoly[2], end: { x: -stairClearHalf, z: slatFrontZ } },
    { start: { x: stairClearHalf, z: slatFrontZ }, end: slatPoly[3] },
    { start: slatPoly[3], end: slatPoly[4] },
    { start: slatPoly[4], end: slatPoly[5] },
  ];

  const slatWidth = 5.5;
  const slatGap = 0.5;
  const slatThick = 0.75;
  const pitch = slatWidth + slatGap;

  const slatGeo = new THREE.BoxGeometry(slatWidth, skirtH, slatThick);
  // Rotate UV 90 degrees so wood grain runs vertically along each 1x6 slat
  const uv = slatGeo.getAttribute('uv');
  for (let i = 0; i < uv.count; i++) {
    const u = uv.getX(i);
    const v = uv.getY(i);
    uv.setXY(i, v * 0.75, u * 0.25);
  }
  uv.needsUpdate = true;

  const matrices: THREE.Matrix4[] = [];
  const dummy = new THREE.Object3D();

  for (const run of slatRuns) {
    const dx = run.end.x - run.start.x;
    const dz = run.end.z - run.start.z;
    const len = Math.hypot(dx, dz);
    if (len < 3) continue;
    const tx = dx / len;
    const tz = dz / len;
    const rotY = Math.atan2(-tz, tx);

    const count = Math.max(1, Math.floor((len - 0.5) / pitch));
    const usedLen = count * slatWidth + (count - 1) * slatGap;
    const startPad = (len - usedLen) / 2;

    for (let i = 0; i < count; i++) {
      const dist = startPad + i * pitch + slatWidth / 2;
      const sx = run.start.x + tx * dist;
      const sz = run.start.z + tz * dist;
      dummy.position.set(sx, skirtBotY + skirtH / 2, sz);
      dummy.rotation.set(0, rotY, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      matrices.push(dummy.matrix.clone());
    }
  }

  if (matrices.length > 0) {
    const instancedSlats = new THREE.InstancedMesh(slatGeo, materials.sapeleSkirt, matrices.length);
    for (let i = 0; i < matrices.length; i++) {
      instancedSlats.setMatrixAt(i, matrices[i]);
    }
    instancedSlats.instanceMatrix.needsUpdate = true;
    instancedSlats.castShadow = true;
    instancedSlats.receiveShadow = true;
    root.add(instancedSlats);
  }
}

/**
 * Builds lush, full mature boxwood hedges & mulch beds surrounding the left and right sides
 * and angling along the diagonal side wings of the porch so the underside is softly screened
 * while keeping the front stairs, landing pad, and corner miter inspection area unobstructed.
 */
function buildSideBoxwoods(
  root: THREE.Group,
  layout: DeckGeometryData,
  materials: MaterialLibrary
): void {
  const rand = seededRand(8421);
  const ov = layout.outerVertices;

  // Define shrub planting paths on both left and right sides (hugging side returns + angled wings)
  interface ShrubSpec {
    x: number;
    z: number;
    radiusX: number;
    radiusY: number;
    radiusZ: number;
  }

  const shrubs: ShrubSpec[] = [];

  for (const side of [-1, 1]) {
    const sideX = side * (layout.outerHalfWidth + 19);
    // 1. Large dense mature boxwoods along the perpendicular side return (from house bay corner to corner V1/V4)
    const sideZs = [-16, 4, 24, 42, 58];
    for (let i = 0; i < sideZs.length; i++) {
      const z = sideZs[i];
      const hScale = i === 0 ? 1.04 : i === sideZs.length - 1 ? 0.94 : 1.0;
      shrubs.push({
        x: sideX + (rand() - 0.5) * 3.5,
        z: z + (rand() - 0.5) * 2.5,
        radiusX: (16 + rand() * 3.0) * hScale,
        radiusY: (13.5 + rand() * 2.4) * hScale, // ~27-32" mature boxwoods framing the lower ~22" porch!
        radiusZ: (16.5 + rand() * 3.0) * hScale,
      });
    }

    // 2. Wrap boxwoods smoothly along the 45-degree diagonal wing (taper slightly toward front corner
    //    so front bay railing & corner miter P3 remain clearly inspectable!)
    const diagStart = side < 0 ? ov[1] : ov[4];
    const diagEnd = side < 0 ? ov[2] : ov[3];
    const normalX = side * Math.SQRT1_2;
    const normalZ = Math.SQRT1_2;

    const diagTs = [0.22, 0.52, 0.78];
    const diagScales = [0.92, 0.84, 0.70];
    for (let i = 0; i < diagTs.length; i++) {
      const t = diagTs[i];
      const sc = diagScales[i];
      const bx = diagStart.x + (diagEnd.x - diagStart.x) * t + normalX * (15 * sc + 3);
      const bz = diagStart.z + (diagEnd.z - diagStart.z) * t + normalZ * (15 * sc + 3);
      shrubs.push({
        x: bx + (rand() - 0.5) * 2.5,
        z: bz + (rand() - 0.5) * 2.5,
        radiusX: (15 + rand() * 2.2) * sc,
        radiusY: (13 + rand() * 2.0) * sc,
        radiusZ: (15 + rand() * 2.2) * sc,
      });
    }

    // Curved dark bark mulch garden bed under each side's boxwood planting strip
    const bedShape = new THREE.Shape();
    const pCorner = side < 0 ? ov[1] : ov[4];
    const pFront = side < 0 ? ov[2] : ov[3];
    const backZ = layout.houseBay.outerCornerZ - 26;
    const innerX = side * (layout.outerHalfWidth - 2);
    const outerX = side * (layout.outerHalfWidth + 40);

    // Points for mulch bed polygon in (x, -z)
    const pts: Vec2[] = [
      { x: innerX, z: backZ },
      { x: outerX, z: backZ },
      { x: outerX, z: pCorner.z + 10 },
      {
        x: pCorner.x + (pFront.x - pCorner.x) * 0.86 + normalX * 33,
        z: pCorner.z + (pFront.z - pCorner.z) * 0.86 + normalZ * 33,
      },
      {
        x: pCorner.x + (pFront.x - pCorner.x) * 0.92 + normalX * 4,
        z: pCorner.z + (pFront.z - pCorner.z) * 0.92 + normalZ * 4,
      },
      { x: pCorner.x - side * 2, z: pCorner.z },
    ];
    if (side < 0) pts.reverse();
    bedShape.moveTo(pts[0].x, -pts[0].z);
    for (let k = 1; k < pts.length; k++) {
      bedShape.lineTo(pts[k].x, -pts[k].z);
    }
    bedShape.closePath();

    const bedGeo = new THREE.ExtrudeGeometry(bedShape, { depth: 0.75, bevelEnabled: false });
    bedGeo.rotateX(-Math.PI / 2);
    const bedMesh = new THREE.Mesh(bedGeo, materials.mulch);
    bedMesh.position.y = 0.02;
    bedMesh.receiveShadow = true;
    root.add(bedMesh);
  }

  // Generate organically clustered rounded foliage lobes per boxwood shrub (2 InstancedMeshes for subtle tonal depth)
  const lobeGeo = new THREE.IcosahedronGeometry(1, 2);
  // Subtle vertex displacement so each lobe reads like leafy pruned boxwood rather than a smooth sphere
  const posAttr = lobeGeo.getAttribute('position');
  for (let i = 0; i < posAttr.count; i++) {
    const vx = posAttr.getX(i);
    const vy = posAttr.getY(i);
    const vz = posAttr.getZ(i);
    const bump =
      1 +
      0.085 * Math.sin(vx * 5.2 + vy * 3.7) * Math.cos(vz * 4.9) +
      0.045 * Math.cos(vx * 9.1 - vz * 7.3);
    posAttr.setXYZ(i, vx * bump, vy * bump, vz * bump);
  }
  lobeGeo.computeVertexNormals();

  const lightMatrices: THREE.Matrix4[] = [];
  const darkMatrices: THREE.Matrix4[] = [];
  const dummy = new THREE.Object3D();

  for (const s of shrubs) {
    // Core dark base mass grounding the shrub into the mulch bed
    dummy.position.set(s.x, s.radiusY * 0.78, s.z);
    dummy.rotation.set(rand() * Math.PI, rand() * Math.PI, rand() * Math.PI);
    dummy.scale.set(s.radiusX * 0.96, s.radiusY * 0.88, s.radiusZ * 0.96);
    dummy.updateMatrix();
    darkMatrices.push(dummy.matrix.clone());

    // 9 overlapping outer pruned boxwood foliage puffs creating a rich natural silhouette
    for (let k = 0; k < 9; k++) {
      const ang = (k / 9) * Math.PI * 2 + rand() * 0.45;
      const radial = k < 6 ? 0.44 + rand() * 0.2 : 0.14 + rand() * 0.18;
      const yFrac = k < 6 ? 0.65 + rand() * 0.48 : 1.05 + rand() * 0.34;
      const lobeScale = k < 6 ? 0.56 + rand() * 0.18 : 0.62 + rand() * 0.16;

      dummy.position.set(
        s.x + Math.cos(ang) * s.radiusX * radial,
        s.radiusY * yFrac,
        s.z + Math.sin(ang) * s.radiusZ * radial
      );
      dummy.rotation.set(rand() * Math.PI, rand() * Math.PI, rand() * Math.PI);
      dummy.scale.set(
        s.radiusX * lobeScale,
        s.radiusY * lobeScale * 0.9,
        s.radiusZ * lobeScale
      );
      dummy.updateMatrix();

      if (k % 3 === 0) {
        darkMatrices.push(dummy.matrix.clone());
      } else {
        lightMatrices.push(dummy.matrix.clone());
      }
    }
  }

  const instDark = new THREE.InstancedMesh(lobeGeo, materials.boxwoodDark, darkMatrices.length);
  for (let i = 0; i < darkMatrices.length; i++) instDark.setMatrixAt(i, darkMatrices[i]);
  instDark.instanceMatrix.needsUpdate = true;
  instDark.castShadow = true;
  instDark.receiveShadow = true;
  root.add(instDark);

  const instLight = new THREE.InstancedMesh(lobeGeo, materials.boxwoodLight, lightMatrices.length);
  for (let i = 0; i < lightMatrices.length; i++) instLight.setMatrixAt(i, lightMatrices[i]);
  instLight.instanceMatrix.needsUpdate = true;
  instLight.castShadow = true;
  instLight.receiveShadow = true;
  root.add(instLight);
}

function buildStairs(
  root: THREE.Group,
  layout: DeckGeometryData,
  materials: MaterialLibrary,
  stairWidth: number,
  risers: number,
  treadRun: number
): void {
  const { DECK_Y, DECK_BOARD_THICKNESS } = DECK_CONSTANTS;
  const riserH = DECK_Y / risers; // 7.2"
  const numTreads = risers - 1; // 3 treads below deck level
  const stairStartZ = layout.frontOuterZ;

  // Build descending treads (each made of two 5.5" Sapele boards with a subtle bullnose overhang)
  const boardDepth = (treadRun - 0.25) / 2;
  const nosing = 0.75;

  for (let i = 0; i < numTreads; i++) {
    const treadTopY = DECK_Y - (i + 1) * riserH;
    const treadStartZ = stairStartZ + i * treadRun;

    for (let b = 0; b < 2; b++) {
      const depth = b === 1 ? boardDepth + nosing : boardDepth;
      const centerZ =
        b === 0
          ? treadStartZ + boardDepth / 2
          : treadStartZ + boardDepth + 0.2 + depth / 2;
      const tGeo = new THREE.BoxGeometry(stairWidth, DECK_BOARD_THICKNESS, depth);
      const tMesh = new THREE.Mesh(tGeo, materials.sapeleDeck);
      tMesh.position.set(0, treadTopY - DECK_BOARD_THICKNESS / 2, centerZ);
      tMesh.castShadow = true;
      tMesh.receiveShadow = true;
      root.add(tMesh);
    }

    // Crisp white solid riser board beneath each step
    const rGeo = new THREE.BoxGeometry(stairWidth - 0.3, riserH - DECK_BOARD_THICKNESS, 0.85);
    const rMesh = new THREE.Mesh(rGeo, materials.houseTrim);
    rMesh.position.set(
      0,
      treadTopY + (riserH - DECK_BOARD_THICKNESS) / 2,
      treadStartZ + 0.45
    );
    rMesh.castShadow = true;
    rMesh.receiveShadow = true;
    root.add(rMesh);
  }

  // Bottom riser from lowest tread down to bluestone pad
  const botRiserGeo = new THREE.BoxGeometry(
    stairWidth - 0.5,
    riserH - DECK_BOARD_THICKNESS - 0.05,
    0.85
  );
  const botRiser = new THREE.Mesh(botRiserGeo, materials.houseTrim);
  botRiser.position.set(
    0,
    (riserH - DECK_BOARD_THICKNESS) / 2,
    stairStartZ + numTreads * treadRun - 0.58
  );
  botRiser.castShadow = true;
  botRiser.receiveShadow = true;
  root.add(botRiser);

  // Two closed outer stair stringer skirt boards (2x12 notched triangle profile)
  const totalRun = numTreads * treadRun;
  const stringerShape = new THREE.Shape();
  stringerShape.moveTo(0, 0);
  stringerShape.lineTo(totalRun, 0);
  stringerShape.lineTo(totalRun, riserH);
  for (let i = numTreads - 1; i >= 0; i--) {
    const zNear = i * treadRun;
    const yTop = DECK_Y - (i + 1) * riserH;
    stringerShape.lineTo(zNear, yTop);
    stringerShape.lineTo(zNear, yTop + riserH);
  }
  stringerShape.lineTo(0, DECK_Y - DECK_BOARD_THICKNESS);
  stringerShape.closePath();

  const stringerThickness = 1.65;
  const stringerGeo = new THREE.ExtrudeGeometry(stringerShape, {
    depth: stringerThickness,
    bevelEnabled: false,
  });
  stringerGeo.rotateY(-Math.PI / 2);

  for (const side of [-1, 1]) {
    const sMesh = new THREE.Mesh(stringerGeo, materials.sapeleSkirt);
    // stringerGeo extends in [-stringerThickness, 0] along X after rotateY(-PI/2)
    const xPos =
      side < 0 ? -stairWidth / 2 + stringerThickness + 0.15 : stairWidth / 2 - 0.15;
    sMesh.position.set(xPos, 0, stairStartZ);
    sMesh.castShadow = true;
    sMesh.receiveShadow = true;
    root.add(sMesh);
  }

  // Bluestone / Flagstone Landing Pad at foot of stairs
  const padW = stairWidth + 24;
  const padD = 42;
  const padH = 1.6;
  const padGeo = new THREE.BoxGeometry(padW, padH, padD);
  const padMesh = new THREE.Mesh(padGeo, materials.bluestone);
  padMesh.position.set(0, padH / 2 - 0.5, stairStartZ + totalRun + padD / 2 - 4);
  padMesh.receiveShadow = true;
  padMesh.castShadow = true;
  root.add(padMesh);
}

/**
 * Helper: places a large full-height architectural window with wide white casing, glass pane,
 * sill, and colonial grid muntins centered on a vertical wall segment from `pStart` to `pEnd`.
 */
function addBayWindowOnFacet(
  root: THREE.Group,
  pStart: Vec2,
  pEnd: Vec2,
  winW: number,
  winH: number,
  baseY: number,
  materials: MaterialLibrary
): void {
  const dx = pEnd.x - pStart.x;
  const dz = pEnd.z - pStart.z;
  const len = Math.hypot(dx, dz);
  const tx = dx / len;
  const tz = dz / len;
  // Outward normal for CCW bay wall segment (going left -> front -> right)
  const nx = -tz;
  const nz = tx;

  const mx = (pStart.x + pEnd.x) / 2;
  const mz = (pStart.z + pEnd.z) / 2;
  const rotY = Math.atan2(-tz, tx);

  const winGroup = new THREE.Group();
  winGroup.position.set(mx + nx * 0.4, baseY + winH / 2, mz + nz * 0.4);
  winGroup.rotation.y = rotY;

  // Outer trim casing
  const casing = new THREE.Mesh(
    new THREE.BoxGeometry(winW + 7.5, winH + 7.0, 2.2),
    materials.houseTrim
  );
  casing.position.z = 0.6;
  casing.castShadow = true;
  casing.receiveShadow = true;
  winGroup.add(casing);

  // Projecting sill ledger
  const sill = new THREE.Mesh(
    new THREE.BoxGeometry(winW + 9.5, 2.6, 3.8),
    materials.houseTrim
  );
  sill.position.set(0, -winH / 2 - 2.6, 1.4);
  sill.castShadow = true;
  winGroup.add(sill);

  // Glass pane
  const glass = new THREE.Mesh(
    new THREE.BoxGeometry(winW - 2.5, winH - 2.5, 1.0),
    materials.glass
  );
  glass.position.z = 1.35;
  winGroup.add(glass);

  // Center horizontal meeting rail + vertical & horizontal colonial muntins
  const meetRail = new THREE.Mesh(
    new THREE.BoxGeometry(winW - 1, 2.4, 2.0),
    materials.houseTrim
  );
  meetRail.position.set(0, 2, 1.45);
  winGroup.add(meetRail);

  const cols = winW > 42 ? 3 : 2;
  for (let c = 1; c < cols; c++) {
    const vx = -winW / 2 + (winW * c) / cols;
    const vBar = new THREE.Mesh(
      new THREE.BoxGeometry(1.1, winH - 3, 1.3),
      materials.houseTrim
    );
    vBar.position.set(vx, 0, 1.65);
    winGroup.add(vBar);
  }
  const rows = 4;
  for (let r = 1; r < rows; r++) {
    const hy = -winH / 2 + (winH * r) / rows;
    const hBar = new THREE.Mesh(
      new THREE.BoxGeometry(winW - 3, 1.1, 1.3),
      materials.houseTrim
    );
    hBar.position.set(0, hy, 1.65);
    winGroup.add(hBar);
  }

  root.add(winGroup);
}

/**
 * Builds the matching 5-sided octagonal house bay behind the deck:
 * - Center facet: large 72" French patio doors opening directly onto the porch
 * - Left & Right 45-degree adjacent walls: large tall matching windows filling almost the entire
 *   wall width (leaving narrow corner casings so deck posts sit freestanding a few inches away)
 * - Left & Right perpendicular bay side walls: tall flanking windows
 * - Main rear house volume behind the bay + subtle octagonal cornice/hipped roof cap
 */
function buildOctagonalHouseFacade(
  root: THREE.Group,
  layout: DeckGeometryData,
  materials: MaterialLibrary
): void {
  const { DECK_Y } = DECK_CONSTANTS;
  const { houseBay } = layout;
  const bv = houseBay.bayVertices; // 6 vertices from left main -> left corner -> front-left -> front-right -> right corner -> right main

  const foundH = DECK_Y - 1.5;
  const wallH = 136;
  const totalWallTopY = foundH + wallH;

  // 1. Extruded 5-Sided Octagonal House Bay Volume (Foundation + Siding)
  const bayShape = new THREE.Shape();
  bayShape.moveTo(bv[0].x, -bv[0].z);
  for (let i = 1; i < bv.length; i++) {
    bayShape.lineTo(bv[i].x, -bv[i].z);
  }
  bayShape.closePath();

  const bayFoundGeo = new THREE.ExtrudeGeometry(bayShape, { depth: foundH, bevelEnabled: false });
  bayFoundGeo.rotateX(-Math.PI / 2);
  const bayFound = new THREE.Mesh(bayFoundGeo, materials.foundation);
  bayFound.castShadow = true;
  bayFound.receiveShadow = true;
  root.add(bayFound);

  const bayWallGeo = new THREE.ExtrudeGeometry(bayShape, { depth: wallH, bevelEnabled: false });
  bayWallGeo.rotateX(-Math.PI / 2);
  bayWallGeo.translate(0, foundH, 0);
  // Normalize UVs on extruded bay walls so clapboard siding planks run cleanly horizontally
  const bPos = bayWallGeo.getAttribute('position');
  const bUv = bayWallGeo.getAttribute('uv');
  for (let i = 0; i < bPos.count; i++) {
    const px = bPos.getX(i);
    const py = bPos.getY(i);
    const pz = bPos.getZ(i);
    bUv.setXY(i, (px + pz) / 96, (py - foundH) / 56);
  }
  bUv.needsUpdate = true;

  const bayWall = new THREE.Mesh(bayWallGeo, materials.siding);
  bayWall.castShadow = true;
  bayWall.receiveShadow = true;
  root.add(bayWall);

  // Crisp vertical white corner trim boards at all 4 outer octagonal bay corners (narrow casings!)
  const cornerBoardGeo = new THREE.BoxGeometry(5.5, wallH + 2, 5.5);
  for (const idx of [1, 2, 3, 4]) {
    const pt = bv[idx];
    const cb = new THREE.Mesh(cornerBoardGeo, materials.houseTrim);
    cb.position.set(pt.x, foundH + wallH / 2, pt.z);
    cb.rotation.y = idx === 1 || idx === 4 ? 0 : Math.PI / 4;
    cb.castShadow = true;
    cb.receiveShadow = true;
    root.add(cb);
  }

  // Subtle bay cornice fascia & low-profile octagonal hip roof cap (kept tight so Plan View stays clear)
  const corniceShape = new THREE.Shape();
  const cornicePts = offsetBayPolyline(bv, 6.0, false);
  corniceShape.moveTo(cornicePts[0].x, -cornicePts[0].z);
  for (let i = 1; i < cornicePts.length; i++) {
    corniceShape.lineTo(cornicePts[i].x, -cornicePts[i].z);
  }
  corniceShape.closePath();

  const corniceGeo = new THREE.ExtrudeGeometry(corniceShape, { depth: 6.5, bevelEnabled: false });
  corniceGeo.rotateX(-Math.PI / 2);
  corniceGeo.translate(0, totalWallTopY - 2, 0);
  const corniceMesh = new THREE.Mesh(corniceGeo, materials.houseTrim);
  corniceMesh.castShadow = true;
  root.add(corniceMesh);

  // Subtle dark standing-seam/shingle roof lid atop the bay cornice
  const roofGeo = new THREE.ExtrudeGeometry(corniceShape, {
    depth: 10,
    bevelEnabled: true,
    bevelThickness: 12,
    bevelSize: -16,
    bevelSegments: 1,
  });
  roofGeo.rotateX(-Math.PI / 2);
  roofGeo.translate(0, totalWallTopY + 4.5, 0);
  const roofMesh = new THREE.Mesh(roofGeo, materials.houseRoof);
  roofMesh.castShadow = true;
  root.add(roofMesh);

  // 2. Main Rear House Body Behind the 5-Sided Bay (z <= houseBay.mainWallZ)
  const mainHouseW = houseBay.outerHalfW * 2 + 190;
  const mainHouseD = 96;
  const mainZ = houseBay.mainWallZ - mainHouseD / 2;

  const mainFound = new THREE.Mesh(
    new THREE.BoxGeometry(mainHouseW, foundH, mainHouseD),
    materials.foundation
  );
  mainFound.position.set(0, foundH / 2, mainZ);
  mainFound.receiveShadow = true;
  root.add(mainFound);

  const mainWall = new THREE.Mesh(
    new THREE.BoxGeometry(mainHouseW, wallH + 22, mainHouseD),
    materials.siding
  );
  mainWall.position.set(0, foundH + (wallH + 22) / 2, mainZ);
  mainWall.castShadow = true;
  mainWall.receiveShadow = true;
  root.add(mainWall);

  // Water-table trim band on main house wall
  const mainTrim = new THREE.Mesh(
    new THREE.BoxGeometry(mainHouseW + 2, 3.5, 2.2),
    materials.houseTrim
  );
  mainTrim.position.set(0, foundH, houseBay.mainWallZ + 0.8);
  root.add(mainTrim);

  // 3. Large Centered French Patio Door on the Bay's Center Front Wall (z = houseBay.frontZ)
  const doorW = 68;
  const doorH = 82;
  const doorBaseY = DECK_Y + 0.8;
  const doorZ = houseBay.frontZ;

  const casingMesh = new THREE.Mesh(
    new THREE.BoxGeometry(doorW + 8, doorH + 6, 2.4),
    materials.houseTrim
  );
  casingMesh.position.set(0, doorBaseY + doorH / 2 + 2, doorZ + 0.8);
  casingMesh.castShadow = true;
  casingMesh.receiveShadow = true;
  root.add(casingMesh);

  const glassMesh = new THREE.Mesh(
    new THREE.BoxGeometry(doorW - 4, doorH - 4, 1.0),
    materials.glass
  );
  glassMesh.position.set(0, doorBaseY + doorH / 2, doorZ + 1.6);
  root.add(glassMesh);

  const centerStile = new THREE.Mesh(
    new THREE.BoxGeometry(3.4, doorH - 2, 2.4),
    materials.houseTrim
  );
  centerStile.position.set(0, doorBaseY + doorH / 2, doorZ + 1.55);
  root.add(centerStile);

  const botKick = new THREE.Mesh(
    new THREE.BoxGeometry(doorW - 2, 12, 2.3),
    materials.houseTrim
  );
  botKick.position.set(0, doorBaseY + 6, doorZ + 1.55);
  root.add(botKick);

  for (const side of [-1, 1]) {
    const cx = side * (doorW / 4);
    const vMuntin = new THREE.Mesh(
      new THREE.BoxGeometry(1.1, doorH - 14, 1.2),
      materials.houseTrim
    );
    vMuntin.position.set(cx, doorBaseY + 12 + (doorH - 14) / 2, doorZ + 1.85);
    root.add(vMuntin);

    const handle = new THREE.Mesh(
      new THREE.BoxGeometry(1.0, 6.5, 2.2),
      materials.brass
    );
    handle.position.set(side * 4.2, doorBaseY + 37, doorZ + 2.7);
    root.add(handle);

    // Exterior brass sconce mounted on the narrow trim pier flanking the French doors
    const sx = side * 38.2;
    const sy = doorBaseY + 64;
    const backplate = new THREE.Mesh(
      new THREE.BoxGeometry(3.6, 8.2, 1.4),
      materials.brass
    );
    backplate.position.set(sx, sy, doorZ + 1.2);
    root.add(backplate);

    const lantern = new THREE.Mesh(
      new THREE.CylinderGeometry(2.6, 2.0, 7.8, 6),
      materials.brass
    );
    lantern.position.set(sx, sy - 1.2, doorZ + 4.1);
    root.add(lantern);
  }
  for (let row = 1; row <= 3; row++) {
    const hy = doorBaseY + 12 + ((doorH - 16) * row) / 4;
    const hMuntin = new THREE.Mesh(
      new THREE.BoxGeometry(doorW - 4, 1.1, 1.2),
      materials.houseTrim
    );
    hMuntin.position.set(0, hy, doorZ + 1.85);
    root.add(hMuntin);
  }

  // 4. Large Tall Matching Windows on the Two 45-Degree Adjacent Octagonal Bay Walls!
  //    These span almost the full 69" angled walls, leaving only narrow corner trim casings
  //    between the French doors and adjacent windows.
  const tallWinH = 74;
  const tallWinBaseY = doorBaseY + 8;
  addBayWindowOnFacet(root, bv[1], bv[2], 50, tallWinH, tallWinBaseY, materials);
  addBayWindowOnFacet(root, bv[3], bv[4], 50, tallWinH, tallWinBaseY, materials);

  // 5. Flanking Tall Windows on the Two Perpendicular Side Facets of the 5-Sided House Bay
  addBayWindowOnFacet(root, bv[0], bv[1], 30, tallWinH, tallWinBaseY, materials);
  addBayWindowOnFacet(root, bv[4], bv[5], 30, tallWinH, tallWinBaseY, materials);

  // 6. Concrete Pier Footings beneath all structural 4x4 posts
  const pierGeo = new THREE.CylinderGeometry(4.0, 4.6, 2.0, 18);
  const pierPts: Vec2[] = [
    ...layout.postVertices,
    { x: layout.stairLeftX, z: layout.frontPostZ },
    { x: layout.stairRightX, z: layout.frontPostZ },
    { x: layout.stairLeftX, z: layout.stairBottomPostZ },
    { x: layout.stairRightX, z: layout.stairBottomPostZ },
  ];
  for (const pt of pierPts) {
    const pier = new THREE.Mesh(pierGeo, materials.concretePier);
    pier.position.set(pt.x, 1.0, pt.z);
    pier.receiveShadow = true;
    pier.castShadow = true;
    root.add(pier);
  }
}
