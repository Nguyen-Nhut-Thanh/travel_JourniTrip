"use client";

import { Dialog } from "@/components/common/dialogs_and_feedback/dialogs/Dialog";
import { requestJson } from "@/lib/http/requestJson";
import { LoaderCircle, RefreshCw, Scale, X } from "lucide-react";
import { useEffect, useId, useState } from "react";
import type { TourCompareResult } from "shared";
import { TourComparisonContent } from "./UserTourComparisonContent";

interface Props { open: boolean; onClose: () => void; tourIds: number[] }

export function TourComparisonModal({ open, onClose, tourIds }: Props) {
  const [data, setData] = useState<TourCompareResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  const [differencesOnly, setDifferencesOnly] = useState(false);
  const titleId = useId();
  const descriptionId = useId();
  const selectionKey = [...new Set(tourIds)].filter(id => Number.isInteger(id) && id > 0).slice(0, 4).join(",");

  useEffect(() => {
    const ids = selectionKey.split(",").map(Number);
    if (!open || ids.length < 2) return;
    const controller = new AbortController();
    setLoading(true); setAnalyzing(false); setError(""); setData(null); setDifferencesOnly(false);
    async function load() {
      try {
        const facts = await requestJson<TourCompareResult>("/ai/compare-tours", {
          method: "POST", body: { tourIds: ids, includeAnalysis: false },
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(25_000)]),
        });
        if (controller.signal.aborted) return;
        setData(facts); setLoading(false); setAnalyzing(true);
        // Keep the usable comparison visible while optional analysis is running.
        try {
          const enriched = await requestJson<TourCompareResult>("/ai/compare-tours", {
            method: "POST", body: { tourIds: ids, includeAnalysis: true },
            signal: AbortSignal.any([controller.signal, AbortSignal.timeout(20_000)]),
          });
          if (!controller.signal.aborted) setData(enriched);
        } catch { /* The current catalog comparison remains usable. */ }
      } catch (failure) {
        if (!controller.signal.aborted) setError(failure instanceof Error ? failure.message : "Không tải được dữ liệu so sánh.");
      } finally {
        if (!controller.signal.aborted) { setLoading(false); setAnalyzing(false); }
      }
    }
    void load();
    return () => controller.abort();
  }, [open, selectionKey, retry]);

  if (!open || selectionKey.split(",").length < 2) return null;
  return <Dialog onClose={onClose} labelledBy={titleId} describedBy={descriptionId} overlayClassName="bg-slate-950/60">
    <section className="flex max-h-[calc(100dvh-48px)] w-full max-w-6xl flex-col overflow-hidden rounded-[24px] border border-white/80 bg-slate-50 shadow-2xl sm:max-h-[calc(100dvh-80px)] md:max-h-[calc(100dvh-96px)]">
      <header className="flex shrink-0 items-center gap-3 border-b border-blue-500/30 bg-gradient-to-r from-blue-700 to-indigo-700 px-4 py-4 text-white sm:px-6">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-white/15"><Scale size={21} /></span>
        <div className="min-w-0 flex-1">
          <h2 id={titleId} className="text-lg font-bold tracking-tight">So sánh tour <span className="ml-1 rounded-full bg-white/15 px-2 py-0.5 text-xs font-medium">{selectionKey.split(",").length} tour</span></h2>
          <p id={descriptionId} className="mt-0.5 text-xs text-blue-100">Đối chiếu giá, lịch trình và dịch vụ để chọn chuyến đi phù hợp</p>
        </div>
        <button type="button" aria-label="Đóng so sánh" onClick={onClose} className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/10 hover:bg-white/20 focus-visible:outline-2 focus-visible:outline-white"><X size={20} /></button>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto p-3 sm:p-5">
        {loading ? <div aria-live="polite" className="space-y-4">
          <p className="flex items-center justify-center gap-2 py-5 text-sm font-medium text-blue-800"><LoaderCircle size={17} className="animate-spin" />Đang đối chiếu thông tin các tour…</p>
          <div className="grid grid-cols-2 gap-3">{[0, 1].map(index => <div key={index} aria-hidden="true" className="h-64 animate-pulse rounded-2xl border border-slate-200 bg-white p-4"><div className="mb-4 h-32 rounded-xl bg-slate-100" /><div className="mb-3 h-4 w-4/5 rounded bg-slate-100" /><div className="h-4 w-2/3 rounded bg-slate-100" /></div>)}</div>
        </div> : error ? <div role="alert" className="flex min-h-64 flex-col items-center justify-center rounded-2xl border border-slate-200 bg-white px-6 text-center">
          <p className="font-semibold text-slate-900">Chưa tải được bảng so sánh</p><p className="mt-2 max-w-md text-sm text-slate-500">{error}</p>
          <button type="button" onClick={() => setRetry(value => value + 1)} className="mt-5 flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700"><RefreshCw size={15} />Thử lại</button>
        </div> : data ? <TourComparisonContent data={data} analyzing={analyzing} differencesOnly={differencesOnly} onToggleDifferences={() => setDifferencesOnly(value => !value)} onNavigate={onClose} /> : null}
      </div>
    </section>
  </Dialog>;
}
