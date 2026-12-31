export interface ViewportBand {
  top: number;
  bottom: number;
}

export interface VerticalRect {
  top: number;
  bottom: number;
}

const EDGE_MARGIN_PX = 8;

/**
 * Pure scroll target calculation for viewport-aware autoscroll.
 *
 * Returns null when the target already sits cleanly inside the top half of
 * `band` (no scroll needed). When the target is offscreen or crosses the
 * vertical midpoint, returns the clamped scrollTop that centers it on the
 * midpoint while keeping the top of oversized targets inside `band`.
 */
export function computeAutoScrollTop(
  band: ViewportBand,
  target: VerticalRect,
  currentScrollTop: number,
  maxScrollTop: number,
): number | null {
  const height = band.bottom - band.top;
  if (height <= 0) {
    return null;
  }
  const midpoint = band.top + height / 2;
  const targetHeight = Math.max(0, target.bottom - target.top);
  const targetCenter = target.top + targetHeight / 2;
  const inTopHalf =
    target.top >= band.top + EDGE_MARGIN_PX &&
    targetCenter <= midpoint &&
    target.bottom <= band.bottom - EDGE_MARGIN_PX;

  if (inTopHalf) {
    return null;
  }

  const targetTopY = Math.max(
    band.top + EDGE_MARGIN_PX,
    midpoint - targetHeight / 2,
  );
  const rawTarget = currentScrollTop + (target.top - targetTopY);
  const clamped = Math.max(0, Math.min(Math.max(0, maxScrollTop), rawTarget));

  if (Math.abs(clamped - currentScrollTop) < 2) {
    return null;
  }
  return clamped;
}

/**
 * Smoothly scrolls `scrollEl` so `target` stays comfortably visible (centered
 * on the midpoint once past halfway or offscreen, with oversized targets pinned
 * to the top margin). Honors `prefers-reduced-motion: reduce`.
 */
export function scrollRectIntoView(
  scrollEl: HTMLElement,
  target: VerticalRect,
  band?: ViewportBand,
): boolean {
  const rect = band ?? scrollEl.getBoundingClientRect();
  if (rect.bottom <= rect.top) {
    return false;
  }
  const maxScrollTop = scrollEl.scrollHeight - scrollEl.clientHeight;
  const targetTop = computeAutoScrollTop(
    rect,
    target,
    scrollEl.scrollTop,
    maxScrollTop,
  );
  if (targetTop === null) {
    return false;
  }
  const win = scrollEl.ownerDocument.defaultView;
  const reducedMotion = Boolean(
    win?.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches,
  );
  scrollEl.scrollTo({
    top: targetTop,
    behavior: reducedMotion ? "auto" : "smooth",
  });
  return true;
}
