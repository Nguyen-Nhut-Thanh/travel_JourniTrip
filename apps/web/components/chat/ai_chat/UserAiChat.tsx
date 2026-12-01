"use client";

import { TourRecommendationCard } from "@/components/tour_cards/featured/UserTourRecommendationCard";
import { getToken } from "@/lib/auth/client/session";
import { API_BASE } from "@/lib/http/config";
import { requestJson } from "@/lib/http/requestJson";
import { Bot, ImagePlus, LoaderCircle, Send, X } from "lucide-react";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import type { AiChatRequest, AiChatResponse, AiChatTourReference } from "shared";

const AI_CHAT_STORAGE_KEY = "journitrip_ai_chat_turns_v1";

function readStoredTurns(): Turn[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = sessionStorage.getItem(AI_CHAT_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) return parsed;
  } catch {
    // ignore
  }
  return [];
}

const starters = [
  { label: "Tìm tour Đà Lạt", message: "Tìm tour Đà Lạt 3 ngày dưới 4 triệu/người" },
  { label: "Tour cho gia đình", message: "Tư vấn tour cho gia đình có trẻ nhỏ" },
  { label: "Ưu đãi hiện có", message: "Xem ưu đãi hiện có", action: "offers" },
] satisfies { label: string; message: string; action?: AiChatRequest["action"] }[];

type Turn = {
  message: string;
  imagePreview?: string;
  response: AiChatResponse;
};

export function AiChatView(_: { onContactSupport?: () => void }) {
  const pathname = usePathname();
  const [turns, setTurns] = useState<Turn[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [draft, setDraft] = useState("");
  const [selectedImage, setSelectedImage] = useState<File | null>(null);
  const [selectedPreview, setSelectedPreview] = useState("");
  const [pending, setPending] = useState("");
  const [pendingImage, setPendingImage] = useState("");
  const [error, setError] = useState("");
  const [quotingTourId, setQuotingTourId] = useState<number | null>(null);
  const [adultCount, setAdultCount] = useState(2);
  const [childCount, setChildCount] = useState(0);
  const [infantCount, setInfantCount] = useState(0);
  const request = useRef<AbortController | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const timeline = useRef<HTMLDivElement>(null);
  const latest = turns.at(-1)?.response;

  useEffect(() => {
    // Discard history saved before conversations were scoped to a browser tab.
    try {
      localStorage.removeItem(AI_CHAT_STORAGE_KEY);
    } catch {
      // ignore
    }
    const stored = readStoredTurns();
    if (stored.length > 0) {
      setTurns(stored);
    }
    setLoaded(true);
  }, []);

  useEffect(() => {
    if (!loaded) return;
    try {
      if (turns.length === 0) {
        sessionStorage.removeItem(AI_CHAT_STORAGE_KEY);
      } else {
        const serializable = turns.slice(-40).map(({ imagePreview: _img, ...rest }) => rest);
        sessionStorage.setItem(AI_CHAT_STORAGE_KEY, JSON.stringify(serializable));
      }
    } catch {
      // ignore
    }
  }, [turns, loaded]);

  useEffect(() => {
    if (timeline.current) timeline.current.scrollTop = timeline.current.scrollHeight;
  }, [turns, pending, error]);

  useEffect(() => () => request.current?.abort(), []);

  function clearSelectedImage() {
    if (selectedPreview) {
      URL.revokeObjectURL(selectedPreview);
    }
    setSelectedImage(null);
    setSelectedPreview("");
    if (fileInputRef.current) fileInputRef.current.value = "";
  }

  function handleSelectImage(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    if (!["image/jpeg", "image/jpg", "image/png", "image/webp"].includes(file.type)) {
      setError("Chỉ hỗ trợ ảnh JPEG, PNG hoặc WEBP.");
      event.target.value = "";
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setError("Ảnh tải lên không được vượt quá 10 MB.");
      event.target.value = "";
      return;
    }
    if (selectedPreview) {
      URL.revokeObjectURL(selectedPreview);
    }
    setError("");
    setSelectedImage(file);
    setSelectedPreview(URL.createObjectURL(file));
  }

  async function send(message: string, action?: AiChatRequest["action"], explicit?: AiChatTourReference) {
    const clean = message.trim();
    const imageFile = action ? null : selectedImage;
    const imagePreviewUrl = action ? "" : selectedPreview;

    if ((!clean && !imageFile) || request.current) return;

    const tourPage = pathname.match(/^\/tours\/([1-9]\d*)\/?$/);
    const currentTour = tourPage ? { tourId: Number(tourPage[1]) } : undefined;
    const controller = new AbortController();
    request.current = controller;
    const displayMessage = clean || "Đây là địa điểm nào? Gợi ý tour giúp mình nhé.";
    setPending(displayMessage);
    setPendingImage(imagePreviewUrl);
    setError("");
    setDraft("");
    if (imageFile) {
      setSelectedImage(null);
      setSelectedPreview("");
      if (fileInputRef.current) fileInputRef.current.value = "";
    }

    try {
      let response: AiChatResponse;
      if (imageFile) {
        const formData = new FormData();
        formData.append("image", imageFile);
        if (clean) formData.append("message", clean);
        const token = getToken();
        const res = await fetch(`${API_BASE}/ai/chat/image`, {
          method: "POST",
          headers: token ? { Authorization: `Bearer ${token}` } : undefined,
          body: formData,
          signal: controller.signal,
        });
        const data = await res.json().catch(() => null);
        if (!res.ok || !data) {
          throw new Error(data?.message || "Không nhận diện được ảnh lúc này. Bạn thử lại nhé.");
        }
        response = data as AiChatResponse;
      } else {
        response = await requestJson<AiChatResponse>("/ai/chat", {
          method: "POST",
          authMode: "auth",
          body: {
            message: clean,
            action,
            previousQuestions: turns.slice(-4).map((turn) => turn.message),
            tourReference: explicit ?? latest?.tourReference ?? currentTour,
            recentTours: latest?.tours.map((tour) => ({ tourId: tour.id, scheduleId: tour.schedule_id })),
          } satisfies AiChatRequest,
          signal: controller.signal,
        });
      }
      setTurns((items) => [...items, { message: displayMessage, imagePreview: imagePreviewUrl || undefined, response }]);
    } catch (err) {
      if (!controller.signal.aborted) {
        setError(err instanceof Error ? err.message : "Không gửi được câu hỏi. Bạn thử lại nhé.");
        if (!action && clean) setDraft(clean);
      }
    } finally {
      request.current = null;
      if (!controller.signal.aborted) {
        setPending("");
        setPendingImage("");
      }
    }
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden bg-slate-50">
      <div ref={timeline} role="log" aria-label="Hội thoại AI" className="min-h-0 flex-1 space-y-4 overflow-y-auto p-3 sm:p-4">
        {turns.length === 0 && (
          <div className="space-y-3">
            <p className="rounded-2xl rounded-tl-sm bg-white p-3 text-sm text-slate-800 shadow-sm border border-slate-100">
              Bạn muốn đi đâu? Mình có thể tìm tour, tư vấn lịch trình, tính giá theo số khách và kiểm tra ưu đãi.
            </p>
            <div className="flex flex-wrap gap-2">
              {starters.map(({ label, message, ...item }) => (
                <button
                  key={label}
                  type="button"
                  disabled={Boolean(pending)}
                  onClick={() => void send(message, "action" in item ? item.action : undefined)}
                  className="rounded-full border border-blue-200 bg-white px-3 py-1.5 text-xs font-semibold text-blue-800 hover:bg-blue-50 shadow-sm disabled:opacity-50"
                >{label}</button>
              ))}
            </div>
          </div>
        )}
        {turns.map(({ message, imagePreview, response }, index) => (
          <div key={index} className="space-y-3">
            <div className="ml-auto flex w-fit max-w-[85%] flex-col items-end gap-1.5">
              {imagePreview && (
                <img
                  src={imagePreview}
                  alt="Ảnh địa điểm đã tải lên"
                  className="max-h-44 max-w-full rounded-2xl border border-blue-200 object-cover shadow-sm"
                />
              )}
              <p className="w-fit max-w-full whitespace-pre-wrap break-words rounded-2xl rounded-tr-sm bg-blue-700 px-3 py-2 text-sm text-white shadow-sm">
                {message}
              </p>
            </div>
            <p className="whitespace-pre-wrap break-words rounded-2xl rounded-tl-sm bg-white p-3 text-sm leading-relaxed text-slate-800 shadow-sm border border-slate-100">
              {response.reply}
            </p>
            {(response.reply.includes("số người lớn") || response.reply.includes("người lớn, trẻ em")) && (
              <div className="flex flex-wrap gap-1.5 px-1">
                {[
                  { label: "1 người lớn", msg: "1 người lớn" },
                  { label: "2 người lớn", msg: "2 người lớn" },
                  { label: "2 người lớn, 1 trẻ em", msg: "2 người lớn, 1 trẻ em" },
                  { label: "Gia đình (2 lớn, 2 trẻ em)", msg: "2 người lớn, 2 trẻ em" },
                ].map(({ label, msg }) => (
                  <button
                    key={label}
                    type="button"
                    disabled={Boolean(pending)}
                    onClick={() => void send(msg, "quote", response.tourReference)}
                    className="rounded-full border border-blue-200 bg-white px-2.5 py-1 text-xs font-semibold text-blue-800 hover:bg-blue-50 shadow-sm disabled:opacity-50"
                  >
                    {label}
                  </button>
                ))}
              </div>
            )}
            {response.tours.map((tour) => (
              <div key={tour.id} className="space-y-1">
                <TourRecommendationCard
                  tour={tour}
                  onAdvice={() => void send(
                    `Tư vấn tour ${tour.title}`,
                    "advice", { tourId: tour.id, scheduleId: tour.schedule_id },
                  )}
                  onQuote={() => {
                    if (quotingTourId === tour.id) {
                      setQuotingTourId(null);
                    } else {
                      setQuotingTourId(tour.id);
                      setAdultCount(2);
                      setChildCount(0);
                      setInfantCount(0);
                    }
                  }}
                />

                {quotingTourId === tour.id && (
                  <div className="mt-2 rounded-2xl border border-blue-200 bg-blue-50/80 p-3 text-xs text-slate-800 shadow-md">
                    <div className="flex items-center justify-between pb-1.5 font-bold text-blue-900 border-b border-blue-200/60">
                      <span>Chọn số lượng khách tính giá:</span>
                      <button
                        type="button"
                        aria-label="Đóng"
                        onClick={() => setQuotingTourId(null)}
                        className="rounded p-0.5 text-slate-400 hover:text-slate-600"
                      >
                        <X size={14} />
                      </button>
                    </div>
                    <div className="space-y-2 py-2">
                      <div className="flex items-center justify-between">
                        <div>
                          <span className="font-semibold text-slate-800">Người lớn</span>
                          <span className="block text-[10px] text-slate-500">(từ 12 tuổi)</span>
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            disabled={adultCount <= 1}
                            onClick={() => setAdultCount((c) => Math.max(1, c - 1))}
                            className="flex h-6 w-6 items-center justify-center rounded-md border border-slate-300 bg-white font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-40"
                          >-</button>
                          <span className="w-5 text-center font-bold text-sm text-blue-900">{adultCount}</span>
                          <button
                            type="button"
                            disabled={adultCount >= 20}
                            onClick={() => setAdultCount((c) => Math.min(20, c + 1))}
                            className="flex h-6 w-6 items-center justify-center rounded-md border border-slate-300 bg-white font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-40"
                          >+</button>
                        </div>
                      </div>

                      <div className="flex items-center justify-between">
                        <div>
                          <span className="font-semibold text-slate-800">Trẻ em</span>
                          <span className="block text-[10px] text-slate-500">(5 - 11 tuổi)</span>
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            disabled={childCount <= 0}
                            onClick={() => setChildCount((c) => Math.max(0, c - 1))}
                            className="flex h-6 w-6 items-center justify-center rounded-md border border-slate-300 bg-white font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-40"
                          >-</button>
                          <span className="w-5 text-center font-bold text-sm text-blue-900">{childCount}</span>
                          <button
                            type="button"
                            disabled={childCount >= 20}
                            onClick={() => setChildCount((c) => Math.min(20, c + 1))}
                            className="flex h-6 w-6 items-center justify-center rounded-md border border-slate-300 bg-white font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-40"
                          >+</button>
                        </div>
                      </div>

                      <div className="flex items-center justify-between">
                        <div>
                          <span className="font-semibold text-slate-800">Em bé</span>
                          <span className="block text-[10px] text-slate-500">(dưới 5 tuổi)</span>
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            disabled={infantCount <= 0}
                            onClick={() => setInfantCount((c) => Math.max(0, c - 1))}
                            className="flex h-6 w-6 items-center justify-center rounded-md border border-slate-300 bg-white font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-40"
                          >-</button>
                          <span className="w-5 text-center font-bold text-sm text-blue-900">{infantCount}</span>
                          <button
                            type="button"
                            disabled={infantCount >= 10}
                            onClick={() => setInfantCount((c) => Math.min(10, c + 1))}
                            className="flex h-6 w-6 items-center justify-center rounded-md border border-slate-300 bg-white font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-40"
                          >+</button>
                        </div>
                      </div>
                    </div>
                    <div className="flex justify-end gap-2 border-t border-blue-200/60 pt-2">
                      <button
                        type="button"
                        onClick={() => setQuotingTourId(null)}
                        className="rounded px-2.5 py-1 text-slate-500 hover:text-slate-700 font-medium"
                      >Hủy</button>
                      <button
                        type="button"
                        disabled={Boolean(pending)}
                        onClick={() => {
                          const parts = [`${adultCount} người lớn`];
                          if (childCount > 0) parts.push(`${childCount} trẻ em`);
                          if (infantCount > 0) parts.push(`${infantCount} em bé`);
                          const msg = `Tính giá tour ${tour.title} cho ${parts.join(", ")}`;
                          setQuotingTourId(null);
                          void send(msg, "quote", { tourId: tour.id, scheduleId: tour.schedule_id });
                        }}
                        className="rounded-lg bg-blue-700 px-3 py-1 font-semibold text-white shadow-sm hover:bg-blue-800 disabled:opacity-50"
                      >Tính giá ngay</button>
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>
        ))}
        {pending && (
          <div className="space-y-2">
            <div className="ml-auto flex w-fit max-w-[85%] flex-col items-end gap-1.5">
              {pendingImage && (
                <img
                  src={pendingImage}
                  alt="Đang nhận diện ảnh"
                  className="max-h-44 max-w-full rounded-2xl border border-blue-200 object-cover opacity-85 shadow-sm"
                />
              )}
              <p className="w-fit max-w-full break-words rounded-2xl bg-blue-700 px-3 py-2 text-sm text-white shadow-sm">{pending}</p>
            </div>
            <p className="flex items-center gap-2 text-sm text-slate-600">
              <LoaderCircle size={15} className="animate-spin text-blue-700" /> {pendingImage ? "Đang nhận diện địa điểm…" : "Đang tra cứu…"}
            </p>
          </div>
        )}
        {error && <p role="alert" className="rounded-xl bg-rose-50 px-3 py-2 text-sm text-rose-800">{error}</p>}
      </div>
      <div className="shrink-0 border-t border-slate-200 bg-white p-3">
        {selectedPreview && (
          <div className="mb-2 flex items-center gap-2 rounded-xl border border-blue-100 bg-blue-50/70 p-2">
            <img
              src={selectedPreview}
              alt="Xem trước ảnh"
              className="h-12 w-12 rounded-lg object-cover border border-blue-200"
            />
            <div className="min-w-0 flex-1 text-xs text-slate-700">
              <p className="truncate font-medium">{selectedImage?.name}</p>
              <p className="text-slate-500">Sẵn sàng nhận diện địa điểm</p>
            </div>
            <button
              type="button"
              onClick={clearSelectedImage}
              aria-label="Xóa ảnh đã chọn"
              className="rounded-lg p-1 text-slate-500 hover:bg-white hover:text-slate-800"
            >
              <X size={15} />
            </button>
          </div>
        )}
        <form className="flex gap-2" onSubmit={(event) => {
          event.preventDefault();
          void send(draft);
        }}>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            onChange={handleSelectImage}
            className="hidden"
          />
          <button
            type="button"
            disabled={Boolean(pending)}
            onClick={() => fileInputRef.current?.click()}
            aria-label="Tải ảnh địa điểm"
            title="Tải ảnh địa điểm để tìm tour"
            className="rounded-xl border border-slate-300 bg-white px-2.5 text-slate-700 hover:bg-slate-50 disabled:opacity-40 transition-colors"
          >
            <ImagePlus size={18} />
          </button>
          <input
            value={draft}
            maxLength={1000}
            onChange={(event) => setDraft(event.target.value)}
            aria-label="Câu hỏi về tour"
            placeholder={selectedImage ? "Hỏi thêm về địa điểm trong ảnh (tùy chọn)..." : "Nhập câu hỏi hoặc tải ảnh địa điểm..."}
            className="min-w-0 flex-1 rounded-xl border border-slate-300 px-3 py-2 text-base focus-visible:outline-2 focus-visible:outline-blue-600 sm:text-sm"
          />
          <button
            type="submit"
            disabled={(!draft.trim() && !selectedImage) || Boolean(pending)}
            aria-label="Gửi câu hỏi"
            className="rounded-xl bg-blue-700 px-3.5 text-white hover:bg-blue-800 shadow-sm disabled:opacity-40 transition-colors"
          ><Send size={17} /></button>
        </form>
      </div>
    </div>
  );
}

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onContactSupport: () => void;
};

export function UserAiChat({ open, onOpenChange, onContactSupport }: Props) {
  return (
    <div className="fixed bottom-4 right-[5.5rem] z-[119] sm:right-[10.75rem]">
      {open && (
        <section
          aria-labelledby="journitrip-ai-title"
          className="fixed bottom-[4.75rem] right-4 flex h-[min(600px,calc(100dvh-120px))] w-[min(420px,calc(100vw-24px))] flex-col overflow-hidden rounded-[28px] border border-blue-100 bg-[#f3faff] shadow-[0_18px_60px_-12px_#5c7da860] sm:right-6"
        >
          <header className="flex shrink-0 items-center gap-3 bg-[#11459c] px-4 py-3 text-white">
            <Bot aria-hidden="true" size={24} />
            <h2 id="journitrip-ai-title" className="flex-1 font-bold">Trợ lý AI JourniTrip</h2>
            <button type="button" aria-label="Đóng trợ lý AI" onClick={() => onOpenChange(false)} className="rounded-lg p-1.5 hover:bg-white/15">
              <X size={19} />
            </button>
          </header>
          <AiChatView onContactSupport={onContactSupport} />
        </section>
      )}
      <button
        type="button"
        aria-expanded={open}
        aria-label={open ? "Đóng trợ lý AI" : "Mở trợ lý AI"}
        onClick={() => onOpenChange(!open)}
        className="flex h-12 items-center gap-2 rounded-full bg-[#11459c] px-4 text-white shadow-lg hover:bg-blue-800"
      >
        <Bot size={21} />
        <span className="hidden text-sm font-semibold sm:inline">Trợ lý AI</span>
      </button>
    </div>
  );
}
