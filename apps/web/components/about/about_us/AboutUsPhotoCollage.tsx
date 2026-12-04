"use client";

import { BadgeCheck, Plane, Star } from "lucide-react";
import Image from "next/image";

interface AboutUsPhotoCollageProps {
  activeFeature: number | null;
}

/** Keep the photo composition in ordinary 2D layers, without a 3D rendering surface. */
export function AboutUsPhotoCollage({ activeFeature }: AboutUsPhotoCollageProps) {
  return (
    <div className="relative mx-auto w-full max-w-[440px] select-none sm:max-w-[500px] xl:max-w-[580px]">
      <div className="relative aspect-[1.12/1]">
        <svg
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 h-full w-full"
          viewBox="0 0 580 518"
          fill="none"
        >
          <g stroke="#bae6fd" strokeWidth="1.4" strokeDasharray="4 6" opacity=".5">
            <path d="M215 80c45-25 100-64 170-48s27 44 3 34-6-32 34-22 66 24 93 40" />
            <path d="M245 86c-70-41-167-31-209 39-24 40-14 100 6 143" />
            <path d="M52 385c-6 73 50 119 126 101 37-9 67-28 90-44" />
          </g>
          <path d="m35 121 29 8-19 8 2-7-12-9Z" fill="#e0f2fe" />
          <path d="m407 35 25 7-17 7 2-6-10-8Z" fill="#bae6fd" />
          <path d="m116 478 27 7-18 8 2-7-11-8Z" fill="#fff" />
        </svg>

        <div
          className={`absolute left-[11%] top-[13%] z-10 h-[76%] w-[56%] -rotate-[3.5deg] rounded-[28px] border-[3px] bg-[#16366b] p-[2.5px] shadow-xl transition-colors sm:rounded-[30px] ${activeFeature === 0 ? "border-cyan-300" : "border-white/40"}`}
        >
          <div className="relative h-full w-full overflow-hidden rounded-[22px] sm:rounded-[26px]">
            <Image
              src="/images/home/about-introduction-landscape.jpg"
              alt="Vẻ đẹp Vịnh Hạ Long cùng JourniTrip"
              fill
              className="object-cover"
              sizes="(max-width: 640px) 50vw, (max-width: 1280px) 280px, 325px"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#051025]/65 via-transparent to-transparent" />
            <span className="absolute bottom-3.5 left-4 z-10 text-[10px] font-medium tracking-wide text-white sm:text-[11px]">
              Vietnam&apos;s beauties
            </span>
          </div>
        </div>

        <div aria-hidden="true" className="pointer-events-none absolute left-[4.2%] top-[59.5%] z-20 aspect-square w-[13.5%] rounded-full bg-gradient-to-tr from-blue-700 via-sky-400 to-sky-100" />
        <Plane aria-hidden="true" className="pointer-events-none absolute left-[88.5%] top-[22%] z-20 h-6 w-6 -rotate-12 text-cyan-300" />

        <div
          className={`absolute left-[57.5%] top-[20.5%] z-10 h-[36.5%] w-[31%] rotate-[2.5deg] rounded-[23px] border-[2.5px] bg-[#16366b] p-[2px] shadow-lg transition-colors sm:rounded-[25px] ${activeFeature === 1 ? "border-indigo-300" : "border-white/45"}`}
        >
          <div className="relative h-full w-full overflow-hidden rounded-[19px] sm:rounded-[21px]">
            <Image
              src="/images/home/about-introduction-city.jpg"
              alt="Điểm đến thành phố nổi bật"
              fill
              className="object-cover"
              sizes="(max-width: 640px) 28vw, (max-width: 1280px) 155px, 180px"
            />
          </div>
        </div>

        <div
          className={`absolute left-[78.5%] top-[50.5%] z-20 aspect-square w-[15.5%] rotate-[3deg] rounded-[17px] border-2 bg-[#16366b] p-[1.5px] shadow-lg transition-colors sm:rounded-[18px] ${activeFeature === 3 ? "border-amber-300" : "border-white/50"}`}
        >
          <div className="relative h-full w-full overflow-hidden rounded-[13px] sm:rounded-[15px]">
            <Image src="/images/shared/default-tour-beach.jpg" alt="Bãi biển nhiệt đới" fill className="object-cover" sizes="100px" />
          </div>
        </div>

        <div
          className={`absolute left-[41%] top-[49%] z-30 flex w-[41%] items-center gap-2.5 rounded-[18px] border bg-[#edf6fe] px-3 py-2.5 shadow-lg transition-colors sm:gap-3.5 sm:rounded-[20px] sm:px-4 sm:py-3 ${activeFeature === 2 ? "border-emerald-300" : "border-white/70"}`}
        >
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-emerald-500 sm:h-10 sm:w-10">
            <BadgeCheck className="h-4 w-4 text-white sm:h-5 sm:w-5" />
          </div>
          <div className="min-w-0">
            <p className="truncate text-xs font-bold leading-tight text-slate-900 sm:text-[14px]">Đã kiểm chứng</p>
            <p className="mt-0.5 truncate text-[9px] font-medium text-slate-700 sm:text-[11px]">100% tour chất lượng cao</p>
          </div>
        </div>

        <div
          className={`absolute left-[33%] top-[81%] z-30 h-[14.5%] w-[24.5%] overflow-hidden rounded-[14px] border-2 bg-[#16366b] shadow-lg transition-colors sm:rounded-[16px] ${activeFeature === 3 ? "border-amber-300" : "border-white/45"}`}
        >
          <Image src="/images/blog/featured-da-nang.jpg" alt="Khám phá Đà Nẵng" fill className="object-cover" sizes="145px" />
          <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/25 to-transparent" />
          <span className="absolute inset-x-1 bottom-1 truncate text-center text-[9px] font-medium tracking-tight text-white sm:bottom-1.5 sm:text-[10px]">Cầu Vàng, Đà Nẵng</span>
        </div>

        <div className="absolute left-[62.5%] top-[67%] z-30 flex h-[23.5%] w-[27%] flex-col justify-center overflow-hidden rounded-[20px] border border-cyan-300/45 bg-gradient-to-br from-[#2b86ff] via-[#1264f2] to-[#0846c4] p-3 text-white shadow-lg sm:rounded-[22px] sm:p-4">
          <div className="mb-1 flex items-center gap-0.5 sm:gap-1" aria-label="5 sao">
            {Array.from({ length: 5 }, (_, index) => <Star key={index} aria-hidden="true" className="h-2.5 w-2.5 fill-[#facc15] text-[#facc15] sm:h-3.5 sm:w-3.5" />)}
          </div>
          <p className="text-xl font-extrabold leading-none tracking-tight sm:text-[28px]">10k+</p>
          <p className="mt-1 text-[8px] font-bold uppercase leading-tight tracking-wider text-blue-50 sm:text-[10px]">Khách hàng tin tưởng</p>
        </div>

        <div aria-hidden="true" className="pointer-events-none absolute left-[80%] top-[90.5%] z-20 text-xs font-semibold italic leading-tight tracking-tight text-sky-200/75 sm:text-sm">
          <div>Go</div>
          <div>Further ↗</div>
        </div>
      </div>
    </div>
  );
}

export default AboutUsPhotoCollage;
