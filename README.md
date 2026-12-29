# open-tts

General web and TypeScript library for streaming text-to-speech playback across multiple providers (OpenAI, Gemini, ElevenLabs, Hume, Azure, MiniMax, Fish Audio, Inworld, AWS Polly, and OpenAI-compatible endpoints). Powers [Aloud](https://github.com/adrianlyjak/obsidian-aloud-tts) for Obsidian and runs standalone in web apps.

## Exports

- `open-tts`: playback store, chunk player, settings store, and provider registry
- `open-tts/browser`: `WebAudioSink` (eager or lazy MediaSource), `IndexedDBAudioStorage`, and `MediaSessionControls`
- `open-tts/ui`: shared React player, settings UI, audio visualizer, and CodeMirror highlighting core
- `open-tts/testing`: `FakeAudioSink` and test store factories

## Development

```bash
pnpm install
pnpm run all
```

Run the standalone web harness with `pnpm web:dev`.

## Releases

Each release tag (`vX.Y.Z`) builds and packs `open-tts-X.Y.Z.tgz` as a GitHub Release asset with build provenance attestation. Consumers install directly from the release tarball URL:

```json
{
  "dependencies": {
    "open-tts": "https://github.com/adrianlyjak/open-tts/releases/download/v0.1.0/open-tts-0.1.0.tgz"
  }
}
```
