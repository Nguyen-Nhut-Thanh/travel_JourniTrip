"use client";

import { useDesktopEffects } from "@/lib/hooks/useDesktopEffects";
import { useEffectsInViewport } from "@/lib/hooks/useEffectsInViewport";

/** The aurora is rendered once to an image instead of filtering it every frame. */
export default function WhyChooseBackdrop() {
  const desktop = useDesktopEffects();
  const { ref, visible } = useEffectsInViewport<HTMLDivElement>(desktop);
  return (
    <div ref={ref} data-effects-active={visible} aria-hidden="true" className="why-choose-backdrop pointer-events-none absolute inset-0 overflow-hidden">
      <img
        src="/images/home/why-choose-aurora.webp"
        alt=""
        width={1600}
        height={1000}
        loading="lazy"
        decoding="async"
        draggable={false}
        className="h-full w-full object-cover object-[70%_top] lg:object-top"
      />
    </div>
  );
}
