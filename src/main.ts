import './style.css';
import { DEFAULT_CONFIG } from './types';
import { DeckVisualizer } from './scene/DeckVisualizer';
import { initControls } from './ui/controls';

const viewport = document.getElementById('viewport');
if (!viewport) {
  throw new Error('Viewport element #viewport not found');
}

let visualizer: DeckVisualizer | null = null;

const controls = initControls(DEFAULT_CONFIG, {
  onConfigChange: (config) => {
    visualizer?.updateConfig(config);
  },
  onCameraPreset: (preset) => {
    visualizer?.goToPreset(preset);
  },
});

visualizer = new DeckVisualizer(viewport, DEFAULT_CONFIG, {
  onMetricsChange: (metrics) => {
    controls.updateMetrics(metrics);
  },
  onPresetChange: (preset) => {
    controls.setActivePreset(preset);
  },
  onCornerPinUpdate: (pin) => {
    controls.updateCornerPin(pin);
  },
});
