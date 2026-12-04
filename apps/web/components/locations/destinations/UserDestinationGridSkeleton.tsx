import { getDestinationCardClassName } from "@/components/locations/destinations/UserDestinationCard";

export default function DestinationGridSkeleton() {
  return (
    <div className="max-w-6xl mx-auto grid grid-cols-2 auto-rows-[160px] gap-3 sm:grid-cols-3 sm:auto-rows-[190px] xl:grid-cols-9 xl:auto-rows-[85px] xl:gap-2">
      {Array.from({ length: 9 }).map((_, index) => (
        <div
          key={index}
          className={`${getDestinationCardClassName(index)} animate-pulse bg-gray-100`}
        />
      ))}
    </div>
  );
}

