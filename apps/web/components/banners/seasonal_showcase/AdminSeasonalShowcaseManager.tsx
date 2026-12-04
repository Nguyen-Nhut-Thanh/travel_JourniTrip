"use client";

import { useEffect, useId, useState, type ChangeEvent, type FormEvent } from "react";
import { ArrowLeft, ArrowRight, Eye, ImagePlus, Loader2, RefreshCw, Save, X } from "lucide-react";
import { SEASONAL_SHOWCASE_MAX_IMAGES, seasonalShowcasePayloadSchema, type SeasonalShowcasePayload } from "shared";
import { fetchAdminSeasonalShowcase, saveAdminSeasonalShowcase, uploadAdminSeasonalShowcaseImage } from "@/lib/banners/admin/api";
import { validateImageFile } from "@/lib/http/uploadApi";
import { useToast } from "@/lib/notifications/useToast";
import { Dialog } from "@/components/common/dialogs_and_feedback/dialogs/Dialog";
import { ImageWithFallback } from "@/components/common/dialogs_and_feedback/media/ImageWithFallback";
import { SeasonalShowcaseContent } from "./UserSeasonalShowcase";

const EMPTY: SeasonalShowcasePayload = { title: "", caption: "", image_urls: [] };
const BUTTON = "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50";
const INPUT = "mt-2 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-900 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100";

export function AdminSeasonalShowcaseManager() {
  const toast = useToast();
  const id = useId();
  const [draft, setDraft] = useState<SeasonalShowcasePayload>(EMPTY);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [reload, setReload] = useState(0);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [preview, setPreview] = useState(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setLoadError("");
    fetchAdminSeasonalShowcase().then(record => {
      if (active) setDraft(record ? { title: record.title, caption: record.caption, image_urls: record.image_urls } : EMPTY);
    }).catch(error => {
      if (active) setLoadError(error instanceof Error ? error.message : "Không thể tải chủ đề mùa.");
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [reload]);

  async function save(event: FormEvent) {
    event.preventDefault();
    if (saving || uploading || loading || loadError) return;
    const parsed = seasonalShowcasePayloadSchema.safeParse(draft);
    if (!parsed.success) { toast.error(parsed.error.issues[0].message); return; }
    setSaving(true);
    try {
      const record = await saveAdminSeasonalShowcase(parsed.data);
      setDraft({ title: record.title, caption: record.caption, image_urls: record.image_urls });
      toast.success("Đã cập nhật chủ đề mùa trên trang chủ.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Không thể lưu chủ đề mùa.");
    } finally { setSaving(false); }
  }

  async function upload(event: ChangeEvent<HTMLInputElement>, replace?: number) {
    const files = Array.from(event.target.files || []);
    event.target.value = "";
    if (!files.length || uploading || saving) return;
    try {
      if (replace === undefined && draft.image_urls.length + files.length > SEASONAL_SHOWCASE_MAX_IMAGES)
        throw new Error("Bộ ảnh tối đa 11 ảnh. Hãy bớt ảnh hoặc thay ảnh đang có.");
      files.forEach(file => validateImageFile(file));
    } catch (error) { toast.error((error as Error).message); return; }

    setUploading(true);
    const uploaded: string[] = [];
    const errors: string[] = [];
    for (const file of files) {
      try { uploaded.push((await uploadAdminSeasonalShowcaseImage(file)).url); }
      catch (error) { errors.push(`${file.name}: ${error instanceof Error ? error.message : "Tải ảnh thất bại"}`); }
    }
    if (uploaded.length) setDraft(current => {
      const image_urls = [...current.image_urls];
      if (replace !== undefined) image_urls[replace] = uploaded[0];
      else image_urls.push(...uploaded);
      return { ...current, image_urls };
    });
    if (errors.length) toast.error(errors.join("\n"));
    setUploading(false);
  }

  function reorder(index: number, direction: number) {
    setDraft(current => {
      const image_urls = [...current.image_urls];
      [image_urls[index], image_urls[index + direction]] = [image_urls[index + direction], image_urls[index]];
      return { ...current, image_urls };
    });
  }

  return (
    <section aria-labelledby={`${id}-heading`} className="rounded-2xl border border-sky-100 bg-white p-4 shadow-xs sm:p-6">
      <div className="mb-5 flex items-start gap-3">
        <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-sky-50 text-blue-600"><ImagePlus size={23} /></span>
        <div><h2 id={`${id}-heading`} className="text-lg font-bold text-slate-900">Chủ đề mùa nổi bật</h2>
          <p className="mt-1 text-sm leading-relaxed text-slate-500">Một tiêu đề, caption chung và bộ ảnh cho trang chủ. Đổi nội dung ở đây khi chuyển chủ đề mới.</p></div>
      </div>

      {loading ? <p role="status" className="flex items-center gap-2 py-8 text-sm text-slate-500"><Loader2 className="animate-spin" size={18} /> Đang tải chủ đề mùa...</p>
        : loadError ? <div role="alert" className="rounded-xl bg-red-50 p-4 text-sm text-red-700"><p>{loadError}</p><button type="button" className={`${BUTTON} mt-3`} onClick={() => setReload(value => value + 1)}>Thử tải lại</button></div>
        : <form onSubmit={save}>
          <fieldset disabled={saving || uploading} className="min-w-0 space-y-5 disabled:opacity-70">
            <div><label htmlFor={`${id}-title`} className="text-sm font-semibold text-slate-700">Tiêu đề</label>
              <input id={`${id}-title`} required maxLength={255} value={draft.title} onChange={event => setDraft(current => ({ ...current, title: event.target.value }))} className={INPUT} placeholder="Tân Cương · Kỳ cảnh mùa đông" /></div>
            <div><label htmlFor={`${id}-caption`} className="text-sm font-semibold text-slate-700">Caption chung</label>
              <textarea id={`${id}-caption`} required maxLength={3000} rows={4} value={draft.caption} onChange={event => setDraft(current => ({ ...current, caption: event.target.value }))} className={`${INPUT} resize-y`} placeholder="Giới thiệu cảm hứng và vẻ đẹp của chủ đề mùa này..." />
              <p className="mt-1 text-right text-xs text-slate-400">{draft.caption.length.toLocaleString("vi-VN")} / 3.000</p></div>
            <div>
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2"><h3 className="text-sm font-semibold text-slate-700">Bộ ảnh ({draft.image_urls.length} / 11)</h3><span className="text-xs text-slate-500">JPG, PNG, WebP · tối đa 5 MB/ảnh</span></div>
              {draft.image_urls.length > 0 && <ol className="grid grid-cols-1 gap-3 min-[380px]:grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
                {draft.image_urls.map((url, index) => <li key={`${index}:${url}`} className="min-w-0 overflow-hidden rounded-xl border border-slate-200 bg-slate-50">
                  <div className="relative aspect-3/2">
                    <ImageWithFallback src={url} alt={`Ảnh chủ đề ${index + 1}`} loading="lazy" className="size-full object-cover" />
                    <span className="absolute top-2 left-2 rounded-md bg-slate-900/70 px-2 py-1 text-xs font-semibold text-white">{index + 1}</span>
                    <button type="button" aria-label={`Bỏ ảnh ${index + 1}`} onClick={() => setDraft(current => ({ ...current, image_urls: current.image_urls.filter((_, i) => i !== index) }))} className="absolute top-1 right-1 grid size-10 place-items-center rounded-full bg-white/95 text-red-600 hover:bg-red-50"><X size={18} /></button>
                  </div>
                  <div className="flex items-center justify-between gap-1 p-1">
                    <button type="button" aria-label={`Đưa ảnh ${index + 1} lên trước`} disabled={index === 0} onClick={() => reorder(index, -1)} className="grid size-10 shrink-0 place-items-center rounded-lg text-slate-600 hover:bg-white disabled:opacity-25"><ArrowLeft size={16} /></button>
                    <label className="relative flex min-h-10 min-w-0 cursor-pointer items-center justify-center gap-1 rounded-lg px-1 text-xs font-semibold text-blue-700 hover:bg-white">
                      <RefreshCw size={13} className="shrink-0" /><span>Thay ảnh</span>
                      <input type="file" accept="image/jpeg,image/png,image/webp" aria-label={`Thay ảnh ${index + 1}`} onChange={event => void upload(event, index)} className="absolute inset-0 size-full cursor-pointer opacity-0 focus-visible:opacity-100" />
                    </label>
                    <button type="button" aria-label={`Đưa ảnh ${index + 1} ra sau`} disabled={index === draft.image_urls.length - 1} onClick={() => reorder(index, 1)} className="grid size-10 shrink-0 place-items-center rounded-lg text-slate-600 hover:bg-white disabled:opacity-25"><ArrowRight size={16} /></button>
                  </div>
                </li>)}
              </ol>}
              <label className={`relative mt-3 flex min-h-24 items-center justify-center gap-3 rounded-xl border-2 border-dashed border-sky-200 bg-sky-50/50 p-4 text-sm font-medium text-blue-700 ${draft.image_urls.length >= 11 ? "opacity-40" : "cursor-pointer hover:bg-sky-50"}`}>
                <ImagePlus size={23} /> {draft.image_urls.length ? "Thêm ảnh chủ đề" : "Chọn bộ ảnh cho chủ đề"}
                <input type="file" multiple disabled={draft.image_urls.length >= 11} accept="image/jpeg,image/png,image/webp" aria-label="Thêm ảnh chủ đề" onChange={event => void upload(event)} className="absolute inset-0 size-full cursor-pointer opacity-0 focus-visible:opacity-100" />
              </label>
              <p className="mt-2 text-xs leading-relaxed text-slate-500">Dùng mũi tên để sắp xếp. Bố cục ảnh được tạo tự động; không cần nhập nội dung riêng cho từng ảnh.</p>
            </div>
            <div className="flex flex-wrap justify-end gap-3 border-t border-slate-100 pt-4">
              <button type="button" disabled={!draft.image_urls.length} onClick={() => setPreview(true)} className={BUTTON}><Eye size={17} /> Xem trước</button>
              <button type="submit" className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-blue-600 px-5 text-sm font-semibold text-white hover:bg-blue-700 disabled:cursor-wait"><Save size={17} />{saving ? "Đang lưu..." : "Lưu chủ đề"}</button>
            </div>
          </fieldset>
          {uploading && <p role="status" className="mt-3 flex items-center gap-2 text-sm text-blue-600"><Loader2 size={17} className="animate-spin" /> Đang tải ảnh lên...</p>}
        </form>}

      {preview && <Dialog onClose={() => setPreview(false)} labelledBy={`${id}-preview`} blurBackdrop={false}>
        <div className="w-full max-w-7xl rounded-2xl bg-white p-3 shadow-xl sm:p-5">
          <div className="mb-4 flex items-center justify-between gap-3"><h3 id={`${id}-preview`} className="text-base font-semibold text-slate-900">Xem trước chủ đề</h3><button type="button" aria-label="Đóng xem trước" onClick={() => setPreview(false)} className="grid size-11 place-items-center rounded-full bg-slate-100 text-slate-600"><X size={21} /></button></div>
          <SeasonalShowcaseContent showcase={{ ...draft, title: draft.title || "Chủ đề mùa", caption: draft.caption || "Caption giới thiệu chủ đề" }} />
        </div>
      </Dialog>}
    </section>
  );
}
