import { z } from "zod";
import type { ChatContextCard } from "./models";

export type AiChatTour = Pick<ChatContextCard,
  "id" | "title" | "url" | "image_url" | "price" | "duration" |
  "schedule_id" | "departure_date" | "original_price" | "summary" | "destination" | "transport" |
  "remaining_seats" | "rating" | "rating_count"
>;

export type AiChatTourReference = { tourId: number; scheduleId?: number };

export type AiChatRequest = {
  message: string;
  previousQuestions?: string[];
  tourReference?: AiChatTourReference;
  recentTours?: AiChatTourReference[];
  action?: "quote" | "advice" | "offers";
  context?: TourIntent;
};

export type AiChatResponse = {
  reply: string;
  tours: AiChatTour[];
  tourReference?: AiChatTourReference;
  recentTours?: AiChatTourReference[];
  context?: TourIntent;
  nextAction?: "party" | "tour" | "support";
};

const brief = z.string().trim().max(120);
const count = z.number().int().min(0).max(100).nullable();
const money = z.number().int().positive().max(1_000_000_000_000).nullable();

export const tourIntentSchema = z.object({
  intent: z.enum(["search", "advice", "quote", "offers", "greeting", "other"]),
  topic: z.enum(["overview", "itinerary", "policies", "pickup"]),
  context_mode: z.enum(["new", "refine", "followup"]).default("new"),
  policy_key: z.enum(["included", "excluded", "children", "payment", "register", "cancel", "weekday", "holiday", "force", "contact"]).nullable(),
  destination: brief.nullable(),
  departure: brief.nullable(),
  destination_region: z.enum(["north", "central", "south"]).nullable().default(null),
  departure_region: z.enum(["north", "central", "south"]).nullable().default(null),
  tour_name: brief.nullable(),
  tour_type: z.enum(["domestic", "outbound", "international"]).optional().nullable().default(null),
  themes: z.array(brief).max(5),
  departure_from: z.iso.date().nullable(),
  departure_until: z.iso.date().nullable(),
  duration_days: z.number().int().positive().max(180).nullable(),
  duration_days_until: z.number().int().positive().max(180).nullable().default(null),
  duration_nights: z.number().int().min(0).max(180).nullable().default(null),
  duration_mode: z.enum(["around", "exact", "under"]).nullable().default(null),
  max_per_person: money,
  max_total: money,
  target_budget: money.optional().nullable().default(null),
  budget_type: z.enum(["around", "under", "exact"]).optional().nullable().default(null),
  off_topic_subject: brief.optional().nullable().default(null),
  adults: count,
  children: count,
  infants: count,
  voucher_code: z.string().trim().max(50).nullable(),
  tour_position: z.number().int().min(1).max(5).nullable(),
  use_selected_tour: z.boolean(),
  change_departure: z.boolean(),
});

export type TourIntent = z.infer<typeof tourIntentSchema>;

