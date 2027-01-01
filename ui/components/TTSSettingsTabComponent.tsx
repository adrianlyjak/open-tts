import { observer } from "mobx-react-lite";
import * as React from "react";
import { AudioStore } from "open-tts";
import {
  AudioExportDestination,
  ModelProvider,
  PlayerViewMode,
  TTSPluginSettingsStore,
  WordHighlightAnimation,
  audioExportDestinations,
  isAudioExportDestination,
  isPlayerViewMode,
  modelProviders,
  playViewModes,
  wordHighlightAnimations,
} from "open-tts";
import { IconButton, Spinner } from "./IconButton";
import { Play, Pause } from "lucide-react";
import { TTSErrorInfoDetails, TTSErrorInfoView } from "./PlayerView";
import { OptionSelect } from "./settings/option-select";
import { SettingSection } from "./settings/setting-components";
import { AzureSettings } from "./settings/providers/provider-azure";
import { ElevenLabsSettings } from "./settings/providers/provider-elevenlabs";
import { GeminiSettings } from "./settings/providers/provider-gemini";
import { HumeSettings } from "./settings/providers/provider-hume";
import { OpenAISettings } from "./settings/providers/provider-openai";
import { OpenAICompatibleSettings } from "./settings/providers/provider-openai-like";
import { MinimaxSettings } from "./settings/providers/provider-minimax";
import { InworldSettings } from "./settings/providers/provider-inworld";
import { PollySettings } from "./settings/providers/provider-polly";
import { FishSettings } from "./settings/providers/provider-fish";

const providerSettingsViews: Record<
  ModelProvider,
  React.FC<{ store: TTSPluginSettingsStore }>
> = {
  azure: AzureSettings,
  elevenlabs: ElevenLabsSettings,
  gemini: GeminiSettings,
  hume: HumeSettings,
  inworld: InworldSettings,
  minimax: MinimaxSettings,
  fish: FishSettings,
  openai: OpenAISettings,
  openaicompat: OpenAICompatibleSettings,
  polly: PollySettings,
};

export const PROVIDER_LABELS: Record<ModelProvider, string> = {
  openai: "OpenAI",
  openaicompat: "OpenAI Compatible (Advanced)",
  azure: "Azure Speech Services",
  elevenlabs: "ElevenLabs",
  gemini: "Google Gemini",
  hume: "Hume",
  minimax: "MiniMax",
  fish: "Fish Audio",
  inworld: "Inworld",
  polly: "AWS Polly",
};

export const TTSProviderSettings: React.FC<{
  store: TTSPluginSettingsStore;
}> = observer(({ store }) => {
  React.useEffect(() => {
    void store.migrateSettings();
    if (store.apiKeyValid === undefined) {
      store.checkApiKey();
    }
  }, [store]);
  const ProviderSettings = providerSettingsViews[store.settings.modelProvider];
  return <ProviderSettings store={store} />;
});

export const TTSSettingsTabComponent: React.FC<{
  store: TTSPluginSettingsStore;
  player: AudioStore;
}> = observer(({ store, player }) => {
  return (
    <>
      <TTSErrorBanner player={player} />
      <SettingSection>
        <TTSTestVoice player={player} />
      </SettingSection>

      <SettingSection title="Model Provider">
        <ModelSwitcher store={store} />
        <TTSProviderSettings store={store} />
      </SettingSection>

      <SettingSection title="User Interface">
        <PlayerDisplayMode store={store} />
        <EditorActionButtonToggle store={store} />
      </SettingSection>

      <SettingSection title="Playback Highlighting">
        <HighlightSettings store={store} />
      </SettingSection>

      <SettingSection title="Storage">
        <CacheDuration store={store} player={player} />
        <AudioFolderComponent store={store} />
        <AudioExportDestinationComponent store={store} />
      </SettingSection>

      <SettingSection title="Audio">
        <AudioOptions store={store} />
      </SettingSection>
    </>
  );
});

const AudioOptions: React.FC<{
  store: TTSPluginSettingsStore;
}> = observer(({ store }) => {
  return (
    <div className="setting-item">
      <div className="setting-item-info">
        <div className="setting-item-name">Text Chunking</div>
        <div className="setting-item-description">
          Split text into sentences or paragraphs for playback.
        </div>
      </div>
      <div className="setting-item-control">
        <select
          className="dropdown"
          value={store.settings.chunkType}
          onChange={(e) => {
            void store.updateSettings({
              chunkType: e.target.value as "sentence" | "paragraph",
            });
          }}
        >
          <option value="sentence">Sentence</option>
          <option value="paragraph">Paragraph</option>
        </select>
      </div>
    </div>
  );
});

export const TTSErrorBanner: React.FC<{
  player: AudioStore;
}> = observer(({ player }) => {
  return (
    <div className="tts-settings-error-container">
      {player.activeText?.error && (
        <details>
          <summary>
            <div className="tts-settings-error-summary">
              <span className="setting-item-description">
                Most Recent Error Details
              </span>
              <TTSErrorInfoView error={player.activeText.error} />
            </div>
          </summary>
          <TTSErrorInfoDetails error={player.activeText.error} />
        </details>
      )}
    </div>
  );
});

const ModelSwitcher: React.FC<{
  store: TTSPluginSettingsStore;
}> = observer(({ store }) => {
  return (
    <div className="setting-item">
      <div className="setting-item-info">
        <div className="setting-item-name">Provider</div>
        <div className="setting-item-description">
          The text-to-speech service to use.
        </div>
      </div>
      <div className="setting-item-control">
        <OptionSelect
          options={modelProviders.map((v) => ({
            label: PROVIDER_LABELS[v],
            value: v,
          }))}
          value={store.settings.modelProvider}
          onChange={(v) => {
            void store.updateModelSpecificSettings(v as ModelProvider, {});
          }}
        />
      </div>
    </div>
  );
});

function humanFileSize(size: number) {
  const i = size == 0 ? 0 : Math.floor(Math.log(size) / Math.log(1024));
  return (
    +(size / Math.pow(1024, i)).toFixed(2) * 1 +
    " " +
    ["B", "kB", "MB", "GB", "TB"][i]
  );
}

function describeMode(mode: PlayerViewMode): string {
  switch (mode) {
    case "always":
      return "Always show";
    case "always-mobile":
      return "Always show on tablet";
    case "playing":
      return "Only while playing";
    case "never":
      return "Never show";
  }
}

const PlayerDisplayMode: React.FC<{
  store: TTSPluginSettingsStore;
}> = observer(({ store }) => {
  return (
    <div className="setting-item">
      <div className="setting-item-info">
        <div className="setting-item-name">Show Player Toolbar</div>
        <div className="setting-item-description">
          Show the player toolbar under these conditions.
          <br />
          <i>
            Note: Does not apply to mobile, which has a dedicated drawer menu.
          </i>
        </div>
      </div>
      <div className="setting-item-control">
        <select
          className="dropdown"
          value={store.settings.showPlayerView}
          onChange={(e) => {
            const value = e.target.value;
            if (isPlayerViewMode(value)) {
              void store.updateSettings({ showPlayerView: value });
            } else {
              console.error("invalid player view mode", value);
            }
          }}
        >
          {playViewModes.map((mode) => (
            <option key={mode} value={mode}>
              {describeMode(mode)}
            </option>
          ))}
        </select>
      </div>
    </div>
  );
});

const animationLabels: Record<WordHighlightAnimation, string> = {
  sweep: "Sweep",
  pop: "Pop",
  glow: "Glow",
  underline: "Underline",
  none: "None",
};

const HighlightSettings: React.FC<{
  store: TTSPluginSettingsStore;
}> = observer(({ store }) => {
  const { settings } = store;
  return (
    <>
      <div className="setting-item mod-toggle">
        <div className="setting-item-info">
          <div className="setting-item-name">Highlight Spoken Word</div>
          <div className="setting-item-description">
            Highlight each word as it is spoken. ElevenLabs uses exact word
            timings; other providers use an estimate.
          </div>
        </div>
        <div className="setting-item-control">
          <label
            className={`checkbox-container${settings.highlightWords ? " is-enabled" : ""}`}
          >
            <input
              type="checkbox"
              checked={settings.highlightWords}
              onChange={(e) => {
                void store.updateSettings({ highlightWords: e.target.checked });
              }}
            />
          </label>
        </div>
      </div>
      <ColorSetting
        name="Word Color"
        description="The color of the word currently being spoken."
        value={settings.highlightWordColor}
        fallback="#a855f7"
        onChange={(highlightWordColor) => {
          void store.updateSettings({ highlightWordColor });
        }}
      />
      <ColorSetting
        name="Sentence Color"
        description="The color of the sentence currently being spoken. The rest of the selection uses a lighter shade."
        value={settings.highlightSentenceColor}
        fallback="#800080"
        onChange={(highlightSentenceColor) => {
          void store.updateSettings({ highlightSentenceColor });
        }}
      />
      <div className="setting-item">
        <div className="setting-item-info">
          <div className="setting-item-name">Word Animation</div>
          <div className="setting-item-description">
            How the highlight moves onto each new word.
          </div>
        </div>
        <div className="setting-item-control">
          <OptionSelect
            options={wordHighlightAnimations.map((value) => ({
              label: animationLabels[value],
              value,
            }))}
            value={settings.highlightWordAnimation}
            onChange={(value) => {
              void store.updateSettings({
                highlightWordAnimation: value as WordHighlightAnimation,
              });
            }}
          />
        </div>
      </div>
    </>
  );
});

const ColorSetting: React.FC<{
  name: string;
  description: string;
  value: string;
  fallback: string;
  onChange: (value: string) => void;
}> = ({ name, description, value, fallback, onChange }) => {
  return (
    <div className="setting-item">
      <div className="setting-item-info">
        <div className="setting-item-name">{name}</div>
        <div className="setting-item-description">{description}</div>
      </div>
      <div className="setting-item-control">
        {value && <button onClick={() => onChange("")}>Reset to theme</button>}
        <input
          type="color"
          aria-label={name}
          value={value || fallback}
          onChange={(e) => onChange(e.target.value)}
        />
      </div>
    </div>
  );
};

const EditorActionButtonToggle: React.FC<{
  store: TTSPluginSettingsStore;
}> = observer(({ store }) => {
  const checked = store.settings.showEditorActionButton;
  return (
    <div className="setting-item mod-toggle">
      <div className="setting-item-info">
        <div className="setting-item-name">Show Editor Action Button</div>
        <div className="setting-item-description">
          Show the Aloud play button in the editor header actions.
        </div>
      </div>
      <div className="setting-item-control">
        <label className={`checkbox-container${checked ? " is-enabled" : ""}`}>
          <input
            type="checkbox"
            checked={checked}
            onChange={(e) => {
              void store.updateSettings({
                showEditorActionButton: e.target.checked,
              });
            }}
          />
        </label>
      </div>
    </div>
  );
});

export const TTSCacheDiskUsage: React.FC<{
  store: TTSPluginSettingsStore;
  player: AudioStore;
}> = observer(({ store, player }) => {
  const cacheType = store.settings.cacheType;
  const [reloadTick, setReloadTick] = React.useState(0);
  const [cacheSize, setCacheSize] = React.useState<{
    loading: boolean;
    size: number;
  }>({ loading: true, size: 0 });
  const setLoading = React.useCallback(() => {
    setCacheSize({ loading: true, size: 0 });
    setReloadTick((n) => n + 1);
  }, []);
  React.useEffect(() => {
    let cancelled = false;
    setCacheSize({ loading: true, size: 0 });
    player
      .getStorageSize()
      .then((size) => {
        if (!cancelled) {
          setCacheSize({ loading: false, size });
        }
      })
      .catch((e) => {
        console.error("error getting cache size", e);
        if (!cancelled) {
          setCacheSize({ loading: false, size: 0 });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [player, cacheType, reloadTick]);

  const [isConfirming, setIsConfirming] = React.useState(false);
  const confirmClear = React.useCallback(() => {
    setIsConfirming(false);
  }, []);
  const confirm = React.useCallback(() => {
    setIsConfirming(true);
  }, []);
  const clearStorage = React.useCallback(() => {
    confirmClear();
    void player.clearStorage().then(() => {
      setCacheSize({ loading: false, size: 0 });
    });
  }, [confirmClear, player]);

  return (
    <div className="setting-item">
      <div className="setting-item-info">
        <div className="setting-item-name">Cache Disk Usage</div>
        <div className="setting-item-description">
          {cacheSize.loading ? <Spinner /> : humanFileSize(cacheSize.size)}
        </div>
      </div>
      <div className="setting-item-control">
        {isConfirming ? (
          <>
            <button onClick={confirmClear}>Cancel</button>
            <button className="mod-warning" onClick={clearStorage}>
              Delete
            </button>
          </>
        ) : (
          <>
            <IconButton
              tooltip="Reload"
              icon="rotate-cw"
              onClick={setLoading}
            />
            <IconButton tooltip="Clear cache" icon="trash" onClick={confirm} />
          </>
        )}
      </div>
    </div>
  );
});

const CacheDuration: React.FC<{
  store: TTSPluginSettingsStore;
  player: AudioStore;
}> = observer(({ store, player }) => {
  const onChange: React.ChangeEventHandler<HTMLInputElement> =
    React.useCallback(
      (v: React.ChangeEvent<HTMLInputElement>) => {
        void store.updateSettings({
          cacheDurationMillis: +v.target.value * 1000 * 60 * 60,
        });
      },
      [store],
    );

  const setCacheType: React.ChangeEventHandler<HTMLSelectElement> =
    React.useCallback(
      (event) => {
        void store.updateSettings({
          cacheType: event.target.value as "local" | "vault",
        });
      },
      [store],
    );
  return (
    <>
      <div className="setting-item">
        <div className="setting-item-info">
          <div className="setting-item-name">Cache Type</div>
          <div className="setting-item-description">
            Local device based cache (recommended), or a vault based cache in a
            folder that is shared across devices.
            <br />
            Device local cache is recommended to avoid sync overhead. Vault
            based cache is stored in a <code>.tts</code> folder in your vault.
          </div>
        </div>
        <div className="setting-item-control">
          <select
            className="dropdown"
            value={store.settings.cacheType}
            onChange={setCacheType}
          >
            <option value="local">Local</option>
            <option value="vault">Vault</option>
          </select>
        </div>
      </div>
      <div className="setting-item">
        <div className="setting-item-info">
          <div className="setting-item-name">Cache Duration</div>
          <div className="setting-item-description">
            Cache duration in hours before deleting cached audio files to save
            space.
          </div>
        </div>
        <div className="setting-item-control">
          <input
            type="number"
            value={Math.round(
              store.settings.cacheDurationMillis / 1000 / 60 / 60,
            )}
            onChange={onChange}
          />
          <span
            style={{ minWidth: "40px" }}
            className="setting-item-description"
          >
            hours
          </span>
        </div>
      </div>
      <TTSCacheDiskUsage store={store} player={player} />
    </>
  );
});

function describeExportDestination(d: AudioExportDestination): string {
  switch (d) {
    case "vault":
      return "Save to vault folder";
    case "download":
      return "Save to system download folder";
    case "prompt":
      return "Ask each time";
  }
}

const AudioExportDestinationComponent: React.FC<{
  store: TTSPluginSettingsStore;
}> = observer(({ store }) => {
  return (
    <div className="setting-item">
      <div className="setting-item-info">
        <div className="setting-item-name">Document Audio Destination</div>
        <div className="setting-item-description">
          Where to save audio generated from the "Save document as audio"
          toolbar action.
        </div>
      </div>
      <div className="setting-item-control">
        <select
          className="dropdown"
          value={store.settings.audioExportDestination}
          onChange={(e) => {
            const value = e.target.value;
            if (isAudioExportDestination(value)) {
              void store.updateSettings({ audioExportDestination: value });
            } else {
              console.error("invalid audio export destination", value);
            }
          }}
        >
          {audioExportDestinations.map((d) => (
            <option key={d} value={d}>
              {describeExportDestination(d)}
            </option>
          ))}
        </select>
      </div>
    </div>
  );
});

const AudioFolderComponent: React.FC<{
  store: TTSPluginSettingsStore;
}> = observer(({ store }) => {
  function cleanFolderName(folder: string) {
    return folder.replace(/\/$/g, "");
  }
  const [state, setState] = React.useState({
    clean: cleanFolderName(store.settings.audioFolder),
    external: store.settings.audioFolder,
    raw: store.settings.audioFolder,
  });
  React.useEffect(() => {
    if (state.external !== state.clean) {
      setState({
        clean: cleanFolderName(store.settings.audioFolder),
        external: store.settings.audioFolder,
        raw: store.settings.audioFolder,
      });
    }
  }, [store.settings.audioFolder]);
  const onChange: React.ChangeEventHandler<HTMLInputElement> =
    React.useCallback(
      (v: React.ChangeEvent<HTMLInputElement>) => {
        const clean = cleanFolderName(v.target.value).trim();
        void store.updateSettings({ audioFolder: clean });
        setState({
          clean,
          external: state.external,
          raw: v.target.value,
        });
      },
      [JSON.stringify(state)],
    );

  return (
    <div className="setting-item">
      <div className="setting-item-info">
        <div className="setting-item-name">Audio Folder</div>
        <div className="setting-item-description">
          The folder where exported audio files will be saved.
        </div>
      </div>
      <div className="setting-item-control">
        <input type="text" value={state.raw} onChange={onChange} />
      </div>
    </div>
  );
});

export const TTSTestVoice: React.FC<{
  player: AudioStore;
}> = observer(({ player }) => {
  const [isActive, setActive] = React.useState(false);
  const isPlaying = player.activeText?.isPlaying && isActive;
  const isLoading = Boolean(player.activeText?.isLoading && isActive);

  const [testText, setTestText] = React.useState(
    "When the sunlight strikes raindrops in the air, they act as a prism and form a rainbow. The rainbow is a division of white light into many beautiful colors. These take the shape of a long round arch, with its path high above, and its two ends apparently beyond the horizon. There is , according to legend, a boiling pot of gold at one end. People look, but no one ever finds it.",
  );

  const playSample = React.useCallback(() => {
    if (!isPlaying) {
      const text = testText;
      if (!text.trim()) {
        return;
      }
      const filename = "sample";
      void player.startPlayer({
        text,
        filename,
        start: 0,
        end: text.length,
      });
      if (!isActive) {
        setActive(true);
      }
    } else {
      player.activeText?.pause();
    }
  }, [testText, isPlaying, isActive, player, setActive]);

  const onTextChange: React.ChangeEventHandler<HTMLTextAreaElement> =
    React.useCallback((e) => {
      setTestText(e.target.value);
    }, []);

  const canPlay = !!testText.trim();

  return (
    <div className="setting-item tts-settings-block">
      <div className="tts-test-voice-header">
        <div className="setting-item-info">
          <div className="setting-item-name">Test Voice</div>
          <div className="setting-item-description">
            Test the voice with a custom phrase to see how it sounds.
          </div>
        </div>
        <div className="setting-item-control">
          <button
            onClick={playSample}
            disabled={!canPlay && !isPlaying}
            className="mod-cta tts-test-voice-button"
          >
            {isLoading ? (
              <Spinner delay={250} />
            ) : isPlaying ? (
              <Pause size={16} />
            ) : (
              <Play size={16} />
            )}
            <span>{isPlaying ? "Stop" : "Play"}</span>
          </button>
        </div>
      </div>
      <textarea
        className="tts-settings-textarea tts-test-voice-textarea"
        rows={4}
        value={testText}
        onChange={onTextChange}
        placeholder="Enter text to test..."
      />
    </div>
  );
});
