"use client";

import FlashDealCard from "@/components/tour_cards/flash_deal/UserFlashDealCard";
import FlashDealCardSkeleton from "@/components/tour_cards/flash_deal/UserFlashDealCardSkeleton";
import { getFlashDeals } from "@/lib/home/api";
import { useHorizontalTourSlider } from "@/lib/hooks/useHorizontalTourSlider";
import { ChevronLeft, ChevronRight } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import type { FlashDealItem } from "shared";

export default function FlashDealsSection() {
  const [items, setItems] = useState<FlashDealItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const { sliderRef, canScrollLeft, canScrollRight, scroll: scrollSlider } = useHorizontalTourSlider(items.length, !loading);

  useEffect(() => {
    let active = true;

    const loadData = async () => {
      try {
        setLoading(true);
        setError("");

        const response = await getFlashDeals(20);

        if (!active) return;
        setItems(response.items);
      } catch (err) {
        if (!active) return;
        setError(
          err instanceof Error ? err.message : "Không tải được dữ liệu ưu đãi.",
        );
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    };

    loadData();

    return () => {
      active = false;
    };
  }, []);

  return (
    <section
      data-seasonal-flash="true"
      className="bg-[#eef8ff] px-4 py-4 sm:px-6 lg:px-8 xl:px-20 transition-colors duration-700"
    >
      <div className="mx-auto max-w-[1440px]">
        <div className="mb-8 flex items-end justify-between gap-4">
          <div className="space-y-4">
            <div className="relative inline-block">
              <h2 className="text-2xl font-black uppercase tracking-tight text-[#0f5cab] sm:text-4xl">
                ƯU ĐÃI GIỜ CHÓT
              </h2>
              <span className="absolute -bottom-2 left-0 h-[4px] w-full rounded-full bg-[#0f5cab]" />
            </div>

            <p className="max-w-2xl text-sm font-medium leading-6 text-slate-700 sm:text-base">
              Nhanh tay nắm bắt cơ hội giảm giá cuối cùng. Đặt ngay để không bỏ
              lỡ!
            </p>
          </div>

          <div className="hidden shrink-0 items-center gap-3 sm:flex">
            <button
              type="button"
              onClick={() => scrollSlider("left")}
              disabled={!canScrollLeft}
              className={`flex h-12 w-12 items-center justify-center rounded-full bg-white shadow-md transition ${
                canScrollLeft
                  ? "text-slate-700 hover:-translate-y-0.5 hover:text-slate-900"
                  : "cursor-not-allowed text-slate-300"
              }`}
              aria-label="Cuộn sang trái"
            >
              <ChevronLeft className="h-6 w-6" />
            </button>

            <button
              type="button"
              onClick={() => scrollSlider("right")}
              disabled={!canScrollRight}
              className={`flex h-12 w-12 items-center justify-center rounded-full bg-white shadow-md transition ${
                canScrollRight
                  ? "text-slate-700 hover:-translate-y-0.5 hover:text-slate-900"
                  : "cursor-not-allowed text-slate-300"
              }`}
              aria-label="Cuộn sang phải"
            >
              <ChevronRight className="h-6 w-6" />
            </button>
          </div>
        </div>

        {loading ? (
          <div className="flex gap-6 overflow-hidden">
            {Array.from({ length: 4 }).map((_, index) => (
              <FlashDealCardSkeleton key={index} />
            ))}
          </div>
        ) : error ? (
          <div className="rounded-2xl border border-red-200 bg-red-50 px-5 py-4 text-sm font-medium text-red-600">
            {error}
          </div>
        ) : items.length === 0 ? (
          <div className="rounded-2xl border border-sky-100 bg-white px-5 py-6 text-center text-slate-600 shadow-sm">
            Hiện chưa có tour ưu đãi giờ chót.
          </div>
        ) : (
          <>
            <div
              ref={sliderRef}
              className="tour-horizontal-slider flex gap-4 pb-3 lg:gap-6"
            >
              {items.map((item) => (
                <FlashDealCard key={item.schedule_id} item={item} />
              ))}
            </div>

            <p className="mt-1 text-xs text-slate-500 sm:hidden">Vuốt ngang để xem thêm ưu đãi</p>
            <div className="mt-6 flex justify-center sm:mt-10">
              <Link
                href="/tours?deal=flash"
                className="inline-flex h-12 items-center justify-center rounded-xl border border-[#0f5cab] px-8 text-lg font-bold text-[#0f5cab] transition hover:bg-[#0f5cab] hover:text-white"
              >
                Xem tất cả
              </Link>
            </div>
          </>
        )}
      </div>
    </section>
  );
}
