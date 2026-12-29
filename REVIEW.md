# Review Guidelines

`open-tts` is an open-source, platform-agnostic TypeScript text-to-speech playback engine, multi-provider registry, browser audio/storage library, and shared React UI suite that handles user API keys across web apps and Obsidian (via [obsidian-aloud-tts](https://github.com/adrianlyjak/obsidian-aloud-tts)). Reviews should keep changes small, secure, lightweight, compatible across hosts and versions, and faithful to the library's architecture.

## Product and UX

- **Pure TTS scope.** Keep features focused on text-to-speech synthesis, streaming playback, sentence/paragraph chunking, caching, highlighting primitives, audio export, and TTS providers. Reject agentic workflows, chat or summarization features, and general LLM tooling.
- **Fluid, low-friction UX.** Starting, pausing, resuming, seeking, and switching text or providers should feel immediate. Flag anything that causes ambiguous loading, playing, paused, or error states.
- **Simple defaults, power-user depth.** Out of the box, a user should only need an API key to listen. Keep advanced options (custom endpoints, audio formats, voice instructions, cache settings, chunking) in provider or advanced settings rather than the default playback controls.

## Security and Credentials

- **Keep secrets local and dark.** Never log, print, expose in error UI, or include API keys or AWS credentials in cache keys, hashes, or filenames.
- **Scope credential egress.** Send credentials only to the user's configured provider endpoint with `redirect: "error"`. Check custom base URLs, shared HTTP clients, and WebSockets for credential leakage. Never send text or keys to third-party proxies or analytics.
- **Honor cancellation.** Pass `AbortSignal` through HTTP and WebSocket calls and close sockets on abort so cancelled playback stops spending user credits.
- **Prevent unsafe DOM injection.** Do not render unsanitized HTML from note text or API error responses, and do not inject `<style>` or `<script>` elements dynamically.
- **Pin GitHub Actions and scope workflow permissions.** Pin every `uses:` reference in `.github/workflows/` to a full 40-character commit SHA with a version comment (for example, `actions/checkout@11d5960a326750d5838078e36cf38b85af677262 # v4`), set top-level `permissions: {}` with `persist-credentials: false` on checkouts, and keep write or OIDC attestation permissions out of jobs that run `pnpm install`, tests, or builds.
- **Keep dependencies and bundles lean.** Avoid heavy vendor SDKs when `fetch` or WebCrypto suffices. Keep `pnpm audit` free of vulnerabilities and watch built `dist/` and consumer bundle size.

## Integration Boundaries

- **Providers own provider policy.** Keep model lists, defaults, secret field definitions, validation, retirement and migration logic, request construction, error interpretation, and provider-specific notice text in the provider implementation under `src/models/`. Core settings, cache, loader, player, and shared UI operate through `TTSModel` and `REGISTRY`.
- **Extend the existing abstraction instead of branching in core.** Registration and UI wiring legitimately name providers (`modelProviders`, `DEFAULT_SETTINGS`, `REGISTRY`, and the provider switch in `TTSSettingsTabComponent`). Concrete provider imports, provider ID checks, and provider lookup tables in shared core behavior are blockers on first occurrence. If a second provider needed the same capability tomorrow, no shared behavior functions should need edits. Adding an optional method or field to `TTSModel` for one provider is valid polymorphism, not speculative generality.
- **One owner and separate phases.** Parse stored settings at the persistence boundary, resolve effective provider options and credentials before cache lookup and synthesis so cache identity and requests match, and keep migration or secret checks out of cache lookups, rendering, and individual UI buttons. Every trigger site for a cross-cutting behavior needs a distinct reason. Two trigger sites need justification, and three or more is a structural blocker.

## Architecture, Compatibility, and Lifecycle

- **Strict package boundaries.** Keep `src/` and `src/browser/` platform-agnostic with zero `obsidian` imports. Keep `ui/` free of Obsidian-only runtime APIs (use Obsidian CSS variables with clean fallbacks so components work in both Obsidian and standalone web apps). Keep demo/harness code inside `web/` and `e2e/` and out of published `dist/` exports.
- **Startup and idle cost.** Avoid eager startup network calls, synchronous `MediaSource` allocation before playback (`WebAudioSink.createLazy()`), or tight background polling loops.
- **Settings and multi-device compatibility.** Trace what released versions wrote to stored settings, how existing installs upgrade without losing keys or settings, and how synced settings behave across hosts and versions. Keep compatibility normalization at the persistence boundary so downstream callers work with one clean representation.
- **Reactivity and cleanup.** Drive UI and editor updates with MobX observables and reactions instead of polling loops. Dispose reactions, DOM listeners, timers, WebSockets, and object URLs on destroy.
- **Audio pipeline invariants.** Preserve `ChunkPlayer` epoch timeline mapping, `AudioSink` buffer eviction, and `TTSErrorInfo` error handling. Prevent stale async work from updating playback after cancellation or track changes, surface actionable errors, and do not mark permanent auth or billing errors (`401`, `403`, `insufficient_quota`) as retryable.

## Lean Diffs and Tidiness

- **No dead code.** Every new export, branch, parameter, flag, and config key must have a live caller or public export consumer. When a design moves from A to B to C during a PR, migrate callers and ship only C.
- **Require evidence for compatibility branches.** Support shapes that a released version persisted, a mixed-device sync can produce, or a public contract guarantees. If you cannot name the released version, writer, or sync scenario that produces a shape, delete the branch.
- **No scaffolding or speculative machinery.** Remove one-use wrappers, temporary adapters, comments narrating how the change was built, and fallback paths without a concrete failure scenario.
- **No drive-bys.** Keep untouched lines byte-identical, including formatting, comments, and imports. Any edit removable without changing the requested behavior comes out.

## Tests

- **Exercise the real unit and mock at IO boundaries only.** Mock `fetch`, WebSockets, storage, timers, and browser media APIs. Reject tests that mock the unit under test, stub same-package collaborators to mirror implementation, or assert only that a mock received the arguments passed in.
- **Assert observable behavior, not structure.** Assert return values, persisted state, IO boundary calls, or rendered DOM rather than private fields or internal call order.
- **Every test must catch a real break.** Name the production change that would make each new test fail. If the answer is "none" or "only deleting the code," the test is fake (`major`, because it gives false confidence).
- **Avoid repetition.** Cover each distinct failure mode once at the narrowest useful level. Collapse input and output variations into parameterized tables and delete tests for removed paths.

## Documentation and Copy

- **Docs and UI copy describe current state.** Keep `README.md` and settings descriptions concise, timeless, and matched in length to neighboring entries. Put change and migration notes in PR descriptions or release notes instead.
