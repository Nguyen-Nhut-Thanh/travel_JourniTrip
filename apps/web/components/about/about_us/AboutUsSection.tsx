"use client";

import { useEffect, useState } from "react";
import { TopWaveDivider, BottomWaveDivider } from "@/components/common/dividers";
import { AboutUsContent } from "./AboutUsContent";
import { AboutUsPhotoCollage } from "./AboutUsPhotoCollage";
import AboutUsDesktopBackdrop from "./AboutUsDesktopBackdrop";
import { AboutUsDesktopPhotoCollage } from "./AboutUsDesktopPhotoCollage";
import { useDesktopEffects } from "@/lib/hooks/useDesktopEffects";
import { useEffectsInViewport } from "@/lib/hooks/useEffectsInViewport";
import { syncTourSliderDecorations } from "@/lib/ui/tourSliderMotion";

export default function AboutUsSection() {
  const [activeFeature, setActiveFeature] = useState<number | null>(null);
  const desktopEnabled = useDesktopEffects();
  const { ref, visible: desktopEffects } = useEffectsInViewport<HTMLElement>(desktopEnabled);
  useEffect(() => {
    if (desktopEffects) syncTourSliderDecorations();
  }, [desktopEffects]);

  return (
    <section
      ref={ref}
      id="about-home"
      aria-labelledby="about-home-heading"
      className="about-section relative flex items-center overflow-hidden bg-[#081b3f] px-4 py-12 text-white sm:px-6 sm:py-16 lg:px-14 lg:py-24"
      style={{ backgroundImage: "radial-gradient(circle at 75% 30%, #103272 0%, #0a1d47 45%, #050e24 100%)" }}
    >
      <TopWaveDivider fillColor="#dce8fb" />
      {desktopEffects ? <AboutUsDesktopBackdrop /> : <svg
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 h-full w-full opacity-15"
        viewBox="0 0 1440 900"
        preserveAspectRatio="xMidYMid slice"
        fill="none"
      >
        <g stroke="#7dd3fc" strokeWidth="1.5" strokeDasharray="5 8">
          <path d="M-60 130C180 40 420 190 650 95S960 110 1140 55s250 20 370-15" />
          <path d="M410 855C530 780 640 870 740 815s20-75-15-50-20 80 100 45 295 35 465-25" />
          <path d="M35 760C90 660 40 530 115 430s-80-175-20-260" />
          <path d="M1375 680C1320 560 1410 440 1345 320s40-180-15-255" />
        </g>
        <g stroke="#7dd3fc" strokeWidth="1" opacity=".4">
          <path d="M-100 260c300-90 470 110 730 20s410-210 710-90 210 110 300 100M-80 630c290-100 470 100 740 0s420-190 700-70" />
          <ellipse cx="1150" cy="220" rx="220" ry="120" />
          <ellipse cx="1150" cy="220" rx="150" ry="75" />
        </g>
      </svg>}
      <div className="relative z-10 mx-auto grid w-full max-w-7xl grid-cols-1 items-center gap-6 sm:gap-8 lg:gap-10 xl:grid-cols-12">
        <AboutUsContent activeFeature={activeFeature} onFeatureChange={setActiveFeature} enableEffects={desktopEffects} />
        <div className="xl:col-span-6">
          {desktopEffects ? <AboutUsDesktopPhotoCollage activeFeature={activeFeature} /> : <AboutUsPhotoCollage activeFeature={activeFeature} />}
        </div>
      </div>
      <BottomWaveDivider fillColor="#f7fcff" />
    </section>
  );
}
