---
name: design
description: 'Design and verify open-tts shared React UI components across web and Obsidian hosts.'
argument-hint: '[component or change]'
---

# Design

Guide UI design, styling, and visual polish for shared React components in `ui/` and the standalone web harness in `web/`. Components in `open-tts/ui` render inside both Obsidian (desktop, mobile/iOS, light/dark/community themes) and standalone web apps, so DOM structure and CSS hooks must fit Obsidian's native primitives cleanly while degrading gracefully on the web.

$ARGUMENTS

## Boundary

Use `design` when:
- Designing, changing, or auditing any React component in `ui/`, settings row, player control, visualizer, popover, or web harness style in `web/`.

Do not use `design` when:
- Checking engine architecture, provider logic, security, or tests alone. Use `review`.
- Capturing live QA evidence across flows. Pair this skill with `local-qa`.

## Core Principles

- **Start from the listening job, not chrome.** Stay out of the way when idle, keep play/pause/stop one tap away, and put advanced knobs in provider or storage settings rather than the playback toolbar.
- **Host-native DOM first.** Use Obsidian's standard DOM classes and CSS variables so downstream Obsidian hosts look first-party without custom overrides, while providing clean fallback values for web hosts.
- **One state, one clear visual signal.** Idle, loading, playing, paused, exporting, and error states should be legible in under a second without ambiguity or leftover spinners.
- **Subtract before adding.** Remove decorative borders, redundant labels, and inline style overrides rather than stacking CSS patches over wrong DOM structure.

## Shared Host DOM Contract

`ui/` components do not ship a bundled CSS stylesheet — hosts supply the theme tokens (`styles.css` in Obsidian, `web/src/tts-styles.css` + `web/src/web-styles.css` in the web harness).

- **Never hardcode colors, shadows, or radii in inline styles.** Use CSS classes and host variables (`--background-primary`, `--background-secondary`, `--background-modifier-border`, `--background-modifier-hover`, `--text-normal`, `--text-muted`, `--text-error`, `--text-warning`, `--text-on-accent`, `--interactive-accent`, `--icon-color`, `--radius-s`, `--radius-m`, `--size-4-*`, `--font-ui-*`, `--shadow-s`), with clean web fallbacks in `web/src/tts-styles.css`.
- **Preserve the settings DOM contract:**
  - Every settings row must be a `.setting-item` (or `.setting-item.tts-settings-block` for full-width textareas) containing `.setting-item-info` (`.setting-item-name` + `.setting-item-description`) and `.setting-item-control`. Never place bare `<p>`, `<div>`, or `<textarea>` siblings directly alongside `.setting-item` rows — they break rounded mobile cards.
  - Keep `.setting-item-heading` text-only (never put dropdowns or buttons inside a heading row).
  - Keep modular settings exports (`TTSErrorBanner`, `TTSTestVoice`, `TTSProviderSettings`, `TTSCacheDiskUsage`) self-contained so declarative hosts (like Obsidian 1.13+ `getSettingDefinitions()`) can compose them alongside native controls.
- **Use native control classes:**
  - Toggles: `.setting-item.mod-toggle` containing `<label class="checkbox-container [is-enabled]"><input type="checkbox" /></label>`.
  - Dropdowns: `className="dropdown"` on `<select>`.
  - Sliders: let `<input type="range">` inherit host styles without overriding track/thumb heights.
  - Buttons: `mod-cta` for primary actions, `mod-warning` for destructive confirmations, `clickable-icon` for icon buttons.

## Interactive States and Motion

- **Loading states:** Center icons and spinners with `inline-flex` alignment and scope loading indicators strictly to the surface that triggered playback (do not spin `Test Voice` while another track is loading).
- **Error states:** Keep inline error icons `flex-shrink: 0` so long messages truncate cleanly without crushing the icon, and wrap expandable JSON details cleanly on narrow screens.
- **Audio visualizer:** Drive frame-by-frame motion in `requestAnimationFrame` using GPU-composited `transform` and `opacity` with zero per-frame allocations and no CSS `transition` fighting `rAF`. Keep voice motion balanced and reactive rather than uncoupled spikes.

## Verification

Before opening a PR that changes `ui/` or `web/`:

1. Verify in the standalone web harness (`pnpm web:dev`) across desktop and mobile (`390x844`) widths.
2. When changing shared components in `ui/`, also verify tandem rendering in a sibling `obsidian-aloud-tts` checkout (`OPEN_TTS_LOCAL=../open-tts pnpm run build`) in light and dark themes so host CSS assumptions stay intact.
