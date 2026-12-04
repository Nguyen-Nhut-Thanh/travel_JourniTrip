"use client";

import { MAX_COMPARE_TOURS, useTourCompare } from "@/lib/hooks/useTourCompare";
import { useUserBehaviorTracker } from "@/lib/hooks/useUserBehavior";
import { Scale, Trash2, X } from "lucide-react";
import { useEffect, useState } from "react";
import { TourComparisonModal } from "./UserTourComparisonModal";

export function FloatingCompareBar() {
  useUserBehaviorTracker();
  const { tours, count, removeTour, clearTours } = useTourCompare();
  const [modalOpen, setModalOpen] = useState(false);

  useEffect(() => { if (count < 2) setModalOpen(false); }, [count]);

  if (count === 0) return null;

  const canCompare = count >= 2;

  return (
    <>
      <aside
        aria-label="Thanh so sánh tour"
        className="fixed bottom-5 left-1/2 z-[110] flex w-[min(94vw,560px)] -translate-x-1/2 items-center justify-between gap-3 rounded-2xl border border-blue-200/90 bg-white/95 px-3 py-2.5 shadow-[0_12px_36px_rgba(29,78,216,0.18)] backdrop-blur-md"
      >
        {/* Thumbnails list */}
        <div className="flex items-center gap-2 overflow-x-auto min-w-0 flex-1 py-0.5">
          {tours.map((tour) => (
            <div
              key={tour.tour_id}
              className="group relative flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-blue-200 bg-slate-100"
              title={tour.name}
            >
              <img
                src={tour.image_url || "/images/shared/default-tour-beach.jpg"}
                alt={tour.name}
                className="h-full w-full object-cover"
              />
              <button
                type="button"
                aria-label={`Bỏ tour ${tour.name}`}
                onClick={() => removeTour(tour.tour_id)}
                className="absolute right-0 top-0 flex h-4 w-4 items-center justify-center rounded-bl-md bg-slate-900/70 text-white transition hover:bg-slate-900"
              >
                <X size={14} />
              </button>
            </div>
          ))}

          {/* Empty slot placeholder */}
          {Array.from({ length: Math.max(0, MAX_COMPARE_TOURS - count) }).map((_, i) => (
            <div
              key={i}
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-dashed border-slate-300 bg-slate-50 text-[10px] text-slate-400"
              title="Thêm tour để so sánh"
            >
              +
            </div>
          ))}

          <span className="ml-1 hidden sm:inline text-xs font-semibold text-slate-700 whitespace-nowrap">
            {count}/{MAX_COMPARE_TOURS} tour
          </span>
        </div>

        {/* Action buttons */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={clearTours}
            title="Xóa tất cả"
            aria-label="Xóa tất cả tour so sánh"
            className="flex h-8 w-8 items-center justify-center rounded-full text-slate-400 hover:bg-slate-100 hover:text-slate-600 transition"
          >
            <Trash2 size={15} />
          </button>

          <button
            type="button"
            disabled={!canCompare}
            onClick={() => setModalOpen(true)}
            className={`inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-bold text-white shadow-md transition ${
              canCompare
                ? "bg-blue-600 hover:bg-blue-700"
                : "bg-slate-300 text-slate-500 cursor-not-allowed shadow-none"
            }`}
          >
            <Scale size={15} />
            <span>So sánh ({count})</span>
          </button>
        </div>
      </aside>

      <TourComparisonModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        tourIds={tours.map((t) => t.tour_id)}
      />
    </>
  );
}
