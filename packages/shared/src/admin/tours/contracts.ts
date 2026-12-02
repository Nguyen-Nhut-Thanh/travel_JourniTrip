export type TourListParams = {
    search?: string;
    status?: string;
};
export type PolicyContentsPayload = Record<string, string | null | undefined>;
export type TourCostumePayload = {
    costume_id?: number;
    name: string;
    description?: string | null;
    image_url: string;
    rental_price: number | string;
    rental_duration?: string;
    cloth_type?: "overall" | "upper" | "lower";
};
export type TourAdminPayload = {
    code?: string;
    name?: string;
    summary?: string | null;
    description?: string;
    duration_days?: number | string;
    duration_nights?: number | string;
    base_price?: number | string;
    single_room_surcharge?: number | string;
    cut_off_hours?: number | string;
    tour_type?: string;
    departure_location?: number | string;
    transport_id?: number | string;
    status?: number | string | null;
    has_local_costume?: boolean;
    costumes?: TourCostumePayload[];
    tour_amenities?: import('../../tours/amenities').TourAmenity[];
    policy_contents?: PolicyContentsPayload;
    cancellation_tiers?: import('../../booking/cancellation').TourCancellationTiersConfig | null;
    destinations?: Array<number | string>;
    images?: string[];
    vibes?: string[];
};
