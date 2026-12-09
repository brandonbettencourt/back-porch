import type {
  BalusterProfileId,
  BottomRailProfile,
  CameraPresetId,
  CodeComplianceMetrics,
  FinishOption,
  OvalOrientation,
  PostOrientation,
  RailingConfig,
  RailingStyle,
  StairNewelTreatment,
} from '../types';

export interface ControlsCallbacks {
  onConfigChange: (config: RailingConfig) => void;
  onCameraPreset: (preset: CameraPresetId) => void;
}

export interface ControlsController {
  updateMetrics: (metrics: CodeComplianceMetrics) => void;
  setActivePreset: (preset: CameraPresetId | null) => void;
}

/**
 * Wires up all floating HTML configurator controls, live IRC code HUD, camera preset buttons,
 * keyboard shortcuts (1-4), slider CSS progress syncing, and conditional switch polyfill.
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
  const option2Group = document.getElementById('option2-controls') as HTMLFieldSetElement;
  const capWidthSlider = document.getElementById('cap-width-slider') as HTMLInputElement;
  const capWidthOutput = document.getElementById('cap-width-output') as HTMLOutputElement;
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

  const camButtons = Array.from(
    document.querySelectorAll<HTMLButtonElement>('.cam-btn[data-preset]')
  );

  // Sync slider custom properties for cross-browser filled track & accessible valuetext
  const syncSliderVisuals = () => {
    const val = parseFloat(capWidthSlider.value);
    capWidthSlider.style.setProperty('--attr-min', capWidthSlider.min || '3.5');
    capWidthSlider.style.setProperty('--attr-max', capWidthSlider.max || '6.0');
    capWidthSlider.style.setProperty('--control-value', String(val));
    capWidthSlider.setAttribute('aria-valuetext', `${val.toFixed(2)} inches`);
    capWidthOutput.textContent = `${val.toFixed(2)}"`;
  };

  // Sync contextual UI visibility (Option 2 panel & 2x3 Oval orientation)
  const syncConditionalPanels = () => {
    const isOption2 = state.railingStyle === 'continuous-cap';
    option2Group.classList.toggle('is-disabled', !isOption2);
    option2Group.disabled = !isOption2;

    const isOval = state.balusterProfile === 'oval-2x3';
    ovalGroup.classList.toggle('is-hidden', !isOval);
  };

  const emitChange = () => {
    syncConditionalPanels();
    callbacks.onConfigChange({ ...state });
  };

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

  wireRadioGroup<RailingStyle>('railingStyle', (v) => {
    state.railingStyle = v;
  });
  wireRadioGroup<StairNewelTreatment>('stairNewelTreatment', (v) => {
    state.stairNewelTreatment = v;
  });
  wireRadioGroup<PostOrientation>('postOrientation', (v) => {
    state.postOrientation = v;
  });
  wireRadioGroup<OvalOrientation>('ovalOrientation', (v) => {
    state.ovalOrientation = v;
  });
  wireRadioGroup<BottomRailProfile>('bottomRailProfile', (v) => {
    state.bottomRailProfile = v;
  });
  wireRadioGroup<FinishOption>('finish', (v) => {
    state.finish = v;
  });

  // Cap Width range slider
  capWidthSlider.value = String(state.capWidth);
  syncSliderVisuals();
  capWidthSlider.addEventListener('input', () => {
    state.capWidth = parseFloat(capWidthSlider.value);
    syncSliderVisuals();
    emitChange();
  });

  // 3-degree Crown & Underside Drip Kerfs switch
  capCrownSwitch.checked = state.capCrownAndKerfs;
  capCrownSwitch.addEventListener('change', () => {
    state.capCrownAndKerfs = capCrownSwitch.checked;
    emitChange();
  });

  // Baluster Profile branded select
  balusterSelect.value = state.balusterProfile;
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

  syncConditionalPanels();

  return {
    updateMetrics(metrics: CodeComplianceMetrics) {
      hudBlockSize.textContent = metrics.blockSizeLabel;
      hudNeckDia.textContent = metrics.neckDiameterLabel;
      hudOcSpacing.textContent = `${metrics.centerToCenter.toFixed(2)}" O.C. (${metrics.totalBalusters} total)`;
      hudMaxGap.textContent = `${metrics.overallMaxClearGap.toFixed(2)}" clear`;
      hudCapOverhang.textContent = metrics.capOverhangLabel;
      hudBadge.textContent = metrics.compliant
        ? `≤ 3.875" PASS`
        : `EXCEEDS 3.875"`;
    },
    setActivePreset,
  };
}
