---
name: local-qa
description: 'Plan and run auditable local QA for open-tts web harness and tandem Obsidian builds.'
argument-hint: '[--confirm] [--web|--tandem] <scope>'
---

# Local QA

Run product-minded local QA against the real web harness (`web/`) and, when shared `src/` or `ui/` changes affect Obsidian hosts, against a sibling `obsidian-aloud-tts` build using `OPEN_TTS_LOCAL`. The goal is to exercise live provider synthesis, audio playback, and interactive flows that unit tests do not judge well.

$ARGUMENTS

## Boundary

Use this when:
- A change alters TTS provider requests, WebSocket/HTTP streaming, audio decoding/export, playback UX, or shared React UI components (`ui/`, `web/`).
- Evidence matters: screenshots, videos, traces, console output, and network behavior.

Do not use this when:
- The task is only adding unit tests (`pnpm run test`) or code review (`review`).

## Arguments

```text
local-qa [--confirm] [--web|--tandem] <scope>
```

This is shorthand, not a parser. Read intent.

- `scope`: the change, branch, PR, provider, or flow to QA. Default to the current branch diff.
- `--web`: exercise the standalone web harness (`pnpm web:dev`) only.
- `--tandem`: exercise both `web/` and a sibling `obsidian-aloud-tts` build via `OPEN_TTS_LOCAL=../open-tts`.
- `--confirm`: draft the QA matrix and wait before running. Without it, run automatically.

## Process

### 1. Inspect The Change

Read `git status`, `git log origin/main..HEAD`, and `git diff origin/main...HEAD`. Recover the user-facing product risk (audio glitches, cancellation leaks, error clarity, UI states, provider request format), not just the list of changed files.

### 2. Build The Matrix

Use 3-6 focused rows answering product or integration questions unit tests do not prove:
- Does live synthesis and streaming playback sound right, advance sentences smoothly, and cancel cleanly?
- Do error states (invalid key, retired model, rate limit) surface actionable next steps?
- Do settings controls, provider switching, and visualizer states feel crisp on desktop and narrow (`390x844`) viewports?

### 3. Run Real QA

Prefer real provider requests when runtime environment variables are available. Never read `.env` directly or print/store secret values in artifacts or logs. Mark provider-dependent rows blocked when credentials are unavailable and continue with rows that do not need them.

For the web harness:
- Start the dev server with `pnpm web:dev` (listens on `http://127.0.0.1:5173`).
- Drive real flows with Playwright (Chromium), capturing screenshots, traces/videos, and console/network errors.
- Existing Playwright specs in `e2e/` can be run with `pnpm run e2e` when `OPENAI_API_KEY` is set.
- Tear down the Vite server cleanly when finished.

For tandem Obsidian verification (`--tandem`):
- From a sibling `obsidian-aloud-tts` checkout, build and test against this checkout without modifying lockfiles:
  ```bash
  OPEN_TTS_LOCAL=../open-tts pnpm run test
  OPEN_TTS_LOCAL=../open-tts node esbuild.config.mjs production
  ```
- Follow `obsidian-aloud-tts`'s `local-qa` skill to verify the built plugin in an isolated test vault.

### 4. Push Back

Report honest product judgment backed by artifacts (screenshots, videos, console/network logs): call out awkward UX, audio hiccups, layout seams, or unverified surfaces directly.

## Exit Checklist

- [ ] Real provider requests exercised where credentials were available (or blocked rows explicitly noted)
- [ ] Zero secrets leaked in logs, screenshots, or reports
- [ ] Dev servers, browsers, and temporary artifacts cleaned up
- [ ] Findings cite concrete evidence and clearly separate verified from unverified flows
