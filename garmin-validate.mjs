// Cross-validation: camera (HR60) vs Garmin FIT export, same session.
// Metric: absolute error at peak and at 60 s, drop error, agreement within 5 bpm.
import { readFileSync } from "node:fs";

export function validateAgainstGarmin(cameraSession, seriesPath = new URL("./treino/series.json", import.meta.url)) {
  const series = JSON.parse(readFileSync(seriesPath, "utf8")).map((r) => ({
    ...r,
    dt: new Date(r.t + "Z"),
  }));
  const t0 = new Date(cameraSession.date);
  const nearest = (target) =>
    series.reduce((best, r) =>
      Math.abs(r.dt - target) < Math.abs(best.dt - target) ? r : best,
    );
  const g0 = nearest(t0);
  const g60 = nearest(new Date(t0.getTime() + 60_000));
  const garminDrop = g0.hr - g60.hr;
  return {
    camera: { peakBpm: cameraSession.peakBpm, bpmAt60s: cameraSession.bpmAt60s, dropBpm: cameraSession.dropBpm },
    garmin: { hrAtStart: g0.hr, hrAt60s: g60.hr, dropBpm: garminDrop, startSampleAt: g0.t, sample60At: g60.t },
    error: {
      peakBpm: cameraSession.peakBpm - g0.hr,
      at60sBpm: cameraSession.bpmAt60s - g60.hr,
      dropBpm: cameraSession.dropBpm - garminDrop,
    },
    agreementWithin5Bpm: {
      peak: Math.abs(cameraSession.peakBpm - g0.hr) <= 5,
      at60s: Math.abs(cameraSession.bpmAt60s - g60.hr) <= 5,
      drop: Math.abs(cameraSession.dropBpm - garminDrop) <= 5,
    },
    note: "Single-session comparison. Camera peak may miss the first seconds while the signal stabilizes; treat as a metric to track across sessions, not a verdict.",
  };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const session = { date: "2026-12-12T18:43:51-03:00", peakBpm: 89, bpmAt60s: 71, dropBpm: 18 };
  console.log(JSON.stringify(validateAgainstGarmin(session), null, 2));
}
