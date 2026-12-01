"use client";

import CustomDropdown from "@/components/common/form_controls/CustomDropdown";
import { ContentImageUpload } from "@/components/common/form_controls/ContentImageUpload";
import { VndPriceInput } from "@/components/common/form_controls/VndPriceInput";
import { TourEditorCard } from "@/components/tours/tour_editor/AdminTourEditorCard";
import { Plus, Shirt, Trash2 } from "lucide-react";
import type { TourCostumePayload, TourDetailForm } from "shared";

const MAX_COSTUMES = 5;

const CLOTH_TYPE_OPTIONS = [
  { value: "overall", label: "Nguyên bộ liền thân (overall)" },
  { value: "upper", label: "Áo rời / Thân trên (upper)" },
  { value: "lower", label: "Quần / Váy dưới (lower)" },
];

const createEmptyCostume = (): TourCostumePayload => ({
  name: "",
  description: "",
  image_url: "",
  rental_price: 150000,
  rental_duration: "1 ngày",
  cloth_type: "overall",
});

export function AdminTourCostumesCard<T extends TourDetailForm>({
  tour,
  onTourChange,
}: {
  tour: T;
  onTourChange: (updater: (prev: T) => T) => void;
}) {
  const enabled = Boolean(tour.has_local_costume);
  const costumes = tour.costumes || [];

  const toggleEnabled = (checked: boolean) => {
    onTourChange((prev) => ({
      ...prev,
      has_local_costume: checked,
      costumes:
        checked && (!prev.costumes || prev.costumes.length === 0)
          ? [createEmptyCostume()]
          : prev.costumes,
    }));
  };

  const updateItem = (index: number, patch: Partial<TourCostumePayload>) => {
    onTourChange((prev) => {
      const next = [...(prev.costumes || [])];
      next[index] = { ...next[index], ...patch };
      return { ...prev, costumes: next };
    });
  };

  const addItem = () => {
    if (costumes.length >= MAX_COSTUMES) return;
    onTourChange((prev) => ({
      ...prev,
      costumes: [...(prev.costumes || []), createEmptyCostume()],
    }));
  };

  const removeItem = (index: number) => {
    onTourChange((prev) => ({
      ...prev,
      costumes: (prev.costumes || []).filter((_, idx) => idx !== index),
    }));
  };

  return (
    <TourEditorCard
      id="tour-costumes"
      title="Trang phục địa phương & Thử đồ ảo"
      description="Tích chọn nếu tour có dịch vụ thử trang phục AI và cho thuê trang phục (tối đa 5 bộ, giá thuê mặc định 1 ngày)."
      icon={Shirt}
    >
      <div className="space-y-4">
        <label className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-[#dce8fb] bg-[#f7faff] px-4 py-3">
          <div>
            <p className="text-[14px] font-bold text-[#0b1747]">
              Bật tính năng trang phục địa phương cho tour này
            </p>
            <p className="text-[12px] text-[#637da5]">
              Hiển thị mục Thử đồ AI ở trang chi tiết tour và mục Thuê trang phục ở trang đặt tour.
            </p>
          </div>
          <input
            type="checkbox"
            checked={enabled}
            onChange={(e) => toggleEnabled(e.target.checked)}
            className="h-5 w-5 rounded border-blue-300 text-blue-600 focus:ring-blue-500"
          />
        </label>

        {enabled && (
          <div className="space-y-4">
            {costumes.map((item, idx) => (
              <div
                key={item.costume_id ?? `new-${idx}`}
                className="rounded-xl border border-[#dce8fb] bg-white p-4 shadow-2xs"
              >
                <div className="mb-3 flex items-center justify-between border-b border-slate-100 pb-2.5">
                  <span className="inline-flex items-center gap-2 text-[13px] font-bold text-[#075bff]">
                    <span className="grid size-6 place-items-center rounded-full bg-blue-50 text-[12px]">
                      {idx + 1}
                    </span>
                    Bộ trang phục #{idx + 1}
                  </span>
                  <button
                    type="button"
                    onClick={() => removeItem(idx)}
                    className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[12px] font-semibold text-rose-600 hover:bg-rose-50"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Xóa
                  </button>
                </div>

                <div className="grid gap-4 md:grid-cols-[200px_1fr]">
                  <div>
                    <p className="mb-1.5 text-[12px] font-semibold text-slate-700">
                      Ảnh trang phục (đã tách nền) *
                    </p>
                    <ContentImageUpload
                      resource="tour"
                      maxFiles={1}
                      value={item.image_url || ""}
                      onChange={(val) =>
                        updateItem(idx, {
                          image_url: Array.isArray(val) ? val[0] || "" : val || "",
                        })
                      }
                      label="Tải ảnh trang phục"
                    />
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="sm:col-span-2">
                      <label className="mb-1 block text-[12px] font-semibold text-slate-700">
                        Tên trang phục *
                      </label>
                      <input
                        type="text"
                        value={item.name}
                        onChange={(e) =>
                          updateItem(idx, { name: e.target.value })
                        }
                        placeholder="VD: Áo Nhật Bình Hoàng Cung, Váy Thổ Cẩm H'Mông..."
                        className="w-full rounded-xl border border-slate-200 px-3 py-2 text-[13px] text-slate-800 outline-none focus:border-blue-500"
                      />
                    </div>

                    <div className="min-w-0">
                      <label className="mb-1 block text-[12px] font-semibold text-slate-700">
                        Giá thuê (1 ngày) *
                      </label>
                      <VndPriceInput
                        value={Number(item.rental_price || 0)}
                        onChange={(val) =>
                          updateItem(idx, { rental_price: val })
                        }
                        placeholder="150.000"
                      />
                    </div>

                    <div className="min-w-0">
                      <label className="mb-1 block text-[12px] font-semibold text-slate-700">
                        Kiểu ghép AI (CatVTON)
                      </label>
                      <CustomDropdown
                        ariaLabel="Kiểu ghép AI (CatVTON)"
                        variant="compact"
                        matchTriggerWidth
                        options={CLOTH_TYPE_OPTIONS}
                        selectedValue={item.cloth_type || "overall"}
                        onSelect={(val) =>
                          updateItem(idx, {
                            cloth_type: val as "overall" | "upper" | "lower",
                          })
                        }
                        className="w-full min-w-0 [&_button[aria-haspopup=listbox]]:h-[48px] [&_button[aria-haspopup=listbox]]:w-full [&_button[aria-haspopup=listbox]]:justify-between [&_button[aria-haspopup=listbox]]:rounded-[11px] [&_button[aria-haspopup=listbox]]:border [&_button[aria-haspopup=listbox]]:border-[#dfe6f1] [&_button[aria-haspopup=listbox]]:bg-[#f8faff] [&_button[aria-haspopup=listbox]]:px-3 [&_button[aria-haspopup=listbox]]:text-[13px] [&_button[aria-haspopup=listbox]]:font-semibold [&_button[aria-haspopup=listbox]]:text-[#153c78] [&_button[aria-haspopup=listbox]]:shadow-none"
                      />
                    </div>

                    <div className="sm:col-span-2">
                      <label className="mb-1 block text-[12px] font-semibold text-slate-700">
                        Mô tả ngắn
                      </label>
                      <textarea
                        rows={2}
                        value={item.description || ""}
                        onChange={(e) =>
                          updateItem(idx, { description: e.target.value })
                        }
                        placeholder="Mô tả chất liệu, màu sắc hoặc phụ kiện đi kèm khi thuê..."
                        className="w-full rounded-xl border border-slate-200 px-3 py-2 text-[13px] text-slate-800 outline-none focus:border-blue-500"
                      />
                    </div>
                  </div>
                </div>
              </div>
            ))}

            {costumes.length < MAX_COSTUMES && (
              <button
                type="button"
                onClick={addItem}
                className="flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-blue-300 bg-blue-50/50 py-3 text-[13px] font-bold text-[#075bff] transition hover:bg-blue-50"
              >
                <Plus className="h-4 w-4" />
                Thêm bộ trang phục ({costumes.length}/{MAX_COSTUMES})
              </button>
            )}
          </div>
        )}
      </div>
    </TourEditorCard>
  );
}
