"use client";

import DestinationCard from "@/components/locations/destinations/UserDestinationCard";
import DestinationGridSkeleton from "@/components/locations/destinations/UserDestinationGridSkeleton";
import { getFeaturedDestinations } from "@/lib/home/api";
import { useEffect, useMemo, useRef, useState } from "react";
import type { FeaturedDestinationGroup, FeaturedDestinationsResponse, } from "shared";

export default function FavoriteDestinationsSection() {
  const [regions, setRegions] = useState<FeaturedDestinationGroup[]>([]);
  const [activeRegionKey, setActiveRegionKey] = useState<string>("");
  const [loading, setLoading] = useState(true);

  // Refs for smooth tab indicator
  const tabsRef = useRef<HTMLDivElement>(null);
  const [indicatorStyle, setIndicatorStyle] = useState({ left: 0, width: 0 });

  useEffect(() => {
    let isMounted = true;

    async function loadData() {
      try {
        setLoading(true);

        const data: FeaturedDestinationsResponse =
          await getFeaturedDestinations();

        if (!isMounted) return;

        const nextRegions = data?.regions || [];
        setRegions(nextRegions);

        const firstNonEmptyRegion = nextRegions.find(
          (region) => region.items && region.items.length > 0,
        );

        setActiveRegionKey(
          firstNonEmptyRegion?.key || nextRegions[0]?.key || "",
        );
      } catch {
        if (!isMounted) return;

        setRegions([]);
        setActiveRegionKey("");
      } finally {
        if (isMounted) {
          setLoading(false);
        }
      }
    }

    loadData();

    return () => {
      isMounted = false;
    };
  }, []);

  // Update indicator position when active tab changes
  useEffect(() => {
    const tabs = tabsRef.current;
    if (!tabs || !activeRegionKey) return;
    const update = () => {
      const activeTabElement = tabs.querySelector<HTMLElement>(`[data-key="${activeRegionKey}"]`);
      if (!activeTabElement) return;
      const left = activeTabElement.offsetLeft;
      const width = activeTabElement.offsetWidth;
      setIndicatorStyle(previous => previous.left === left && previous.width === width ? previous : { left, width });
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(tabs);
    window.addEventListener("resize", update);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", update);
    };
  }, [activeRegionKey, regions]);

  const activeRegion = useMemo(() => {
    return regions.find((region) => region.key === activeRegionKey) || null;
  }, [regions, activeRegionKey]);

  return (
    <section id="favorite-destinations" className="scroll-mt-24 bg-white px-4 py-10 sm:px-6 sm:py-14 lg:px-8 xl:px-16">
      <div className="mb-10 space-y-3 text-center">
        <h2 className="text-2xl font-bold uppercase sm:text-3xl tracking-wide text-[#1a2b48]">
          Điểm Đến Yêu Thích
        </h2>
        <p className="mx-auto max-w-2xl text-sm text-gray-500">
          Hãy chọn một điểm đến du lịch nổi bật để khám phá các chuyến đi phù
          hợp với nhu cầu, ngân sách và lịch trình của bạn.
        </p>
      </div>

      <div className="relative mb-7 flex justify-center sm:mb-10 border-b border-gray-100">
        <div
          ref={tabsRef}
          className="no-scrollbar relative flex max-w-full gap-5 overflow-x-auto overscroll-x-contain sm:gap-8"
        >
          {regions.map((region) => {
            const isActive = region.key === activeRegionKey;

            return (
              <button
                key={region.key}
                data-key={region.key}
                type="button"
                aria-pressed={isActive}
                onClick={() => setActiveRegionKey(region.key)}
                className={`relative min-h-11 shrink-0 pb-3 text-xs sm:text-sm font-bold uppercase tracking-wider transition-colors duration-300 focus-visible:outline-2 focus-visible:outline-blue-600 ${
                  isActive ? "text-blue-600" : "text-gray-400 hover:text-gray-700"
                }`}
              >
                {region.label}
              </button>
            );
          })}

          {/* Animated Indicator */}
          <div
            className="absolute bottom-0 h-0.5 bg-blue-600 transition-all duration-300 ease-out"
            style={{
              left: indicatorStyle.left,
              width: indicatorStyle.width,
            }}
          />
        </div>
      </div>

      {loading ? (
        <DestinationGridSkeleton />
      ) : activeRegion && activeRegion.items && activeRegion.items.length > 0 ? (
        <div className="max-w-6xl mx-auto grid grid-cols-2 auto-rows-[160px] gap-3 sm:grid-cols-3 sm:auto-rows-[190px] xl:grid-cols-9 xl:auto-rows-[85px] xl:gap-2">
          {activeRegion.items.map((item, index) => (
            <DestinationCard
              key={item.location_id}
              item={item}
              index={index}
            />
          ))}
        </div>
      ) : (
        <div className="rounded-xl border border-dashed border-gray-300 px-6 py-12 text-center text-gray-500">
          Hiện chưa có dữ liệu điểm đến để hiển thị.
        </div>
      )}
    </section>
  );
}

