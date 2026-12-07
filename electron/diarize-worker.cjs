// Runs in its own process (so the app never freezes): who spoke when.
// Input (message): { wavPath, segModel, embModel, threshold, numSpeakers }
// Output (message): { ok: true, turns: [{ start, end, speaker }] } | { ok: false, error }
process.on('message', (job) => {
  try {
    const sherpa = require('sherpa-onnx-node');
    const sd = new sherpa.OfflineSpeakerDiarization({
      segmentation: { pyannote: { model: job.segModel }, numThreads: job.threads || 4 },
      embedding: { model: job.embModel, numThreads: job.threads || 4 },
      clustering: { numClusters: job.numSpeakers > 0 ? job.numSpeakers : -1, threshold: job.threshold ?? 0.5 },
      minDurationOn: 0.3,
      minDurationOff: 0.5,
    });
    const wave = sherpa.readWave(job.wavPath, false); // false: Electron forbids external buffers
    const turns = sd.process(wave.samples).map((s) => ({ start: s.start, end: s.end, speaker: s.speaker }));
    process.send({ ok: true, turns });
  } catch (err) {
    process.send({ ok: false, error: String(err && err.message ? err.message : err) });
  }
});
