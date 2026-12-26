// Labels and hints are translated where they are shown.
// Two audio profiles the student can switch between to compare in the same room.
export const AUDIO_PRESETS = {
  classic: {
    label: 'Normal',
    hint: 'Simples: filtro de ruído do microfone ligado, sem detetor de voz nem filtros extra.',
    values: { autoAudio: false, vad: false, silenceRms: 0.0045, boostQuiet: false, micNoiseSuppression: true, micAutoGain: true, rumbleCutHz: 0 },
  },
  adaptive: {
    label: 'Avançado',
    hint: 'Detetor de voz, corte de zumbido, amplificação de voz baixa e adaptação automática à sala.',
    values: { autoAudio: true, vad: true, vadThreshold: 0.35, silenceRms: 0.0012, boostQuiet: true, boostMax: 20, micNoiseSuppression: false, micAutoGain: true, rumbleCutHz: 100 },
  },
};

/** Which preset the current settings match, or 'custom'. */
export function currentPreset(settings) {
  for (const [id, p] of Object.entries(AUDIO_PRESETS)) {
    if (Object.entries(p.values).every(([k, v]) => (settings[k] ?? AUDIO_PRESETS.adaptive.values[k]) === v)) return id;
  }
  return 'custom';
}
