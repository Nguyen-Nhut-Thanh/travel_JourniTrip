export type BookingCostumeRentalInput = {
    costume_id: number;
    quantity?: number;
};
export type BookingPayload = BookingBasePayload & {
    single_room_count?: number;
    additional_service_ids?: string[];
    costume_rentals?: BookingCostumeRentalInput[];
};
export type BookingBasePayload = {
    points_to_use?: number;
    pickup_point_id?: number;
    tour_schedule_id: number;
    contact_name: string;
    contact_phone: string;
    contact_email: string;
    contact_id_card?: string;
    confirmed_schedule_conflict?: boolean;
    adult_count: number;
    child_count: number;
    infant_count: number;
    travelers: Array<{
        fullName: string;
        gender: string;
        birthday: string;
        idNumber?: string;
        type: string;
    }>;
    note?: string;
    voucher_code?: string;
    payment_method: string;
    room_type?: "shared" | "single";
    single_room_surcharge?: number;
};
