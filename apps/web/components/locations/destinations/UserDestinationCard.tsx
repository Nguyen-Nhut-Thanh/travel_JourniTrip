import Link from "next/link";
import type { DestinationCardProps } from 'shared';

const FALLBACK_IMAGE =
  "/images/shared/default-tour-beach.jpg";

export function getDestinationCardClassName(index: number): string {
  const layouts = [
    "relative group overflow-hidden rounded-2xl cursor-pointer xl:col-start-1 xl:col-end-4 xl:row-start-1 xl:row-end-7 h-full", // Ô 1: Cột 1-3, Hàng 1-6
    "relative group overflow-hidden rounded-2xl cursor-pointer xl:col-start-4 xl:col-end-6 xl:row-start-1 xl:row-end-4 h-full", // Ô 2: Cột 4-5, Hàng 1-3
    "relative group overflow-hidden rounded-2xl cursor-pointer xl:col-start-6 xl:col-end-10 xl:row-start-1 xl:row-end-4 h-full", // Ô 3: Cột 6-9, Hàng 1-3
    "relative group overflow-hidden rounded-2xl cursor-pointer xl:col-start-4 xl:col-end-6 xl:row-start-4 xl:row-end-7 h-full", // Ô 4: Cột 4-5, Hàng 4-6
    "relative group overflow-hidden rounded-2xl cursor-pointer xl:col-start-6 xl:col-end-8 xl:row-start-4 xl:row-end-7 h-full", // Ô 5: Cột 6-7, Hàng 4-6
    "relative group overflow-hidden rounded-2xl cursor-pointer xl:col-start-8 xl:col-end-10 xl:row-start-4 xl:row-end-10 h-full", // Ô 6: Cột 8-9, Hàng 4-9
    "relative group overflow-hidden rounded-2xl cursor-pointer xl:col-start-1 xl:col-end-3 xl:row-start-7 xl:row-end-10 h-full", // Ô 7: Cột 1-2, Hàng 7-9
    "relative group overflow-hidden rounded-2xl cursor-pointer xl:col-start-3 xl:col-end-6 xl:row-start-7 xl:row-end-10 h-full", // Ô 8: Cột 3-5, Hàng 7-9
    "relative group overflow-hidden rounded-2xl cursor-pointer xl:col-start-6 xl:col-end-8 xl:row-start-7 xl:row-end-10 h-full", // Ô 9: Cột 6-7, Hàng 7-9
  ];

  return (
    layouts[index] || "relative group overflow-hidden rounded-2xl cursor-pointer"
  );
}

export default function DestinationCard({ item, index }: DestinationCardProps) {
  // Làm sạch tên: xóa "Tỉnh", "Thành phố", "TP.", "TP", "Thủ đô"
  const displayName = item.name
    .replace(/^(Tỉnh|Thành phố|TP\.|TP|Thủ đô)\s+/i, "")
    .trim();

  return (
    <Link
      href={`/tours?destination=${encodeURIComponent(item.name)}`}
      className={getDestinationCardClassName(index)}
      aria-label={`Khám phá tour ${item.name}`}
    >
      <img
        src={item.image_url || FALLBACK_IMAGE}
        alt={item.alt_text || item.name}
        loading="lazy"
        decoding="async"
        className="h-full w-full object-cover transition-transform duration-700 group-hover:scale-110"
      />

      <div className="absolute inset-0 bg-black/20 transition-all duration-500 group-hover:bg-black/40">
        <div className="flex h-full flex-col items-center justify-center px-4 text-center">
          <h3 className="text-sm font-black uppercase tracking-wide text-white transition-all duration-300 group-hover:text-white group-hover:scale-110 xl:text-lg drop-shadow-lg">
            {displayName}
          </h3>
        </div>
      </div>
    </Link>
  );
}
