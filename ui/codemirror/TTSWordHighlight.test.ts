import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { EditorView } from "@codemirror/view";
import * as mobx from "mobx";
import {
  AudioSink,
  AudioStore,
  AudioTextChunk,
  CancellablePromise,
  DEFAULT_SETTINGS,
  TTSPluginSettings,
} from "open-tts";
import { createWordHighlightExtension } from "./TTSWordHighlight";

const DOC = "Intro. Say **bold** words.";

describe("createWordHighlightExtension", () => {
  let view: EditorView;
  let settings: TTSPluginSettings;
  let sink: { isPlaying: boolean };
  let audio: EventTarget & { currentTime: number };
  let player: { activeText: { currentChunk: AudioTextChunk } | null };
  let activeEditor: mobx.IObservableValue<EditorView | undefined>;

  beforeEach(() => {
    vi.useFakeTimers();
    const chunk = new AudioTextChunk({
      rawText: DOC.slice(7),
      start: 7,
      end: DOC.length,
    });
    chunk.setLoaded({
      data: new ArrayBuffer(0),
      format: "mp3",
      wordTimings: [
        { word: "Say", start: 0, end: 1 },
        { word: "bold", start: 1, end: 2 },
        { word: "words", start: 2, end: 3 },
      ],
    });
    chunk.timelineStartSeconds = 10;
    settings = mobx.observable({ ...DEFAULT_SETTINGS });
    audio = Object.assign(new EventTarget(), { currentTime: 11.5 });
    sink = mobx.observable(
      {
        isPlaying: true,
        get currentTime() {
          return audio.currentTime;
        },
        waitForSeeking: () =>
          CancellablePromise.fromEvent(audio, "seeking").thenCancellable(
            () => undefined,
          ),
      },
      { currentTime: false, waitForSeeking: false },
    );
    activeEditor = mobx.observable.box(undefined, { deep: false });
    player = mobx.observable(
      { activeText: { currentChunk: chunk } },
      { activeText: mobx.observable.ref },
    );
    view = new EditorView({
      doc: DOC,
      extensions: createWordHighlightExtension(
        player as unknown as AudioStore,
        sink as unknown as AudioSink,
        settings,
        () => activeEditor.get(),
      ),
    });
    mobx.runInAction(() => activeEditor.set(view));
  });

  afterEach(() => {
    view.destroy();
    vi.useRealTimers();
  });

  const highlighted = (): string | undefined => {
    vi.advanceTimersByTime(50);
    return view.dom.querySelector(".tts-cm-word-now")?.textContent ?? undefined;
  };

  it("follows the audio from word to word", () => {
    expect(highlighted()).toBe("bold");
    audio.currentTime = 12.5;
    expect(highlighted()).toBe("words");
  });

  it("keeps the word but requests no frames while paused", () => {
    mobx.runInAction(() => (sink.isPlaying = false));
    expect(highlighted()).toBe("bold");
    expect(vi.getTimerCount()).toBe(0);
  });

  it("moves to the word sought to while paused", async () => {
    mobx.runInAction(() => (sink.isPlaying = false));
    expect(highlighted()).toBe("bold");
    for (const [time, word] of [
      [12.5, "words"],
      [10.5, "Say"],
    ] as const) {
      audio.currentTime = time;
      audio.dispatchEvent(new Event("seeking"));
      await vi.advanceTimersByTimeAsync(50);
      expect(highlighted()).toBe(word);
    }
  });

  it("restores the word when deleting it is undone while paused", () => {
    mobx.runInAction(() => (sink.isPlaying = false));
    expect(highlighted()).toBe("bold");
    const from = DOC.indexOf("bold");
    view.dispatch({ changes: { from, to: from + 4 } });
    view.dispatch({ changes: { from, insert: "bold" } });
    expect(highlighted()).toBe("bold");
  });

  it("clears the word when its chunk's audio is dropped by an edit", () => {
    mobx.runInAction(() => (sink.isPlaying = false));
    expect(highlighted()).toBe("bold");
    const chunk = player.activeText!.currentChunk;
    view.dispatch({ changes: { from: DOC.length - 1, insert: " here" } });
    // the player hears about edits later, possibly after the next frame
    vi.advanceTimersByTime(50);
    mobx.runInAction(() => {
      chunk.rawText = view.state.doc.sliceString(7);
      chunk.audio = undefined;
      chunk.duration = undefined;
    });
    expect(highlighted()).toBeUndefined();
  });

  it("clears the word and stays idle when this editor is not being read", () => {
    expect(highlighted()).toBe("bold");
    mobx.runInAction(() => activeEditor.set(undefined));
    expect(highlighted()).toBeUndefined();
    const frames = vi.spyOn(window, "requestAnimationFrame");
    mobx.runInAction(() => (sink.isPlaying = false));
    expect(frames).not.toHaveBeenCalled();
    frames.mockRestore();
  });

  it("clears the word when the text is closed or the setting is turned off", () => {
    mobx.runInAction(() => (sink.isPlaying = false));
    expect(highlighted()).toBe("bold");
    mobx.runInAction(() => (settings.highlightWords = false));
    expect(highlighted()).toBeUndefined();
    mobx.runInAction(() => (settings.highlightWords = true));
    expect(highlighted()).toBe("bold");
    mobx.runInAction(() => (player.activeText = null));
    expect(highlighted()).toBeUndefined();
  });
});
