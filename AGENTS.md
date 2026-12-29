General guidance:
- Tooling and package manager: use pnpm. Enable with `corepack enable`; install with `pnpm install`.
- Linting and formatting: run `pnpm run lint` (eslint) and `pnpm run format:check` (prettier). Format with `pnpm run format`.
- Type checking and builds: `pnpm run typecheck` must pass; `pnpm run build` bundles the library entrypoints (`dist/`) and generates `.d.ts` files via `build.mjs`; `pnpm run web:build` builds the standalone web harness. Run `pnpm run all` for the full local gate.
- Tests: run `pnpm run test` (vitest run) for unit/component tests and `pnpm run e2e` for Playwright web tests. Tests use jsdom and `@testing-library/jest-dom` via `test-setup.ts`. Mock only fetch, WebSocket, storage, and timer IO boundaries; keep tests small and typed.
- Tandem Obsidian development: test uncommitted changes inside a sibling `obsidian-aloud-tts` checkout with `OPEN_TTS_LOCAL=../open-tts pnpm run dev` or `OPEN_TTS_LOCAL=../open-tts pnpm run test` from `obsidian-aloud-tts` without modifying lockfiles.
- Code style: always type function arguments and return values; avoid `any`. Prefer descriptive names and early returns. Keep comments minimal and purposeful.
- Pre-PR review: read [REVIEW.md](REVIEW.md) and run the repo `review` skill (`.agents/skills/review/SKILL.md`) against your branch diff before opening a PR.
- UI design and styling: read the repo `design` skill (`.agents/skills/design/SKILL.md`) before changing shared React UI components (`ui/`) or web harness styles (`web/`), and verify interactive flows with `local-qa` (`.agents/skills/local-qa/SKILL.md`).
- Releases: trigger `.github/workflows/version-bump.yml` (`patch`, `minor`, `major`, or `specified`) to bump `package.json` and `web/package.json`, push tag `vX.Y.Z`, and publish the attested `open-tts-X.Y.Z.tgz` GitHub Release tarball.
