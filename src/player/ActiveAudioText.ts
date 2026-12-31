import * as mobx from "mobx";
import { action, computed, observable } from "mobx";
import { randomId, splitParagraphs, splitSentences } from "../util/misc";
import { AudioSystem } from "./AudioSystem";
import { ChunkPlayer } from "./ChunkPlayer";
import { onMultiTextChanged } from "./onMultiTextChanged";
import { TTSErrorInfo } from "../models/tts-model";
import {
  AudioText,
  AudioTextChunk,
  AudioTextOptions,
  CommentPart,
} from "./AudioTextChunk";
import { CommentHandling } from "./TTSPluginSettings";
import { findUnrendered } from "../util/findUnrendered";

export interface TextEdit {
  position: number;
  type: "add" | "remove";
  text: string;
}
/** Player interface for loading and controlling a track */
export interface ActiveAudioText {
  audio: AudioText;
  queue: ChunkPlayer | undefined;
  isPlaying: boolean;
  isLoading: boolean;
  error: TTSErrorInfo | undefined;
  position: number;
  lastPositionChange: number;
  currentChunk: AudioTextChunk | null;

  play(): void;
  pause(): void;
  destroy(): void;
  goToNext(): void;
  goToPrevious(): void;
  setPosition(position: number): void;
  onTextChanged(position: number, type: "add" | "remove", text: string): void;
  onMultiTextChanged(
    changes: { position: number; type: "add" | "remove"; text: string }[],
  ): void;
}

export class ActiveAudioTextImpl implements ActiveAudioText {
  audio: AudioText;
  private system: AudioSystem;

  private playReaction: mobx.IReactionDisposer;
  queue: ChunkPlayer | undefined = undefined;

  // goes to -1 once completed
  position = 0;
  lastPositionChange = Date.now();
  get currentChunk(): AudioTextChunk | null {
    if (this.position < 0) {
      return null;
    }
    return this.audio.chunks[this.position];
  }

  get isPlaying(): boolean {
    return this.system.audioSink.isPlaying;
  }

  get isLoading(): boolean {
    return !!this.currentChunk?.loading;
  }

  get error(): TTSErrorInfo | undefined {
    const isFailed = this.currentChunk?.failed;
    if (!isFailed) {
      return undefined;
    }
    const error =
      this.currentChunk.failureInfo ??
      new TTSErrorInfo("unknown", {
        error: {
          message: "an unknown error occurred",
          type: "unknown",
          code: "unknown",
          param: undefined,
        },
      });
    return error;
  }

  constructor(audio: AudioText, system: AudioSystem) {
    this.audio = audio;
    this.system = system;

    this.queue = new ChunkPlayer({
      activeAudioText: this,
      system: this.system,
    });

    mobx.makeObservable(this, {
      isPlaying: computed,
      isLoading: computed,
      position: observable,
      error: computed,
      queue: observable,
      destroy: action,
      goToNext: action,
      goToPrevious: action,
      setPosition: action,
      onMultiTextChanged: action,
      onTextChanged: action,
    });
  }

  onTextChanged(position: number, type: "add" | "remove", text: string): void {
    onMultiTextChanged([{ position, type, text }], this.audio.chunks);
  }
  onMultiTextChanged(
    changes: { position: number; type: "add" | "remove"; text: string }[],
  ): void {
    onMultiTextChanged(changes, this.audio.chunks);
  }

  play() {
    this.system.audioSink.play();
  }

  pause(): void {
    this.system.audioSink.pause();
  }

  destroy(): void {
    this.system.audioSink?.pause();
    this.queue?.destroy();
    this.playReaction?.();
  }

  goToNext(): void {
    if (this.position === -1) {
      return;
    }
    let next = this.position + 1;
    if (next >= this.audio.chunks.length) {
      next = -1;
    }
    this.position = next;
  }

  goToPrevious(): void {
    let next;
    if (this.position == -1) {
      next = this.audio.chunks.length - 1;
    } else {
      next = this.position - 1;
      if (next < 0) {
        next = 0;
      }
    }
    this.position = next;
  }
  setPosition(position: number): void {
    this.position = position;
    this.lastPositionChange = Date.now();
  }
}

interface TextPiece {
  rawText: string;
  /** Group id for an obsidian %% comment %% so its first non-empty chunk is announced */
  commentGroup?: number;
}

/** Splits text into chunk-sized pieces that never mix comments and other text */
function splitIntoPieces(
  text: string,
  chunkType: "sentence" | "paragraph",
  minChunkLength: number,
  commentHandling: CommentHandling,
): TextPiece[] {
  const split = (part: string): string[] =>
    chunkType === "sentence"
      ? splitSentences(part, { minLength: minChunkLength })
      : splitParagraphs(part, { maxChunkSize: 1000 });
  const pieces: TextPiece[] = [];
  const addText = (part: string) => {
    for (const rawText of split(part)) {
      pieces.push({ rawText });
    }
  };
  let lastIndex = 0;
  let commentGroup = 0;
  for (const { kind, from, to } of findUnrendered(text)) {
    if (kind !== "comment") {
      continue;
    }
    addText(text.slice(lastIndex, from));
    commentGroup += 1;
    if (commentHandling === "skip") {
      pieces.push({ rawText: text.slice(from, to), commentGroup });
    } else {
      for (const rawText of split(text.slice(from, to))) {
        pieces.push({ rawText, commentGroup });
      }
    }
    lastIndex = to;
  }
  addText(text.slice(lastIndex));
  return pieces;
}

export function buildTrack(
  opts: AudioTextOptions,
  chunkType: "sentence" | "paragraph" = "sentence",
  commentHandling: CommentHandling = "read",
): AudioText {
  const pieces = splitIntoPieces(
    opts.text,
    chunkType,
    opts.minChunkLength ?? 20,
    commentHandling,
  );
  const firstText = pieces[0]?.rawText ?? "";

  let start = opts.start;
  let announcedGroup = 0;
  const chunks = [];
  for (const { rawText: s, commentGroup } of pieces) {
    const end = start + s.length;
    if (commentGroup && commentHandling === "skip") {
      start = end;
      continue;
    }
    const comment: CommentPart | undefined = commentGroup
      ? announcedGroup === commentGroup
        ? "rest"
        : "start"
      : undefined;
    const chunk: AudioTextChunk = new AudioTextChunk({
      rawText: s,
      start,
      end,
      comment,
    });
    // Only include chunks that have actual text content after cleaning
    if (chunk.text.trim().length > 0) {
      if (commentGroup) {
        announcedGroup = commentGroup;
      }
      chunks.push(chunk);
    }
    start = end;
  }
  return observable({
    id: randomId(),
    filename: opts.filename,
    friendlyName:
      opts.filename +
      ": " +
      firstText.slice(0, 20) +
      (firstText.length > 20 ? "..." : ""),
    created: new Date().valueOf(),
    chunks: chunks,
  });
}
