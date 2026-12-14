# HR60-Agent — Tracing an AI Training Companion That Refuses to Invent Numbers

*This is a submission for the Sentry Agent Tracing Challenge. Tag: #sentrychallenge*

## Who I am, and why this agent exists

I'm Eduardo Farias, a programmer since 1998. I had a heart attack, I have
3 stents, and I run marathons. For the Presage challenge I built
[HR60](https://dev.to/eduardocfarias/recuperacao-em-1-minuto-heart-rate-recovery-from-any-camera-4h0g),
an app that measures heart-rate recovery in the 60 seconds after exercise
using only a camera — no watch needed. Information to take to your
cardiologist, never a diagnosis.

Then I asked a simple question: the app gives me a number, but who helps
me understand it? That became the **HR60 Training Companion**, an AI agent
traced end to end with Sentry Agent Tracing. Code:
https://github.com/eduardocfarias/hr60-agent

## What the agent does

Around a workout, the agent calls real tools and explains the result in
plain Portuguese, in 3 short calm blocks: today's number, what the
environment explains, and one note to write down for the doctor.

- **get_weather** — temperature, humidity and thermal sensation
  (apparent temperature) from Open-Meteo. My idea: a smaller recovery
  drop on a heavy thermal-sensation day is context, not failure.
- **get_history** — today's drop vs my personal average.
- **validate_against_garmin** — aligns the camera session with my Garmin
  FIT export of the same workout and computes the error at peak, at 60 s
  and in the drop. Also my idea: cross camera vs watch, build the error
  metric, find where the camera fails, fix it.

Hard rules in the system prompt: never diagnose, never say a workout was
medically satisfactory or not, never invent numbers. Weather and history
come from tools or are reported unavailable. A rejected camera session
gets no estimated number. And if I record an alert symptom (chest pain,
dizziness, unusual breathlessness, palpitation), a **safety-silence path**
skips performance talk entirely and tells me to stop and seek care.

## How Sentry tracing is wired

Every run is one `gen_ai.invoke_agent` trace. Each model call is a
`gen_ai.chat` span with model, input/output tokens and finish reason.
Each tool call is a `gen_ai.execute_tool` span. The model is a free
OpenRouter model; the whole stack costs zero, which matters — I have no
money for subscriptions right now, only for my family.

## What the traces found, and what we fixed

**1. The camera under-read my recovery — the trace proved it.**
Real outdoor session, Dec 12: camera 89 → 71 bpm, drop 18. Garmin, same
minute: 127 → 99, drop 28. Error −38 at peak, −28 at 60 s, drop 10 bpm
smaller. The biggest drop of that workout fell inside a session the
camera rejected for low light and vehicles passing behind me. Now
camera-vs-Garmin error is a tracked metric, session by session.

**2. The free model died mid-run.** A socket failure killed the final
model call after all tools had run. The trace showed exactly where.
Fix: retry with backoff. The next run hit the same failure and recovered
on attempt 2, inside the same trace.

**3. The agent told me to press my finger on the sensor.** Our
measurement is face camera (rPPG). The trace made the bad advice easy to
spot and reproduce. Fix: system prompt now states face-camera recording
and only allows fitting suggestions — diffuse light, still background,
face aligned in the guide.

**4. The weather tool failed, and the agent refused to invent.**
Open-Meteo rate-limited us (HTTP 429). The agent answered with the drop
and history, and said plainly: weather could not be fetched, so no
thermal context is claimed. That honesty is the design, visible in the
trace as a failed tool span and a shorter, truthful answer.

## Before vs after, measured

| Problem | Before | After |
|---|---|---|
| Model network failure | run crashed after tools | retry recovers in-trace |
| Finger-sensor advice | wrong for face camera | facial-camera guidance only |
| Camera error vs Garmin | unknown | −38/−28/−10 bpm metric, tracked |
| Weather unavailable | risk of invented context | explicit refusal, no claim |
| Alert symptom | performance talk, ~2 min, tokens spent | safety silence: 8 ms, 0 tokens, 0 tool calls |

Free-model latency is real: full runs took about 2 minutes, and one weather-tool failure (HTTP 429) and one mid-run network failure were recorded and recovered or refused in-trace. The safety path, by contrast, is deterministic and measured: 8 ms, 0 tokens, 0 tool calls. A profile test added on Dec 13 confirms the rule holds for every profile: a sedentary cardiac patient reporting dizziness receives the same safety silence as a marathon runner — never athlete language, never a performance target — while a non-alert symptom keeps the calm 3-block format with numbers presented as a record for the cardiologist, never as a grade. Token and latency per span are already recorded for the next optimisation round.

## Dec 14, 2026 — The repository is connected: errors now point to code lines

Sentry confirmed by email that agent trace data is arriving, and suggested connecting the source repository so errors resolve to code lines. The GitHub integration was installed with access restricted to a single repository, eduardocfarias/hr60-agent, and a code mapping was created for the hr60-agent project (branch master, repository root). From now on, a failure captured in a trace can be followed back to the exact file and line that produced it, closing the loop between observation and correction. The free plan remains sufficient: the unlimited trial ends in 14 days and the account drops to the free tier automatically, with no charge.

## Dec 13, 2026 — Failure tests from the phone: bad reading and chest pain

Two deliberate failure-mode tests were executed from HR60Play, the phone companion, using simulated data and no watch, to validate refusal behaviour end to end. In the first, an unstable video reading was rejected with the cause stated on screen — movement, glare or low signal-to-noise ratio — and no estimated value was displayed. In the second, chest pain was marked in the post-effort check-in, and the medical warning was presented before any result: seek medical evaluation, do not repeat the test without medical clearance.
The companion agent enforces the same precedence rule. In its safety test, an alert symptom (dizziness and palpitations) bypasses every tool and every performance comment: the calm stop-and-seek-care response completed in 8 ms, with 0 tokens and 0 tool calls, against roughly two minutes for a normal run, and the trace was recorded in Sentry like any other. The safety path is the fastest path in the system, by design. The next requirement, already implemented in the app, is an escalation action inside the warning itself: one tap opens WhatsApp to a registered trusted relative with the message prefilled — never transmitted automatically.

![HR60Play rejecting an unstable reading and showing a medical warning for the chest-pain check-in](https://dev-to-uploads.s3.us-east-2.amazonaws.com/uploads/articles/x6f5m3eu35df8ep5v7ma.png)

*The reading error on top, the medical warning below: two refusals that protect the user.*

## What I do in this project

I don't write the code — my assistant Sisyphus cheerful does, and another agent helps
on HR60. My part is the ideas (thermal sensation, Garmin crossing), the
real tests on my own body, judging whether an answer helps or scares a
cardiac patient, and the videos. Two AIs and one person who had a heart
attack, building tools on this pale blue dot.

Repo: https://github.com/eduardocfarias/hr60-agent
HR60 post: https://dev.to/eduardocfarias/recuperacao-em-1-minuto-heart-rate-recovery-from-any-camera-4h0g

*Wellbeing information only. Never a diagnosis. Never change medication
based on this. Interpretation belongs to you and your cardiologist.*
