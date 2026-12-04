"use client";

import { formatVND } from "@/lib/utils/currency";
import { ArrowRight, CalendarDays, Check, CircleDollarSign, Info, LoaderCircle, MapPin, Scale, SlidersHorizontal, Sparkles } from "lucide-react";
import Link from "next/link";
import type { TourCompareItemSummary, TourCompareResult } from "shared";

const TONES = ["text-blue-700 bg-blue-50 border-blue-100", "text-violet-700 bg-violet-50 border-violet-100", "text-teal-700 bg-teal-50 border-teal-100", "text-amber-700 bg-amber-50 border-amber-100"];
const date = (value: string) => new Date(value).toLocaleDateString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" });

function ComparisonValue({ value }: { value: string }) {
  const lines = value.split("\n").map(line => line.trim()).filter(Boolean);
  if (lines.length <= 3 && value.length < 320) return <div className="space-y-1.5">{lines.map((line, index) => <p key={index}>{line}</p>)}</div>;
  return <div>
    <div className="space-y-1.5">{lines.slice(0, 3).map((line, index) => <p key={index}>{line.length > 210 ? `${line.slice(0, 210)}…` : line}</p>)}</div>
    <details className="group mt-2"><summary className="cursor-pointer text-xs font-semibold text-blue-700 hover:text-blue-900">Xem đầy đủ</summary><div className="mt-2 space-y-1.5 border-l-2 border-blue-100 pl-3">{lines.map((line, index) => <p key={index}>{line}</p>)}</div></details>
  </div>;
}

function TourColumn({ tour, index, lowest }: { tour: TourCompareItemSummary; index: number; lowest: number | null }) {
  return <div className="space-y-3 text-left font-normal">
    <div className="flex items-center justify-between gap-2">
      <span className={`rounded-full border px-2 py-1 text-[10px] font-bold ${TONES[index % TONES.length]}`}>PHƯƠNG ÁN {String(index + 1).padStart(2, "0")}</span>
    </div>
    <div className="relative h-32 overflow-hidden rounded-xl bg-slate-100 sm:h-36">
      <img src={tour.image_url} alt={tour.name} className="h-full w-full object-cover" />
      {lowest != null && tour.price === lowest && tour.price_basis === "schedule" && <span className="absolute right-2 top-2 whitespace-nowrap rounded-full bg-emerald-50 px-2 py-1 text-[10px] font-semibold text-emerald-800 shadow-sm">Giá thấp nhất</span>}
    </div>
    <Link href={tour.link} title={tour.name} className="line-clamp-3 min-h-[60px] text-[13px] font-bold leading-5 text-slate-900 hover:text-blue-700">{tour.name}</Link>
    <div>
      <p className="text-xl font-extrabold tracking-tight text-blue-700">{formatVND(tour.price)}{tour.price != null && <span className="ml-1 text-[11px] font-normal text-slate-500">/ khách</span>}</p>
      <div className="mt-0.5 flex min-h-4 items-center gap-2 text-[10px] text-slate-500">
        {tour.original_price != null && <del>{formatVND(tour.original_price)}</del>}
        <span>{tour.price_basis === "schedule" ? "Giá theo lịch khởi hành" : tour.price_basis === "reference" ? "Giá tham khảo" : "Cần xác nhận giá"}</span>
      </div>
    </div>
    <div className="space-y-1.5 text-[11px] text-slate-600">
      <p className="flex items-center gap-1.5"><CalendarDays size={13} className="shrink-0 text-slate-400" />{tour.departure_date ? date(tour.departure_date) : "Chưa có lịch mở bán"} · {tour.duration}</p>
      <p className="flex items-center gap-1.5"><MapPin size={13} className="shrink-0 text-slate-400" /><span className="truncate">{tour.departure_name || "Chưa cập nhật nơi khởi hành"}</span>{tour.remaining_seats != null && <span className="ml-auto shrink-0 text-emerald-700">Còn {tour.remaining_seats} chỗ</span>}</p>
    </div>
    <Link href={tour.booking_link || tour.link} className={`flex items-center justify-center gap-2 rounded-xl px-3 py-2.5 text-xs font-bold transition ${tour.bookable ? "bg-blue-600 text-white hover:bg-blue-700" : "bg-slate-100 text-slate-700 hover:bg-slate-200"}`}>{tour.bookable ? "Chọn lịch này" : "Xem chi tiết tour"}<ArrowRight size={14} /></Link>
  </div>;
}

export function TourComparisonContent({ data, analyzing = false, differencesOnly = false, onToggleDifferences, onNavigate }: {
  data: TourCompareResult; analyzing?: boolean; differencesOnly?: boolean; onToggleDifferences: () => void; onNavigate?: () => void;
}) {
  const published = data.tours.filter(tour => tour.price_basis === "schedule" && tour.price != null);
  const low = published.length > 1 ? Math.min(...published.map(tour => tour.price!)) : null;
  const high = published.length > 1 ? Math.max(...published.map(tour => tour.price!)) : null;
  const cheapest = low != null && high != null && high > low ? low : null;
  const minDays = Math.min(...data.tours.map(tour => tour.duration_days));
  const maxDays = Math.max(...data.tours.map(tour => tour.duration_days));
  const differing = data.criteria_matrix.filter(row => row.is_different);
  const rows = differencesOnly ? differing : data.criteria_matrix;
  const insights = new Map(data.verdict.best_for.map(item => [item.tour_id, item]));
  return <div className="space-y-4 sm:space-y-5">
    <div className="grid grid-cols-3 gap-2 sm:gap-3">
      {[
        { icon: CircleDollarSign, label: "Chênh lệch giá", value: low != null && high != null ? formatVND(high - low) : "Chưa đủ giá", detail: "Giữa các lịch đang mở bán" },
        { icon: CalendarDays, label: "Thời gian chuyến đi", value: minDays === maxDays ? `${minDays} ngày` : `${minDays}–${maxDays} ngày`, detail: minDays === maxDays ? "Cùng thời lượng" : `Chênh ${maxDays - minDays} ngày` },
        { icon: SlidersHorizontal, label: "Tiêu chí khác biệt", value: `${differing.length}/${data.criteria_matrix.length}`, detail: "Đối chiếu theo thông tin công bố" },
      ].map(({ icon: Icon, label, value, detail }) => <div key={label} className="flex items-center gap-3 rounded-2xl border border-slate-200/80 bg-white p-2.5 sm:px-4 sm:py-3">
        <span className="hidden h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-600 sm:flex"><Icon size={18} /></span>
        <div className="min-w-0"><p className="text-[10px] font-medium text-slate-500 sm:text-[11px]">{label}</p><p className="mt-0.5 text-sm font-bold leading-6 tracking-tight text-slate-900 sm:text-lg">{value}</p><p className="mt-0.5 hidden text-[10px] text-slate-400 sm:block">{detail}</p></div>
      </div>)}
    </div>

    <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm" aria-label="Bảng đối chiếu tour">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-4 py-3 sm:px-5">
        <div><h3 className="text-sm font-bold text-slate-900">Đặt các tour cạnh nhau</h3><p className="mt-0.5 text-[11px] text-slate-500">Giá người lớn theo lịch hiển thị · Vuốt ngang để xem thêm tour</p></div>
        <button type="button" aria-pressed={differencesOnly} onClick={onToggleDifferences} className={`flex items-center gap-2 rounded-full border px-3 py-1.5 text-[11px] font-semibold transition ${differencesOnly ? "border-blue-200 bg-blue-50 text-blue-700" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"}`}><span className={`flex h-3.5 w-3.5 items-center justify-center rounded border ${differencesOnly ? "border-blue-600 bg-blue-600 text-white" : "border-slate-300"}`}>{differencesOnly && <Check size={11} />}</span>Chỉ xem khác biệt</button>
      </div>
      <div className="relative overflow-x-auto overscroll-x-contain">
        <table className="w-full table-fixed border-collapse text-left text-xs" style={{ minWidth: 96 + data.tours.length * 208 }}>
          <caption className="sr-only left-0 top-0">Giá, lịch khởi hành, phương tiện, lưu trú, ăn uống và chính sách của các tour đã chọn</caption>
          <colgroup><col className="w-24 sm:w-36" />{data.tours.map(tour => <col key={tour.tour_id} />)}</colgroup>
          <thead><tr>
            <th scope="col" className="sticky left-0 z-10 border-b border-r border-slate-100 bg-white p-4 align-bottom text-xs font-bold text-slate-700">Tiêu chí</th>
            {data.tours.map((tour, index) => <th key={tour.tour_id} scope="col" className="border-b border-l border-slate-100 p-4 align-top" onClick={event => { if ((event.target as HTMLElement).closest("a")) onNavigate?.(); }}><TourColumn tour={tour} index={index} lowest={cheapest} /></th>)}
          </tr></thead>
          <tbody>
            {rows.map(row => <tr key={row.key} className="group border-b border-slate-100 last:border-0">
              <th scope="row" className={`sticky left-0 z-10 border-r border-slate-100 p-4 align-top text-[11px] font-semibold leading-5 text-slate-700 ${row.is_different ? "bg-slate-50" : "bg-white"}`}>{row.criterion}{row.is_different && <span className="mt-1 block text-[9px] font-medium uppercase tracking-wide text-blue-600">Khác biệt</span>}</th>
              {data.tours.map(tour => {
                const missing = row.missing_tour_ids.includes(tour.tour_id);
                const best = row.best_tour_ids?.includes(tour.tour_id) && cheapest != null;
                return <td key={tour.tour_id} className={`border-l border-slate-100 p-4 align-top text-[12px] leading-5 ${best ? "bg-emerald-50/60 text-emerald-900" : row.is_different ? "bg-slate-50/50 text-slate-600" : "bg-white text-slate-600"}`}>
                  {missing ? <span className="inline-flex items-center gap-1.5 text-[11px] text-slate-400"><Info size={13} />Chưa cập nhật</span> : <ComparisonValue value={row.values[tour.tour_id] || "Chưa cập nhật"} />}
                  {row.key === "price" && tour.price_basis === "schedule" && tour.price != null && high != null && high > 0 && <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-slate-200/70" title="Độ dài thanh theo giá tour so với giá cao nhất trong nhóm"><div className={`h-full rounded-full ${best ? "bg-emerald-500" : "bg-blue-400"}`} style={{ width: `${Math.min(100, Math.round(tour.price / high * 100))}%` }} /></div>}
                </td>;
              })}
            </tr>)}
            {!rows.length && <tr><td colSpan={data.tours.length + 1} className="px-5 py-8 text-center text-sm text-slate-500">Các tiêu chí được công bố hiện giống nhau. Tắt bộ lọc để xem đầy đủ.</td></tr>}
          </tbody>
        </table>
      </div>
    </section>

    <section className="rounded-2xl border border-blue-100 bg-gradient-to-br from-blue-50/70 to-white p-4 sm:p-5" aria-label="Gợi ý lựa chọn">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900"><Sparkles size={17} className="text-blue-600" />Gợi ý chọn tour phù hợp</h3>
        <span aria-live="polite" className="flex items-center gap-1.5 text-[10px] font-medium text-slate-500">{analyzing ? <><LoaderCircle size={12} className="animate-spin text-blue-600" />Đang bổ sung nhận xét</> : data.analysis_source === "ai" ? "Nhận xét hỗ trợ bởi AI" : "Theo thông tin tour"}</span>
      </div>
      <p className="mt-2 text-sm leading-6 text-slate-600">{data.verdict.summary}</p>
      <div className={`mt-4 grid gap-3 ${data.tours.length === 4 ? "sm:grid-cols-2 xl:grid-cols-4" : data.tours.length === 3 ? "lg:grid-cols-3" : "md:grid-cols-2"}`}>
        {data.tours.map((tour, index) => {
          const insight = insights.get(tour.tour_id);
          if (!insight) return null;
          return <article key={tour.tour_id} className="rounded-xl border border-slate-200/80 bg-white p-4">
            <span className={`inline-block rounded-full border px-2 py-0.5 text-[10px] font-bold ${TONES[index % TONES.length]}`}>PHƯƠNG ÁN {String(index + 1).padStart(2, "0")}</span>
            <h4 className="mt-2 line-clamp-2 text-xs font-bold leading-5 text-slate-800" title={tour.name}>{tour.name}</h4>
            <p className="mt-2 text-xs leading-5 text-slate-600">{insight.recommendation}</p>
            {!!insight.strengths.length && <ul className="mt-3 space-y-2">{insight.strengths.map((text, i) => <li key={i} className="flex gap-2 text-[11px] leading-5 text-slate-600"><Check size={13} className="mt-0.5 shrink-0 text-emerald-600" /><span>{text}</span></li>)}</ul>}
            {!!insight.considerations.length && <div className="mt-3 border-t border-slate-100 pt-3"><p className="text-[10px] font-bold uppercase tracking-wide text-slate-400">Cần cân nhắc</p><ul className="mt-1.5 space-y-1.5">{insight.considerations.map((text, i) => <li key={i} className="text-[11px] leading-5 text-slate-500">{text}</li>)}</ul></div>}
          </article>;
        })}
      </div>
      <div className="mt-4 flex gap-3 rounded-xl border border-amber-100 bg-amber-50/70 p-3.5"><Scale size={18} className="mt-0.5 shrink-0 text-amber-700" /><div><p className="text-xs font-bold text-amber-900">Điểm cần cân nhắc khi chọn</p><p className="mt-1 text-xs leading-5 text-amber-900/80">{data.key_tradeoff}</p></div></div>
    </section>
  </div>;
}
