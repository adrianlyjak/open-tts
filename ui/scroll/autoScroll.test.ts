import { afterEach, describe, expect, it, vi } from "vitest";
import { EditorState } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { AudioStore, AudioTextChunk } from "open-tts";
import {
  createTTSHighlightExtension,
  scrollEditorRangeIntoView,
  setViewState,
  TTSEditorBridge,
} from "../codemirror/TTSCodeMirrorCore";
import { computeAutoScrollTop, scrollRectIntoView } from "./autoScroll";

describe("computeAutoScrollTop", () => {
  // Readable band: top=100, bottom=700 (height=600, midpoint=400, minTopY=108)
  const band = { top: 100, bottom: 700 };

  it.each([
    ["near top of screen", { top: 120, bottom: 160 }, 500, null],
    ["middle of top half", { top: 250, bottom: 320 }, 500, null],
    ["centered on midpoint", { top: 360, bottom: 440 }, 500, null],
    [
      "center past midpoint nudges gently back to midpoint",
      { top: 390, bottom: 480 },
      500,
      535,
    ],
    ["above top edge (clipped offscreen)", { top: 60, bottom: 130 }, 500, 195],
    ["far above viewport", { top: -300, bottom: -240 }, 1000, 330],
    [
      "starting in bottom half centers on midpoint",
      { top: 430, bottom: 490 },
      500,
      560,
    ],
    [
      "below bottom edge (offscreen) centers on midpoint",
      { top: 820, bottom: 880 },
      500,
      950,
    ],
    [
      "tall chunk that fits in band centers cleanly without clipping",
      { top: 172, bottom: 720 },
      500,
      546,
    ],
    [
      "oversized chunk taller than band keeps top inside viewport",
      { top: 380, bottom: 1100 },
      500,
      772,
    ],
    [
      "already anchored oversized chunk does not oscillate",
      { top: 108, bottom: 828 },
      500,
      null,
    ],
    ["clamped to 0 near top of document", { top: 20, bottom: 60 }, 50, 0],
    [
      "clamped to maxScrollTop near bottom",
      { top: 620, bottom: 680 },
      1800,
      2000,
    ],
  ])("handles %s", (_label, rect, scrollTop, expected) => {
    expect(computeAutoScrollTop(band, rect, scrollTop, 2000)).toBe(expected);
  });

  it("returns null when already at the bottom scroll limit", () => {
    expect(
      computeAutoScrollTop(band, { top: 550, bottom: 620 }, 2000, 2000),
    ).toBeNull();
  });
});

describe("scrollRectIntoView and CodeMirror wiring", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    document.body.innerHTML = "";
  });

  it("uses reduced motion auto scroll when prefers-reduced-motion matches", () => {
    const scrollEl = document.createElement("div");
    Object.defineProperty(scrollEl, "scrollHeight", { value: 3000 });
    Object.defineProperty(scrollEl, "clientHeight", { value: 600 });
    scrollEl.scrollTop = 500;
    scrollEl.getBoundingClientRect = () => new DOMRect(0, 100, 400, 600);
    const scrollTo = vi.fn();
    scrollEl.scrollTo = scrollTo;

    const matchMedia = vi.fn().mockReturnValue({ matches: true });
    vi.stubGlobal("matchMedia", matchMedia);

    const scrolled = scrollRectIntoView(scrollEl, { top: 430, bottom: 490 });
    expect(scrolled).toBe(true);
    expect(scrollTo).toHaveBeenCalledWith({ top: 560, behavior: "auto" });
    vi.unstubAllGlobals();
  });

  it("falls back to lineBlockAt for offscreen CodeMirror ranges and honors custom readable band", () => {
    const parent = document.createElement("div");
    document.body.appendChild(parent);
    const view = new EditorView({
      state: EditorState.create({ doc: "First sentence.\nSecond sentence." }),
      parent,
    });
    Object.defineProperty(view.scrollDOM, "scrollHeight", { value: 3000 });
    Object.defineProperty(view.scrollDOM, "clientHeight", { value: 800 });
    view.scrollDOM.scrollTop = 200;
    const scrollTo = vi.fn();
    view.scrollDOM.scrollTo = scrollTo;

    view.coordsAtPos = () => null;
    Object.defineProperty(view, "documentTop", { value: 100 });
    view.lineBlockAt = (pos) =>
      (pos === 0
        ? { from: 0, to: 15, top: 1000, bottom: 1020, height: 20 }
        : {
            from: 16,
            to: 32,
            top: 1040,
            bottom: 1060,
            height: 20,
          }) as ReturnType<EditorView["lineBlockAt"]>;

    // Band 80..740 -> midpoint 410; rect 1100..1160 (height 60) -> targetTopY 380 -> 200 + (1100 - 380) = 920
    const scrolled = scrollEditorRangeIntoView(
      view,
      { from: 0, to: 32 },
      () => ({ top: 80, bottom: 740 }),
    );
    expect(scrolled).toBe(true);
    expect(scrollTo).toHaveBeenCalledWith({ top: 920, behavior: "smooth" });
    view.destroy();
  });

  it("scrolls via requestMeasure, defers custom onAutoscroll, and disables autoscroll only on active-playback user wheel", async () => {
    const parent = document.createElement("div");
    document.body.appendChild(parent);
    const disableAutoScroll = vi.fn();
    const player = {
      autoScrollEnabled: true,
      activeText: { isPlaying: false },
      disableAutoScroll,
    } as unknown as AudioStore;
    const bridge = {
      activeEditor: undefined as EditorView | undefined,
    } as unknown as TTSEditorBridge;

    const view = new EditorView({
      state: EditorState.create({
        doc: "Hello world.",
        extensions: [
          createTTSHighlightExtension(
            player,
            bridge,
            { autoScrollPlayerView: true },
            undefined,
            undefined,
            () => ({ top: 100, bottom: 700 }),
          ),
        ],
      }),
      parent,
    });
    bridge.activeEditor = view;
    Object.defineProperty(view.scrollDOM, "scrollHeight", { value: 3000 });
    Object.defineProperty(view.scrollDOM, "clientHeight", { value: 600 });
    view.scrollDOM.scrollTop = 500;
    const scrollTo = vi.fn();
    view.scrollDOM.scrollTo = scrollTo;
    view.coordsAtPos = () => ({ top: 430, bottom: 490, left: 0, right: 100 });

    // Scrolling before playback starts does not disable autoscroll
    view.scrollDOM.dispatchEvent(new WheelEvent("wheel", { deltaY: 80 }));
    expect(disableAutoScroll).not.toHaveBeenCalled();

    player.activeText = { isPlaying: true } as AudioStore["activeText"];
    const chunk = new AudioTextChunk({
      rawText: "Hello world.",
      start: 0,
      end: 12,
    });
    view.dispatch({
      effects: setViewState.of({
        playerState: {
          isPlaying: true,
          playingTrack: chunk,
          tracks: [chunk],
        },
      }),
    });
    await vi.waitFor(() => {
      expect(scrollTo).toHaveBeenCalledWith({ top: 560, behavior: "smooth" });
    });

    // Programmatic scroll events alone must not disable autoscroll
    view.scrollDOM.dispatchEvent(new Event("scroll"));
    expect(disableAutoScroll).not.toHaveBeenCalled();

    // Real user wheel input during active playback disables autoscroll
    view.scrollDOM.dispatchEvent(new WheelEvent("wheel", { deltaY: 80 }));
    expect(disableAutoScroll).toHaveBeenCalledTimes(1);

    view.destroy();
  });

  it("defers custom onAutoscroll outside CodeMirror updates so layout reads do not throw", async () => {
    const parent = document.createElement("div");
    document.body.appendChild(parent);
    const onAutoscroll = vi.fn();
    const player = {
      autoScrollEnabled: true,
      activeText: { isPlaying: true },
      disableAutoScroll: vi.fn(),
    } as unknown as AudioStore;
    const bridge = {
      activeEditor: undefined as EditorView | undefined,
    } as unknown as TTSEditorBridge;

    const view = new EditorView({
      state: EditorState.create({
        doc: "Hello world.",
        extensions: [
          createTTSHighlightExtension(
            player,
            bridge,
            { autoScrollPlayerView: true },
            undefined,
            (range) => {
              // Calling lineBlockAt/coordsAtPos synchronously inside ViewPlugin.update throws
              view.lineBlockAt(range.from);
              onAutoscroll(range);
            },
          ),
        ],
      }),
      parent,
    });
    bridge.activeEditor = view;

    const chunk = new AudioTextChunk({
      rawText: "Hello world.",
      start: 0,
      end: 12,
    });
    view.dispatch({
      effects: setViewState.of({
        playerState: {
          isPlaying: true,
          playingTrack: chunk,
          tracks: [chunk],
        },
      }),
    });
    expect(onAutoscroll).not.toHaveBeenCalled();
    await vi.waitFor(() => {
      expect(onAutoscroll).toHaveBeenCalledWith({ from: 0, to: 12 });
    });

    // Clearing playback before microtask fires cancels the pending callback
    onAutoscroll.mockClear();
    view.dispatch({
      effects: setViewState.of({
        playerState: { isPlaying: true, playingTrack: chunk, tracks: [chunk] },
      }),
    });
    view.dispatch({ effects: setViewState.of({}) });
    await Promise.resolve();
    expect(onAutoscroll).not.toHaveBeenCalled();
    view.destroy();
  });
});
