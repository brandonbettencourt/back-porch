import * as THREE from 'three';
import {
  type CodeComplianceMetrics,
  DECK_CONSTANTS,
  type RailingConfig,
} from '../types';
import {
  computePostPlacements,
  createMiteredProfileGeometry,
  createRakedProfileGeometry,
  type DeckGeometryData,
  getPostExtentAlongDirection,
  type PostPlacement,
  type ProfilePoint2D,
  type Vec2,
} from '../geometry/deckLayout';
import {
  BALUSTER_SPECS,
  computeCodeCompliantSpacing,
  computeComplianceMetrics,
  createBalusterGeometry,
  getActiveNeckAlongRail,
} from '../geometry/balusterProfiles';
import {
  createPostCapGeometry,
  createRailMountedFinialGeometry,
  getBottomRailProfile,
  getContinuousCapRailProfile,
  getMoldedTopRailProfile,
  getSubRailProfile,
} from '../geometry/railingProfiles';
import type { MaterialLibrary } from './materials';

export interface RailingBuildResult {
  group: THREE.Group;
  metrics: CodeComplianceMetrics;
  dispose: () => void;
}

interface HorizontalSpan {
  name: string;
  start: Vec2;
  end: Vec2;
  startPost: PostPlacement;
  endPost: PostPlacement;
  /** Miter angle for Option 2 continuous cap rail at start */
  capStartMiter: number;
  /** Miter angle for Option 2 continuous cap rail at end */
  capEndMiter: number;
  /** If true, Option 2 cap rail butts squarely into startPost face instead of running over it */
  capButtStart: boolean;
  /** If true, Option 2 cap rail butts squarely into endPost face instead of running over it */
  capButtEnd: boolean;
  /** Whether this is a main 6-ft bay facet used as the reference span in HUD */
  isMainFacet: boolean;
}

/**
 * Computes the largest safe offset `t` along a rail centerline from a post's center
 * such that a rail of width `railWidth` embeds cleanly into the rotated 3.5"x3.5" post
 * without leaving an angled air gap or protruding through the back/sides of the post.
 */
function computeSafeRailEmbedOffset(
  postRotationY: number,
  dirFromPost: Vec2,
  railWidth: number = DECK_CONSTANTS.POST_SIZE,
  postSize: number = DECK_CONSTANTS.POST_SIZE
): number {
  const h = postSize / 2 - 0.02; // slight 0.02" margin against coplanar z-fighting
  const w = railWidth / 2;
  const c = Math.cos(postRotationY);
  const s = Math.sin(postRotationY);
  const lx = Math.abs(dirFromPost.x * c - dirFromPost.z * s);
  const lz = Math.abs(dirFromPost.x * s + dirFromPost.z * c);

  // Fold angle into [0, PI/4] by taking major/minor axis components
  const cosPhi = Math.max(lx, lz);
  const sinPhi = Math.min(lx, lz);

  if (sinPhi < 1e-4) {
    return h - 0.15;
  }
  const limA = (h - w * sinPhi) / cosPhi;
  const limB = (h - w * cosPhi) / sinPhi;
  return Math.max(0.0, Math.min(limA, limB));
}

/**
 * Creates a hairline 3D miter seam accent right along a 22.5° or 45° miter plane
 * so the user can visually verify the exact miter alignment centered over the vertex post.
 */
function createMiterSeamLine(
  profile: ProfilePoint2D[],
  vertex: Vec2,
  tangent: Vec2,
  normal: Vec2,
  miterAngle: number,
  baseY: number,
  material: THREE.LineBasicMaterial
): THREE.Line {
  const tanM = Math.tan(miterAngle);
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i <= profile.length; i++) {
    const p = profile[i % profile.length];
    const tOff = p.u * tanM;
    pts.push(
      new THREE.Vector3(
        vertex.x + p.u * normal.x + tOff * tangent.x,
        p.y + baseY + 0.015,
        vertex.z + p.u * normal.z + tOff * tangent.z
      )
    );
  }
  const geo = new THREE.BufferGeometry().setFromPoints(pts);
  return new THREE.Line(geo, material);
}

/**
 * Dynamically builds the complete deck railing system (structural posts, post caps,
 * horizontal & stair rails, mitered continuous cap rails, and code-compliant lathe balusters).
 */
export function buildRailingSystem(
  layout: DeckGeometryData,
  config: RailingConfig,
  materials: MaterialLibrary
): RailingBuildResult {
  const group = new THREE.Group();
  group.name = 'DynamicRailingSystem';

  const geometriesToDispose: THREE.BufferGeometry[] = [];
  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometriesToDispose.push(g);
    return g;
  };

  const mat = materials.railingFinishes[config.finish];
  const {
    DECK_Y,
    RAIL_HEIGHT,
    POST_SIZE,
    BOTTOM_RAIL_GAP,
    MOLDED_RAIL_HEIGHT,
    SUB_RAIL_HEIGHT,
    CAP_EDGE_THICKNESS,
    STAIR_RISERS,
    STAIR_TREAD_RUN,
  } = DECK_CONSTANTS;
  const proudExtension = config.proudPostHeight; // 1.5" (Low), 3.0" (Medium), or 5.0" (Tall)

  const railTopY = DECK_Y + RAIL_HEIGHT; // 57.6"
  const bottomRailY = DECK_Y + BOTTOM_RAIL_GAP; // 25.1"
  const capBottomY = railTopY - CAP_EDGE_THICKNESS; // 56.35"
  const subRailBottomY = capBottomY - SUB_RAIL_HEIGHT; // 54.85"
  const moldedRailBottomY = railTopY - MOLDED_RAIL_HEIGHT; // 54.85"

  const isContinuousCap = config.railingStyle === 'continuous-cap';
  const proudStairPosts =
    !isContinuousCap || config.stairNewelTreatment === 'proud-step-down';

  // 1. Compute all structural 4x4 post placements
  const posts = computePostPlacements(layout, config.postOrientation);
  const postById = new Map(posts.map((p) => [p.id, p]));

  // Stair slope geometry (rise / run: 5.4" / 13.5" = 0.40 gentle porch rake)
  const riserH = DECK_Y / STAIR_RISERS;
  const stairSlope = riserH / STAIR_TREAD_RUN;
  const halfCap = config.capWidth / 2;
  const zTopStairPost = layout.frontPostZ;
  const zStairElbow = zTopStairPost + halfCap * Math.tan(Math.PI / 8) + 1.6;
  const zBotStairStart = layout.stairBottomPostZ - POST_SIZE / 2;
  const proudBotHalf = (proudStairPosts ? config.proudPostSize : POST_SIZE) / 2;
  // Measure bottom proud stair newel reveal from the exact height where the raked rail meets its back face
  const bottomStairRailHitTopY =
    railTopY - Math.max(0, layout.stairBottomPostZ - proudBotHalf - zTopStairPost) * stairSlope;
  // In Continuous Return mode, rake runs strictly from zStairElbow to zBotStairStart
  const bottomStairCapBottomY = capBottomY - Math.max(0, zBotStairStart - zStairElbow) * stairSlope;

  const getEffectivePostWidth = (post: PostPlacement): number => {
    if (post.kind === 'wall' || post.kind === 'corner') {
      return !isContinuousCap ? config.proudPostSize : POST_SIZE;
    }
    return proudStairPosts ? config.proudPostSize : POST_SIZE;
  };

  // Shared post cap geometry (sized cleanly to either 3.5" bare 4x4 or 5.5" boxed sleeve)
  const postCapGeo = trackGeo(createPostCapGeometry(config.postCapStyle, config.proudPostSize));

  const addPostBox = (
    w: number,
    h: number,
    x: number,
    yCenter: number,
    z: number,
    rotY: number
  ) => {
    if (h <= 0.01) return;
    const g = trackGeo(new THREE.BoxGeometry(w, h, w));
    const uv = g.getAttribute('uv');
    for (let i = 0; i < uv.count; i++) {
      uv.setXY(i, uv.getX(i) * (w / 8.75), uv.getY(i) * (h / 32));
    }
    uv.needsUpdate = true;
    const m = new THREE.Mesh(g, mat);
    m.position.set(x, yCenter, z);
    m.rotation.y = rotY;
    m.castShadow = true;
    m.receiveShadow = true;
    group.add(m);
  };

  // 2. Build all structural 4x4 posts (bare 3.5" throughout, or sleeved to 5.5" box newel above deck)
  for (const post of posts) {
    let topY: number;
    let hasCap = false;

    if (post.kind === 'wall' || post.kind === 'corner') {
      if (isContinuousCap) {
        topY = capBottomY; // Cut flush under continuous over-the-top cap rail
        hasCap = false;
      } else {
        topY = railTopY + proudExtension;
        hasCap = true;
      }
    } else if (post.kind === 'corner-stair') {
      // Front octagonal corner posts P2 & P3 act as upper stair newels
      if (proudStairPosts) {
        topY = railTopY + proudExtension;
        hasCap = true;
      } else {
        topY = capBottomY;
        hasCap = false;
      }
    } else {
      // stair-bottom
      if (proudStairPosts) {
        topY = bottomStairRailHitTopY + proudExtension;
        hasCap = true;
      } else {
        topY = bottomStairCapBottomY;
        hasCap = false;
      }
    }

    const effW = getEffectivePostWidth(post);
    const isSleeved = effW > POST_SIZE + 0.05;

    if (!isSleeved) {
      const postH = topY - post.baseY;
      addPostBox(POST_SIZE, postH, post.pos.x, post.baseY + postH / 2, post.pos.z, post.rotationY);
    } else if (post.kind === 'stair-bottom') {
      // Bottom stair newel sits on landing pad: full-height 5.5" box sleeve + base trim plinth
      const postH = topY - post.baseY;
      addPostBox(effW, postH, post.pos.x, post.baseY + postH / 2, post.pos.z, post.rotationY);
      addPostBox(effW + 0.6, 3.2, post.pos.x, post.baseY + 1.6, post.pos.z, post.rotationY);
      addPostBox(effW + 0.32, 0.4, post.pos.x, post.baseY + 3.4, post.pos.z, post.rotationY);
    } else {
      // Deck perimeter / upper stair post: existing bare 3.5" 4x4 stays exposed below the deck,
      // while the 5.5" boxed trim sleeve + 6.1" base plinth sits on top of the deck boards
      // (showing the real-world edge overhang & below-deck step-in trade-off)
      const lowerH = DECK_Y - post.baseY;
      addPostBox(POST_SIZE, lowerH, post.pos.x, post.baseY + lowerH / 2, post.pos.z, post.rotationY);

      const upperH = topY - DECK_Y;
      addPostBox(effW, upperH, post.pos.x, DECK_Y + upperH / 2, post.pos.z, post.rotationY);
      // Classic boxed-newel base plinth collar resting on Sapele picture-frame decking
      addPostBox(effW + 0.6, 3.2, post.pos.x, DECK_Y + 1.6, post.pos.z, post.rotationY);
      addPostBox(effW + 0.32, 0.4, post.pos.x, DECK_Y + 3.4, post.pos.z, post.rotationY);
    }

    if (hasCap) {
      const capMesh = new THREE.Mesh(postCapGeo, mat);
      capMesh.position.set(post.pos.x, topY, post.pos.z);
      capMesh.rotation.y = post.rotationY;
      capMesh.castShadow = true;
      capMesh.receiveShadow = true;
      group.add(capMesh);
    }
  }

  // 2b. Highlight any exposed 45° square post corner poking out past a < 4.95" continuous cap rail
  const postDiagMin = POST_SIZE * Math.SQRT2; // 4.95"
  if (isContinuousCap && config.capWidth < postDiagMin - 1e-3) {
    const overhang = (postDiagMin - config.capWidth) / 2;
    const leg = Math.min(POST_SIZE, overhang * Math.SQRT2 + 0.08);
    const half = POST_SIZE / 2;
    const pad = 0.045;
    const wedgeH = 1.65;

    const exposedCorners: Array<{ postId: string; sx: number; sz: number }> = [
      { postId: 'corner-1', sx: -1, sz: 1 }, // Left outer bay corner
      { postId: 'corner-4', sx: 1, sz: 1 }, // Right outer bay corner
    ];
    if (!proudStairPosts) {
      exposedCorners.push(
        { postId: 'corner-2', sx: 1, sz: -1 }, // Left stair elbow (inside corner)
        { postId: 'corner-3', sx: -1, sz: -1 } // Right stair elbow (inside corner)
      );
    }

    for (const c of exposedCorners) {
      const p = postById.get(c.postId);
      if (!p) continue;
      const ax = c.sx * (half + pad);
      const az = c.sz * (half + pad);
      const bx = c.sx * (half + pad - leg);
      const bz = az;
      const cx2 = ax;
      const cz2 = c.sz * (half + pad - leg);

      // Map world (dx, dz) -> Shape (dx, -dz) so rotateX(-PI/2) maps extrude +Z -> world +Y
      const shape = new THREE.Shape();
      shape.moveTo(ax, -az);
      shape.lineTo(bx, -bz);
      shape.lineTo(cx2, -cz2);
      shape.closePath();

      const wGeo = trackGeo(
        new THREE.ExtrudeGeometry(shape, { depth: wedgeH, bevelEnabled: false })
      );
      wGeo.rotateX(-Math.PI / 2);
      const wMesh = new THREE.Mesh(wGeo, materials.cornerWarning);
      wMesh.position.set(p.pos.x, capBottomY - wedgeH + 0.06, p.pos.z);
      group.add(wMesh);
    }
  }

  // 3. Define the 4 horizontal perimeter railing spans (full front octagonal face P2->P3 is open stairs!)
  const MITER_22_5 = Math.PI / 8;
  const MITER_NEG_22_5 = -Math.PI / 8;

  const p0 = postById.get('wall-0')!;
  const p1 = postById.get('corner-1')!;
  const p2 = postById.get('corner-2')!;
  const p3 = postById.get('corner-3')!;
  const p4 = postById.get('corner-4')!;
  const p5 = postById.get('wall-5')!;
  const stairBotL = postById.get('stair-bottom-left')!;
  const stairBotR = postById.get('stair-bottom-right')!;

  const spans: HorizontalSpan[] = [
    {
      name: 'Left Return',
      start: p0.pos,
      end: p1.pos,
      startPost: p0,
      endPost: p1,
      capStartMiter: 0,
      capEndMiter: MITER_22_5,
      capButtStart: false,
      capButtEnd: false,
      isMainFacet: true,
    },
    {
      name: 'Left Diagonal',
      start: p1.pos,
      end: p2.pos,
      startPost: p1,
      endPost: p2,
      capStartMiter: MITER_22_5,
      capEndMiter: proudStairPosts ? 0 : MITER_NEG_22_5,
      capButtStart: false,
      capButtEnd: proudStairPosts,
      isMainFacet: false,
    },
    {
      name: 'Right Diagonal',
      start: p3.pos,
      end: p4.pos,
      startPost: p3,
      endPost: p4,
      capStartMiter: proudStairPosts ? 0 : MITER_NEG_22_5,
      capEndMiter: MITER_22_5,
      capButtStart: proudStairPosts,
      capButtEnd: false,
      isMainFacet: false,
    },
    {
      name: 'Right Return',
      start: p4.pos,
      end: p5.pos,
      startPost: p4,
      endPost: p5,
      capStartMiter: MITER_22_5,
      capEndMiter: 0,
      capButtStart: false,
      capButtEnd: false,
      isMainFacet: false,
    },
  ];

  // Prepare cross-section profiles
  const bottomProfile = getBottomRailProfile(config.bottomRailProfile, config.subRailWidth);
  const moldedTopProfile = getMoldedTopRailProfile();
  const subRailProfile = getSubRailProfile(config.subRailWidth);
  const capRailProfile = getContinuousCapRailProfile(
    config.capWidth,
    config.capCrownAndKerfs
  );

  // Prepare shared high-segment turned baluster geometry for horizontal spans
  const balusterSpec = BALUSTER_SPECS[config.balusterProfile];
  const { alongRail: neckAlongRail } = getActiveNeckAlongRail(
    balusterSpec,
    config.ovalOrientation
  );
  // Balusters run from inside bottom rail (bottomRailY + 1.48) up to underside of top/sub rail
  const balusterBaseY = bottomRailY + 1.48;
  const balusterTopY = isContinuousCap ? subRailBottomY : moldedRailBottomY;
  const balusterHeight = balusterTopY - balusterBaseY; // ~28.27"
  const horizBalusterGeo = trackGeo(
    createBalusterGeometry(balusterSpec, config.ovalOrientation, balusterHeight)
  );

  const allClearSpans: number[] = [];
  let mainFacetClearSpan = 56.0;
  const horizBalusterMatrices: THREE.Matrix4[] = [];
  const dummy = new THREE.Object3D();

  // 4. Build horizontal rails & code-compliant balusters for all 4 perimeter spans
  for (const span of spans) {
    const dx = span.end.x - span.start.x;
    const dz = span.end.z - span.start.z;
    const centerDist = Math.hypot(dx, dz);
    const T: Vec2 = { x: dx / centerDist, z: dz / centerDist };
    const negT: Vec2 = { x: -T.x, z: -T.z };
    const N: Vec2 = { x: -T.z, z: T.x };

    const startPostW = getEffectivePostWidth(span.startPost);
    const endPostW = getEffectivePostWidth(span.endPost);

    // Safe rail embed start/end so between-post rails never leave angled wedge gaps
    const startRailEmbed = computeSafeRailEmbedOffset(
      span.startPost.rotationY,
      T,
      config.subRailWidth,
      startPostW
    );
    const endRailEmbed = computeSafeRailEmbedOffset(
      span.endPost.rotationY,
      negT,
      config.subRailWidth,
      endPostW
    );
    const railStart: Vec2 = {
      x: span.start.x + T.x * startRailEmbed,
      z: span.start.z + T.z * startRailEmbed,
    };
    const railEnd: Vec2 = {
      x: span.end.x - T.x * endRailEmbed,
      z: span.end.z - T.z * endRailEmbed,
    };

    // Bottom rail (between posts)
    const botGeo = trackGeo(
      createMiteredProfileGeometry(bottomProfile, railStart, railEnd, 0, 0, 1 / 28, bottomRailY)
    );
    const botMesh = new THREE.Mesh(botGeo, mat);
    botMesh.castShadow = true;
    botMesh.receiveShadow = true;
    group.add(botMesh);

    if (!isContinuousCap) {
      // Option 1: 3.5" Molded Architectural Top Rail running BETWEEN posts (no corner miters)
      const topGeo = trackGeo(
        createMiteredProfileGeometry(
          moldedTopProfile,
          railStart,
          railEnd,
          0,
          0,
          1 / 28,
          moldedRailBottomY
        )
      );
      const topMesh = new THREE.Mesh(topGeo, mat);
      topMesh.castShadow = true;
      topMesh.receiveShadow = true;
      group.add(topMesh);
    } else {
      // Option 2A: Structural Sub-Rail running between posts directly below the cap rail
      const subGeo = trackGeo(
        createMiteredProfileGeometry(
          subRailProfile,
          railStart,
          railEnd,
          0,
          0,
          1 / 28,
          subRailBottomY
        )
      );
      const subMesh = new THREE.Mesh(subGeo, mat);
      subMesh.castShadow = true;
      subMesh.receiveShadow = true;
      group.add(subMesh);

      // Option 2B: Continuous Over-the-Top Cap Rail with exact 22.5° miters centered over corner posts
      // At freestanding end posts (wall-0 and wall-5), extend cap flush to the post's outer back face
      const halfPost = POST_SIZE / 2;
      const isFreeEndStart = span.startPost.kind === 'wall';
      const isFreeEndEnd = span.endPost.kind === 'wall';
      const buttStartOff = computeSafeRailEmbedOffset(
        span.startPost.rotationY,
        T,
        Math.min(config.capWidth, startPostW),
        startPostW
      );
      const buttEndOff = computeSafeRailEmbedOffset(
        span.endPost.rotationY,
        negT,
        Math.min(config.capWidth, endPostW),
        endPostW
      );

      const capStart: Vec2 = span.capButtStart
        ? { x: span.start.x + T.x * buttStartOff, z: span.start.z + T.z * buttStartOff }
        : isFreeEndStart
          ? { x: span.start.x - T.x * halfPost, z: span.start.z - T.z * halfPost }
          : span.start;
      const capEnd: Vec2 = span.capButtEnd
        ? { x: span.end.x - T.x * buttEndOff, z: span.end.z - T.z * buttEndOff }
        : isFreeEndEnd
          ? { x: span.end.x + T.x * halfPost, z: span.end.z + T.z * halfPost }
          : span.end;

      const capGeo = trackGeo(
        createMiteredProfileGeometry(
          capRailProfile,
          capStart,
          capEnd,
          span.capStartMiter,
          span.capEndMiter,
          1 / 28,
          capBottomY,
          0.015
        )
      );
      const capMesh = new THREE.Mesh(capGeo, mat);
      capMesh.castShadow = true;
      capMesh.receiveShadow = true;
      group.add(capMesh);

      // Add crisp miter joint seam line at octagonal corners & stair continuous returns
      if (span.capEndMiter !== 0 && !span.capButtEnd) {
        const seam = createMiterSeamLine(
          capRailProfile,
          capEnd,
          T,
          N,
          span.capEndMiter,
          capBottomY,
          materials.seamAccent
        );
        trackGeo(seam.geometry);
        group.add(seam);
      }
    }

    // Automatic 4" Sphere Code-Compliant Baluster Placement along clear span between post faces
    const startExt = getPostExtentAlongDirection(span.startPost.rotationY, T, startPostW).centerHit;
    const endExt = getPostExtentAlongDirection(span.endPost.rotationY, negT, endPostW).centerHit;
    const clearSpan = centerDist - startExt - endExt;

    if (clearSpan > 0) {
      allClearSpans.push(clearSpan);
      if (span.isMainFacet) {
        mainFacetClearSpan = clearSpan;
      }

      const spacing = computeCodeCompliantSpacing(clearSpan, neckAlongRail);
      // Local X of baluster maps to rail tangent T: in Three.js rotateY(theta) maps +X to (cos(theta), 0, -sin(theta))
      const balusterRotY = Math.atan2(-T.z, T.x);

      for (const offset of spacing.positions) {
        const distFromStart = startExt + offset;
        const bx = span.start.x + T.x * distFromStart;
        const bz = span.start.z + T.z * distFromStart;

        dummy.position.set(bx, balusterBaseY, bz);
        dummy.rotation.set(0, balusterRotY, 0);
        dummy.updateMatrix();
        horizBalusterMatrices.push(dummy.matrix.clone());
      }
    }
  }

  if (horizBalusterMatrices.length > 0) {
    const instancedHoriz = new THREE.InstancedMesh(
      horizBalusterGeo,
      mat,
      horizBalusterMatrices.length
    );
    for (let i = 0; i < horizBalusterMatrices.length; i++) {
      instancedHoriz.setMatrixAt(i, horizBalusterMatrices[i]);
    }
    instancedHoriz.instanceMatrix.needsUpdate = true;
    instancedHoriz.castShadow = true;
    instancedHoriz.receiveShadow = true;
    group.add(instancedHoriz);
  }

  // 5. Build Left and Right Raked Stair Railings + Balusters directly from corner posts P2 and P3
  buildStairRailings(
    group,
    layout,
    config,
    mat,
    materials.seamAccent,
    p2,
    stairBotL,
    p3,
    stairBotR,
    {
      railTopY,
      bottomRailY,
      capBottomY,
      subRailBottomY,
      moldedRailBottomY,
      stairSlope,
      isContinuousCap,
      proudStairPosts,
      bottomProfile,
      moldedTopProfile,
      subRailProfile,
      capRailProfile,
      neckAlongRail,
      balusterSpec,
      trackGeo,
      allClearSpans,
    }
  );

  // 6. Compute Live HUD Code Compliance Metrics
  const metrics = computeComplianceMetrics(config, mainFacetClearSpan, allClearSpans);

  return {
    group,
    metrics,
    dispose: () => {
      for (const g of geometriesToDispose) {
        g.dispose();
      }
    },
  };
}

interface StairBuildContext {
  railTopY: number;
  bottomRailY: number;
  capBottomY: number;
  subRailBottomY: number;
  moldedRailBottomY: number;
  stairSlope: number;
  isContinuousCap: boolean;
  proudStairPosts: boolean;
  bottomProfile: ProfilePoint2D[];
  moldedTopProfile: ProfilePoint2D[];
  subRailProfile: ProfilePoint2D[];
  capRailProfile: ProfilePoint2D[];
  neckAlongRail: number;
  balusterSpec: (typeof BALUSTER_SPECS)[keyof typeof BALUSTER_SPECS];
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T;
  allClearSpans: number[];
}

function buildStairRailings(
  group: THREE.Group,
  _layout: DeckGeometryData,
  config: RailingConfig,
  mat: THREE.MeshStandardMaterial,
  seamMat: THREE.LineBasicMaterial,
  topL: PostPlacement,
  botL: PostPlacement,
  topR: PostPlacement,
  botR: PostPlacement,
  ctx: StairBuildContext
): void {
  const { POST_SIZE, CAP_EDGE_THICKNESS } = DECK_CONSTANTS;
  const halfPost = POST_SIZE / 2;
  const stairPostW = ctx.proudStairPosts ? config.proudPostSize : POST_SIZE;
  const stairHalfPost = stairPostW / 2;
  const halfCap = config.capWidth / 2;
  const stairPairs: Array<{ top: PostPlacement; bot: PostPlacement; isRight: boolean }> = [
    { top: topL, bot: botL, isRight: false },
    { top: topR, bot: botR, isRight: true },
  ];

  // Clear horizontal run between upper corner stair post and lower stair newel
  const topExtentZ = getPostExtentAlongDirection(topL.rotationY, { x: 0, z: 1 }, stairPostW).centerHit;
  const clearHorizRun = botL.pos.z - topL.pos.z - topExtentZ - stairHalfPost;
  const stairSpacing = computeCodeCompliantSpacing(clearHorizRun, ctx.neckAlongRail);
  ctx.allClearSpans.push(clearHorizRun, clearHorizRun);

  // Raked balusters sit slightly taller vertically because the rail slopes across their width
  const stairBalBaseOffset = 1.45;
  const stairBalTopOffset = ctx.isContinuousCap
    ? ctx.subRailBottomY - ctx.bottomRailY
    : ctx.moldedRailBottomY - ctx.bottomRailY;
  const stairBalHeight = stairBalTopOffset - stairBalBaseOffset + 1.0;
  const stairBalGeo = ctx.trackGeo(
    createBalusterGeometry(ctx.balusterSpec, config.ovalOrientation, stairBalHeight)
  );

  // Optional plinth-mounted finial for the 2 flat bottom stair return pads in Continuous Throughout mode
  const bottomRailFinialGeo =
    ctx.isContinuousCap && !ctx.proudStairPosts && config.continuousBottomFinial !== 'none'
      ? ctx.trackGeo(
          createRailMountedFinialGeometry(
            config.continuousBottomFinial,
            config.capWidth,
            config.capCrownAndKerfs
          )
        )
      : null;

  const stairBalMatrices: THREE.Matrix4[] = [];
  const stairDummy = new THREE.Object3D();

  for (const { top, bot, isRight } of stairPairs) {
    const x = top.pos.x;
    const zTopPost = top.pos.z;
    const zBotPost = bot.pos.z;
    const topEmbed = computeSafeRailEmbedOffset(
      top.rotationY,
      { x: 0, z: 1 },
      config.subRailWidth,
      stairPostW
    );
    const zStartRail = zTopPost + topEmbed;
    const zEndRail = zBotPost - stairHalfPost + 0.15;
    const zElbow = zTopPost + halfCap * Math.tan(Math.PI / 8) + 1.6;
    const zBotStart = zBotPost - halfPost;

    // In Continuous Return mode, pitch breaks cleanly at zElbow and levels out at zBotStart
    // so the cap rail, sub-rail, bottom rail, and balusters stay 100% strictly parallel!
    const isContinuousReturn = ctx.isContinuousCap && !ctx.proudStairPosts;
    const dropAt = (z: number) =>
      isContinuousReturn
        ? Math.min(Math.max(0, z - zElbow), Math.max(0, zBotStart - zElbow)) * ctx.stairSlope
        : Math.max(0, z - zTopPost) * ctx.stairSlope;

    // Raked bottom rail (between upper corner stair post and lower stair newel)
    const botStart3 = new THREE.Vector3(x, ctx.bottomRailY - dropAt(zStartRail), zStartRail);
    const botEnd3 = new THREE.Vector3(x, ctx.bottomRailY - dropAt(zEndRail), zEndRail);
    const rakedBotGeo = ctx.trackGeo(
      createRakedProfileGeometry(ctx.bottomProfile, botStart3, botEnd3, 1 / 28)
    );
    const rakedBotMesh = new THREE.Mesh(rakedBotGeo, mat);
    rakedBotMesh.castShadow = true;
    rakedBotMesh.receiveShadow = true;
    group.add(rakedBotMesh);

    if (!ctx.isContinuousCap) {
      // Option 1: Raked 3.5" molded top rail between proud stair newels
      const topStart3 = new THREE.Vector3(
        x,
        ctx.moldedRailBottomY - dropAt(zStartRail),
        zStartRail
      );
      const topEnd3 = new THREE.Vector3(x, ctx.moldedRailBottomY - dropAt(zEndRail), zEndRail);
      const rakedTopGeo = ctx.trackGeo(
        createRakedProfileGeometry(ctx.moldedTopProfile, topStart3, topEnd3, 1 / 28)
      );
      const rakedTopMesh = new THREE.Mesh(rakedTopGeo, mat);
      rakedTopMesh.castShadow = true;
      rakedTopMesh.receiveShadow = true;
      group.add(rakedTopMesh);
    } else if (ctx.proudStairPosts) {
      // Option 2 (Proud Stair Posts): raked sub-rail + raked cap rail between proud stair posts
      const subStart3 = new THREE.Vector3(x, ctx.subRailBottomY - dropAt(zStartRail), zStartRail);
      const subEnd3 = new THREE.Vector3(x, ctx.subRailBottomY - dropAt(zEndRail), zEndRail);
      const rakedSubGeo = ctx.trackGeo(
        createRakedProfileGeometry(ctx.subRailProfile, subStart3, subEnd3, 1 / 28)
      );
      const rakedSubMesh = new THREE.Mesh(rakedSubGeo, mat);
      rakedSubMesh.castShadow = true;
      rakedSubMesh.receiveShadow = true;
      group.add(rakedSubMesh);

      const capStart3 = new THREE.Vector3(x, ctx.capBottomY - dropAt(zStartRail), zStartRail);
      const capEnd3 = new THREE.Vector3(x, ctx.capBottomY - dropAt(zEndRail), zEndRail);
      const rakedCapGeo = ctx.trackGeo(
        createRakedProfileGeometry(ctx.capRailProfile, capStart3, capEnd3, 1 / 28)
      );
      const rakedCapMesh = new THREE.Mesh(rakedCapGeo, mat);
      rakedCapMesh.castShadow = true;
      rakedCapMesh.receiveShadow = true;
      group.add(rakedCapMesh);
    } else {
      // Option 2 (Continuous Throughout Down Steps):
      // 1) Horizontal -22.5° mitered top elbow over flush corner post P2/P3
      const MITER_NEG_22_5 = -Math.PI / 8;
      const yBotCap = ctx.capBottomY - dropAt(zBotStart);
      const yBotSub = ctx.subRailBottomY - dropAt(zBotStart);

      // Short level sub-rail connector from P2/P3 out to zElbow
      const levelSubGeo = ctx.trackGeo(
        createMiteredProfileGeometry(
          ctx.subRailProfile,
          { x, z: zStartRail },
          { x, z: zElbow },
          0,
          0,
          1 / 28,
          ctx.subRailBottomY
        )
      );
      const levelSubMesh = new THREE.Mesh(levelSubGeo, mat);
      levelSubMesh.castShadow = true;
      levelSubMesh.receiveShadow = true;
      group.add(levelSubMesh);

      // Raked sub-rail strictly parallel directly beneath the continuous raked cap rail
      const rakedSubGeo = ctx.trackGeo(
        createRakedProfileGeometry(
          ctx.subRailProfile,
          new THREE.Vector3(x, ctx.subRailBottomY, zElbow),
          new THREE.Vector3(x, yBotSub, zBotStart + 0.15),
          1 / 28
        )
      );
      const rakedSubMesh = new THREE.Mesh(rakedSubGeo, mat);
      rakedSubMesh.castShadow = true;
      rakedSubMesh.receiveShadow = true;
      group.add(rakedSubMesh);

      const elbowGeo = ctx.trackGeo(
        isRight
          ? createMiteredProfileGeometry(
              ctx.capRailProfile,
              { x, z: zElbow },
              { x, z: zTopPost },
              0,
              MITER_NEG_22_5,
              1 / 28,
              ctx.capBottomY,
              0.015
            )
          : createMiteredProfileGeometry(
              ctx.capRailProfile,
              { x, z: zTopPost },
              { x, z: zElbow },
              MITER_NEG_22_5,
              0,
              1 / 28,
              ctx.capBottomY,
              0.015
            )
      );
      const elbowMesh = new THREE.Mesh(elbowGeo, mat);
      elbowMesh.castShadow = true;
      elbowMesh.receiveShadow = true;
      group.add(elbowMesh);

      // Hairline 22.5° miter seam over corner post P2/P3
      const seam = createMiterSeamLine(
        ctx.capRailProfile,
        { x, z: zTopPost },
        isRight ? { x: 0, z: -1 } : { x: 0, z: 1 },
        isRight ? { x: 1, z: 0 } : { x: -1, z: 0 },
        MITER_NEG_22_5,
        ctx.capBottomY,
        seamMat
      );
      ctx.trackGeo(seam.geometry);
      group.add(seam);

      // 2) Raked continuous over-the-top stair cap rail from zElbow down to zBotStart
      const rakedCapGeo = ctx.trackGeo(
        createRakedProfileGeometry(
          ctx.capRailProfile,
          new THREE.Vector3(x, ctx.capBottomY, zElbow),
          new THREE.Vector3(x, yBotCap, zBotStart),
          1 / 28
        )
      );
      const rakedCapMesh = new THREE.Mesh(rakedCapGeo, mat);
      rakedCapMesh.castShadow = true;
      rakedCapMesh.receiveShadow = true;
      group.add(rakedCapMesh);

      // Crisp pitch-break seam lines at top elbow (zElbow) and bottom landing return (zBotStart)
      const stairTangent = isRight ? { x: 0, z: -1 } : { x: 0, z: 1 };
      const stairNormal = isRight ? { x: 1, z: 0 } : { x: -1, z: 0 };
      const topPitchSeam = createMiterSeamLine(
        ctx.capRailProfile,
        { x, z: zElbow },
        stairTangent,
        stairNormal,
        0,
        ctx.capBottomY,
        seamMat
      );
      ctx.trackGeo(topPitchSeam.geometry);
      group.add(topPitchSeam);

      const botPitchSeam = createMiterSeamLine(
        ctx.capRailProfile,
        { x, z: zBotStart },
        stairTangent,
        stairNormal,
        0,
        yBotCap,
        seamMat
      );
      ctx.trackGeo(botPitchSeam.geometry);
      group.add(botPitchSeam);

      // 3) Horizontal over-the-post return landing cap over the flush bottom stair newel
      const zBotEnd = zBotPost + halfPost + 0.75;
      const botCapGeo = ctx.trackGeo(
        createMiteredProfileGeometry(
          ctx.capRailProfile,
          { x, z: zBotStart },
          { x, z: zBotEnd },
          0,
          0,
          1 / 28,
          yBotCap
        )
      );
      const botCapMesh = new THREE.Mesh(botCapGeo, mat);
      botCapMesh.castShadow = true;
      botCapMesh.receiveShadow = true;
      group.add(botCapMesh);

      // 4) Optional plinth-mounted finial centered over each bottom stair post's flat return cap
      if (bottomRailFinialGeo) {
        const finialMesh = new THREE.Mesh(bottomRailFinialGeo, mat);
        finialMesh.position.set(x, yBotCap + CAP_EDGE_THICKNESS, zBotPost);
        finialMesh.castShadow = true;
        finialMesh.receiveShadow = true;
        group.add(finialMesh);
      }
    }

    // Stair balusters (local X runs along stair Z axis => rotateY(PI/2))
    for (const offset of stairSpacing.positions) {
      const bz = zTopPost + topExtentZ + offset;
      const by = ctx.bottomRailY - dropAt(bz) + stairBalBaseOffset - 0.4;
      stairDummy.position.set(x, by, bz);
      stairDummy.rotation.set(0, Math.PI / 2, 0);
      stairDummy.updateMatrix();
      stairBalMatrices.push(stairDummy.matrix.clone());
    }
  }

  if (stairBalMatrices.length > 0) {
    const instancedStair = new THREE.InstancedMesh(
      stairBalGeo,
      mat,
      stairBalMatrices.length
    );
    for (let i = 0; i < stairBalMatrices.length; i++) {
      instancedStair.setMatrixAt(i, stairBalMatrices[i]);
    }
    instancedStair.instanceMatrix.needsUpdate = true;
    instancedStair.castShadow = true;
    instancedStair.receiveShadow = true;
    group.add(instancedStair);
  }
}
