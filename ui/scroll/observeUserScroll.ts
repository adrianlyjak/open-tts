const SCROLL_KEYS = new Set([
  "PageUp",
  "PageDown",
  "Home",
  "End",
  "ArrowUp",
  "ArrowDown",
  " ",
]);

const KEY_SCROLL_WINDOW_MS = 150;

/**
 * Observes genuine user-initiated vertical scroll actions on `scrollEl` (wheel,
 * single-finger vertical touch drag, scrollbar pointer drag, or navigation keys
 * that cause scrolling) without mistaking programmatic smooth scrolls, pinch
 * zoom, horizontal gestures, resizes, or layout shifts for user scrolling.
 */
export function observeUserScroll(
  scrollEl: HTMLElement,
  keyEl: HTMLElement,
  onUserScroll: () => void,
): () => void {
  let draggingScrollbar = false;
  let lastScrollKeyAt = 0;
  let touchStart: { x: number; y: number } | null = null;

  const onWheel = (event: WheelEvent): void => {
    if (event.ctrlKey || (event.deltaY === 0 && event.deltaX !== 0)) {
      return;
    }
    onUserScroll();
  };

  const onTouchStart = (event: TouchEvent): void => {
    if (event.touches.length === 1) {
      touchStart = {
        x: event.touches[0].clientX,
        y: event.touches[0].clientY,
      };
    } else {
      touchStart = null;
    }
  };

  const onTouchMove = (event: TouchEvent): void => {
    if (event.touches.length !== 1) {
      touchStart = null;
      return;
    }
    if (touchStart) {
      const dx = Math.abs(event.touches[0].clientX - touchStart.x);
      const dy = Math.abs(event.touches[0].clientY - touchStart.y);
      if (dx > dy) {
        return;
      }
    }
    onUserScroll();
  };

  const clearTouch = (): void => {
    touchStart = null;
  };

  const onPointerDown = (event: PointerEvent): void => {
    if (event.target === scrollEl) {
      draggingScrollbar = true;
    }
  };

  const clearDrag = (): void => {
    draggingScrollbar = false;
  };

  const onKeyDown = (event: KeyboardEvent): void => {
    if (SCROLL_KEYS.has(event.key)) {
      lastScrollKeyAt = Date.now();
    }
  };

  const onScroll = (): void => {
    if (
      draggingScrollbar ||
      (lastScrollKeyAt > 0 &&
        Date.now() - lastScrollKeyAt <= KEY_SCROLL_WINDOW_MS)
    ) {
      onUserScroll();
    }
  };

  const win = scrollEl.ownerDocument.defaultView ?? window;
  scrollEl.addEventListener("wheel", onWheel, { passive: true });
  scrollEl.addEventListener("touchstart", onTouchStart, { passive: true });
  scrollEl.addEventListener("touchmove", onTouchMove, { passive: true });
  scrollEl.addEventListener("touchend", clearTouch, { passive: true });
  scrollEl.addEventListener("touchcancel", clearTouch, { passive: true });
  scrollEl.addEventListener("pointerdown", onPointerDown, { passive: true });
  scrollEl.addEventListener("scroll", onScroll, { passive: true });
  win.addEventListener("pointerup", clearDrag, { passive: true });
  win.addEventListener("pointercancel", clearDrag, { passive: true });
  keyEl.addEventListener("keydown", onKeyDown, { passive: true });

  return () => {
    scrollEl.removeEventListener("wheel", onWheel);
    scrollEl.removeEventListener("touchstart", onTouchStart);
    scrollEl.removeEventListener("touchmove", onTouchMove);
    scrollEl.removeEventListener("touchend", clearTouch);
    scrollEl.removeEventListener("touchcancel", clearTouch);
    scrollEl.removeEventListener("pointerdown", onPointerDown);
    scrollEl.removeEventListener("scroll", onScroll);
    win.removeEventListener("pointerup", clearDrag);
    win.removeEventListener("pointercancel", clearDrag);
    keyEl.removeEventListener("keydown", onKeyDown);
  };
}
