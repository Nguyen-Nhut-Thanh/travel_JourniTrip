"use client";

import { useState } from "react";
import { ChevronLeft, ChevronRight, Gift, Sparkles, Ticket } from "lucide-react";
import Link from "next/link";
import { HomeVoucherCard } from "@/components/vouchers/home_vouchers/UserHomeVoucherCard";
import { HomeVoucherDetailModal } from "@/components/vouchers/home_vouchers/UserHomeVoucherDetailModal";
import { useHorizontalTourSlider } from "@/lib/hooks/useHorizontalTourSlider";
import { useEffectsInViewport } from "@/lib/hooks/useEffectsInViewport";
import type { PublicHomeVouchersData, Voucher } from "shared";

export function HomeVoucherSection({ initialData }: { initialData?: PublicHomeVouchersData }) {
  const [data] = useState<PublicHomeVouchersData | undefined>(initialData);
  const [selectedVoucher, setSelectedVoucher] = useState<Voucher | null>(null);

  const config = data?.config;
  const vouchers = data?.vouchers || [];
  const { ref: sectionRef, visible } = useEffectsInViewport<HTMLElement>(Boolean(config?.enabled && vouchers.length));

  const { sliderRef, canScrollLeft, canScrollRight, scroll: scrollSlider } = useHorizontalTourSlider(vouchers.length, Boolean(config?.enabled));

  // If campaign is disabled by admin or no vouchers to show, don't render the section
  if (!config?.enabled || vouchers.length === 0) {
    return null;
  }

  return (
    <section
      ref={sectionRef}
      data-effects-active={visible}
      data-seasonal-voucher="true"
      className="relative bg-gradient-to-b from-blue-50/40 via-sky-50/30 to-transparent px-4 py-8 transition-colors duration-700 sm:px-6 lg:px-8 xl:px-20"
    >
      <div className="mx-auto max-w-[1440px]">
        {/* Header Bar */}
        <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
          <div className="min-w-0 flex-1 basis-64 space-y-2">
            {config.badge && (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-blue-100 px-3 py-1 text-xs font-black tracking-wide text-blue-700 uppercase">
                <Gift size={13} className="text-amber-500" />
                {config.badge}
              </span>
            )}
            <div className="relative inline-block">
              <h2 className="text-2xl sm:text-3xl font-black uppercase tracking-tight text-[#0f5cab]">
                {config.title || "SĂN VOUCHER ƯU ĐÃI"}
              </h2>
              <span className="absolute -bottom-2 left-0 h-[4px] w-full rounded-full bg-[#0f5cab]" />
            </div>
            <p className="max-w-2xl text-sm sm:text-base font-medium text-slate-600 pt-1">
              {config.subtitle || "Nhận ngay các mã giảm giá hấp dẫn dành riêng cho chuyến du lịch của bạn!"}
            </p>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <Link
              href="/account"
              className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-bold text-slate-700 shadow-sm transition hover:bg-slate-50"
            >
              <Ticket size={14} className="text-blue-600" />
              <span>Ví voucher của tôi</span>
            </Link>

            {vouchers.length > 2 && (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => scrollSlider("left")}
                  disabled={!canScrollLeft}
                  className={`flex h-11 w-11 items-center justify-center rounded-full bg-white shadow-sm border border-slate-200 transition ${
                    canScrollLeft
                      ? "text-slate-700 hover:bg-slate-50 hover:text-slate-900"
                      : "cursor-not-allowed opacity-30 text-slate-300"
                  }`}
                  aria-label="Cuộn sang trái"
                >
                  <ChevronLeft className="h-5 w-5" />
                </button>
                <button
                  type="button"
                  onClick={() => scrollSlider("right")}
                  disabled={!canScrollRight}
                  className={`flex h-11 w-11 items-center justify-center rounded-full bg-white shadow-sm border border-slate-200 transition ${
                    canScrollRight
                      ? "text-slate-700 hover:bg-slate-50 hover:text-slate-900"
                      : "cursor-not-allowed opacity-30 text-slate-300"
                  }`}
                  aria-label="Cuộn sang phải"
                >
                  <ChevronRight className="h-5 w-5" />
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Vouchers Slider */}
        <div
          ref={sliderRef}
          className="tour-horizontal-slider flex gap-4 pb-3 pt-1 sm:gap-5"
          role="region"
          aria-label="Ưu đãi voucher"
          tabIndex={0}
        >
          {vouchers.map((voucher) => (
            <HomeVoucherCard
              key={voucher.voucher_id}
              voucher={voucher}
              onOpenDetail={(v) => setSelectedVoucher(v)}
            />
          ))}
        </div>

        {/* Voucher Detail Modal Popup */}
        {selectedVoucher && (
          <HomeVoucherDetailModal
            voucher={selectedVoucher}
            onClose={() => setSelectedVoucher(null)}
          />
        )}
      </div>
    </section>
  );
}

