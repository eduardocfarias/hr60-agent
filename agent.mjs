// HR60 Training Companion — agent traced with Sentry Agent Tracing.
// Eduardo's idea: fetch current temperature / humidity / thermal sensation,
// compare the heart-rate recovery drop with his personal average, and
// contextualize the result. Information only, never a diagnosis.
import * as Sentry from "@sentry/node";
import { readFileSync, existsSync } from "node:fs";

if (!process.env.SENTRY_DSN && existsSync(new URL("./.env", import.meta.url))) {
  for (const line of readFileSync(new URL("./.env", import.meta.url), "utf8").split("\n")) {
    const m = line.match(/^([A-Z_]+)=(.*)$/);
    if (m) process.env[m[1]] = m[2].trim();
  }
}

Sentry.init({
  dsn: process.env.SENTRY_DSN,
  tracesSampleRate: 1.0,
  environment: "sentry-challenge",
});

// Eduardo's real session, 2026-12-12 18:43, outdoor test with HR60Play.
const session = {
  date: "2026-12-12T18:43:51-03:00",
  activity: "outdoor training",
  peakBpm: 89,
  bpmAt60s: 71,
  dropBpm: 18,
  dropPct: 20.2,
  personalAverageDropBpm: 30,
  recordedTests: 9,
  perceivedEffort: 5,
  temperatureAtSessionC: 23.7,
  humidityAtSessionPct: 97,
  symptoms: "none",
};

// Rio de Janeiro (approximate; refined later with Eduardo's real location).
const LOCATION = { latitude: -22.9068, longitude: -43.1729, label: "Rio de Janeiro" };

async function toolGetWeather() {
  return Sentry.startSpan(
    {
      name: "execute_tool get_weather",
      op: "gen_ai.execute_tool",
      attributes: {
        "gen_ai.operation.name": "execute_tool",
        "gen_ai.tool.name": "get_weather",
        "gen_ai.tool.type": "function",
      },
    },
    async () => {
      const url =
        `https://api.open-meteo.com/v1/forecast?latitude=${LOCATION.latitude}` +
        `&longitude=${LOCATION.longitude}` +
        `&current=temperature_2m,relative_humidity_2m,apparent_temperature&timezone=America%2FSao_Paulo`;
      const res = await fetch(url);
      if (!res.ok) throw new Error(`Open-Meteo HTTP ${res.status}`);
      const data = await res.json();
      return {
        temperatureC: data.current.temperature_2m,
        humidityPct: data.current.relative_humidity_2m,
        apparentTemperatureC: data.current.apparent_temperature,
        observedAt: data.current.time,
        source: "Open-Meteo",
      };
    },
  );
}

async function toolGetHistory() {
  return Sentry.startSpan(
    {
      name: "execute_tool get_history",
      op: "gen_ai.execute_tool",
      attributes: {
        "gen_ai.operation.name": "execute_tool",
        "gen_ai.tool.name": "get_history",
        "gen_ai.tool.type": "function",
      },
    },
    async () => ({
      personalAverageDropBpm: session.personalAverageDropBpm,
      recordedTests: session.recordedTests,
      firstDropBpm: 41,
      latestDropBpm: session.dropBpm,
    }),
  );
}

function explain({ session, weather, history }) {
  const lines = [];
  lines.push(
    `Recovery drop today: ${session.dropBpm} bpm (${session.peakBpm} -> ${session.bpmAt60s}), ` +
      `personal average ${history.personalAverageDropBpm} bpm across ${history.recordedTests} tests.`,
  );
  if (weather) {
    lines.push(
      `Weather now in ${LOCATION.label}: ${weather.temperatureC} °C, humidity ${weather.humidityPct}%, ` +
        `thermal sensation ${weather.apparentTemperatureC} °C (Open-Meteo, ${weather.observedAt}).`,
    );
    lines.push(
      `At session time it was ${session.temperatureAtSessionC} °C with ${session.humidityAtSessionPct}% humidity.`,
    );
    if (session.dropBpm < history.personalAverageDropBpm) {
      lines.push(
        "Today's drop was smaller than your personal average. Heavy thermal sensation " +
          "is one known factor that can make recovery harder; this is context, not a diagnosis. " +
          "Take the numbers to your cardiologist.",
      );
    }
  } else {
    lines.push("Weather could not be fetched, so no thermal context is claimed.");
  }
  return lines.join("\n");
}

await Sentry.startSpan(
  {
    name: "invoke_agent HR60 Training Companion",
    op: "gen_ai.invoke_agent",
    attributes: {
      "gen_ai.operation.name": "invoke_agent",
      "gen_ai.agent.name": "HR60 Training Companion",
      "hr60.session.date": session.date,
      "hr60.session.drop_bpm": session.dropBpm,
    },
  },
  async () => {
    const weather = await toolGetWeather().catch((err) => {
      console.error("weather tool failed:", err.message);
      return null;
    });
    const history = await toolGetHistory();
    const explanation = Sentry.startSpan(
      {
        name: "reasoning contextualize_recovery",
        op: "gen_ai.chat",
        attributes: {
          "gen_ai.operation.name": "chat",
          "hr60.reasoning.mode": "rule-based-v0",
        },
      },
      () => explain({ session, weather, history }),
    );
    console.log(explanation);
  },
);

await Sentry.flush(5000);
console.log("\nTrace sent to Sentry project hr60-agent.");
