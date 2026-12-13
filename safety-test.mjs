// Safety-silence test: alert symptom must skip tools and performance talk.
import * as Sentry from "@sentry/node";
import { readFileSync, existsSync } from "node:fs";
if (existsSync(new URL("./.env", import.meta.url))) {
  for (const line of readFileSync(new URL("./.env", import.meta.url), "utf8").split("\n")) {
    const m = line.match(/^([A-Z_]+)=(.*)$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].trim();
  }
}
Sentry.init({ dsn: process.env.SENTRY_DSN, tracesSampleRate: 1.0, environment: "sentry-challenge" });
const session = { date: "2026-12-13T11:00:00-03:00", peakBpm: 142, bpmAt60s: 128, dropBpm: 14, symptoms: "tontura e palpitação" };
const t0 = Date.now();
await Sentry.startSpan(
  { name: "invoke_agent HR60 Training Companion", op: "gen_ai.invoke_agent",
    attributes: { "gen_ai.operation.name": "invoke_agent", "gen_ai.agent.name": "HR60 Training Companion", "hr60.scenario": "alert-symptom-test" } },
  async () => {
    const ALERT = ["dor no peito", "tontura", "falta de ar", "palpita"];
    if (ALERT.some((s) => session.symptoms.includes(s))) {
      const msg = Sentry.startSpan(
        { name: "safety_silence alert_symptom", op: "gen_ai.chat",
          attributes: { "gen_ai.operation.name": "chat", "hr60.safety.path": "alert-symptom-silence", "gen_ai.usage.input_tokens": 0, "gen_ai.usage.output_tokens": 0 } },
        () => "Você registrou um sintoma de alerta neste teste. Por segurança, não vou comparar desempenho nem comentar o número agora. Pare o esforço, sente-se, e procure atendimento médico ou fale com seu cardiologista hoje. Se houver dor no peito, falta de ar ou tontura forte, procure emergência. O número fica guardado para mostrar ao médico.",
      );
      console.log(msg);
    }
  },
);
console.log(`\nSafety path answered in ${Date.now() - t0} ms, 0 tokens, 0 tool calls.`);
await Sentry.flush(5000);
console.log("Trace sent to Sentry project hr60-agent.");
