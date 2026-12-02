export type TourDestinationItem = {
    visit_order: number;
    location_id: number | null;
    name: string | null;
    note?: string | null;
    locations?: TourLocation | null;
};
export type TourLocation = {
    location_id: number;
    name: string;
    slug?: string | null;
};
export type ItineraryActivity = {
    time: string;
    title: string;
    description: string;
    location_id?: number | null;
    location?: {
        location_id: number;
        parent_id: number | null;
        name: string;
        note: string | null;
        location_images?: { image_url: string }[];
    } | null;
};
export type TourItinerary = {
    day_number: number;
    title: string;
    content: string;
    image_url?: string | null;
    meals?: string | null;
    activities?: ItineraryActivity[];
};
export type TourScheduleHotel = {
    schedule_hotel_id: number;
    hotel_id: number;
    room_type_id: number;
    nights: number;
    day_from?: number | null;
    day_to?: number | null;
    note?: string | null;
    hotels?: {
        hotel_id: number;
        name: string;
        star_rating?: number | null;
        address?: string;
        description?: string | null;
    } | null;
    hotel_room_types?: {
        room_type_id: number;
        name: string;
        base_price: number | string;
        extra_price?: number | string;
    } | null;
};
export type TourSchedulePrice = {
    passenger_type: string;
    price: number;
    original_price?: number;
    currency: string;
    note?: string | null;
};
export type TourScheduleTransport = {
    schedule_transport_id: number;
    transport_role: string;
    day_from: number | null;
    day_to: number | null;
    note: string | null;
    transports: { name: string; transport_type: string; description: string | null };
};
export type ScheduleFlashDealSummary = {
    deal_id: number;
    discount_type: "percentage" | "fixed" | string;
    discount_value: number;
};

export type TourSchedule = {
    tour_schedule_attractions?: Array<{ location_id: number; sort_order: number; location?: ItineraryActivity['location'] }>;
    tour_schedule_amenities?: import('./amenities').ScheduleAmenity[];
    departure_location_id?: number;
    departure_location?: TourLocation | null;
    pickup_points?: SchedulePickupPoint[];
    tour_schedule_id: number;
    start_date: string;
    end_date: string;
    price: number;
    original_price?: number;
    single_room_surcharge?: number;
    quota: number;
    booked_count: number;
    deposit_percent?: number;
    cancellation_policy_type?: import('../booking/cancellation').CancellationPolicyType;
    cancellation_tiers?: import('../booking/cancellation').CancellationPolicyTier[] | null;
    cover_image_url?: string | null;
    tour_itineraries?: TourItinerary[];
    tour_schedule_prices?: TourSchedulePrice[];
    tour_schedule_hotels?: TourScheduleHotel[];
    tour_schedule_transports?: TourScheduleTransport[];
    schedule_promotions?: import('../admin/schedules/promotions').SchedulePromotionSummary | null;
    flash_deals?: ScheduleFlashDealSummary | null;
};
export type SchedulePickupPoint = {
    pickup_point_id: number;
    name: string;
    address: string;
    pickup_at: string;
    sort_order: number;
    note?: string | null;
};
export type TourImage = {
    image_id: number;
    image_url: string;
    is_cover: number;
    sort_order: number;
};
export type TourReviewReply = {
    reply_id: number;
    content: string;
    created_at: string;
    user?: {
        user_id: number;
        full_name: string;
        avatar_url?: string | null;
    } | null;
    users?: {
        user_id: number;
        full_name: string;
        avatar_url?: string | null;
    } | null;
};

export type TourReview = {
    review_id: number;
    rating: number;
    title?: string | null;
    comment: string | null;
    images?: string[] | null;
    likes_count?: number;
    created_at: string;
    user_id: number;
    user?: {
        user_id: number;
        full_name: string;
        avatar_url?: string | null;
    } | null;
    users?: {
        user_id: number;
        full_name: string;
        avatar_url?: string | null;
    } | null;
    replies?: TourReviewReply[];
    review_replies?: TourReviewReply[];
};
export type TourPolicy = {
    policy_id: number;
    policy_type: string;
    content: string;
};
export type PublicTourCard = {
    tour_id: number;
    code: string;
    name: string;
    summary: string | null;
    duration_days: number;
    duration_nights: number;
    base_price: number;
    single_room_surcharge?: number;
    tour_type: string;
    updated_at: string;
    cover_image: string | null;
    departure_location: TourLocation | null;
    destinations: TourDestinationItem[];
    next_schedule: TourSchedule | null;
    upcoming_schedules?: TourSchedule[];
    transport: {
        name: string;
        type: string;
    } | null;
    rating_avg: number | null;
    rating_count: number;
};
export type PublicTourDetail = {
    tour_id: number;
    code: string;
    name: string;
    summary: string | null;
    description: string | null;
    duration_days: number;
    duration_nights: number;
    base_price: number;
    single_room_surcharge?: number;
    tour_type: string;
    tour_amenities: import('./amenities').TourAmenity[];
    transports?: {
        name: string;
        transport_type: string;
    } | null;
    departure_locations?: TourLocation | null;
    tour_images: TourImage[];
    tour_destinations: TourDestinationItem[];
    tour_schedules: TourSchedule[];
    has_local_costume?: boolean;
    tour_costumes?: TourCostume[];
    reviews: TourReview[];
    tour_policies?: TourPolicy[];
    rating_avg?: number | string | null;
    rating_count?: number | null;
    rating_breakdown?: Array<{
        stars: 1 | 2 | 3 | 4 | 5;
        percent: number;
        count?: number;
    }>;
};
export type VideoItem = {
    id: number;
    title: string;
    thumbnail: string;
    videoUrl: string;
};

export type TourCostume = {
    costume_id: number;
    tour_id: number;
    name: string;
    category: string;
    gender: 'male' | 'female' | 'unisex' | string;
    description: string | null;
    image_url: string;
    prompt_keywords?: string | null;
    rental_price?: number | string | null;
    rental_duration?: string | null;
    cloth_type?: string | null;
    is_active?: boolean;
};

export type TryOnRequestPayload = {
    user_image: string;
    costume_id: number;
    preserve_background?: boolean;
    destination_backdrop?: string | null;
};

export type TryOnResponsePayload = {
    success: boolean;
    result_image_url: string;
    costume_id: number;
    message?: string;
};
