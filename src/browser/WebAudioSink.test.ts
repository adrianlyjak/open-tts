import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { WebAudioSink } from "./WebAudioSink";

class FakeSourceBuffer {
  updating = false;
  timestampOffset = 0;
  private listeners = new Map<string, Set<() => void>>();
  appended: ArrayBuffer[] = [];
  buffered = {
    length: 0,
    start: () => 0,
    end: () => 0,
  };

  addEventListener(event: string, listener: () => void): void {
    const set = this.listeners.get(event) ?? new Set();
    set.add(listener);
    this.listeners.set(event, set);
  }

  removeEventListener(event: string, listener: () => void): void {
    this.listeners.get(event)?.delete(listener);
  }

  appendBuffer(data: ArrayBuffer): void {
    this.appended.push(data);
    this.buffered = {
      length: 1,
      start: () => 0,
      end: () => 5,
    };
  }

  remove(): void {
    this.buffered = {
      length: 0,
      start: () => 0,
      end: () => 0,
    };
  }
}

class FakeMediaSource {
  static instances: FakeMediaSource[] = [];
  private listeners = new Map<string, Set<() => void>>();
  sourceBuffer = new FakeSourceBuffer();

  constructor() {
    FakeMediaSource.instances.push(this);
  }

  addEventListener(event: string, listener: () => void): void {
    const set = this.listeners.get(event) ?? new Set();
    set.add(listener);
    this.listeners.set(event, set);
    if (event === "sourceopen") {
      queueMicrotask(() => listener());
    }
  }

  removeEventListener(event: string, listener: () => void): void {
    this.listeners.get(event)?.delete(listener);
  }

  addSourceBuffer(): FakeSourceBuffer {
    return this.sourceBuffer;
  }
}

describe("WebAudioSink", () => {
  const createObjectURL = vi.fn(() => "blob:mock-audio");
  const revokeObjectURL = vi.fn();

  beforeEach(() => {
    FakeMediaSource.instances = [];
    createObjectURL.mockClear();
    revokeObjectURL.mockClear();
    vi.stubGlobal("MediaSource", FakeMediaSource);
    vi.spyOn(URL, "createObjectURL").mockImplementation(createObjectURL);
    vi.spyOn(URL, "revokeObjectURL").mockImplementation(revokeObjectURL);
    vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});
    vi.spyOn(HTMLMediaElement.prototype, "load").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("defers MediaSource creation until first media load in createLazy()", async () => {
    const sink = WebAudioSink.createLazy();

    expect(FakeMediaSource.instances).toHaveLength(0);
    expect(createObjectURL).not.toHaveBeenCalled();
    expect(sink.bufferedStart).toBeUndefined();

    sink.setRate(1.25);
    expect(sink.audioElement.playbackRate).toBe(1.25);
    await sink.clearMedia();
    expect(FakeMediaSource.instances).toHaveLength(0);

    const buf = new ArrayBuffer(16);
    await sink.switchMedia(buf);

    expect(FakeMediaSource.instances).toHaveLength(1);
    expect(createObjectURL).toHaveBeenCalledTimes(1);
    expect(FakeMediaSource.instances[0].sourceBuffer.appended).toEqual([buf]);

    sink.destroy();
    expect(revokeObjectURL).toHaveBeenCalledWith("blob:mock-audio");
  });

  it("deduplicates concurrent ensureReady calls and supports destroy before init", async () => {
    const sink = WebAudioSink.createLazy();
    const [sb1, sb2] = await Promise.all([
      sink.ensureReady(),
      sink.ensureReady(),
    ]);

    expect(sb1).toBe(sb2);
    expect(FakeMediaSource.instances).toHaveLength(1);
    sink.destroy();

    const unusedSink = WebAudioSink.createLazy();
    unusedSink.destroy();
    expect(FakeMediaSource.instances).toHaveLength(1);
    await expect(unusedSink.ensureReady()).rejects.toThrow(/destroyed/i);
  });
});
