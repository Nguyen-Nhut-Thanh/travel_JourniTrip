"use client";

import { formatVND } from "@/lib/utils/currency";
import { Check, Minus, Plus, Shirt } from "lucide-react";
import type { PublicTourDetail } from "shared";

export function UserBookingCostumeRentals({
  tour,
  selected,
  onChange,
}: {
  tour: PublicTourDetail | null;
  selected: Record<number, number>;
  onChange: (next: Record<number, number>) => void;
}) {
  const costumes = tour?.tour_costumes || [];
  if (!tour?.has_local_costume || costumes.length === 0) {
    return null;
  }

  const toggleCostume = (costumeId: number, checked: boolean) => {
    const next = { ...selected };
    if (checked) {
      next[costumeId] = next[costumeId] || 1;
    } else {
      delete next[costumeId];
    }
    onChange(next);
  };

  const setQty = (costumeId: number, qty: number) => {
    if (qty <= 0) {
      const next = { ...selected };
      delete next[costumeId];
      onChange(next);
      return;
    }
    onChange({ ...selected, [costumeId]: Math.min(20, qty) });
  };

  return (
    <section className="rounded-2xl border border-blue-100/60 bg-white p-5 shadow-sm sm:p-6">
      <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900">
        <Shirt className="h-5 w-5 text-blue-700" />
        Thuê trang phục địa phương
      </h2>
      <p className="mt-1 text-sm text-slate-500">
        Chọn các bộ trang phục bạn muốn thuê trong hành trình (giá thuê theo 1 ngày, có thể chọn nhiều bộ).
      </p>

      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        {costumes.map((costume) => {
          const qty = selected[costume.costume_id] || 0;
          const checked = qty > 0;
          const unitPrice = Number(costume.rental_price ?? 0);

          return (
            <div
              key={costume.costume_id}
              className={`flex gap-3 rounded-xl border p-3 transition ${
                checked
                  ? "border-blue-500 bg-blue-50/40 ring-2 ring-blue-100"
                  : "border-slate-200 bg-white hover:border-blue-300"
              }`}
            >
              <label className="flex flex-1 cursor-pointer gap-3">
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={(e) =>
                    toggleCostume(costume.costume_id, e.target.checked)
                  }
                  className="sr-only"
                />
                <img
                  src={costume.image_url}
                  alt={costume.name}
                  className="h-20 w-16 shrink-0 rounded-lg border border-slate-100 bg-slate-50 object-contain p-1"
                />
                <div className="min-w-0 flex-1">
                  <div className="flex items-start justify-between gap-2">
                    <p className="line-clamp-1 text-sm font-bold text-slate-800">
                      {costume.name}
                    </p>
                    <span
                      className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded border ${
                        checked
                          ? "border-blue-600 bg-blue-600 text-white"
                          : "border-slate-300"
                      }`}
                    >
                      {checked && <Check className="h-3 w-3" />}
                    </span>
                  </div>
                  {costume.description && (
                    <p className="mt-0.5 line-clamp-2 text-xs text-slate-500">
                      {costume.description}
                    </p>
                  )}
                  <p className="mt-1.5 text-xs font-bold text-blue-700">
                    {formatVND(unitPrice)}
                    <span className="font-normal text-slate-500">
                      {" "}
                      / {costume.rental_duration || "1 ngày"}
                    </span>
                  </p>
                </div>
              </label>

              {checked && (
                <div className="flex flex-col items-end justify-end">
                  <div className="inline-flex items-center rounded-lg border border-blue-200 bg-white">
                    <button
                      type="button"
                      onClick={() => setQty(costume.costume_id, qty - 1)}
                      className="p-1.5 text-slate-600 hover:text-blue-700"
                      aria-label="Giảm số lượng"
                    >
                      <Minus className="h-3.5 w-3.5" />
                    </button>
                    <span className="min-w-[24px] text-center text-xs font-bold text-slate-800">
                      {qty}
                    </span>
                    <button
                      type="button"
                      onClick={() => setQty(costume.costume_id, qty + 1)}
                      className="p-1.5 text-slate-600 hover:text-blue-700"
                      aria-label="Tăng số lượng"
                    >
                      <Plus className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
