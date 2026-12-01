import { getScheduleBookedCount } from "@/lib/schedules/admin/status";
import type { TourDetailForm, TourPolicyContentMap } from "shared";
import { TOUR_POLICY_DEFINITIONS } from "shared";

export function normalizeTourDetailForm(tourData: TourDetailForm | null | undefined) {
  if(!tourData) return null;

  return {
    ...tourData,
    policy_contents: TOUR_POLICY_DEFINITIONS.reduce<TourPolicyContentMap>((acc, definition) => {
      const matched = tourData.tour_policies?.find(
        (policy) => policy.policy_type === definition.key,
      );
      if(matched?.content) {
        acc[definition.key] = matched.content;
      }
      return acc;
    }, {}),
    destinations:
      tourData.tour_destinations?.map((destination) => destination.location_id) || [],
    images: tourData.tour_images?.map((image) => image.image_url) || [],
    vibes: (tourData as any).ai_metadata?.vibes || tourData.vibes || [],
    has_local_costume: Boolean(tourData.has_local_costume),
    costumes: (tourData.tour_costumes || []).map((c) => ({
      costume_id: c.costume_id,
      name: c.name,
      description: c.description || "",
      image_url: c.image_url,
      rental_price: Number(c.rental_price ?? 0),
      rental_duration: c.rental_duration || "1 ngày",
      cloth_type: (c.cloth_type as "overall" | "upper" | "lower") || "overall",
    })),
  };
}

export function getTotalTourBookings(tourData: TourDetailForm | null | undefined) {
  return (
    tourData?.tour_schedules?.reduce(
      (total, schedule) => total + getScheduleBookedCount(schedule),
      0,
    ) || 0
  );
}
