![HR60-Agent — One Minute. One Heart. One Metric. Understand, Analyze, Evolve](assets/hr60-agent-banner.png)

# HR60 Training Companion

An AI agent that helps a marathon runner with 3 stents understand his
heart-rate recovery tests — traced end to end with
[Sentry Agent Tracing](https://docs.sentry.io/product/insights/agents/)
for the DEV Sentry Agent Tracing Challenge.

Built by Eduardo Farias with Bossa (Muse). The agent is a separate
project from [HR60](https://github.com/eduardocfarias/recuperacao-em-1-minuto):
it only reads session data HR60 already computed, never modifies HR60 or
HR60Play code.

## What the agent does

Around a workout, the agent:

1. **Fetches real weather** — temperature, humidity and thermal sensation
   (apparent temperature) from Open-Meteo. Eduardo's idea: a smaller
   recovery drop on a heavy thermal-sensation day is context, not failure.
2. **Compares with personal history** — today's drop vs his personal
   average across recorded tests.
3. **Cross-validates camera vs Garmin** — aligns the HR60 camera session
   with the Garmin FIT export of the same workout and computes the error
   at peak, at 60 s and in the drop, with agreement within 5 bpm.
4. **Explains in plain Portuguese** — wellbeing information only, never a
   diagnosis, never a medical satisfactory/unsatisfactory judgment, never
   invented numbers. If a tool fails, it says the data is unavailable.
   A rejected camera session gets no estimated number, by design.

## Tracing

Every run is one `gen_ai.invoke_agent` trace in Sentry, with
`gen_ai.chat` spans per model call (model, token usage, finish reason)
and `gen_ai.execute_tool` spans per tool call. That is how we found and
fixed, with numbers:

- a free-model network failure mid-run → automatic retry with backoff;
- a finger-sensor suggestion for a face-camera measurement → system
  prompt corrected to facial-camera guidance;
- camera under-reading vs Garmin (−38 bpm at peak, −28 bpm at 60 s,
  drop 10 bpm smaller in the first crossed session) → now a tracked
  metric across sessions, by condition.

## Run it

```bash
npm install
cp .env.example .env   # SENTRY_DSN and OPENROUTER_API_KEY
node llm-agent.mjs     # full LLM agent with tools
node agent.mjs         # rule-based v0, same tools and traces
node scenarios.mjs     # pre-workout check + rejected-session honesty
```

The model is a free OpenRouter model (`OPENROUTER_MODEL` to override).
Garmin validation reads `treino/series.json`, generated locally from a
FIT export; personal training data is gitignored and never published.

## Honesty rules

- Information to take to the cardiologist, never diagnosis.
- Never change or stop medication based on this.
- Weather and history come from tools, or are reported unavailable.
- No number is estimated for a rejected reading.
