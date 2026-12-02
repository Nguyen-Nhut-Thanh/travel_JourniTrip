"use client";

import { AdminDatePicker } from "@/components/common/date_time/AdminDatePicker";
import { PriceInput } from "@/components/common/form_controls/PriceInput";
import { VndPriceInput } from "@/components/common/form_controls/VndPriceInput";
import { TimeInput } from "@/components/common/date_time/TimeInput";
import {
  updateScheduleBasePrice,
  updateScheduleStart,
} from "@/lib/schedules/admin/forms";
import { parseCalendarDate, startOfDay } from "@/lib/utils/calendar";
import { formatLocalDate } from "@/lib/utils/dateTime";
import {
  Baby,
  BedDouble,
  CalendarDays,
  Clock3,
  Coins,
  Plane,
  Tag,
  UserRound,
  UsersRound,
} from "lucide-react";
import { FaChild } from "react-icons/fa6";
import type { ScheduleBasicInfoCardProps } from "shared";
import { TourEditorCard as ScheduleEditorCard } from "@/components/tours/tour_editor/AdminTourEditorCard";

export function ScheduleBasicInfoCard({
  form,
  isPast,
  hasBookings,
  bookedCount,
  originalQuota,
  tourInfo,
  onFormChange,
}: ScheduleBasicInfoCardProps) {
  const lockedDates = isPast || (hasBookings && form.pickup_points.length > 0);
  const minimum = new Date(
    Date.now() + Number(tourInfo?.cut_off_hours ?? 0) * 60 * 60 * 1000,
  );
  const minScheduleDate = formatLocalDate(minimum);
  const changeDate = (value: string) => {
    const date = parseCalendarDate(value);
    const minDate = parseCalendarDate(minScheduleDate);
    if (!date || date < startOfDay(new Date()) || (minDate && date < minDate))
      return;
    onFormChange((previous) =>
      updateScheduleStart(
        previous,
        value,
        previous.start_time,
        Number(tourInfo?.duration_days) || 1,
      ),
    );
  };

  return (
    <ScheduleEditorCard
      id="schedule-info"
      title="Thông tin cơ bản & Giá"
      description="Thiết lập ngày khởi hành, giờ khởi hành, giá vé và số lượng chỗ cho đợt tour."
      icon={Plane}
    >
      <div className="grid gap-x-5 gap-y-6 sm:grid-cols-2">
        <div className="space-y-2">
          <p className="flex items-center gap-2 text-[13px] font-semibold text-[#26324e]">
            <CalendarDays size={18} className="text-[#0868f9]" />
            Ngày khởi hành
          </p>
          <div className="[&_button[aria-expanded]]:min-h-[48px] [&_button[aria-expanded]]:rounded-[11px] [&_button[aria-expanded]]:border-[#dfe6f1] [&_button[aria-expanded]]:shadow-[0_3px_8px_#308ac80a]">
            <AdminDatePicker
              value={form.start_date}
              minDate={minScheduleDate}
              disabled={lockedDates}
              placeholder="Chọn ngày khởi hành"
              onChange={changeDate}
            />
          </div>
          {form.end_date && (
            <p className="text-[11px] text-[#8293ac]">
              Ngày về:{" "}
              {parseCalendarDate(form.end_date)?.toLocaleDateString("vi-VN")}
            </p>
          )}
          {hasBookings && !isPast && (
            <p className="text-[11px] leading-[1.6] text-amber-700">
              {lockedDates
                ? "Ngày giờ đã khóa theo thông tin đón khách đã xác nhận."
                : "Đổi ngày giờ sẽ gửi thông báo đến khách đã đặt."}
            </p>
          )}
        </div>
        <div className="space-y-2">
          <label
            htmlFor="schedule-start-time"
            className="flex items-center gap-2 text-[13px] font-semibold text-[#26324e]"
          >
            <Clock3 size={18} className="text-[#0868f9]" />
            Giờ khởi hành
          </label>
          <TimeInput
            id="schedule-start-time"
            ariaLabel="Giờ khởi hành"
            disabled={lockedDates}
            value={form.start_time}
            onChange={(time) => {
              onFormChange((previous) =>
                previous.start_date
                  ? updateScheduleStart(
                      previous,
                      previous.start_date,
                      time,
                      Number(tourInfo?.duration_days) || 1,
                    )
                  : { ...previous, start_time: time },
              );
            }}
          />
        </div>
        <div className="space-y-2">
          <label
            htmlFor="schedule-base-price"
            className="flex items-center gap-2 text-[13px] font-semibold text-[#26324e]"
          >
            <Tag size={18} className="text-[#0868f9]" />
            Giá đợt khởi hành (Người lớn)
          </label>
          <VndPriceInput
            id="schedule-base-price"
            disabled={isPast}
            value={form.price}
            placeholder="Ví dụ: 11.100.000"
            onChange={(price) =>
              onFormChange((previous) =>
                updateScheduleBasePrice(previous, price),
              )
            }
          />
          {hasBookings && !isPast && (
            <p className="text-[11px] leading-[1.6] text-[#7287a4]">
              Giá mới áp dụng cho đơn mới. Đơn đã đặt giữ nguyên giá đã chốt.
            </p>
          )}
        </div>
        <div className="space-y-2">
          <label
            htmlFor="schedule-quota"
            className="flex items-center gap-2 text-[13px] font-semibold text-[#26324e]"
          >
            <UsersRound size={18} className="text-[#0868f9]" />
            Số lượng chỗ tối đa
          </label>
          <div className="relative">
            <UsersRound
              size={18}
              className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-[#0868f9]"
            />
            <input
              id="schedule-quota"
              type="number"
              min={hasBookings ? originalQuota : 1}
              step={1}
              disabled={isPast}
              value={form.quota || ""}
              placeholder="VD: 20"
              onChange={(event) =>
                onFormChange((previous) => ({
                  ...previous,
                  quota: Number(event.target.value),
                }))
              }
              className="min-h-[48px] w-full rounded-[11px] border border-[#dfe6f1] bg-[#f8faff] py-3 pr-3 pl-11 text-[14px] text-[#203553] shadow-[0_3px_8px_#308ac80a] outline-none focus:border-[#79a8f5] disabled:cursor-not-allowed disabled:text-slate-400"
            />
          </div>
          {hasBookings && !isPast && (
            <p className="text-[11px] leading-[1.6] text-amber-700">
              Đã có {bookedCount} khách. Chỉ được tăng số chỗ so với mức hiện
              tại {originalQuota}.
            </p>
          )}
        </div>
      </div>

      <div className="mt-7">
        <h3 className="mb-4 flex items-center gap-2 text-[13px] font-semibold text-[#26324e]">
          <Coins size={18} className="text-[#0868f9]" />
          Bảng giá chi tiết (VNĐ)
          <span aria-hidden="true" className="ml-2 h-px flex-1 bg-[#dfebf8]" />
        </h3>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {form.prices.map((item) => {
            const adult = item.passenger_type === "adult";
            const Icon = adult
              ? UserRound
              : item.passenger_type === "child"
                ? FaChild
                : Baby;
            const label = adult
              ? "Người lớn"
              : item.passenger_type === "child"
                ? "Trẻ em"
                : "Em bé";
            const inputId = `schedule-price-${item.passenger_type}`;
            return (
              <div
                key={item.passenger_type}
                className="min-w-0 rounded-[17px] bg-[linear-gradient(135deg,#f6faff,#edf5ff)] px-3.5 pt-3 pb-2.5"
              >
                <label
                  htmlFor={inputId}
                  className="mb-2 flex items-center gap-2 text-[13px] font-semibold text-[#26324e]"
                >
                  <Icon size={19} className="shrink-0 text-[#0868f9]" />
                  {label}
                </label>
                <PriceInput
                  id={inputId}
                  label=""
                  icon={null}
                  suffix=""
                  value={adult ? form.price : item.price}
                  disabled={isPast || adult}
                  placeholder="0"
                  inputClassName="min-h-10 w-full min-w-0 rounded-[11px] border border-[#d8e4f4] bg-white/65 px-3 py-2 text-[14px] font-bold text-[#0865e9] outline-none focus:border-[#79a8f5] disabled:cursor-not-allowed disabled:bg-[#f5f8fc] disabled:text-[#9ba7b8]"
                  onChange={(price) =>
                    onFormChange((previous) => ({
                      ...previous,
                      prices: previous.prices.map((row) =>
                        row.passenger_type === item.passenger_type
                          ? { ...row, price }
                          : row,
                      ),
                    }))
                  }
                />
              </div>
            );
          })}
          <div className="min-w-0 rounded-[17px] bg-[linear-gradient(135deg,#f6faff,#edf5ff)] px-3.5 pt-3 pb-2.5">
            <label
              htmlFor="schedule-single-room-surcharge"
              className="mb-2 flex items-center gap-2 text-[13px] font-semibold text-[#26324e]"
            >
              <BedDouble size={19} className="shrink-0 text-[#0868f9]" />
              + Phòng đơn
            </label>
            <PriceInput
              id="schedule-single-room-surcharge"
              label=""
              icon={null}
              suffix=""
              value={form.single_room_surcharge ?? 0}
              disabled={isPast}
              placeholder="0"
              inputClassName="min-h-10 w-full min-w-0 rounded-[11px] border border-[#d8e4f4] bg-white/65 px-3 py-2 text-[14px] font-bold text-[#0865e9] outline-none focus:border-[#79a8f5] disabled:cursor-not-allowed disabled:bg-[#f5f8fc] disabled:text-[#9ba7b8]"
              onChange={(price) =>
                onFormChange((previous) => ({
                  ...previous,
                  single_room_surcharge: price,
                }))
              }
            />
          </div>
        </div>
      </div>

      <div className="mt-6 border-t border-[#e8eef7] pt-5 grid gap-5 sm:grid-cols-2">
        <div className="space-y-2">
          <label
            htmlFor="schedule-deposit-percent"
            className="flex items-center gap-2 text-[13px] font-semibold text-[#26324e]"
          >
            <Coins size={18} className="text-[#0868f9]" />
            Tiền cọc tour quy định (%)
          </label>
          <div className="relative flex items-center">
            <input
              id="schedule-deposit-percent"
              type="number"
              min={0}
              max={100}
              disabled={isPast}
              value={form.deposit_percent ?? 50}
              onChange={(e) => {
                const raw = Math.min(100, Math.max(0, Math.round(Number(e.target.value) || 0)));
                onFormChange((previous) => ({ ...previous, deposit_percent: raw }));
              }}
              className="min-h-[44px] w-full rounded-[11px] border border-[#dfe6f1] bg-white px-3.5 pr-10 text-sm font-bold text-[#0865e9] outline-none focus:border-[#79a8f5] disabled:cursor-not-allowed disabled:bg-[#f5f8fc]"
            />
            <span className="pointer-events-none absolute right-3.5 text-xs font-bold text-slate-400">%</span>
          </div>
          <p className="text-[11px] leading-[1.5] text-[#8293ac]">
            Trích từ tổng giá booking để làm căn cứ tính phí hủy ở các mốc sớm. Mặc định 50%.
          </p>
          {(form.deposit_percent ?? 50) > 50 && form.cancellation_policy_type !== "custom" && (
            <p className="text-[11px] font-medium text-amber-700">
              Lưu ý: Mức cọc &gt; 50% có thể làm mức phạt 100% tiền cọc cao hơn bậc phạt 50% tổng đơn kế tiếp.
            </p>
          )}
        </div>

        <div className="space-y-2">
          <label
            htmlFor="schedule-cancellation-policy-type"
            className="flex items-center gap-2 text-[13px] font-semibold text-[#26324e]"
          >
            <Tag size={18} className="text-[#0868f9]" />
            Chính sách hủy áp dụng
          </label>
          <select
            id="schedule-cancellation-policy-type"
            disabled={isPast}
            value={form.cancellation_policy_type || "weekday"}
            onChange={(e) =>
              onFormChange((previous) => ({
                ...previous,
                cancellation_policy_type: e.target.value as "weekday" | "holiday" | "custom",
              }))
            }
            className="min-h-[44px] w-full rounded-[11px] border border-[#dfe6f1] bg-white px-3.5 text-sm font-semibold text-[#26324e] outline-none focus:border-[#79a8f5] disabled:cursor-not-allowed disabled:bg-[#f5f8fc]"
          >
            <option value="weekday">Ngày thường (theo mẫu chuẩn / tour)</option>
            <option value="holiday">Ngày lễ, Tết (theo mẫu chuẩn / tour)</option>
          </select>
          <p className="text-[11px] leading-[1.5] text-[#8293ac]">
            Áp dụng bảng bậc phạt ngày thường hoặc ngày lễ, Tết cho đợt khởi hành này.
          </p>
        </div>
      </div>
    </ScheduleEditorCard>
  );
}
