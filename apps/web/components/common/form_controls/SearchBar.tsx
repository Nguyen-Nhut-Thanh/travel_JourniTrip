"use client";

import CustomDropdown from "@/components/common/form_controls/CustomDropdown";
import SearchDateInput from "@/components/common/date_time/SearchDateInput";
import { BUDGET_OPTIONS } from "@/lib/search/budgets";
import { useSearchBar } from "@/lib/search/useSearchBar";
import { Search } from "lucide-react";

/** Hiển thị biểu mẫu tìm tour theo từ khóa, ngày đi và ngân sách. */
export default function SearchBar() {
  const { state, actions } = useSearchBar();

  return (
    <section className="relative z-30 -mt-5 px-4 sm:px-6 lg:-mt-7 lg:px-8">
      <div className="mx-auto max-w-7xl">
        <form
          onSubmit={actions.submit}
          className="home-search rounded-2xl border border-slate-200 bg-white p-3 shadow-[0_18px_60px_rgba(15,23,42,0.12)] sm:rounded-[28px] lg:p-4"
        >
          <div className="grid grid-cols-2 gap-x-0 gap-y-3 lg:grid-cols-[minmax(0,1.7fr)_minmax(180px,1fr)_minmax(160px,0.9fr)_76px] lg:items-center lg:gap-0">
            <label className="col-span-2 min-w-0 px-2 lg:col-span-1 lg:px-3 lg:pr-7" htmlFor="tour-search">
              <span className="text-[15px] font-semibold text-slate-800">
                Bạn muốn đi đâu? <span className="text-red-500">*</span>
              </span>
              <input
                id="tour-search"
                value={state.keyword}
                onChange={(event) => actions.setKeyword(event.target.value)}
                placeholder="Tên tour, điểm đến, mã tour..."
                className="mt-1 min-h-11 w-full border-0 p-0 text-base text-slate-900 outline-none placeholder:text-slate-400 focus-visible:ring-2 focus-visible:ring-sky-500 lg:mt-3 lg:min-h-0 lg:text-[17px]"
              />
            </label>

            <div className="min-w-0 border-t border-slate-200 px-2 pt-3 lg:border-l lg:border-t-0 lg:px-5 lg:pt-0">
              <SearchDateInput
                selectedDate={state.selectedDate}
                calendarMonth={state.calendarMonth}
                today={state.today}
                isOpen={state.isCalendarOpen}
                onToggle={() => {
                  actions.setCalendarMonth(
                    new Date(
                      state.selectedDate.getFullYear(),
                      state.selectedDate.getMonth(),
                      1,
                    ),
                  );
                  actions.setIsCalendarOpen(!state.isCalendarOpen);
                }}
                onSelect={actions.selectDate}
                onMonthChange={actions.setCalendarMonth}
              />
            </div>

            <div className="min-w-0 border-l border-t border-slate-200 px-2 pt-3 lg:border-t-0 lg:px-5 lg:pt-0">
              <CustomDropdown
                label="Ngân sách"
                variant="minimal"
                options={BUDGET_OPTIONS.filter(
                  (_, index) => index !== 0,
                ).map((option) => ({
                  label: option.label,
                  value: option.label,
                }))}
                selectedValue={state.budget?.label ?? ""}
                onSelect={actions.selectBudget}
                placeholder="Chọn mức giá"
              />
            </div>

            <button
              type="submit"
              disabled={!state.isValid}
              className={`col-span-2 flex h-12 w-full items-center justify-center gap-2 rounded-xl font-bold transition lg:col-span-1 lg:h-[76px] lg:w-[76px] lg:rounded-2xl ${
                state.isValid
                  ? "bg-sky-500 text-white shadow-lg shadow-sky-100 hover:bg-sky-600"
                  : "cursor-not-allowed bg-slate-100 text-slate-400"
              }`}
              aria-label="Tìm kiếm tour"
            >
              <Search className="h-6 w-6" />
              <span className="lg:hidden">Tìm tour</span>
            </button>
          </div>
        </form>
      </div>
    </section>
  );
}
