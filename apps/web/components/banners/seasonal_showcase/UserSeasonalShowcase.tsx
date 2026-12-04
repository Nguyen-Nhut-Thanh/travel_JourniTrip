"use client";

import { useId, type CSSProperties } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import type { SeasonalShowcase, SeasonalShowcasePayload } from "shared";
import { ImageWithFallback } from "@/components/common/dialogs_and_feedback/media/ImageWithFallback";
import { useDesktopEffects } from "@/lib/hooks/useDesktopEffects";
import { useEffectsInViewport } from "@/lib/hooks/useEffectsInViewport";
import { useHorizontalTourSlider } from "@/lib/hooks/useHorizontalTourSlider";
import { normalizeImageSrc, PLACEHOLDER_IMAGE } from "@/lib/utils/images";

// The poster stays reserved during SSR; touch devices and reduced motion use the native gallery.
const DESKTOP = "hidden [@media(min-width:1024px)_and_(hover:hover)_and_(pointer:fine)_and_(prefers-reduced-motion:no-preference)]:block";
const TOUCH = "[@media(min-width:1024px)_and_(hover:hover)_and_(pointer:fine)_and_(prefers-reduced-motion:no-preference)]:hidden";

function photoPosition(index: number, count: number) {
  const rows = count >= 9 ? [2, 4, count - 6] : count >= 6 ? [2, 3, count - 5] : [1, Math.min(2, count - 1), Math.max(0, count - 3)];
  let row = 0;
  let col = index;
  while (row < 2 && col >= rows[row]) col -= rows[row++];
  return { left: `${col * 24.7 - row * 10.4}cqw`, top: `${row * 17.6}cqw` };
}

function PosterPhoto({ url, index, count, title }: {
  url: string; index: number; count: number; title: string;
}) {
  const image = normalizeImageSrc(url) || PLACEHOLDER_IMAGE;
  return (
    <figure
      style={{ ...photoPosition(index, count), "--photo": `url(${JSON.stringify(image)})` } as CSSProperties}
      className="group absolute h-[15.2cqw] w-[22.5cqw] [transform-style:preserve-3d]">
      <span aria-hidden className="pointer-events-none absolute inset-0 bg-slate-500/15 shadow-[0_1cqw_1.5cqw_#527a9e38] [transform:translate3d(-.5cqw,.6cqw,0)]" />
      <span className="relative block size-full [transform:translateZ(0)] [transform-style:preserve-3d] transition-transform duration-300 ease-out group-hover:[transform:translateZ(2.2cqw)]">
        <span aria-hidden className="absolute left-px top-0 h-full w-[1.5cqw] origin-left bg-sky-200 bg-(image:--photo) [background-size:24cqw_16.7cqw] [transform:translateZ(1.5cqw)_rotateY(90deg)]" />
        <span aria-hidden className="absolute bottom-px left-0 h-[1.5cqw] w-full origin-bottom bg-sky-200 bg-(image:--photo) [background-size:24cqw_16.7cqw] [background-position:-1.5cqw_bottom] [transform:translateZ(1.5cqw)_rotateX(90deg)]" />
        <ImageWithFallback src={url} alt={`${title} — ảnh ${index + 1}`} loading="lazy" decoding="async" width={900} height={600}
          className="absolute inset-0 size-full bg-sky-100 object-cover [transform:translateZ(1.5cqw)]" />
      </span>
    </figure>
  );
}

export function SeasonalShowcaseContent({ showcase }: { showcase: SeasonalShowcasePayload }) {
  const titleId = useId();
  const desktopEffects = useDesktopEffects();
  const { ref, visible } = useEffectsInViewport<HTMLElement>(desktopEffects);
  const images = showcase.image_urls.slice(0, 11);
  const { sliderRef, canScrollLeft, canScrollRight, scroll } = useHorizontalTourSlider(images.length);

  if (!images.length) return null;

  return (
    <section ref={ref} aria-labelledby={titleId} data-seasonal-showcase className="min-w-0 [container-type:inline-size]">
      <div className={`${DESKTOP} relative h-[min(78svh,720px)] min-h-80 w-full overflow-hidden border-y border-sky-200/70 bg-[radial-gradient(ellipse_at_78%_82%,#fff_0%,#edf7fe_44%,#d8eefc_100%)]`}>
        <div className="relative mx-auto h-full w-full max-w-[min(1440px,156svh)] [container-type:inline-size]">
          {visible && <div data-seasonal-poster className="absolute left-[-4cqw] top-[13.5cqw] z-5 origin-top-left [transform:rotateX(48deg)_rotateZ(-20deg)] [transform-style:preserve-3d]">
            {images.map((url, index) => <PosterPhoto key={`${index}:${url}`} url={url} index={index} count={images.length} title={showcase.title} />)}
          </div>}
          <div aria-hidden className="pointer-events-none absolute inset-0 z-[6] bg-[radial-gradient(ellipse_64%_40%_at_85%_100%,#f7fbff_0%,#f7fbffed_52%,#f7fbff00_100%)]" />
          <div className="pointer-events-none absolute bottom-[2.8cqw] right-[3.5cqw] z-10 w-[63cqw] text-slate-800">
            <div className="ml-[12cqw]">
              <h2 id={titleId} className="line-clamp-2 text-[clamp(22px,2.55cqw,34px)] leading-tight font-bold tracking-wide text-slate-900 uppercase [overflow-wrap:anywhere]">{showcase.title}</h2>
              <p className="mt-[1.2cqw] line-clamp-4 text-[clamp(14px,1.38cqw,18px)] leading-relaxed whitespace-pre-line [overflow-wrap:anywhere]">{showcase.caption}</p>
            </div>
          </div>
        </div>
      </div>

      <div className={`${TOUCH} min-w-0 overflow-hidden border-y border-sky-100 bg-linear-to-br from-slate-50 to-sky-50`}>
        <div className="p-5 sm:p-7">
          <p className="mb-3 text-xs font-semibold tracking-widest text-blue-700 uppercase">Cảm hứng theo mùa</p>
          <h2 id={`${titleId}-touch`} className="text-2xl leading-tight font-bold text-slate-900 [overflow-wrap:anywhere] sm:text-3xl">{showcase.title}</h2>
          <p className="mt-3 text-sm leading-relaxed whitespace-pre-line text-slate-600 [overflow-wrap:anywhere] sm:text-base">{showcase.caption}</p>
        </div>
        <div ref={sliderRef} role="region" aria-label={`Bộ ảnh ${showcase.title}`} tabIndex={0}
          onKeyDown={event => { if (event.key === "ArrowLeft" || event.key === "ArrowRight") { event.preventDefault(); scroll(event.key === "ArrowLeft" ? "left" : "right"); } }}
          className="tour-horizontal-slider flex min-w-0 snap-x snap-proximity gap-3 overflow-x-auto overscroll-x-contain px-5 pb-3 [scroll-padding-inline:1.25rem] [scrollbar-width:thin] [scrollbar-color:#b8cbed_transparent] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-blue-500 sm:gap-4 sm:px-7">
          {images.map((url, index) => <article key={`${index}:${url}`} className="w-[86%] shrink-0 snap-start sm:w-[46%] xl:w-[31%]">
            <figure className="aspect-3/2 w-full overflow-hidden rounded-2xl bg-sky-100">
              <ImageWithFallback src={url} alt={`${showcase.title} — ảnh ${index + 1}`} loading="lazy" decoding="async" width={900} height={600} className="size-full object-cover" />
            </figure>
          </article>)}
        </div>
        <div className="flex items-center justify-between gap-3 px-5 pt-2 pb-4 text-xs text-slate-500 sm:px-7">
          <span>{images.length} ảnh</span>
          {images.length > 1 && <div className="flex gap-2">
            <button type="button" aria-label="Ảnh phía trước" disabled={!canScrollLeft} onClick={() => scroll("left")} className="grid size-11 place-items-center rounded-full border border-sky-200 bg-white text-slate-700 disabled:opacity-35"><ChevronLeft size={19} /></button>
            <button type="button" aria-label="Ảnh tiếp theo" disabled={!canScrollRight} onClick={() => scroll("right")} className="grid size-11 place-items-center rounded-full border border-sky-200 bg-white text-slate-700 disabled:opacity-35"><ChevronRight size={19} /></button>
          </div>}
        </div>
      </div>

    </section>
  );
}

export default function SeasonalShowcaseSection({ showcase }: { showcase: SeasonalShowcase | null }) {
  if (!showcase?.image_urls.length) return null;
  return <SeasonalShowcaseContent showcase={showcase} />;
}
