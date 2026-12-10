import {
  EXISTING_CONDITION_CONFIG,
  UPGRADE_PROPOSAL_CONFIG,
  type BalusterProfileId,
  type BottomRailProfile,
  type CameraPresetId,
  type CodeComplianceMetrics,
  type ContinuousBottomFinial,
  type OvalOrientation,
  type PostCapStyle,
  type ProudPostHeight,
  type ProudPostSize,
  type RailingConfig,
} from '../types';

import type { CornerWarningPinState } from '../scene/DeckVisualizer';

export interface ControlsCallbacks {
  onConfigChange: (config: RailingConfig) => void;
  onCameraPreset: (preset: CameraPresetId) => void;
}

export interface ControlsController {
  updateMetrics: (metrics: CodeComplianceMetrics) => void;
  setActivePreset: (preset: CameraPresetId | null) => void;
  updateCornerPin: (pin: CornerWarningPinState) => void;
}

function configsEqual(a: RailingConfig, b: RailingConfig): boolean {
  return (
    a.railingStyle === b.railingStyle &&
    a.postCapStyle === b.postCapStyle &&
    a.proudPostHeight === b.proudPostHeight &&
    a.proudPostSize === b.proudPostSize &&
    a.continuousBottomFinial === b.continuousBottomFinial &&
    a.postOrientation === b.postOrientation &&
    a.stairNewelTreatment === b.stairNewelTreatment &&
    a.capWidth === b.capWidth &&
    a.subRailWidth === b.subRailWidth &&
    a.capCrownAndKerfs === b.capCrownAndKerfs &&
    a.balusterProfile === b.balusterProfile &&
    a.ovalOrientation === b.ovalOrientation &&
    a.bottomRailProfile === b.bottomRailProfile
  );
}

/**
 * Wires up all floating HTML configurator controls, quick comparison presets (Current Existing
 * vs Upgrade Proposal), live IRC code & reveal HUD, camera preset buttons, keyboard shortcuts (1-4),
 * slider CSS progress syncing, and conditional switch polyfill.
 */
export function initControls(
  initialConfig: RailingConfig,
  callbacks: ControlsCallbacks
): ControlsController {
  // Conditionally load native <input type="checkbox" switch> polyfill only where unsupported
  if (!('switch' in HTMLInputElement.prototype)) {
    void import('input-switch-polyfill/input-switch-polyfill.css');
    void import('input-switch-polyfill');
  }

  const state: RailingConfig = { ...initialConfig };

  // DOM references
  const presetExistingBtn = document.getElementById('preset-existing') as HTMLButtonElement;
  const presetUpgradeBtn = document.getElementById('preset-upgrade') as HTMLButtonElement;
  const proudPostControls = document.getElementById('proud-post-controls') as HTMLDivElement;
  const continuousFinialGroup = document.getElementById('continuous-finial-group') as HTMLDivElement;
  const option2Group = document.getElementById('option2-controls') as HTMLFieldSetElement;
  const capWidthSlider = document.getElementById('cap-width-slider') as HTMLInputElement;
  const capWidthOutput = document.getElementById('cap-width-output') as HTMLOutputElement;
  const subRailWidthSlider = document.getElementById('subrail-width-slider') as HTMLInputElement;
  const subRailWidthOutput = document.getElementById('subrail-width-output') as HTMLOutputElement;
  const capCrownSwitch = document.getElementById('cap-crown-switch') as HTMLInputElement;
  const balusterSelect = document.getElementById('baluster-select') as HTMLSelectElement;
  const ovalGroup = document.getElementById('oval-orientation-group') as HTMLDivElement;

  const panel = document.getElementById('config-panel') as HTMLElement;
  const panelToggle = document.getElementById('panel-toggle') as HTMLButtonElement;

  // HUD readouts
  const hudBadge = document.getElementById('hud-compliance-badge') as HTMLElement;
  const hudBlockSize = document.getElementById('hud-block-size') as HTMLElement;
  const hudNeckDia = document.getElementById('hud-neck-dia') as HTMLElement;
  const hudOcSpacing = document.getElementById('hud-oc-spacing') as HTMLElement;
  const hudMaxGap = document.getElementById('hud-max-gap') as HTMLElement;
  const hudCapOverhang = document.getElementById('hud-cap-overhang') as HTMLElement;
  const hudSubRailReveal = document.getElementById('hud-subrail-reveal') as HTMLElement;

  const camButtons = Array.from(
    document.querySelectorAll<HTMLButtonElement>('.cam-btn[data-preset]')
  );

  // Sync slider custom properties for cross-browser filled track & accessible valuetext
  const syncSlider = (slider: HTMLInputElement, output: HTMLOutputElement) => {
    const val = parseFloat(slider.value);
    slider.style.setProperty('--attr-min', slider.min);
    slider.style.setProperty('--attr-max', slider.max);
    slider.style.setProperty('--control-value', String(val));
    slider.setAttribute('aria-valuetext', `${val.toFixed(2)} inches`);
    output.textContent = `${val.toFixed(2)}"`;
  };

  const setRadioValue = (name: string, value: string) => {
    const radios = document.querySelectorAll<HTMLInputElement>(`input[name="${name}"]`);
    radios.forEach((r) => {
      r.checked = r.value === value;
    });
  };

  // Sync contextual UI visibility and quick preset highlight
  const syncConditionalPanels = () => {
    const isOption2 = state.railingStyle === 'continuous-cap';
    option2Group.classList.toggle('is-disabled', !isOption2);
    option2Group.disabled = !isOption2;

    const hasProudPosts =
      state.railingStyle === 'proud-posts' || state.stairNewelTreatment === 'proud-step-down';
    proudPostControls.classList.toggle('is-hidden', !hasProudPosts);
    continuousFinialGroup.classList.toggle('is-hidden', hasProudPosts);

    const isOval = state.balusterProfile === 'oval-2x3';
    ovalGroup.classList.toggle('is-hidden', !isOval);

    presetExistingBtn.classList.toggle('is-active', configsEqual(state, EXISTING_CONDITION_CONFIG));
    presetUpgradeBtn.classList.toggle('is-active', configsEqual(state, UPGRADE_PROPOSAL_CONFIG));
  };

  const getRailingMode = (): 'proud-posts' | 'continuous-deck' | 'continuous-all' => {
    if (state.railingStyle === 'proud-posts') return 'proud-posts';
    return state.stairNewelTreatment === 'continuous-return'
      ? 'continuous-all'
      : 'continuous-deck';
  };

  const syncAllInputsFromState = () => {
    setRadioValue('railingMode', getRailingMode());
    setRadioValue('proudPostSize', String(state.proudPostSize));
    setRadioValue('proudPostHeight', String(state.proudPostHeight));
    setRadioValue('postCapStyle', state.postCapStyle);
    setRadioValue('continuousBottomFinial', state.continuousBottomFinial);
    setRadioValue('ovalOrientation', state.ovalOrientation);
    setRadioValue('bottomRailProfile', state.bottomRailProfile);
    capWidthSlider.value = String(state.capWidth);
    syncSlider(capWidthSlider, capWidthOutput);
    subRailWidthSlider.value = String(state.subRailWidth);
    syncSlider(subRailWidthSlider, subRailWidthOutput);
    capCrownSwitch.checked = state.capCrownAndKerfs;
    balusterSelect.value = state.balusterProfile;
  };

  const emitChange = () => {
    syncConditionalPanels();
    callbacks.onConfigChange({ ...state });
  };

  const applyPreset = (preset: RailingConfig) => {
    Object.assign(state, preset);
    syncAllInputsFromState();
    emitChange();
  };

  presetExistingBtn.addEventListener('click', () => applyPreset(EXISTING_CONDITION_CONFIG));
  presetUpgradeBtn.addEventListener('click', () => applyPreset(UPGRADE_PROPOSAL_CONFIG));

  // Wire radio groups cleanly
  const wireRadioGroup = <T extends string>(name: string, setter: (val: T) => void) => {
    const radios = document.querySelectorAll<HTMLInputElement>(`input[name="${name}"]`);
    radios.forEach((radio) => {
      radio.addEventListener('change', () => {
        if (radio.checked) {
          setter(radio.value as T);
          emitChange();
        }
      });
    });
  };

  wireRadioGroup<'proud-posts' | 'continuous-deck' | 'continuous-all'>('railingMode', (mode) => {
    if (mode === 'proud-posts') {
      state.railingStyle = 'proud-posts';
      state.stairNewelTreatment = 'proud-step-down';
    } else if (mode === 'continuous-deck') {
      state.railingStyle = 'continuous-cap';
      state.stairNewelTreatment = 'proud-step-down';
    } else {
      state.railingStyle = 'continuous-cap';
      state.stairNewelTreatment = 'continuous-return';
    }
  });
  wireRadioGroup<string>('proudPostSize', (v) => {
    state.proudPostSize = parseFloat(v) as ProudPostSize;
  });
  wireRadioGroup<string>('proudPostHeight', (v) => {
    state.proudPostHeight = parseFloat(v) as ProudPostHeight;
  });
  wireRadioGroup<PostCapStyle>('postCapStyle', (v) => {
    state.postCapStyle = v;
  });
  wireRadioGroup<ContinuousBottomFinial>('continuousBottomFinial', (v) => {
    state.continuousBottomFinial = v;
  });
  wireRadioGroup<OvalOrientation>('ovalOrientation', (v) => {
    state.ovalOrientation = v;
  });
  wireRadioGroup<BottomRailProfile>('bottomRailProfile', (v) => {
    state.bottomRailProfile = v;
  });

  // Top Cap Width range slider
  capWidthSlider.addEventListener('input', () => {
    state.capWidth = parseFloat(capWidthSlider.value);
    syncSlider(capWidthSlider, capWidthOutput);
    emitChange();
  });

  // Sub-Rail & Bottom Rail Width range slider
  subRailWidthSlider.addEventListener('input', () => {
    state.subRailWidth = parseFloat(subRailWidthSlider.value);
    syncSlider(subRailWidthSlider, subRailWidthOutput);
    emitChange();
  });

  // 3-degree Crown & Underside Drip Kerfs switch
  capCrownSwitch.addEventListener('change', () => {
    state.capCrownAndKerfs = capCrownSwitch.checked;
    emitChange();
  });

  // Baluster Profile branded select
  balusterSelect.addEventListener('change', () => {
    state.balusterProfile = balusterSelect.value as BalusterProfileId;
    emitChange();
  });

  // Collapsible panel toggle
  panelToggle.addEventListener('click', () => {
    const collapsed = panel.classList.toggle('is-collapsed');
    panelToggle.setAttribute('aria-expanded', String(!collapsed));
  });

  // Camera preset buttons
  const setActivePreset = (active: CameraPresetId | null) => {
    for (const btn of camButtons) {
      const match = btn.dataset.preset === active;
      btn.classList.toggle('is-active', match);
      btn.setAttribute('aria-pressed', String(match));
    }
  };

  for (const btn of camButtons) {
    btn.addEventListener('click', () => {
      const preset = btn.dataset.preset as CameraPresetId;
      setActivePreset(preset);
      callbacks.onCameraPreset(preset);
    });
  }

  // In-place 3D corner warning callout pin
  const cornerWarningPin = document.getElementById('corner-warning-pin') as HTMLButtonElement;
  const cornerWarningTitle = document.getElementById('corner-warning-title') as HTMLElement;
  const cornerWarningSub = document.getElementById('corner-warning-sub') as HTMLElement;

  cornerWarningPin.addEventListener('click', () => {
    setActivePreset('corner-miter');
    callbacks.onCameraPreset('corner-miter');
  });

  // Keyboard shortcuts 1-4 for quick camera preset comparisons
  const keyMap: Record<string, CameraPresetId> = {
    '1': 'yard',
    '2': 'on-deck',
    '3': 'corner-miter',
    '4': 'plan',
  };
  window.addEventListener('keydown', (e) => {
    const target = e.target as HTMLElement | null;
    if (target && ['INPUT', 'SELECT', 'TEXTAREA'].includes(target.tagName)) {
      return;
    }
    const preset = keyMap[e.key];
    if (preset) {
      setActivePreset(preset);
      callbacks.onCameraPreset(preset);
    }
  });

  syncAllInputsFromState();
  syncConditionalPanels();

  return {
    updateMetrics(metrics: CodeComplianceMetrics) {
      hudBlockSize.textContent = metrics.blockSizeLabel;
      hudNeckDia.textContent = metrics.neckDiameterLabel;
      hudOcSpacing.textContent = `${metrics.centerToCenter.toFixed(2)}" O.C. (${metrics.totalBalusters} total)`;
      hudMaxGap.textContent = `${metrics.overallMaxClearGap.toFixed(2)}" clear`;
      hudCapOverhang.textContent = metrics.capOverhangLabel;
      hudCapOverhang.classList.toggle('metric-warning', metrics.cornerExposedOverhang > 0);
      hudSubRailReveal.textContent = metrics.subRailRevealLabel;
      hudBadge.textContent = metrics.compliant
        ? `≤ 3.875" PASS`
        : `EXCEEDS 3.875"`;
    },
    setActivePreset,
    updateCornerPin(pin: CornerWarningPinState) {
      cornerWarningPin.classList.toggle('is-hidden', !pin.visible);
      if (!pin.visible) return;
      cornerWarningPin.style.left = `${pin.x.toFixed(1)}px`;
      cornerWarningPin.style.top = `${pin.y.toFixed(1)}px`;
      cornerWarningTitle.textContent = `⚠ 45° post corner exposed (+${pin.overhang.toFixed(2)}")`;
      cornerWarningSub.textContent = pin.zoomedIn
        ? 'Needs ≥ 5.00" cap to cover 4.95" post diag.'
        : 'Click to zoom in · Needs ≥ 5.00" cap';
    },
  };
}
