import { z } from "zod";

export const tourCompareAnalysisSchema = z.object({
  verdict: z.object({
    summary: z.string().trim().min(1).max(1000),
    best_for: z.array(z.object({
      tour_id: z.number().int().positive(),
      tour_name: z.string().trim().max(255),
      recommendation: z.string().trim().min(1).max(500),
      strengths: z.array(z.string().trim().min(1).max(240)).max(3).default([]),
      considerations: z.array(z.string().trim().min(1).max(240)).max(3).default([]),
    })).min(2).max(4),
  }),
  key_tradeoff: z.string().trim().min(1).max(800),
});
export type TourCompareAnalysis = z.infer<typeof tourCompareAnalysisSchema>;
export type TourCompareVerdict = TourCompareAnalysis["verdict"];

export type TourCompareMatrixRow = {
  key: string;
  criterion: string;
  values: Record<number, string>;
  is_different: boolean;
  missing_tour_ids: number[];
  best_tour_ids?: number[];
};

export type TourCompareItemSummary = {
  tour_id: number;
  code: string;
  name: string;
  image_url: string;
  price: number | null;
  price_basis: "schedule" | "reference" | "unpublished";
  original_price?: number;
  duration: string;
  duration_days: number;
  duration_nights: number;
  departure_date: string | null;
  schedule_id: number | null;
  remaining_seats: number | null;
  bookable: boolean;
  booking_link: string | null;
  departure_name: string;
  link: string;
};

export type TourCompareResult = {
  verdict: TourCompareVerdict;
  criteria_matrix: TourCompareMatrixRow[];
  key_tradeoff: string;
  tours: TourCompareItemSummary[];
  analysis_source: "ai" | "catalog";
  compared_at: string;
};

export type TourCompareRequest = {
  tourIds: number[];
  includeAnalysis?: boolean;
};

export type UserBehaviorSignals = {
  viewed_tours: { tourId: number; viewedAt: string; duration?: number }[];
  searched_keywords: string[];
  applied_filters?: {
    price_range?: { min?: number; max?: number };
    departure_location_id?: number;
    destination?: string;
    tour_type?: string;
  };
  wishlist_tour_ids?: number[];
};

export type TourRecommendationItem = {
  tour_id: number;
  name: string;
  code: string;
  image_url: string;
  price: number;
  original_price?: number;
  duration_text: string;
  departure_name: string;
  rating_avg: number;
  rating_count: number;
  ai_reason: string;
  is_personalized?: boolean;
  match_score?: number;
  vibes?: string[];
  link: string;
  summary?: string | null;
  destination?: string | null;
  start_date?: string | null;
  transport_name?: string | null;
  transport_type?: string | null;
  tour_type?: string | null;
  seats_left?: number;
  booking_link?: string | null;
};

export type TourRecommendationsResponse = {
  recommendations: TourRecommendationItem[];
  basis?: string;
};
