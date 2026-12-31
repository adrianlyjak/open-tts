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
 * Observes genuine user-initiated scroll actions on `scrollEl` (wheel, touch
 * drag, scrollbar pointer drag, or keyboard navigation that causes scrolling)
 * without mistaking programmatic smooth scrolls, resizes, or layout shifts for
 * user scrolling. Returns a cleanup function.
 */
export function observeUserScroll(
  scrollEl: HTMLElement,
  keyEl: HTMLElement,
  onUserScroll: () => void,
): () => void {
  let draggingScrollbar = false;
  let lastScrollKeyAt = 0;

  const onWheel = (): void => {
    onUserScroll();
  };

  const onTouchMove = (): void => {
    onUserScroll();
  };

  const onPointerDown = (event: PointerEvent): void => {
    // Clicking the scroll container itself (its scrollbar track/thumb) rather
    // than content inside it indicates a scrollbar drag.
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
  scrollEl.addEventListener("touchmove", onTouchMove, { passive: true });
  scrollEl.addEventListener("pointerdown", onPointerDown, { passive: true });
  scrollEl.addEventListener("scroll", onScroll, { passive: true });
  win.addEventListener("pointerup", clearDrag, { passive: true });
  win.addEventListener("pointercancel", clearDrag, { passive: true });
  keyEl.addEventListener("keydown", onKeyDown, { passive: true });

  return () => {
    scrollEl.removeEventListener("wheel", onWheel);
    scrollEl.removeEventListener("touchmove", onTouchMove);
    scrollEl.removeEventListener("pointerdown", onPointerDown);
    scrollEl.removeEventListener("scroll", onScroll);
    win.removeEventListener("pointerup", clearDrag);
    win.removeEventListener("pointercancel", clearDrag);
    keyEl.removeEventListener("keydown", onKeyDown);
  };
}
