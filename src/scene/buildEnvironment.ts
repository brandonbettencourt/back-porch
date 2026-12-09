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
 * Helper: creates an extruded flat horizontal deck board clipped cleanly to the
 * convex 5-sided half-octagon interior between z0 and z1.
 */
function createTrapezoidBoardGeometry(
  z0: number,
  z1: number,
  xHalfAtZ0: number,
  xHalfAtZ1: number,
  yBottom: number,
  thickness: number
): THREE.BufferGeometry {
  // Build Shape in (x, z) then rotate into XZ plane!
  // Note: rotating Shape(x, y) by -PI/2 around X maps (x, y, z_extrude) -> (x, z_extrude, -y).
  // So pass -z as shape Y so that after rotateX(-PI/2) it lands at +z!
  const shape = new THREE.Shape();
  shape.moveTo(-xHalfAtZ0, -z0);
  shape.lineTo(xHalfAtZ0, -z0);
  shape.lineTo(xHalfAtZ1, -z1);
  shape.lineTo(-xHalfAtZ1, -z1);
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

/**
 * Builds the entire static architectural context:
 * - Grass lawn + soft contact shadow beneath deck + bluestone stair landing pad
 * - 5-sided half-octagon Sapele deck (clipped field boards + 22.5°-mitered picture-frame border)
 * - Recessed rim joists, fascia, joists/sub-deck shadow cavity
 * - 5-riser / 4-tread centered front stairs with Sapele treads & closed trim stringers
 * - House back wall with clapboard siding, foundation, French patio door, colonial windows, sconces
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
  shadowPoly.closePath();
  const aoGeo = new THREE.ShapeGeometry(shadowPoly);
  aoGeo.rotateX(-Math.PI / 2);
  const aoMat = new THREE.MeshBasicMaterial({
    color: 0x1e2816,
    transparent: true,
    opacity: 0.32,
    depthWrite: false,
  });
  const aoMesh = new THREE.Mesh(aoGeo, aoMat);
  aoMesh.position.y = 0.08;
  root.add(aoMesh);

  // 2. Dark sub-deck backing plane (creates crisp dark gaps between Sapele deck boards)
  const subDeckShape = new THREE.Shape();
  const rimOut = layout.rimOuterVertices;
  subDeckShape.moveTo(rimOut[0].x, -rimOut[0].z);
  for (let i = 1; i < rimOut.length; i++) {
    subDeckShape.lineTo(rimOut[i].x, -rimOut[i].z);
  }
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

  // 3. Rim Joists / Fascia Band around all 5 facets (recessed behind post outer faces so lower
  //    4x4 post shafts clearly extend down past the deck rim joist!)
  const rimCenter = offsetBayPolyline(layout.postVertices, -1.625);
  const rimProfile = getFlatBoardProfile(1.75, RIM_HEIGHT, 0.04);
  const rimY = DECK_Y - DECK_BOARD_THICKNESS - RIM_HEIGHT;
  for (let i = 0; i < 5; i++) {
    const f = layout.facets[i];
    const geo = createMiteredProfileGeometry(
      rimProfile,
      rimCenter[i],
      rimCenter[i + 1],
      f.startMiterAngle,
      f.endMiterAngle,
      1 / 36,
      rimY
    );
    const mesh = new THREE.Mesh(geo, materials.sapeleRim);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    root.add(mesh);
  }

  // Structural girder beam visible beneath the deck joists (adds real deck framing depth)
  const beamGeo = new THREE.BoxGeometry(layout.outerHalfWidth * 1.55, 7.5, 3.5);
  const beamMesh = new THREE.Mesh(beamGeo, materials.sapeleRim);
  beamMesh.position.set(0, rimY + 1.2, 54);
  beamMesh.castShadow = true;
  beamMesh.receiveShadow = true;
  root.add(beamMesh);

  // 4. 5-Sided Mitered Sapele Picture-Frame Border running cleanly along all 5 outer edges
  const borderCenterOffset = POST_INSET - PICTURE_FRAME_WIDTH / 2; // 2.5 - 2.75 = -0.25"
  const borderCenter = offsetBayPolyline(layout.postVertices, borderCenterOffset);
  const borderProfile = getFlatBoardProfile(PICTURE_FRAME_WIDTH, DECK_BOARD_THICKNESS, 0.07);
  const deckBoardY = DECK_Y - DECK_BOARD_THICKNESS;

  for (let i = 0; i < 5; i++) {
    const f = layout.facets[i];
    const geo = createMiteredProfileGeometry(
      borderProfile,
      borderCenter[i],
      borderCenter[i + 1],
      f.startMiterAngle,
      f.endMiterAngle,
      1 / 36,
      deckBoardY,
      0.03
    );
    const mesh = new THREE.Mesh(geo, materials.sapeleBorder);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    root.add(mesh);
  }

  // 5. Sapele Field Deck Boards clipped cleanly inside the 5-sided picture-frame border
  const innerVerts = layout.innerBorderVertices;
  const innerHalfW = Math.abs(innerVerts[0].x);
  const innerSideZ = innerVerts[1].z;
  const innerFrontZ = innerVerts[2].z;
  const boardGap = 0.2;
  const boardWidth = 5.5;
  const boardPitch = boardWidth + boardGap;

  const getInnerHalfWidthAtZ = (z: number): number => {
    if (z <= innerSideZ) return innerHalfW - 0.16;
    const t = (z - innerSideZ) / Math.max(0.001, innerFrontZ - innerSideZ);
    const frontHalf = Math.abs(innerVerts[2].x);
    return innerHalfW - t * (innerHalfW - frontHalf) - 0.16;
  };

  let boardIdx = 0;
  for (let z = 0.25; z < innerFrontZ - 0.35; z += boardPitch) {
    const z0 = z;
    const z1 = Math.min(z + boardWidth, innerFrontZ - 0.2);
    if (z1 - z0 < 0.8) break;

    // Split board if it crosses the diagonal bend `innerSideZ` for exact polygonal fit
    const segments: [number, number][] =
      z0 < innerSideZ && z1 > innerSideZ
        ? [
            [z0, innerSideZ],
            [innerSideZ, z1],
          ]
        : [[z0, z1]];

    for (const [sz0, sz1] of segments) {
      const w0 = getInnerHalfWidthAtZ(sz0);
      const w1 = getInnerHalfWidthAtZ(sz1);
      if (w0 <= 1 || w1 <= 1) continue;

      const bGeo = createTrapezoidBoardGeometry(
        sz0,
        sz1,
        w0,
        w1,
        deckBoardY,
        DECK_BOARD_THICKNESS
      );
      // Subtle board-to-board UV offset so wood grain never looks tiled
      const uv = bGeo.getAttribute('uv');
      const uShift = ((boardIdx * 0.37) % 1) * 1.5;
      const vShift = ((boardIdx * 0.23) % 1) * 0.8;
      for (let k = 0; k < uv.count; k++) {
        uv.setXY(k, uv.getX(k) + uShift, uv.getY(k) + vShift);
      }
      uv.needsUpdate = true;

      const mesh = new THREE.Mesh(bGeo, materials.sapeleDeck);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      root.add(mesh);
    }
    boardIdx++;
  }

  // 6. Front-Centered 48"-Wide Stairs (5 risers = 7.2" rise, 4 descending treads)
  buildStairs(root, layout, materials, STAIR_CLEAR_WIDTH, STAIR_RISERS, STAIR_TREAD_RUN);

  // 7. Architectural House Back Wall Context (z <= 0)
  buildHouseFacade(root, layout, materials);

  return root;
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
  const numTreads = risers - 1; // 4 treads below deck level
  const stairStartZ = layout.frontOuterZ;

  // Build 4 descending treads (each made of two 5.5" Sapele boards with a subtle bullnose overhang)
  const boardDepth = (treadRun - 0.25) / 2;
  const nosing = 0.75;

  for (let i = 0; i < numTreads; i++) {
    const treadTopY = DECK_Y - (i + 1) * riserH;
    const treadStartZ = stairStartZ + i * treadRun;

    // Back tread board & front bullnose tread board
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

    // Crisp white/sapele solid riser board beneath each step
    const rGeo = new THREE.BoxGeometry(stairWidth - 0.2, riserH - DECK_BOARD_THICKNESS, 0.85);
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
  const botRiserGeo = new THREE.BoxGeometry(stairWidth - 0.5, riserH - DECK_BOARD_THICKNESS - 0.05, 0.85);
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
  // Shape is in (Z_local, Y_local), extruded along +X_local? Actually default is (X, Y) extruded +Z.
  // Rotate -PI/2 around Y so shape X -> +Z, shape Y -> +Y, depth Z -> -X.
  stringerGeo.rotateY(-Math.PI / 2);

  for (const side of [-1, 1]) {
    const sMesh = new THREE.Mesh(stringerGeo, materials.sapeleRim);
    const xPos = side < 0 ? -stairWidth / 2 : stairWidth / 2 + stringerThickness;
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

function buildHouseFacade(
  root: THREE.Group,
  layout: DeckGeometryData,
  materials: MaterialLibrary
): void {
  const { DECK_Y } = DECK_CONSTANTS;
  const houseW = layout.outerHalfWidth * 2 + 120; // Wide backdrop framing the bay
  const houseD = 96;
  const foundH = DECK_Y - 2;
  const wallH = 148;

  // Concrete / masonry foundation base
  const foundGeo = new THREE.BoxGeometry(houseW, foundH, houseD);
  const foundMesh = new THREE.Mesh(foundGeo, materials.foundation);
  foundMesh.position.set(0, foundH / 2, -houseD / 2);
  foundMesh.receiveShadow = true;
  foundMesh.castShadow = true;
  root.add(foundMesh);

  // Main clapboard siding house body
  const wallGeo = new THREE.BoxGeometry(houseW, wallH, houseD);
  const wallMesh = new THREE.Mesh(wallGeo, materials.siding);
  wallMesh.position.set(0, foundH + wallH / 2, -houseD / 2);
  wallMesh.receiveShadow = true;
  wallMesh.castShadow = true;
  root.add(wallMesh);

  // Crisp water-table trim band between foundation and siding
  const bandGeo = new THREE.BoxGeometry(houseW + 2, 3.5, 2.2);
  const bandMesh = new THREE.Mesh(bandGeo, materials.houseTrim);
  bandMesh.position.set(0, foundH, 0.8);
  root.add(bandMesh);

  // Subtle frieze & roofline cornice (kept tight at z <= 8 so Top-Down Plan View stays unobstructed)
  const eaveGeo = new THREE.BoxGeometry(houseW + 10, 6, 10);
  const eaveMesh = new THREE.Mesh(eaveGeo, materials.houseTrim);
  eaveMesh.position.set(0, foundH + wallH - 3, 4);
  eaveMesh.castShadow = true;
  root.add(eaveMesh);

  // Centered French Patio Door opening onto the deck (72" wide x 82" tall)
  const doorW = 72;
  const doorH = 82;
  const doorBaseY = DECK_Y + 1;

  // Outer casing frame
  const casingGeo = new THREE.BoxGeometry(doorW + 9, doorH + 6, 2.2);
  const casingMesh = new THREE.Mesh(casingGeo, materials.houseTrim);
  casingMesh.position.set(0, doorBaseY + doorH / 2 + 2, 0.8);
  casingMesh.castShadow = true;
  casingMesh.receiveShadow = true;
  root.add(casingMesh);

  // Dark glass door recess
  const glassGeo = new THREE.BoxGeometry(doorW - 4, doorH - 4, 1.0);
  const glassMesh = new THREE.Mesh(glassGeo, materials.glass);
  glassMesh.position.set(0, doorBaseY + doorH / 2, 1.55);
  root.add(glassMesh);

  // Center astragal & French door muntins
  const centerStile = new THREE.Mesh(
    new THREE.BoxGeometry(3.6, doorH - 2, 2.4),
    materials.houseTrim
  );
  centerStile.position.set(0, doorBaseY + doorH / 2, 1.5);
  root.add(centerStile);

  const botKick = new THREE.Mesh(
    new THREE.BoxGeometry(doorW - 2, 12, 2.3),
    materials.houseTrim
  );
  botKick.position.set(0, doorBaseY + 6, 1.5);
  root.add(botKick);

  // Horizontal & vertical glass grid muntins
  for (const side of [-1, 1]) {
    const cx = side * (doorW / 4);
    const vMuntin = new THREE.Mesh(
      new THREE.BoxGeometry(1.1, doorH - 14, 1.2),
      materials.houseTrim
    );
    vMuntin.position.set(cx, doorBaseY + 12 + (doorH - 14) / 2, 1.8);
    root.add(vMuntin);

    // Brass door handle
    const handle = new THREE.Mesh(
      new THREE.BoxGeometry(1.0, 6.5, 2.2),
      materials.brass
    );
    handle.position.set(side * 4.5, doorBaseY + 37, 2.6);
    root.add(handle);
  }
  for (let row = 1; row <= 3; row++) {
    const hy = doorBaseY + 12 + ((doorH - 16) * row) / 4;
    const hMuntin = new THREE.Mesh(
      new THREE.BoxGeometry(doorW - 4, 1.1, 1.2),
      materials.houseTrim
    );
    hMuntin.position.set(0, hy, 1.8);
    root.add(hMuntin);
  }

  // Two flanking colonial double-hung windows + warm brass exterior sconces
  const winW = 34;
  const winH = 54;
  const winCenterY = doorBaseY + 52;
  for (const side of [-1, 1]) {
    const wx = side * 78;
    const wFrame = new THREE.Mesh(
      new THREE.BoxGeometry(winW + 7, winH + 7, 2.2),
      materials.houseTrim
    );
    wFrame.position.set(wx, winCenterY, 0.8);
    wFrame.castShadow = true;
    root.add(wFrame);

    const wGlass = new THREE.Mesh(
      new THREE.BoxGeometry(winW - 2, winH - 2, 1.0),
      materials.glass
    );
    wGlass.position.set(wx, winCenterY, 1.55);
    root.add(wGlass);

    // Sash meeting rail + muntins
    const meetRail = new THREE.Mesh(
      new THREE.BoxGeometry(winW, 2.0, 2.0),
      materials.houseTrim
    );
    meetRail.position.set(wx, winCenterY, 1.6);
    root.add(meetRail);

    const vBar = new THREE.Mesh(
      new THREE.BoxGeometry(1.0, winH - 2, 1.2),
      materials.houseTrim
    );
    vBar.position.set(wx, winCenterY, 1.8);
    root.add(vBar);

    // Exterior brass sconce lantern beside French doors
    const sx = side * 46;
    const sy = doorBaseY + 62;
    const backplate = new THREE.Mesh(
      new THREE.BoxGeometry(4.5, 9.0, 1.5),
      materials.brass
    );
    backplate.position.set(sx, sy, 1.2);
    root.add(backplate);

    const lantern = new THREE.Mesh(
      new THREE.CylinderGeometry(3.2, 2.4, 9.0, 6),
      materials.brass
    );
    lantern.position.set(sx, sy - 1.5, 4.6);
    root.add(lantern);
  }

  // Concrete pier footings directly under all 4x4 structural post positions
  const pierGeo = new THREE.CylinderGeometry(4.2, 4.8, 2.2, 20);
  const pierPts: Vec2[] = [
    ...layout.postVertices,
    { x: layout.stairLeftX, z: layout.frontPostZ },
    { x: layout.stairRightX, z: layout.frontPostZ },
    { x: layout.stairLeftX, z: layout.stairBottomPostZ },
    { x: layout.stairRightX, z: layout.stairBottomPostZ },
  ];
  for (const pt of pierPts) {
    const pier = new THREE.Mesh(pierGeo, materials.concretePier);
    pier.position.set(pt.x, 1.1, pt.z);
    pier.receiveShadow = true;
    pier.castShadow = true;
    root.add(pier);
  }
}
