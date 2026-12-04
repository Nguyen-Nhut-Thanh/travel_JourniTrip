"use client";

import { useEffect, useState } from "react";

export type CompareTourItem = {
  tour_id: number;
  name: string;
  code?: string;
  image_url?: string;
  price?: number;
  duration?: string;
  departure?: string;
};

const COMPARE_STORAGE_KEY = "journitrip_compare_tours_v1";
const COMPARE_EVENT = "journitrip_compare_updated";
export const MAX_COMPARE_TOURS = 3;

export function parseStoredCompareTours(raw: string | null): CompareTourItem[] {
  try {
    const parsed: unknown = JSON.parse(raw || "[]");
    if (!Array.isArray(parsed)) return [];
    const seen = new Set<number>();
    return parsed.filter((entry): entry is CompareTourItem => {
      if (!entry || !Number.isInteger(entry.tour_id) || entry.tour_id < 1 || entry.tour_id > 2_147_483_647
        || typeof entry.name !== "string" || !entry.name.trim() || seen.has(entry.tour_id)) return false;
      seen.add(entry.tour_id);
      return true;
    }).slice(0, MAX_COMPARE_TOURS).map(entry => ({
      tour_id: entry.tour_id, name: entry.name.trim().slice(0, 255),
      code: typeof entry.code === "string" ? entry.code : undefined,
      image_url: typeof entry.image_url === "string" ? entry.image_url : undefined,
      price: typeof entry.price === "number" && Number.isFinite(entry.price) && entry.price >= 0 ? entry.price : undefined,
      duration: typeof entry.duration === "string" ? entry.duration : undefined,
      departure: typeof entry.departure === "string" ? entry.departure : undefined,
    }));
  } catch { return []; }
}

function getStoredCompareTours(): CompareTourItem[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = sessionStorage.getItem(COMPARE_STORAGE_KEY);
    if (!raw) return [];
    return parseStoredCompareTours(raw);
  } catch {
    return [];
  }
}

function setStoredCompareTours(tours: CompareTourItem[]) {
  try {
    sessionStorage.setItem(COMPARE_STORAGE_KEY, JSON.stringify(tours.slice(0, MAX_COMPARE_TOURS)));
    window.dispatchEvent(new Event(COMPARE_EVENT));
  } catch {}
}

export function useTourCompare() {
  const [tours, setTours] = useState<CompareTourItem[]>([]);
  const [isCompareModalOpen, setIsCompareModalOpen] = useState(false);

  useEffect(() => {
    setTours(getStoredCompareTours());

    const handleUpdate = () => {
      setTours(getStoredCompareTours());
    };

    window.addEventListener(COMPARE_EVENT, handleUpdate);
    window.addEventListener("storage", handleUpdate);
    return () => {
      window.removeEventListener(COMPARE_EVENT, handleUpdate);
      window.removeEventListener("storage", handleUpdate);
    };
  }, []);

  function toggleTour(tour: CompareTourItem) {
    const current = getStoredCompareTours();
    const exists = current.some((t) => t.tour_id === tour.tour_id);

    if (exists) {
      const next = current.filter((t) => t.tour_id !== tour.tour_id);
      setStoredCompareTours(next);
      return false;
    }

    if (current.length >= MAX_COMPARE_TOURS) {
      alert("Bạn chỉ có thể so sánh tối đa 3 tour cùng lúc. Hãy gỡ bớt 1 tour để thêm tour mới.");
      return false;
    }

    const next = [...current, tour];
    setStoredCompareTours(next);
    return true;
  }

  function removeTour(tourId: number) {
    const current = getStoredCompareTours();
    const next = current.filter((t) => t.tour_id !== tourId);
    setStoredCompareTours(next);
  }

  function clearTours() {
    setStoredCompareTours([]);
  }

  function isComparing(tourId: number): boolean {
    return tours.some((t) => t.tour_id === tourId);
  }

  return {
    tours,
    count: tours.length,
    isComparing,
    toggleTour,
    removeTour,
    clearTours,
    isCompareModalOpen,
    setIsCompareModalOpen,
  };
}

