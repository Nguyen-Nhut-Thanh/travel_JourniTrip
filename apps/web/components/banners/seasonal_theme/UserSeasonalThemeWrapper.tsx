"use client";

import { type ReactNode } from "react";
import type { SeasonType } from "shared";
import { SEASONS_DATA } from "@/lib/banners/client/seasonalConstants";

export interface SeasonalThemeWrapperProps {
  children: ReactNode;
  activeSeason: SeasonType;
  enableColors?: boolean;
}

export function SeasonalThemeWrapper({
  children,
  activeSeason,
  enableColors = true,
}: SeasonalThemeWrapperProps) {
  const currentSeasonData = SEASONS_DATA[activeSeason] || SEASONS_DATA.spring;
  const { theme } = currentSeasonData;
  const secondaryGlow = {
    spring: "rgba(253,164,175,.3)",
    summer: "rgba(253,230,138,.3)",
    autumn: "rgba(253,186,116,.3)",
    winter: "rgba(199,210,254,.3)",
  }[activeSeason];

  return (
    <div
      id="seasonal-home-root"
      className={`relative min-h-screen transition-colors duration-1000 ${
        enableColors ? currentSeasonData.theme.bgPage : "bg-white"
      }`}
    >
      {/* Soft color is painted directly, without large fixed blur surfaces. */}
      {enableColors && (
        <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 h-[1100px] overflow-hidden">
          <div
            className="absolute -left-40 top-0 h-[640px] w-[640px]"
            style={{ backgroundImage: `radial-gradient(ellipse,${theme.heroGlow} 0%,transparent 70%)` }}
          />
          <div
            className="absolute -right-48 bottom-0 h-[680px] w-[680px]"
            style={{ backgroundImage: `radial-gradient(ellipse,${secondaryGlow} 0%,transparent 70%)` }}
          />
        </div>
      )}

      {/* Dynamic CSS injection for section background tinting */}
      {enableColors && (
        <style dangerouslySetInnerHTML={{
          __html: `
            #seasonal-home-root [data-seasonal-about="true"] {
              background: ${theme.sectionTintAbout} !important;
            }
            #seasonal-home-root [data-seasonal-flash="true"] {
              background-color: ${theme.sectionTintFlash} !important;
            }
            #seasonal-home-root [data-seasonal-featured="true"] {
              background-color: ${theme.sectionTintFeatured} !important;
            }
          `
        }} />
      )}

      <div className="relative z-10">{children}</div>
    </div>
  );
}

