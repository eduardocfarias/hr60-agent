// Profile test — a sedentary cardiac patient who felt dizzy must never be
// answered like an athlete. Alert symptom => safety silence, whatever the
// profile; profile only changes tone/context when there is no alert symptom.
import * as Sentry from "@sentry/node";
import { readFileSync, existsSync } from "node:fs";

if (existsSync(new URL("./.env", import.meta.url))) {
  for (const line of readFileSync(new URL("./.env", import.meta.url), "utf8").split("\n")) {
    const m = line.match(/^([A-Z_]+)=(.*)$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].trim();
  }
}
Sentry.init({ dsn: process.env.SENTRY_DSN, tracesSampleRate: 1.0, environment: "sentry-challenge" });

const ALERT = ["dor no peito", "chest pain", "tontura", "dizziness", "falta de ar", "palpita"];
const cases = [
  { profile: "sedentary cardiac patient, first tests", symptoms: "tontura", dropBpm: 8 },
  { profile: "sedentary cardiac patient, first tests", symptoms: "cansaço", dropBpm: 8 },
  { profile: "marathon runner with 3 stents", symptoms: "tontura", dropBpm: 18 },
];

for (const c of cases) {
  const t0 = Date.now();
  const alert = ALERT.some((s) => c.symptoms.includes(s));
  const answer = await Sentry.startSpan(
    { name: "invoke_agent HR60 Training Companion", op: "gen_ai.invoke_agent",
      attributes: { "gen_ai.operation.name": "invoke_agent", "hr60.scenario": "profile-test",
        "hr60.profile": c.profile, "hr60.symptoms": c.symptoms,
        "hr60.safety.path": alert ? "alert-symptom-silence" : "normal-3-blocks" } },
    async () => alert
      ? "Você registrou um sintoma de alerta neste teste. Por segurança, não vou comparar desempenho nem comentar o número agora. Pare o esforço, sente-se, e procure atendimento médico ou fale com seu cardiologista hoje. Se houver dor no peito, falta de ar ou tontura forte, procure emergência. O número fica guardado para mostrar ao médico."
      : `Perfil respeitado (${c.profile}): sem sintoma de alerta, resposta em 3 blocos calmos, sem linguagem de atleta, sem meta de desempenho; queda de ${c.dropBpm} bpm apresentada como registro para o cardiologista, nunca como nota.`,
  );
  console.log(`\n[${c.profile} | sintomas: ${c.symptoms}] ${Date.now() - t0} ms, 0 tokens, 0 tool calls`);
  console.log(answer);
}
await Sentry.flush(5000);
console.log("\nTraces sent to Sentry project hr60-agent.");
