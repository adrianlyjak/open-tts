import { afterEach, describe, expect, it, vi } from "vitest";
import { observeUserScroll } from "./observeUserScroll";

describe("observeUserScroll", () => {
  afterEach(() => {
    vi.useRealTimers();
    document.body.innerHTML = "";
  });

  function setup() {
    const root = document.createElement("div");
    const scrollEl = document.createElement("div");
    const contentEl = document.createElement("div");
    scrollEl.appendChild(contentEl);
    root.appendChild(scrollEl);
    document.body.appendChild(root);

    const onUserScroll = vi.fn();
    const dispose = observeUserScroll(scrollEl, root, onUserScroll);
    return { root, scrollEl, contentEl, onUserScroll, dispose };
  }

  it("ignores plain programmatic scroll events", () => {
    const { scrollEl, onUserScroll, dispose } = setup();
    scrollEl.dispatchEvent(new Event("scroll"));
    expect(onUserScroll).not.toHaveBeenCalled();
    dispose();
  });

  it("fires on vertical wheel and single-finger vertical touchmove, ignoring zoom and horizontal gestures", () => {
    const { scrollEl, onUserScroll, dispose } = setup();
    scrollEl.dispatchEvent(new WheelEvent("wheel", { deltaY: 60 }));
    // Ignored: pinch-zoom and horizontally dominant wheel
    scrollEl.dispatchEvent(
      new WheelEvent("wheel", { deltaY: 60, ctrlKey: true }),
    );
    scrollEl.dispatchEvent(new WheelEvent("wheel", { deltaX: 80, deltaY: 2 }));
    expect(onUserScroll).toHaveBeenCalledTimes(1);

    const makeTouch = (
      type: string,
      touches: Array<{ clientX: number; clientY: number }>,
    ) => {
      const ev = new Event(type);
      Object.defineProperty(ev, "touches", { value: touches });
      return ev;
    };
    // Ignored: multi-touch pinch and trailing single-finger move after pinch release
    scrollEl.dispatchEvent(
      makeTouch("touchmove", [
        { clientX: 0, clientY: 0 },
        { clientX: 50, clientY: 50 },
      ]),
    );
    scrollEl.dispatchEvent(
      makeTouch("touchmove", [{ clientX: 0, clientY: 60 }]),
    );
    // Ignored: horizontal swipe
    scrollEl.dispatchEvent(
      makeTouch("touchstart", [{ clientX: 0, clientY: 0 }]),
    );
    scrollEl.dispatchEvent(
      makeTouch("touchmove", [{ clientX: 80, clientY: 10 }]),
    );
    expect(onUserScroll).toHaveBeenCalledTimes(1);

    // Accepted: vertical single-finger drag
    scrollEl.dispatchEvent(
      makeTouch("touchstart", [{ clientX: 0, clientY: 0 }]),
    );
    scrollEl.dispatchEvent(
      makeTouch("touchmove", [{ clientX: 5, clientY: 60 }]),
    );
    expect(onUserScroll).toHaveBeenCalledTimes(2);
    dispose();
  });

  it("fires on scrollbar drag (pointerdown on scrollEl + scroll) but not content clicks", () => {
    const { scrollEl, contentEl, onUserScroll, dispose } = setup();

    // Clicking inside content does not mark scrollbar drag
    contentEl.dispatchEvent(new Event("pointerdown", { bubbles: true }));
    scrollEl.dispatchEvent(new Event("scroll"));
    expect(onUserScroll).not.toHaveBeenCalled();

    // Pointerdown directly on scrollEl (the scrollbar) + scroll triggers user scroll
    scrollEl.dispatchEvent(new Event("pointerdown"));
    scrollEl.dispatchEvent(new Event("scroll"));
    expect(onUserScroll).toHaveBeenCalledTimes(1);

    // Releasing pointer clears drag state
    window.dispatchEvent(new Event("pointerup"));
    scrollEl.dispatchEvent(new Event("scroll"));
    expect(onUserScroll).toHaveBeenCalledTimes(1);
    dispose();
  });

  it("fires when a navigation key causes scrolling within the window, and ignores unrelated keys", () => {
    vi.useFakeTimers();
    const { root, scrollEl, onUserScroll, dispose } = setup();

    root.dispatchEvent(new KeyboardEvent("keydown", { key: "a" }));
    scrollEl.dispatchEvent(new Event("scroll"));
    expect(onUserScroll).not.toHaveBeenCalled();

    root.dispatchEvent(new KeyboardEvent("keydown", { key: "PageDown" }));
    vi.advanceTimersByTime(50);
    scrollEl.dispatchEvent(new Event("scroll"));
    expect(onUserScroll).toHaveBeenCalledTimes(1);

    vi.advanceTimersByTime(200);
    scrollEl.dispatchEvent(new Event("scroll"));
    expect(onUserScroll).toHaveBeenCalledTimes(1);
    dispose();
  });

  it("stops listening after dispose", () => {
    const { scrollEl, onUserScroll, dispose } = setup();
    dispose();
    scrollEl.dispatchEvent(new Event("wheel"));
    scrollEl.dispatchEvent(new Event("touchmove"));
    expect(onUserScroll).not.toHaveBeenCalled();
  });
});
