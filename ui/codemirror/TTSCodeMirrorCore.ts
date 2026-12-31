import {
  Extension,
  RangeSetBuilder,
  StateEffect,
  StateField,
} from "@codemirror/state";
import {
  Decoration,
  DecorationSet,
  EditorView,
  ViewPlugin,
  ViewUpdate,
} from "@codemirror/view";
import * as mobx from "mobx";
import { AudioStore } from "open-tts";
import { AudioTextChunk } from "open-tts";
import { TextEdit } from "open-tts";
import {
  scrollRectIntoView,
  VerticalRect,
  ViewportBand,
} from "../scroll/autoScroll";
import { observeUserScroll } from "../scroll/observeUserScroll";

// Unified bridge interface - common subset that both implementations need
export interface TTSEditorBridge {
  /** editor that is currently playing audio */
  activeEditor: EditorView | undefined;
  /** editor that has cursor */
  focusedEditor: EditorView | undefined;
  /** set true when playing from the clipboard or other transient audio */
  detachedAudio: boolean;
  playSelection: () => void;
  playDetached: (text: string) => void;
  onTextChanged: (
    position: number,
    type: "add" | "remove",
    text: string,
  ) => void;
  openSettings: () => void;
  destroy: () => void;
  isMobile: () => boolean;
  exportAudio: (text: string, replaceSelection?: boolean) => Promise<void>;
  /** Export the entire active document as an audio file. Destination is
   * controlled by the `audioExportDestination` setting (vault folder, OS
   * download, or prompt). Does not modify the editor contents. */
  saveDocumentAudio: () => Promise<void>;
}

export interface TTSAutoscrollRange {
  from: number;
  to: number;
}

export type ReadableBandProvider = (view: EditorView) => ViewportBand | null;

function getEditorRangeRect(
  view: EditorView,
  from: number,
  to: number,
): VerticalRect {
  const docLen = view.state.doc.length;
  const clampedFrom = Math.max(0, Math.min(docLen, from));
  const clampedEnd = Math.max(
    clampedFrom,
    Math.min(docLen, Math.max(from, to - 1)),
  );
  const startCoords = view.coordsAtPos(clampedFrom);
  const endCoords = view.coordsAtPos(clampedEnd);
  if (startCoords && endCoords) {
    return {
      top: Math.min(startCoords.top, endCoords.top),
      bottom: Math.max(startCoords.bottom, endCoords.bottom),
    };
  }
  const startBlock = view.lineBlockAt(clampedFrom);
  const endBlock = view.lineBlockAt(clampedEnd);
  return {
    top: view.documentTop + startBlock.top,
    bottom: view.documentTop + endBlock.bottom,
  };
}

/**
 * Smoothly scrolls a CodeMirror `EditorView` to keep `[from, to]` visible using
 * midpoint centering once past halfway or offscreen, optionally inset to a
 * host-provided readable band (e.g. minus mobile headers/navbars).
 */
export function scrollEditorRangeIntoView(
  view: EditorView,
  range: TTSAutoscrollRange,
  getReadableBand?: ReadableBandProvider,
): boolean {
  const band = getReadableBand ? getReadableBand(view) : undefined;
  if (band === null) {
    return false;
  }
  return scrollRectIntoView(
    view.scrollDOM,
    getEditorRangeRect(view, range.from, range.to),
    band,
  );
}

// State Management
export const setViewState = StateEffect.define<TTSCodeMirrorState>();

export interface TTSCodeMirrorState {
  playerState?: {
    isPlaying: boolean;
    playingTrack?: AudioTextChunk;
    tracks?: AudioTextChunk[];
  };
  decoration?: DecorationSet;
}

export function playerToCodeMirrorState(
  player: AudioStore,
): TTSCodeMirrorState {
  if (player.activeText) {
    const currentTrack = player.activeText.currentChunk;

    return {
      playerState: {
        isPlaying: player.activeText.isPlaying && !!currentTrack,
        playingTrack: currentTrack || undefined,
        tracks: mobx.toJS(player.activeText.audio.chunks) || [],
      },
    };
  } else {
    return {};
  }
}

/** Highlights the currently selected and playing text */
function createTTSHighlightField() {
  return StateField.define<TTSCodeMirrorState>({
    create() {
      return {};
    },
    update(value, tr): TTSCodeMirrorState {
      const effects: StateEffect<TTSCodeMirrorState>[] = tr.effects.flatMap(
        (e) => (e.is(setViewState) ? [e] : []),
      );
      if (!effects.length && !tr.docChanged) {
        return value;
      }

      const currentState = effects.reverse()[0]?.value || value;

      let currentTextPosition: { from: number; to: number } | undefined;
      let textPosition: { from: number; to: number } | undefined;

      if (currentState.playerState?.playingTrack) {
        const tracks = currentState.playerState.tracks;
        if (tracks?.length) {
          textPosition = {
            from: tracks.at(0)!.start,
            to: tracks.at(-1)!.end,
          };
        }
        const active = currentState.playerState.playingTrack;
        if (active) {
          currentTextPosition = {
            from: active.start,
            to: active.end,
          };
        }
      }

      if (!currentTextPosition) {
        return {
          playerState: currentState.playerState,
        };
      } else {
        const b = new RangeSetBuilder<Decoration>();
        if (textPosition) {
          b.add(
            textPosition.from,
            currentTextPosition.from,
            Decoration.mark({
              class: "tts-cm-playing-before",
            }),
          );
        }
        b.add(
          currentTextPosition.from,
          currentTextPosition.to,
          Decoration.mark({
            class: "tts-cm-playing-now",
          }),
        );
        if (textPosition) {
          b.add(
            currentTextPosition.to,
            textPosition.to,
            Decoration.mark({
              class: "tts-cm-playing-after",
            }),
          );
        }
        const newDecoration = b.finish();

        return {
          playerState: currentState.playerState,
          decoration: newDecoration,
        };
      }
    },
    provide: (field) => {
      return EditorView.decorations.from(
        field,
        (x) => x.decoration || Decoration.none,
      );
    },
  });
}

/** Handle text changes for TTS */
export function createTextChangeHandler(
  player: AudioStore,
  bridge: TTSEditorBridge,
) {
  return EditorView.updateListener.of((update: ViewUpdate) => {
    if (update.docChanged && bridge.activeEditor === update.view) {
      // Loop through each change in the transaction
      update.changes.iterChanges((fromA, toA, fromB, toB, inserted) => {
        const addedText = inserted.toString();
        const removedText = update.startState.doc.sliceString(fromA, toA);

        // Defer the update to avoid updating during update
        window.setTimeout(() => {
          const updates: TextEdit[] = [];
          if (removedText) {
            updates.push({
              position: fromA,
              type: "remove",
              text: removedText,
            });
          }
          if (addedText) {
            updates.push({ position: fromA, type: "add", text: addedText });
          }
          if (updates.length && player.activeText) {
            player.activeText.onMultiTextChanged(updates);
          }
        }, 0);
      });
    }
  });
}

function createAutoscrollPlugin(
  player: AudioStore,
  bridge: TTSEditorBridge,
  autoscrollSetting: { autoScrollPlayerView: boolean },
  onAutoscroll?: (range: TTSAutoscrollRange) => void,
  getReadableBand?: ReadableBandProvider,
) {
  const measureKey = {};
  return ViewPlugin.fromClass(
    class {
      private stopObservingUserScroll: () => void;
      private destroyed = false;
      private pendingSeq = 0;

      constructor(view: EditorView) {
        this.stopObservingUserScroll = observeUserScroll(
          view.scrollDOM,
          view.dom,
          () => {
            if (bridge.activeEditor === view && player.activeText?.isPlaying) {
              this.pendingSeq++;
              player.disableAutoScroll();
            }
          },
        );
      }

      private canScroll(view: EditorView, seq: number): boolean {
        return (
          !this.destroyed &&
          seq === this.pendingSeq &&
          bridge.activeEditor === view &&
          autoscrollSetting.autoScrollPlayerView &&
          player.autoScrollEnabled &&
          Boolean(player.activeText?.isPlaying)
        );
      }

      update(update: ViewUpdate): void {
        const effects = update.transactions.flatMap((tr) =>
          tr.effects.filter((e) => e.is(setViewState)),
        );
        if (!effects.length) {
          return;
        }
        // Invalidate any queued scroll/callback whenever player state changes
        const seq = ++this.pendingSeq;
        if (!this.canScroll(update.view, seq)) {
          return;
        }
        const latest = effects[effects.length - 1].value;
        const active = latest.playerState?.isPlaying
          ? latest.playerState.playingTrack
          : undefined;
        if (!active) {
          return;
        }
        const range = { from: active.start, to: active.end };
        if (onAutoscroll) {
          // Defer custom callbacks until after CodeMirror exits its update
          // cycle so hosts can safely read layout (coordsAtPos) and scroll.
          queueMicrotask(() => {
            if (this.canScroll(update.view, seq)) {
              onAutoscroll(range);
            }
          });
          return;
        }
        update.view.requestMeasure({
          key: measureKey,
          read: (view) => {
            if (!this.canScroll(view, seq)) {
              return null;
            }
            const band = getReadableBand ? getReadableBand(view) : undefined;
            if (band === null) {
              return null;
            }
            return {
              band,
              rect: getEditorRangeRect(view, range.from, range.to),
            };
          },
          write: (measured, view) => {
            if (measured && this.canScroll(view, seq)) {
              scrollRectIntoView(view.scrollDOM, measured.rect, measured.band);
            }
          },
        });
      }

      destroy(): void {
        this.destroyed = true;
        this.pendingSeq++;
        this.stopObservingUserScroll();
      }
    },
  );
}

/** Synchronize player state with editor highlighting */
export function createPlayerSynchronizer(
  player: AudioStore,
  bridge: TTSEditorBridge,
): () => void {
  type State = {
    state: TTSCodeMirrorState;
    editorView: EditorView | undefined;
  };

  return mobx.reaction(
    (): State => ({
      state: playerToCodeMirrorState(player),
      editorView: bridge.activeEditor,
    }),
    ({ state: newState, editorView: newEditor }: State, previous?: State) => {
      if (previous?.editorView && previous.editorView !== newEditor) {
        previous.editorView.dispatch({
          effects: setViewState.of({}),
        });
      }
      if (newEditor) {
        newEditor.dispatch({
          effects: setViewState.of(newState),
        });
      }
    },
    {
      fireImmediately: true,
      equals: mobx.comparer.structural,
    },
  );
}

/** Core TTS highlighting extension */
export function createTTSHighlightExtension(
  player: AudioStore,
  bridge: TTSEditorBridge,
  autoscrollSetting: { autoScrollPlayerView: boolean },
  customTheme?: Extension,
  onAutoscroll?: (range: TTSAutoscrollRange) => void,
  getReadableBand?: ReadableBandProvider,
): Extension {
  const ttsHighlightField = createTTSHighlightField();
  const defaultTheme = EditorView.theme({
    ".tts-cm-playing-before, .tts-cm-playing-after": {
      backgroundColor: "rgba(128, 0, 128, 0.2)",
    },
    ".tts-cm-playing-now": {
      backgroundColor: "rgba(128, 0, 128, 0.4)",
    },
  });

  return [
    ttsHighlightField,
    customTheme || defaultTheme,
    createTextChangeHandler(player, bridge),
    createAutoscrollPlugin(
      player,
      bridge,
      autoscrollSetting,
      onAutoscroll,
      getReadableBand,
    ),
  ];
}
