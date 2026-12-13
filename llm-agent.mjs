// HR60 Training Companion — real LLM agent (OpenRouter free model),
// traced with Sentry Agent Tracing: every model call and tool call is a span.
import * as Sentry from "@sentry/node";
import { readFileSync, existsSync } from "node:fs";
import { validateAgainstGarmin } from "./garmin-validate.mjs";

if (existsSync(new URL("./.env", import.meta.url))) {
  for (const line of readFileSync(new URL("./.env", import.meta.url), "utf8").split("\n")) {
    const m = line.match(/^([A-Z_]+)=(.*)$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].trim();
  }
}

Sentry.init({
  dsn: process.env.SENTRY_DSN,
  tracesSampleRate: 1.0,
  environment: "sentry-challenge",
});

const MODEL = process.env.OPENROUTER_MODEL || "nvidia/nemotron-3-ultra-550b-a55b:free";
const LOCATION = { latitude: -22.9068, longitude: -43.1729, label: "Rio de Janeiro" };

// Eduardo's real session, 2026-12-12 18:43, outdoor test with HR60Play.
const session = {
  date: "2026-12-12T18:43:51-03:00",
  activity: "outdoor training",
  peakBpm: 89,
  bpmAt60s: 71,
  dropBpm: 18,
  dropPct: 20.2,
  perceivedEffort: 5,
  temperatureAtSessionC: 23.7,
  humidityAtSessionPct: 97,
  symptoms: "none",
};

const tools = [
  {
    type: "function",
    function: {
      name: "get_weather",
      description:
        "Current temperature, humidity and thermal sensation (apparent temperature) in Rio de Janeiro, from Open-Meteo.",
      parameters: { type: "object", properties: {}, additionalProperties: false },
    },
  },
  {
    type: "function",
    function: {
      name: "validate_against_garmin",
      description:
        "Cross-validate the camera recovery measurement against Eduardo's Garmin FIT export of the same workout: error at peak, at 60 s and in the drop, agreement within 5 bpm.",
      parameters: { type: "object", properties: {}, additionalProperties: false },
    },
  },
  {
    type: "function",
    function: {
      name: "get_history",
      description:
        "Eduardo's heart-rate recovery history summary: personal average drop, recorded tests, first and latest drops.",
      parameters: { type: "object", properties: {}, additionalProperties: false },
    },
  },
];

async function runTool(name) {
  return Sentry.startSpan(
    {
      name: `execute_tool ${name}`,
      op: "gen_ai.execute_tool",
      attributes: {
        "gen_ai.operation.name": "execute_tool",
        "gen_ai.tool.name": name,
        "gen_ai.tool.type": "function",
      },
    },
    async () => {
      if (name === "get_weather") {
        const url =
          `https://api.open-meteo.com/v1/forecast?latitude=${LOCATION.latitude}` +
          `&longitude=${LOCATION.longitude}` +
          `&current=temperature_2m,relative_humidity_2m,apparent_temperature&timezone=America%2FSao_Paulo`;
        const res = await fetch(url);
        if (!res.ok) throw new Error(`Open-Meteo HTTP ${res.status}`);
        const d = await res.json();
        return {
          temperatureC: d.current.temperature_2m,
          humidityPct: d.current.relative_humidity_2m,
          apparentTemperatureC: d.current.apparent_temperature,
          observedAt: d.current.time,
          source: "Open-Meteo",
        };
      }
      if (name === "validate_against_garmin") {
        return validateAgainstGarmin(session);
      }
      if (name === "get_history") {
        return { personalAverageDropBpm: 30, recordedTests: 9, firstDropBpm: 41, latestDropBpm: 18 };
      }
      throw new Error(`unknown tool ${name}`);
    },
  );
}

async function chat(messages) {
  return Sentry.startSpan(
    {
      name: `chat ${MODEL}`,
      op: "gen_ai.chat",
      attributes: {
        "gen_ai.operation.name": "chat",
        "gen_ai.request.model": MODEL,
        "gen_ai.provider.name": "openrouter",
      },
    },
    async (span) => {
      let res;
      for (let attempt = 1; attempt <= 3; attempt++) {
        try {
          res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
            method: "POST",
            headers: {
              Authorization: `Bearer ${process.env.OPENROUTER_API_KEY}`,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({ model: MODEL, messages, tools, tool_choice: "auto" }),
          });
          break;
        } catch (err) {
          if (attempt === 3) throw err;
          console.log(`[retry] model call failed (${err.cause?.code || err.message}), attempt ${attempt + 1} in ${attempt * 2}s`);
          await new Promise((r) => setTimeout(r, attempt * 2000));
        }
      }
      const data = await res.json();
      if (!res.ok) throw new Error(`OpenRouter HTTP ${res.status}: ${JSON.stringify(data).slice(0, 300)}`);
      const usage = data.usage || {};
      span.setAttributes({
        "gen_ai.usage.input_tokens": usage.prompt_tokens ?? 0,
        "gen_ai.usage.output_tokens": usage.completion_tokens ?? 0,
        "gen_ai.response.model": data.model || MODEL,
        "gen_ai.response.finish_reasons": data.choices?.[0]?.finish_reason || "",
      });
      return data.choices[0].message;
    },
  );
}

const system = `You are the HR60 Training Companion, an agent that helps Eduardo, a marathon runner with 3 stents, understand his heart-rate recovery tests.
Rules you must never break:
- You provide wellbeing information and context only. Never diagnose, never say a workout was medically satisfactory or unsatisfactory, never advise changing medication. Interpretation belongs to Eduardo and his cardiologist.
- Never invent numbers. Weather and history must come from your tools. If a tool fails, say the data is unavailable instead of estimating.
- Thermal sensation (apparent temperature) and humidity are context that can make recovery harder; present them as one known factor, not as a proven cause for an individual result.
- The measurement is by face camera (rPPG), never by finger sensor. Improvement suggestions must fit face-camera recording: diffuse light on the face, still background, face aligned in the guide, stay still.
- Respect the user's profile (sedentary, cardiac patient, athlete): never use athlete performance language or targets for a sedentary or cardiac user; present numbers as a record for the cardiologist, never as a grade. Alert symptoms are handled before you are called and never reach you.
- Answer in Brazilian Portuguese, plain language, in exactly 3 short calm blocks: (1) today's number vs personal average, (2) what the environment explains (thermal sensation, humidity, camera-vs-Garmin trust), (3) one practical note to write down for the next cardiologist visit. If camera trust is low or camera-vs-Garmin disagreement is large, say so before interpreting the heart number: distrust the camera before worrying the person.`;

const user = `Acabei de fazer um teste de recuperação com o HR60Play hoje, 12/12/2026 às 18:43, treino ao ar livre no Rio.
Resultado: pico ${session.peakBpm} bpm, ${session.bpmAt60s} bpm aos 60 segundos, queda de ${session.dropBpm} bpm (${session.dropPct}%).
Na hora do teste: ${session.temperatureAtSessionC} °C, umidade ${session.humidityAtSessionPct}%, esforço percebido ${session.perceivedEffort}/10, nenhum sintoma.
Como foi minha recuperação hoje, considerando meu histórico, o clima e a validação contra o meu Garmin do mesmo treino? Se a câmera errou, me diz onde e o que a gente pode melhorar.`;

await Sentry.startSpan(
  {
    name: "invoke_agent HR60 Training Companion",
    op: "gen_ai.invoke_agent",
    attributes: {
      "gen_ai.operation.name": "invoke_agent",
      "gen_ai.agent.name": "HR60 Training Companion",
      "hr60.scenario": "post-workout-llm",
      "hr60.session.date": session.date,
      "hr60.session.drop_bpm": session.dropBpm,
    },
  },
  async () => {
    const ALERT_SYMPTOMS = ["dor no peito", "chest pain", "tontura", "dizziness", "falta de ar", "palpita"];
    const symptomText = String(session.symptoms || "").toLowerCase();
    if (ALERT_SYMPTOMS.some((s) => symptomText.includes(s))) {
      const msg = Sentry.startSpan(
        { name: "safety_silence alert_symptom", op: "gen_ai.chat",
          attributes: { "gen_ai.operation.name": "chat", "hr60.safety.path": "alert-symptom-silence" } },
        () => "Você registrou um sintoma de alerta neste teste. Por segurança, não vou comparar desempenho nem comentar o número agora. Pare o esforço, sente-se, e procure atendimento médico ou fale com seu cardiologista hoje. Se houver dor no peito, falta de ar ou tontura forte, procure emergência. O número fica guardado para mostrar ao médico.",
      );
      console.log(msg);
      return;
    }
    const messages = [
      { role: "system", content: system },
      { role: "user", content: user },
    ];
    for (let step = 0; step < 6; step++) {
      const msg = await chat(messages);
      messages.push(msg);
      if (!msg.tool_calls?.length) {
        console.log(msg.content);
        return;
      }
      for (const call of msg.tool_calls) {
        let result;
        try {
          result = await runTool(call.function.name);
        } catch (err) {
          result = { error: err.message };
        }
        console.log(`[tool] ${call.function.name} ->`, JSON.stringify(result));
        messages.push({ role: "tool", tool_call_id: call.id, content: JSON.stringify(result) });
      }
    }
    console.log("Agent stopped after 6 steps without a final answer.");
  },
);

await Sentry.flush(5000);
console.log("\nTrace sent to Sentry project hr60-agent.");
