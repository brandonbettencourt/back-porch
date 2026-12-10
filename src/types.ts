export type RailingStyle = 'proud-posts' | 'continuous-cap';
export type PostCapStyle = 'standard' | 'ball-finial' | 'artichoke-1738' | 'artichoke-1739';
export type ProudPostHeight = 1.5 | 3.0 | 5.0;
export type ProudPostSize = 3.5 | 5.5;
export type ContinuousBottomFinial = 'none' | 'ball-finial' | 'artichoke-1738' | 'artichoke-1739';
export type PostOrientation = 'bisected' | 'square';
export type StairNewelTreatment = 'proud-step-down' | 'continuous-return';
export type BalusterProfileId =
  | 'square-1-3-8-turned'
  | 'square-1-3-8-plain'
  | 'square-1-5-8'
  | 'square-1-3-4'
  | 'square-2-0'
  | 'ms-designer-3'
  | 'square-2-1-2'
  | 'oval-2x3';
export type OvalOrientation = 'wide-out' | 'narrow-out';
export type BottomRailProfile = 'flat' | 'crowned-12';
export type FinishOption = 'crisp-white' | 'warm-cream' | 'natural-sapele';
export type CameraPresetId = 'yard' | 'on-deck' | 'corner-miter' | 'plan';

export interface RailingConfig {
  railingStyle: RailingStyle;
  postCapStyle: PostCapStyle;
  proudPostHeight: ProudPostHeight; // 1.5" (Low), 3.0" (Medium), or 5.0" (Tall, default)
  proudPostSize: ProudPostSize; // 3.5" existing bare 4x4 or 5.5" sleeved box newel (for comparison)
  continuousBottomFinial: ContinuousBottomFinial; // Optional finial on the 2 flat bottom stair pads in Continuous Throughout mode
  postOrientation: PostOrientation;
  stairNewelTreatment: StairNewelTreatment;
  capWidth: number; // 3.5 to 6.0 in 0.25 increments
  subRailWidth: number; // 2.5 to 3.5 in 0.25 increments (controls reveal against 3.5" post & balusters)
  capCrownAndKerfs: boolean;
  balusterProfile: BalusterProfileId;
  ovalOrientation: OvalOrientation;
  bottomRailProfile: BottomRailProfile;
  finish: FinishOption;
}

export interface BalusterSpec {
  id: BalusterProfileId;
  label: string;
  shortLabel: string;
  /** Width of square/rectangular block along major axis (inches) */
  blockMajor: number;
  /** Width of square/rectangular block along minor axis (inches) */
  blockMinor: number;
  /** Narrowest turned neck diameter along major axis (inches) */
  neckMajor: number;
  /** Narrowest turned neck diameter along minor axis (inches) */
  neckMinor: number;
  /** Widest urn/vase belly diameter along major axis (inches) */
  bellyMajor: number;
  /** Widest urn/vase belly diameter along minor axis (inches) */
  bellyMinor: number;
  isOval: boolean;
  /** Optional explicit top/bottom square flat heights (inches), e.g., 6" flats on Vintage Woodworks D328 */
  topBlockHeight?: number;
  bottomBlockHeight?: number;
  /** Style variant for lathe silhouette */
  latheVariant:
    | 'plain-square'
    | 'colonial-vase'
    | 'colonial'
    | 'ms-designer'
    | 'estate'
    | 'oval-colonial';
}

export interface CodeComplianceMetrics {
  blockSizeLabel: string;
  neckDiameterLabel: string;
  neckAlongRail: number;
  centerToCenter: number;
  maxClearGap: number;
  overallMaxClearGap: number;
  capOverhangPerSide: number;
  capOverhangLabel: string;
  cornerExposedOverhang: number;
  subRailRevealLabel: string;
  totalBalusters: number;
  compliant: boolean;
}

/** Baseline representing the current existing porch (Monterey White, square 4x4 posts, proud standard caps, 1-3/8" spindles, flat bottom rail) */
export const EXISTING_CONDITION_CONFIG: RailingConfig = {
  railingStyle: 'proud-posts',
  postCapStyle: 'standard',
  proudPostHeight: 5.0,
  proudPostSize: 3.5,
  continuousBottomFinial: 'none',
  postOrientation: 'square',
  stairNewelTreatment: 'proud-step-down',
  capWidth: 5.0,
  subRailWidth: 3.0,
  capCrownAndKerfs: true,
  balusterProfile: 'square-1-3-8-turned',
  ovalOrientation: 'wide-out',
  bottomRailProfile: 'flat',
  finish: 'warm-cream',
};

/** Proposed upgrade preset (Monterey White, square 4x4 posts, 5.0" continuous crowned cap rail throughout down the steps, 2.75" revealed sub-rail, MS-Designer 3" / 2-1/4" actual, 12° water-shedding bottom rail) */
export const UPGRADE_PROPOSAL_CONFIG: RailingConfig = {
  railingStyle: 'continuous-cap',
  postCapStyle: 'standard',
  proudPostHeight: 5.0,
  proudPostSize: 3.5,
  continuousBottomFinial: 'none',
  postOrientation: 'square',
  stairNewelTreatment: 'continuous-return',
  capWidth: 5.0,
  subRailWidth: 2.75,
  capCrownAndKerfs: true,
  balusterProfile: 'ms-designer-3',
  ovalOrientation: 'wide-out',
  bottomRailProfile: 'crowned-12',
  finish: 'warm-cream',
};

export const DEFAULT_CONFIG: RailingConfig = { ...UPGRADE_PROPOSAL_CONFIG };

export const DECK_CONSTANTS = {
  /** Elevation of top of deck boards above grass lawn (inches) — 4 gentle risers x 5.4" (21.6") */
  DECK_Y: 21.6,
  /** Deck board thickness (5/4 Sapele) */
  DECK_BOARD_THICKNESS: 1.0,
  /** Rim joist / fascia height below deck boards */
  RIM_HEIGHT: 7.5,
  /** Structural 4x4 actual dimension */
  POST_SIZE: 3.5,
  /** Guardrail finished top height above deck surface */
  RAIL_HEIGHT: 36,
  /** Bottom rail clear gap above deck surface (under 4" sphere code) */
  BOTTOM_RAIL_GAP: 3.5,
  /** Bottom rail height */
  BOTTOM_RAIL_HEIGHT: 1.75,
  /** Option 1 proud post extension above top rail */
  PROUD_POST_EXTENSION: 5.0,
  /** Option 2 structural sub-rail height */
  SUB_RAIL_HEIGHT: 1.5,
  /** Option 2 cap rail edge thickness */
  CAP_EDGE_THICKNESS: 1.25,
  /** Option 1 molded top rail total height */
  MOLDED_RAIL_HEIGHT: 2.75,
  /** Distance from outer deck picture-frame edge to post centerline */
  POST_INSET: 2.5,
  /** Width of picture-frame border boards */
  PICTURE_FRAME_WIDTH: 5.5,
  /** Center front facet length along post centerline (7' 4" — calibrated to 14' interior room w/ 2x4 walls = 14' 10" ext) */
  FRONT_SPAN: 88,
  /** Side and angled facet lengths along post centerline (5' 0" — calibrated to 178" / 14' 10" exterior bay width) */
  SIDE_SPAN: 60.1,
  /** Clear stair opening width spanning the entire front octagonal face between corner posts P2 and P3 */
  STAIR_CLEAR_WIDTH: 84.5,
  /** Number of stair risers (21.6 / 4 = 5.4" gentle rise, 3 descending steps) */
  STAIR_RISERS: 4,
  /** Horizontal tread run per step (generous 13.5" deep steps) */
  STAIR_TREAD_RUN: 13.5,
  /** Maximum clear gap strictly under 4" IRC sphere rule */
  MAX_CODE_GAP: 3.875,
  /** Z coordinate of the 5-sided octagonal house bay's center French-door wall (~5' 1" clear deck depth) */
  HOUSE_BAY_FRONT_Z: 41.5,
  /** Half-width of the house bay's center French-door facet (82" exterior = French doors + casings) */
  HOUSE_BAY_FRONT_HALF_W: 41.0,
  /** Z coordinate of freestanding end railing posts P0 and P5 (closest post corner is >2.1" tangent-clear of house casings & 3.5" clear of wall) */
  END_POST_Z: 4.5,
} as const;
