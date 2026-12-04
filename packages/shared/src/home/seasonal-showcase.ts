import { z } from "zod";

export const SEASONAL_SHOWCASE_MAX_IMAGES = 11;

function isImageUrl(value: string) {
  if (/[\\\u0000-\u0020\u007f]/.test(value)) return false;
  if (value.startsWith("/") && !value.startsWith("//")) return true;
  try {
    const url = new URL(value);
    return (url.protocol === "https:" || url.protocol === "http:") && !url.username && !url.password;
  } catch {
    return false;
  }
}

export const seasonalShowcasePayloadSchema = z.strictObject({
  title: z.string().trim().min(1, "Vui lòng nhập tiêu đề.").max(255, "Tiêu đề tối đa 255 ký tự."),
  caption: z.string().trim().min(1, "Vui lòng nhập caption.").max(3000, "Caption tối đa 3.000 ký tự."),
  image_urls: z.array(z.string().trim().max(2048).refine(isImageUrl, "Đường dẫn ảnh không hợp lệ."))
    .min(1, "Vui lòng thêm ít nhất một ảnh.")
    .max(SEASONAL_SHOWCASE_MAX_IMAGES, "Bộ ảnh tối đa 11 ảnh."),
});
