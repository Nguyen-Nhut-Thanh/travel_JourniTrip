"use client";

import { submitVirtualTryOn } from "@/lib/tours/client/api";
import { Check, Download, Loader2, Shirt, Sparkles, Upload } from "lucide-react";
import { useState, type ChangeEvent } from "react";
import type { PublicTourDetail } from "shared";

export function UserTourCostumeTryOnSection({ tour }: { tour: PublicTourDetail }) {
  const costumes = tour.tour_costumes || [];
  const [selectedCostumeId, setSelectedCostumeId] = useState<number>(
    costumes[0]?.costume_id ?? 0,
  );
  const [userPhoto, setUserPhoto] = useState<string>("");
  const [resultImage, setResultImage] = useState<string>("");
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string>("");

  if (!tour.has_local_costume || costumes.length === 0) {
    return null;
  }

  const activeCostume =
    costumes.find((c) => c.costume_id === selectedCostumeId) || costumes[0];

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 8 * 1024 * 1024) {
      setErrorMsg("Ảnh tải lên tối đa 8MB.");
      return;
    }
    setErrorMsg("");
    setResultImage("");
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setUserPhoto(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleGenerate = async () => {
    if (!activeCostume) return;
    if (!userPhoto) {
      setErrorMsg("Vui lòng tải lên 1 ảnh cá nhân trước khi tạo ảnh.");
      return;
    }
    setLoading(true);
    setErrorMsg("");
    try {
      const res = await submitVirtualTryOn({
        userImage: userPhoto,
        costumeId: activeCostume.costume_id,
      });
      setResultImage(res.resultImageUrl);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : "Không thể tạo ảnh thử đồ lúc này, vui lòng thử lại sau.",
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <section
      id="tour-virtual-tryon"
      className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs sm:p-6"
    >
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900 sm:text-xl">
            <Shirt className="h-5 w-5 text-sky-600" />
            Thử trang phục địa phương (AI Virtual Try-On)
          </h2>
          <p className="mt-1 text-sm text-slate-500">
            Chọn một bộ trang phục bên dưới, tải ảnh cá nhân để xem trước khi đặt thuê cùng tour.
          </p>
        </div>
        <span className="inline-flex items-center gap-1 rounded-full bg-sky-50 px-3 py-1 text-xs font-semibold text-sky-700">
          <Sparkles className="h-3.5 w-3.5" />
          CatVTON + GPT-4K
        </span>
      </div>

      {/* Costume picker */}
      <div className="mb-5 grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
        {costumes.map((costume) => {
          const isSelected = costume.costume_id === activeCostume?.costume_id;
          return (
            <button
              key={costume.costume_id}
              type="button"
              onClick={() => {
                setSelectedCostumeId(costume.costume_id);
                setResultImage("");
              }}
              className={`group relative flex flex-col overflow-hidden rounded-xl border text-left transition ${
                isSelected
                  ? "border-sky-600 bg-sky-50/50 ring-2 ring-sky-500/20"
                  : "border-slate-200 bg-white hover:border-sky-300"
              }`}
            >
              <div className="relative aspect-[3/4] w-full bg-slate-50">
                <img
                  src={costume.image_url}
                  alt={costume.name}
                  className="h-full w-full object-contain p-2"
                />
                {isSelected && (
                  <span className="absolute top-2 right-2 grid h-6 w-6 place-items-center rounded-full bg-sky-600 text-white shadow">
                    <Check className="h-3.5 w-3.5" />
                  </span>
                )}
              </div>
              <div className="flex flex-1 flex-col justify-between p-2.5">
                <div>
                  <p className="line-clamp-1 text-xs font-bold text-slate-800 sm:text-sm">
                    {costume.name}
                  </p>
                  {costume.description && (
                    <p className="mt-0.5 line-clamp-2 text-[11px] text-slate-500">
                      {costume.description}
                    </p>
                  )}
                </div>
                <p className="mt-2 text-xs font-bold text-sky-700">
                  {Number(costume.rental_price || 0).toLocaleString("vi-VN")}đ
                  <span className="font-normal text-slate-500">
                    {" "}/ {costume.rental_duration || "1 ngày"}
                  </span>
                </p>
              </div>
            </button>
          );
        })}
      </div>

      {/* Upload & Result */}
      <div className="grid gap-4 rounded-xl border border-slate-100 bg-slate-50/70 p-4 md:grid-cols-2">
        <div className="flex flex-col justify-between gap-3">
          <div>
            <p className="text-sm font-semibold text-slate-800">
              1. Tải ảnh cá nhân của bạn
            </p>
            <p className="mt-0.5 text-xs text-slate-500">
              Nên chọn ảnh đứng thẳng, hai tay buông tự nhiên, rõ người (từ đầu gối trở lên) để AI ghép đẹp nhất.
            </p>

            <label className="mt-3 flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-300 bg-white p-4 text-center transition hover:border-sky-400 hover:bg-sky-50/30">
              {userPhoto ? (
                <img
                  src={userPhoto}
                  alt="Ảnh cá nhân"
                  className="max-h-64 rounded-lg object-contain"
                />
              ) : (
                <div className="py-8">
                  <Upload className="mx-auto h-8 w-8 text-slate-400" />
                  <p className="mt-2 text-xs font-semibold text-slate-700">
                    Nhấn để chọn ảnh từ thiết bị
                  </p>
                  <p className="mt-1 text-[11px] text-slate-400">
                    PNG, JPG, WEBP (tối đa 8MB)
                  </p>
                </div>
              )}
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={handleFileChange}
                className="hidden"
              />
            </label>
          </div>

          {errorMsg && (
            <p className="rounded-lg bg-rose-50 px-3 py-2 text-xs font-medium text-rose-600">
              {errorMsg}
            </p>
          )}

          <button
            type="button"
            disabled={loading || !userPhoto || !activeCostume}
            onClick={handleGenerate}
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-sky-600 px-4 py-3 text-sm font-bold text-white shadow-sm transition hover:bg-sky-700 disabled:cursor-not-allowed disabled:bg-slate-300"
          >
            {loading ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Đang ghép trang phục & tinh chỉnh ảnh...
              </>
            ) : (
              <>
                <Sparkles className="h-4 w-4" />
                Tạo ảnh thử đồ ({activeCostume?.name})
              </>
            )}
          </button>
        </div>

        <div className="flex flex-col">
          <div className="flex items-center justify-between">
            <p className="text-sm font-semibold text-slate-800">
              2. Kết quả thử đồ
            </p>
            {resultImage && (
              <a
                href={resultImage}
                download={`tryon-${activeCostume?.costume_id || "result"}.png`}
                className="inline-flex items-center gap-1 text-xs font-semibold text-sky-600 hover:underline"
              >
                <Download className="h-3.5 w-3.5" />
                Tải ảnh
              </a>
            )}
          </div>
          <div className="mt-2 flex min-h-[280px] flex-1 items-center justify-center rounded-xl border border-slate-200 bg-white p-3">
            {loading ? (
              <div className="text-center">
                <Loader2 className="mx-auto h-8 w-8 animate-spin text-sky-600" />
                <p className="mt-2 text-xs font-medium text-slate-600">
                  Quá trình tạo ảnh có thể mất 30–60 giây...
                </p>
              </div>
            ) : resultImage ? (
              <img
                src={resultImage}
                alt="Kết quả thử đồ ảo"
                className="max-h-80 rounded-lg object-contain"
              />
            ) : (
              <p className="text-center text-xs text-slate-400">
                Ảnh thử trang phục sẽ hiển thị tại đây sau khi bạn bấm Tạo ảnh.
              </p>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
