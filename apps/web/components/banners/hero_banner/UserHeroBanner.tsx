"use client";

import SlideItems from "@/components/banners/hero_banner/UserHeroSlideItems";
import { useHeroBannerSlider } from "@/lib/home/useHeroBannerSlider";
import { ChevronLeft, ChevronRight } from "lucide-react";
import type { HeroBannerProps } from "shared";

export default function HeroBanner({ banners }: HeroBannerProps) {
  const {
    normalizedBanners,
    slideContainerRef,
    activeBanner,
    animateKey,
    totalItems,
    currentIndex,
    progressWidth,
    handleNextSlide,
    handlePrevSlide,
    handleContainerClick,
  } = useHeroBannerSlider({
    banners,
    autoSlideDelay: 5000,
    slideAnimationDuration: 800,
  });

  if (!totalItems) {
    return (
      <section className="relative min-h-[520px] w-full overflow-hidden bg-slate-900 sm:min-h-[600px] lg:min-h-[700px]">
        <div className="flex min-h-[520px] items-center justify-center px-6 text-center text-white sm:min-h-[600px] lg:min-h-[700px]">
          <div>
            <h1 className="text-3xl font-bold">Khám phá hành trình tiếp theo</h1>
            <p className="mt-3 text-sm text-white/70">
              Tìm tour phù hợp và cùng JourniTrip khám phá những điểm đến mới.
            </p>
          </div>
        </div>
      </section>
    );
  }

  return (
    <>
      <section className="hero-section relative min-h-[520px] w-full overflow-hidden bg-[#111] sm:min-h-[600px] lg:min-h-[700px]" aria-label="Hành trình nổi bật">
        <div
          ref={slideContainerRef}
          className="slide absolute inset-0"
          id="slideContainer"
          onClick={handleContainerClick}
        >
          <SlideItems items={normalizedBanners} />
        </div>

        <div
          key={animateKey}
          className="animate-hero-content absolute inset-x-4 bottom-32 top-24 z-[15] flex flex-col justify-center text-white sm:inset-x-6 sm:top-28 sm:max-w-xl lg:bottom-auto lg:left-[52px] lg:right-auto lg:top-1/2 lg:w-[min(420px,42vw)] lg:-translate-y-1/2"
        >
          <div className="hero-meta mb-2 text-sm font-medium text-white/90 sm:text-lg">
            {activeBanner?.location_name || ""}
          </div>

          <h1 className="hero-title mb-4 line-clamp-3 text-[clamp(32px,8vw,48px)] font-extrabold capitalize leading-[1.1] drop-shadow-[0_8px_24px_rgba(0,0,0,0.25)] sm:text-5xl lg:mb-5 lg:text-[clamp(44px,5vw,76px)] lg:leading-[0.95]">
            {activeBanner?.header || ""}
          </h1>

          <p className="hero-desc mb-5 line-clamp-3 max-w-md text-sm leading-6 text-white/85 lg:mb-6 lg:max-w-[360px]">
            {activeBanner?.description || ""}
          </p>

          <a
            href={activeBanner?.link_to || "#"}
            className="hero-action inline-flex min-h-11 w-fit shrink-0 items-center gap-2.5 rounded-full border border-white/30 bg-black/30 px-5 py-3 text-xs font-semibold uppercase text-white no-underline transition hover:bg-white/20 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white"
          >
            Khám phá điểm đến
          </a>
        </div>

        <div className="absolute bottom-14 left-4 right-24 z-20 flex items-center gap-3 sm:left-6 sm:right-28 lg:bottom-12 lg:left-[calc(50%+10px)] lg:right-auto lg:w-[min(42vw,520px)] lg:-translate-x-1/2 lg:gap-[18px]">
          <div className="flex gap-[10px]">
            <button
              type="button"
              onClick={handlePrevSlide}
              className="grid h-11 w-11 place-items-center rounded-full border border-white/30 bg-black/30 text-lg text-white transition hover:bg-white/20 disabled:opacity-40"
              disabled={totalItems < 2}
              aria-label="Banner trước"
            >
              <ChevronLeft size={18} />
            </button>

            <button
              type="button"
              onClick={handleNextSlide}
              className="grid h-11 w-11 place-items-center rounded-full border border-white/30 bg-black/30 text-lg text-white transition hover:bg-white/20 disabled:opacity-40"
              disabled={totalItems < 2}
              aria-label="Banner tiếp theo"
            >
              <ChevronRight size={18} />
            </button>
          </div>

          <div className="relative h-[3px] flex-1 rounded-full bg-[rgba(255,255,255,0.22)]">
            <div
              className="absolute left-0 top-0 h-full rounded-[inherit] bg-[rgba(255,214,78,0.9)] transition-[width] duration-[450ms] ease-in-out"
              style={{ width: progressWidth }}
            />
          </div>
        </div>

        <div className="absolute bottom-16 right-4 z-20 text-2xl font-bold leading-none text-white sm:right-6 lg:bottom-[38px] lg:right-[42px] lg:text-4xl">
          <span>{currentIndex}</span>
          <small className="ml-1 text-[16px] font-medium opacity-75">
            / {totalItems}
          </small>
        </div>
      </section>
    </>
  );
}
