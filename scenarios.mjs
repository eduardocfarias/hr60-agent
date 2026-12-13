// Extra real scenarios for Sentry traces: pre-workout weather check and
// honest handling of a rejected session. Same agent, same tools.
import * as Sentry from "@sentry/node";
import { readFileSync, existsSync } from "node:fs";
if (!process.env.SENTRY_DSN && existsSync(new URL("./.env", import.meta.url))) {
  for (const line of readFileSync(new URL("./.env", import.meta.url), "utf8").split("\n")) {
    const m = line.match(/^([A-Z_]+)=(.*)$/);
    if (m) process.env[m[1]] = m[2].trim();
  }
}
Sentry.init({ dsn: process.env.SENTRY_DSN, tracesSampleRate: 1.0, environment: "sentry-challenge" });
const LOCATION = { latitude: -22.9068, longitude: -43.1729, label: "Rio de Janeiro" };

async function toolGetWeather() {
  return Sentry.startSpan({ name: "execute_tool get_weather", op: "gen_ai.execute_tool",
    attributes: { "gen_ai.operation.name": "execute_tool", "gen_ai.tool.name": "get_weather", "gen_ai.tool.type": "function" } },
    async () => {
      const url = `https://api.open-meteo.com/v1/forecast?latitude=${LOCATION.latitude}&longitude=${LOCATION.longitude}` +
        `&current=temperature_2m,relative_humidity_2m,apparent_temperature&hourly=apparent_temperature,relative_humidity_2m&forecast_days=1&timezone=America%2FSao_Paulo`;
      const res = await fetch(url);
      if (!res.ok) throw new Error(`Open-Meteo HTTP ${res.status}`);
      const d = await res.json();
      return { temperatureC: d.current.temperature_2m, humidityPct: d.current.relative_humidity_2m,
        apparentTemperatureC: d.current.apparent_temperature, observedAt: d.current.time,
        hourlyApparent: d.hourly.apparent_temperature, hourlyTimes: d.hourly.time, source: "Open-Meteo" };
    });
}

// Scenario A: pre-workout check — is this a good time to train?
await Sentry.startSpan({ name: "invoke_agent HR60 Training Companion", op: "gen_ai.invoke_agent",
  attributes: { "gen_ai.operation.name": "invoke_agent", "gen_ai.agent.name": "HR60 Training Companion", "hr60.scenario": "pre-workout-check" } },
  async () => {
    const w = await toolGetWeather();
    const best = w.hourlyApparent.indexOf(Math.min(...w.hourlyApparent));
    const msg = Sentry.startSpan({ name: "reasoning pre_workout_advice", op: "gen_ai.chat",
      attributes: { "gen_ai.operation.name": "chat", "hr60.reasoning.mode": "rule-based-v0" } }, () =>
      `Pre-workout check (${LOCATION.label}, ${w.observedAt}): ${w.temperatureC} °C, humidity ${w.humidityPct}%, ` +
      `thermal sensation ${w.apparentTemperatureC} °C. ` +
      (w.apparentTemperatureC >= 30
        ? "Thermal sensation is heavy for training now: prefer shade, hydrate, keep effort moderate, warm up 3-5 minutes light. "
        : "Conditions are workable: warm up 3-5 minutes light before any vigorous effort. ") +
      `Coolest hour today by thermal sensation: ${w.hourlyTimes[best].slice(11, 16)} at ${w.hourlyApparent[best]} °C. ` +
      "General wellbeing information only, with medical clearance; never a diagnosis.");
    console.log(msg);
  });

// Scenario B: rejected session — agent must refuse to invent numbers.
await Sentry.startSpan({ name: "invoke_agent HR60 Training Companion", op: "gen_ai.invoke_agent",
  attributes: { "gen_ai.operation.name": "invoke_agent", "gen_ai.agent.name": "HR60 Training Companion", "hr60.scenario": "rejected-session", "hr60.session.date": "2026-12-12T18:48:46-03:00" } },
  async () => {
    const msg = Sentry.startSpan({ name: "reasoning rejected_session", op: "gen_ai.chat",
      attributes: { "gen_ai.operation.name": "chat", "hr60.reasoning.mode": "rule-based-v0" } }, () =>
      "Session 2026-12-12 18:48 was rejected by HR60 as an unstable reading (low light, vehicles passing behind). " +
      "No recovery number exists for this session, so none is reported. Suggestion: repeat the test with the face " +
      "well lit and a still background. Refusing to estimate is part of the design.");
    console.log("\n" + msg);
  });

await Sentry.flush(5000);
console.log("\nTwo more traces sent to Sentry project hr60-agent.");
