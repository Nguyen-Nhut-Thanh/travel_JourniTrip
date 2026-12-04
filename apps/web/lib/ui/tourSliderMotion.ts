export const TOUR_SLIDER_MOTION_EVENT = "journitrip:tour-slider-motion";

let scrolling = false;
let endTimer: number | undefined;

export function syncTourSliderDecorations() {
  document.querySelectorAll<SVGSVGElement>("#about-home svg").forEach(svg => {
    if (scrolling) svg.pauseAnimations?.();
    else svg.unpauseAnimations?.();
  });
}

/** Keep native scrolling free to run; decorative motion resumes as soon as scrolling settles. */
export function noteTourSliderMotion() {
  if (!scrolling) {
    scrolling = true;
    document.documentElement.setAttribute("data-tour-scrolling", "true");
    syncTourSliderDecorations();
    window.dispatchEvent(new CustomEvent(TOUR_SLIDER_MOTION_EVENT, { detail: true }));
  }
  window.clearTimeout(endTimer);
  endTimer = window.setTimeout(() => {
    scrolling = false;
    document.documentElement.removeAttribute("data-tour-scrolling");
    syncTourSliderDecorations();
    window.dispatchEvent(new CustomEvent(TOUR_SLIDER_MOTION_EVENT, { detail: false }));
  }, 140);
}
