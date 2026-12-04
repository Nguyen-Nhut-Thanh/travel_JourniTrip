import {
  BadRequestException,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from "@nestjs/common";
import { canonicalVietnamProvince, tourIntentSchema, voucherAudienceLabel } from "shared";
import type {
  AiChatResponse,
  AiChatTour,
  AiChatTourReference,
  TourIntent,
} from "shared";
import type { Party } from "../bookings/helpers/booking-tour-price";
import { VouchersService } from "../vouchers/vouchers.service";
import { AiChatDto } from "./ai-chat.dto";
import { AiChatTours, vnd } from "./ai-chat-tours.service";
import { directIntent, isIndependentTourSearch, normalizeInterpretedIntent, parsePartyFromText, parseTourCategoryQuestion } from "./ai-chat-intent";
import { parseTourRegionQuestion, TOUR_REGION_LABELS } from "./ai-chat-regions";
import { parseDurationQuestion } from "./ai-chat-duration";
export { parsePartyFromText } from "./ai-chat-intent";

function referenceFor(card: AiChatTour): AiChatTourReference {
  return { tourId: card.id, scheduleId: card.schedule_id };
}

function asResponse(
  reply: string,
  tours: AiChatTour[] = [],
  tourReference?: AiChatTourReference,
): AiChatResponse {
  return { reply, tours, tourReference };
}

type SearchResult = Awaited<ReturnType<AiChatTours["find"]>>[number];

const ALLOWED_IMAGE_MIME = new Set([
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/webp",
]);
const MAX_IMAGE_BYTES = 10 * 1024 * 1024;

type VisionRecognizePayload = {
  identified: boolean;
  source: "resnet50" | "openai_vision" | "none";
  class_key?: string | null;
  landmark_name: string;
  city_province: string;
  aliases: string[];
  description: string;
  confidence: number;
};

@Injectable()
export class AiChatService {
  private readonly logger = new Logger(AiChatService.name);

  constructor(
    private readonly tours: AiChatTours,
    private readonly vouchers: VouchersService,
  ) {}

  async ask(body: AiChatDto, accountId?: number): Promise<AiChatResponse> {
    const message = body.message.trim();
    if (!message)
      throw new BadRequestException("Bạn hãy nhập câu hỏi về tour.");

    const parsedContext = body.context ? tourIntentSchema.safeParse(body.context) : undefined;
    if (parsedContext && !parsedContext.success) throw new BadRequestException("Ngữ cảnh hội thoại không hợp lệ.");
    const independentSearch = !body.action && isIndependentTourSearch(message);
    const previous = independentSearch ? undefined : parsedContext?.data;
    const categoryQuestion = !body.action ? parseTourCategoryQuestion(message) : null;
    const regionQuestion = !body.action ? parseTourRegionQuestion(message) : null;
    const durationQuestion = !body.action ? parseDurationQuestion(message) : null;
    const partyFromText = body.action === "quote" ? parsePartyFromText(message) : undefined;
    const recent = body.recentTours ?? [];
    const selected =
      body.tourReference ?? (recent.length === 1 ? recent[0] : undefined);

    let intent: TourIntent;
    if (!body.action && /^(xin chào|chào|hello|hi|bạn ơi)[!.?\s]*$/i.test(message)) {
      intent = { ...directIntent, intent: "greeting" };
    } else if (categoryQuestion) {
      intent = { ...directIntent, intent: "search", tour_type: categoryQuestion };
    } else if (regionQuestion) {
      intent = { ...directIntent, intent: "search", ...regionQuestion,
        tour_type: regionQuestion.destination_region ? "domestic" : null };
    } else if (durationQuestion) {
      intent = { ...directIntent, ...durationQuestion, intent: "search", context_mode: previous ? "refine" : "new" };
    } else if (body.action === "quote" && selected) {
      intent = {
        ...directIntent,
        intent: "quote",
        context_mode: "followup",
        adults: partyFromText?.adults ?? null,
        children: partyFromText?.children ?? null,
        infants: partyFromText?.infants ?? null,
        use_selected_tour: true,
      };
    } else if (body.action === "offers") {
      intent = { ...directIntent, intent: "offers" };
    } else if (body.action === "advice" && selected) {
      intent = { ...directIntent, intent: "advice", context_mode: "followup", use_selected_tour: true };
    } else {
      intent = await this.interpret(
        message,
        independentSearch ? [] : body.previousQuestions ?? [],
        independentSearch ? 0 : recent.length,
        independentSearch ? false : Boolean(selected),
        previous,
      );
      if (body.action) {
        intent.intent = body.action;
      }
    }

    if (independentSearch) intent.context_mode = "new";
    intent = normalizeInterpretedIntent(message, intent, previous);
    const respond = (reply: string, cards: AiChatTour[] = [], target?: AiChatTourReference,
      nextAction?: AiChatResponse["nextAction"]): AiChatResponse => {
      const keepContext = intent.intent === "greeting" || intent.intent === "other";
      return {
        ...asResponse(reply, cards, target ?? (keepContext || intent.use_selected_tour ? selected : undefined)),
        context: keepContext ? previous : intent,
        recentTours: keepContext ? recent : intent.intent === "search"
          ? cards.map(referenceFor) : recent.length ? recent : cards.map(referenceFor),
        nextAction,
      };
    };

    if (intent.intent === "greeting") {
      return respond(
        "Dạ chào bạn! Mình là trợ lý ảo của JourniTrip ✈️. Mình có thể hỗ trợ bạn tìm tour du lịch, xem lịch trình, tính giá vé hoặc săn voucher ưu đãi. Bạn đang quan tâm đến chuyến đi nào ạ?",
      );
    }
    if (intent.intent === "other") {
      const subject = intent.off_topic_subject
        ? `"${intent.off_topic_subject}"`
        : "vấn đề này";
      return respond(
        `Dạ, mình là trợ lý ảo chuyên hỗ trợ thông tin du lịch và đặt tour tại JourniTrip. Về ${subject} thì hiện tại mình chưa thể hỗ trợ bạn được rồi ạ 😊.\n\nMình có thể giúp bạn tìm tour du lịch phù hợp, tư vấn lịch trình hoặc tính giá vé. Nếu bạn có kế hoạch đi du lịch ở đâu thì nhắn mình hỗ trợ nhé!`,
      );
    }
    if (
      intent.departure_from &&
      intent.departure_until &&
      intent.departure_from > intent.departure_until
    ) {
      return respond(
        "Bạn kiểm tra lại khoảng ngày khởi hành giúp mình nhé.",
      );
    }

    const reference = intent.tour_position
      ? recent[intent.tour_position - 1]
      : intent.use_selected_tour
        ? selected
        : undefined;
    if (intent.tour_position && !reference) {
      return respond(
        "Mình chưa thấy tour ở vị trí đó trong danh sách gần nhất. Bạn cho mình tên hoặc mã tour nhé.",
      );
    }

    const wantsQuote =
      intent.intent === "quote" || Boolean(intent.voucher_code);
    const party: Party | undefined = intent.adults ? {
      adults: intent.adults, children: intent.children ?? 0, infants: intent.infants ?? 0,
    } : undefined;
    if (intent.max_total != null && !party) {
      return respond(
        "Ngân sách này dành cho cả nhóm. Bạn cho mình số người lớn, trẻ em và em bé để lọc tour nhé.",
        [],
        reference,
        "party",
      );
    }
    if (party && party.adults + party.children + party.infants > 100) {
      return respond(
        "Nhóm trên 100 khách vui lòng liên hệ tư vấn viên để kiểm tra số chỗ và giá đoàn.",
      );
    }

    const hasTourQuery = Boolean(
      reference ||
      intent.tour_name ||
      intent.destination ||
      intent.destination_region ||
      intent.departure_region ||
      intent.tour_type ||
      intent.departure ||
      intent.departure_from ||
      intent.departure_until,
    );
    if (
      intent.intent === "advice" &&
      intent.topic === "policies" &&
      !hasTourQuery
    ) {
      return respond(
        await this.tours.advisePolicies(message, intent),
        [],
        reference,
      );
    }
    if (
      intent.intent === "advice" &&
      intent.topic !== "overview" &&
      !hasTourQuery
    ) {
      return respond(
        "Bạn muốn xem thông tin của tour nào? Gửi mình tên hoặc mã tour nhé.",
      );
    }
    if (wantsQuote && !hasTourQuery) {
      return respond(
        "Bạn gửi tên, mã hoặc điểm đến của tour cần tính giá nhé. Nếu có ngày khởi hành và số khách, bạn gửi kèm giúp mình.",
      );
    }

    // Information remains readable when a selected departure is full or no longer bookable.
    if (intent.intent === "advice" && reference && !intent.change_departure) {
      return respond(await this.tours.advise(reference, intent.topic, intent.policy_key, message), [], reference);
    }

    const found = await this.tours.find(intent, reference, party);
    const cards = found.map((item) => item.card);
    const match = found.length === 1 ? found[0] : undefined;
    if (intent.intent === "offers" && !intent.voucher_code) {
      const result = await this.listOffers(found, hasTourQuery);
      return respond(result.reply, result.tours, result.tourReference);
    }
    if (intent.intent === "advice" && intent.topic === "policies" && !match && cards.length) {
      const reply = await this.tours.advisePolicies(
        message,
        intent,
        cards.map((c) => c.id),
      );
      return respond(reply, cards.slice(0, 3), reference);
    }
    if (!found.length) {
      return respond(
        `Mình chưa tìm thấy tour${intent.destination_region ? ` đến ${TOUR_REGION_LABELS[intent.destination_region]}` : ""} còn đủ chỗ và phù hợp với các điều kiện này. Bạn thử đổi ngày, điểm khởi hành hoặc ngân sách nhé.`,
        [],
        reference,
      );
    }

    if (wantsQuote) {
      if (!match) {
        return respond(
          "Mình tìm được vài tour. Bạn cho mình biết tour nào cần tính giá hoặc chọn Tính giá ở thẻ tour bên dưới.",
          cards,
        );
      }
      if (!party) {
        const voucherHint = intent.voucher_code
          ? ` để kiểm tra mã ${intent.voucher_code}`
          : "";
        return respond(
          `Bạn cho mình số người lớn, trẻ em và em bé${voucherHint} nhé. Ví dụ: 2 người lớn, 1 trẻ em, không có em bé.`,
          cards,
          referenceFor(match.card),
          "party",
        );
      }
      const result = await this.quote(match, party, intent.voucher_code, accountId);
      return respond(result.reply, result.tours, result.tourReference);
    }

    const target = match ? referenceFor(match.card) : undefined;

    if (intent.intent === "advice" && match) {
      const tourTarget = referenceFor(match.card);
      return respond(
        await this.tours.advise(
          tourTarget,
          intent.topic,
          intent.policy_key,
          message,
        ),
        cards,
        tourTarget,
      );
    }

    let intro = "";
    if (
      intent.target_budget ||
      (intent.budget_type === "around" && intent.max_per_person)
    ) {
      const bVal = intent.target_budget ?? intent.max_per_person;
      intro = `Dạ, với ngân sách khoảng ${vnd.format(bVal!)}/khách, mình gợi ý cho bạn ${cards.length === 1 ? "tour" : `${cards.length} hành trình`} phù hợp nhất sau nhé:`;
    } else if (intent.max_per_person) {
      intro = `Dạ, với ngân sách dưới ${vnd.format(intent.max_per_person)}/khách, mình tìm thấy ${cards.length} tour phù hợp sau:`;
    } else if (intent.destination) {
      intro = `Dạ, mình tìm thấy ${cards.length === 1 ? "tour" : `${cards.length} tour`} khám phá ${intent.destination} phù hợp với yêu cầu của bạn:`;
    } else if (intent.destination_region) {
      intro = `Dạ, mình tìm thấy ${cards.length === 1 ? "tour" : `${cards.length} tour`} khám phá ${TOUR_REGION_LABELS[intent.destination_region]} phù hợp với yêu cầu của bạn:`;
    } else if (
      intent.tour_type === "outbound" ||
      intent.tour_type === "international"
    ) {
      intro = `Dạ, mình tìm thấy ${cards.length === 1 ? "tour" : `${cards.length} tour`} nước ngoài phù hợp với yêu cầu của bạn:`;
    } else if (intent.tour_type === "domestic") {
      intro = `Dạ, mình tìm thấy ${cards.length === 1 ? "tour" : `${cards.length} tour`} trong nước phù hợp với yêu cầu của bạn:`;
    } else {
      intro = `Dạ, mình tìm thấy ${cards.length === 1 ? "hành trình" : `${cards.length} hành trình`} nổi bật sau nhé:`;
    }

    if (intent.duration_days != null || intent.duration_nights != null) {
      const requested = [intent.duration_days != null ? `${intent.duration_days}${intent.duration_days_until != null ? `–${intent.duration_days_until}` : ""} ngày` : "", intent.duration_nights != null ? `${intent.duration_nights} đêm` : ""].filter(Boolean).join(" ");
      const qualifier = intent.duration_mode === "exact" ? "đúng" : intent.duration_mode === "under" ? "không quá" : "gần";
      intro += `\nMình ưu tiên thời lượng ${qualifier} ${requested}; số ngày/đêm thực tế được ghi ở từng tour bên dưới.`;
    }
    const summaries = cards.map((c, i) => {
      const details = [
        c.duration,
        c.transport ? `Di chuyển: ${c.transport}` : "",
        c.departure_date
          ? `Khởi hành: ${new Date(c.departure_date).toLocaleDateString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" })}`
          : "",
      ]
        .filter(Boolean)
        .join(" • ");
      const discountText =
        c.original_price && c.price != null && c.original_price > c.price
          ? ` (tiết kiệm ${vnd.format(c.original_price - c.price)})`
          : "";
      const priceText = c.price != null ? vnd.format(c.price) : "Liên hệ";
      return `${i + 1}. **${c.title}** (${details})\n   👉 Giá từ: **${priceText} / khách**${discountText}`;
    });

    const outro = `Bạn có thể bấm vào nút **...** trên thẻ tour bên dưới để chọn **Tư vấn** hoặc **Tính giá** nhanh nhé!`;
    const replyText = `${intro}\n\n${summaries.join("\n\n")}\n\n${outro}`;

    return respond(replyText, cards, target);
  }

  async askWithImage(
    file: Express.Multer.File | undefined,
    message?: string,
  ): Promise<AiChatResponse> {
    if (!file || !file.buffer?.length) {
      throw new BadRequestException("Vui lòng chọn một tệp ảnh hợp lệ.");
    }
    if (!ALLOWED_IMAGE_MIME.has(file.mimetype.toLowerCase())) {
      throw new BadRequestException(
        "Chỉ hỗ trợ ảnh định dạng JPEG, PNG hoặc WEBP.",
      );
    }
    if (file.size > MAX_IMAGE_BYTES) {
      throw new BadRequestException("Ảnh tải lên không được vượt quá 10 MB.");
    }

    const vision = await this.recognizeImage(file);
    vision.city_province = canonicalVietnamProvince(vision.city_province) ?? vision.city_province;
    if (!vision.identified || !vision.landmark_name) {
      const fallbackMsg =
        vision.description ||
        "Mình chưa nhận diện được địa danh cụ thể trong bức ảnh này. Bạn thử gửi ảnh rõ hơn hoặc nhắn tên địa điểm muốn tìm tour nhé!";
      return asResponse(fallbackMsg);
    }

    const clean = message?.trim();
    const intent = clean
      ? normalizeInterpretedIntent(clean, await this.interpret(clean, [], 0, false))
      : { ...directIntent, intent: "search" as const };
    intent.intent = "search";
    intent.context_mode = "new";
    intent.use_selected_tour = false;
    const party = intent.adults ? { adults: intent.adults, children: intent.children ?? 0, infants: intent.infants ?? 0 } : undefined;
    const imageContext = { ...intent, destination: intent.destination ?? (vision.city_province || vision.landmark_name) };
    if (intent.departure_from && intent.departure_until && intent.departure_from > intent.departure_until) {
      return { ...asResponse("Bạn kiểm tra lại khoảng ngày khởi hành giúp mình nhé."), context: imageContext };
    }
    if ((party && party.adults + party.children + party.infants > 100) || (intent.max_total && !party)) {
      return { ...asResponse("Bạn cho mình số người lớn, trẻ em và em bé (tối đa 100 khách) để lọc tour theo ngân sách nhóm nhé."), context: imageContext, nextAction: "party" };
    }
    const { matchType, tours } = await this.tours.findByLandmark(
      vision.landmark_name,
      vision.aliases ?? [],
      vision.city_province ?? "",
      intent,
      party,
    );
    // Save the recognized area so a later refinement can continue as a text search.
    const respond = (reply: string): AiChatResponse => ({
      ...asResponse(reply, tours, tours.length === 1 ? referenceFor(tours[0]) : undefined),
      context: imageContext, recentTours: tours.map(referenceFor),
    });

    const headerParts = [
      `📸 Đây là **${vision.landmark_name}**${vision.city_province ? ` (${vision.city_province})` : ""}.`,
      vision.description ? vision.description : "",
    ].filter(Boolean);

    const summaries = tours.map((c, i) => {
      const details = [
        c.duration,
        c.transport ? `Di chuyển: ${c.transport}` : "",
        c.departure_date
          ? `Khởi hành: ${new Date(c.departure_date).toLocaleDateString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" })}`
          : "",
      ]
        .filter(Boolean)
        .join(" • ");
      const discountText =
        c.original_price && c.price != null && c.original_price > c.price
          ? ` (tiết kiệm ${vnd.format(c.original_price - c.price)})`
          : "";
      const priceText = c.price != null ? vnd.format(c.price) : "Liên hệ";
      return `${i + 1}. **${c.title}** (${details})\n   👉 Giá từ: **${priceText} / khách**${discountText}`;
    });

    const outro = `Bạn có thể bấm vào nút **...** trên thẻ tour bên dưới để chọn **Tư vấn** hoặc **Tính giá** nhanh nhé!`;

    if (matchType === "landmark") {
      const intro = `Dưới đây là ${tours.length} tour có lịch trình tham quan **${vision.landmark_name}**:`;
      return respond(
        `${headerParts.join("\n")}\n\n${intro}\n\n${summaries.join("\n\n")}\n\n${outro}`,
      );
    }

    if (matchType === "city") {
      const notice = `Mình chưa tìm thấy tour tham quan **${vision.landmark_name}** đáp ứng các điều kiện bạn đưa ra.`;
      const cityIntro = `Tuy nhiên, bạn có thể tham khảo ${tours.length} tour cùng khu vực **${vision.city_province}** dưới đây:`;
      return respond(
        `${headerParts.join("\n")}\n\n${notice}\n${cityIntro}\n\n${summaries.join("\n\n")}\n\n${outro}`,
      );
    }

    const emptyMsg = `Mình chưa tìm thấy tour phù hợp tại **${vision.landmark_name}**${vision.city_province ? ` hoặc khu vực ${vision.city_province}` : ""} với các điều kiện này. Bạn có thể đổi ngân sách, ngày đi hoặc số khách nhé.`;
    return respond(`${headerParts.join("\n")}\n\n${emptyMsg}`);
  }

  private async recognizeImage(
    file: Express.Multer.File,
  ): Promise<VisionRecognizePayload> {
    const origin = process.env.AI_SERVICE_URL?.trim().replace(/\/+$/, "");
    const token = process.env.AI_SERVICE_TOKEN?.trim();
    if (!origin || !token) {
      throw new ServiceUnavailableException(
        "Dịch vụ nhận diện ảnh AI chưa được cấu hình.",
      );
    }
    try {
      const formData = new FormData();
      const blob = new Blob([new Uint8Array(file.buffer)], {
        type: file.mimetype || "image/jpeg",
      });
      formData.append("image", blob, file.originalname || "landmark.jpg");

      const response = await fetch(`${origin}/internal/vision/recognize`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: formData,
        signal: AbortSignal.timeout(30_000),
      });
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }
      return (await response.json()) as VisionRecognizePayload;
    } catch (error) {
      this.logger.warn(
        `AI vision recognition failed (${error instanceof Error ? error.message : "unknown error"})`,
      );
      throw new ServiceUnavailableException(
        "Dịch vụ nhận diện ảnh đang bận hoặc mất kết nối. Bạn thử lại sau nhé.",
      );
    }
  }

  private async interpret(
    message: string,
    previousQuestions: string[],
    recentTourCount: number,
    hasSelectedTour: boolean,
    context?: TourIntent,
  ) {
    const origin = process.env.AI_SERVICE_URL?.trim().replace(/\/+$/, "");
    const token = process.env.AI_SERVICE_TOKEN?.trim();
    if (!origin || !token) {
      throw new ServiceUnavailableException("Chatbot AI chưa được cấu hình.");
    }
    try {
      const response = await fetch(`${origin}/internal/interpret`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          message,
          previousQuestions,
          recentTourCount,
          hasSelectedTour,
          context,
        }),
        signal: AbortSignal.timeout(50_000),
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return tourIntentSchema.parse(await response.json());
    } catch (error) {
      this.logger.warn(
        `AI interpretation failed (${error instanceof Error && /^HTTP \d+$/.test(error.message) ? error.message : "request or schema error"})`,
      );
      throw new ServiceUnavailableException(
        "Chatbot đang bận hoặc mất kết nối. Bạn thử lại sau nhé.",
      );
    }
  }

  private async quote(
    match: SearchResult,
    party: Party,
    code: string | null,
    accountId?: number,
  ) {
    const { pricing, card } = match;
    const target = referenceFor(card);
    const hasEstimate = pricing.hasPriceEstimate;
    const pieces: string[] = [];

    if (hasEstimate) {
      const missingGroups: string[] = [];
      if (pricing.missingChildPrice) missingGroups.push("trẻ em");
      if (pricing.missingInfantPrice) missingGroups.push("em bé");
      pieces.push(
        `Lưu ý: Lịch khởi hành này hiện chưa có giá công bố chính thức cho ${missingGroups.join(" và ")} (chi tiết tour đang để "Liên hệ"). Thông thường giá trẻ em khoảng 50% giá người lớn và em bé được miễn phí.`,
      );
    }

    pieces.push(
      `Người lớn: ${party.adults} × ${vnd.format(pricing.adultPrice)}`,
    );

    if (party.children) {
      if (pricing.missingChildPrice) {
        pieces.push(
          `Trẻ em: ${party.children} × ${vnd.format(pricing.estimatedChildPrice)} (tạm tính 50% giá người lớn)`,
        );
      } else {
        pieces.push(
          `Trẻ em: ${party.children} × ${vnd.format(pricing.childPrice)}`,
        );
      }
    }

    if (party.infants) {
      if (pricing.missingInfantPrice) {
        pieces.push(`Em bé: ${party.infants} × 0 đ (tạm tính miễn phí)`);
      } else {
        pieces.push(
          `Em bé: ${party.infants} × ${vnd.format(pricing.infantPrice)}`,
        );
      }
    }

    if (pricing.appliedPromoTitle) {
      pieces.push(`Đã tính ưu đãi: ${pricing.appliedPromoTitle}.`);
    }
    if (pricing.appliedGiftDescription) {
      pieces.push(`Quà tặng: ${pricing.appliedGiftDescription}.`);
    }

    let total = pricing.estimatedSubtotal;
    if (code && hasEstimate) {
      pieces.push(`Chưa áp dụng mã ${code.toUpperCase()} vì nhóm khách còn thiếu giá công bố. Nhân viên sẽ xác nhận giá và điều kiện mã trước khi đặt tour.`);
    } else if (code) {
      try {
        const amount = String(pricing.estimatedSubtotal);
        const result = accountId
          ? await this.vouchers.validateForAccount(
              accountId,
              code,
              amount,
              card.id,
            )
          : await this.vouchers.validatePublicVoucher(
              code,
              amount,
              undefined,
              card.id,
            );
        total = result.final_amount;
        pieces.push(
          `Voucher ${result.code} giảm ${vnd.format(result.discount_amount)}.`,
        );
      } catch (error) {
        if (!(error instanceof BadRequestException)) throw error;
        pieces.push(`Chưa áp dụng mã ${code.toUpperCase()}. ${error.message}`);
      }
    }

    const date = card.departure_date
      ? new Date(card.departure_date).toLocaleDateString("vi-VN", {
          timeZone: "Asia/Ho_Chi_Minh",
        })
      : "";

    const lines = [
      `${card.title} — khởi hành ${date} từ ${match.departure}`,
      ...pieces,
      `Tiền tour dự kiến: ${vnd.format(total)}${hasEstimate ? " (tạm tính)" : ""}.`,
      hasEstimate
        ? "Để biết thêm thông tin chính xác vui lòng liên hệ nhân viên hỗ trợ."
        : "Phụ thu phòng đơn, dịch vụ thêm và giảm theo hạng thành viên sẽ được tính ở bước đặt tour.",
    ];

    return asResponse(lines.join("\n"), [card], target);
  }

  private async listOffers(found: SearchResult[], hasTourQuery: boolean) {
    const { vouchers } = await this.vouchers.getPublicHomeVouchers();
    const publicCodes = vouchers.filter(
      (voucher) =>
        voucher.used_count < voucher.usage_limit &&
        (!hasTourQuery ||
          found.some(({ card, tourType }) => {
            if (
              voucher.applicable_scope === "specific_tours" &&
              voucher.applicable_tour_ids?.length
            ) {
              return voucher.applicable_tour_ids.includes(card.id);
            }
            if (
              voucher.applicable_scope === "tour_type" &&
              voucher.applicable_tour_types?.length
            ) {
              return voucher.applicable_tour_types.includes(tourType);
            }
            return true;
          })),
    );
    const offers = publicCodes.slice(0, 4).map((voucher) => {
      const amount =
        voucher.discount_type === "percentage"
          ? `${Number(voucher.discount_value)}%`
          : vnd.format(Number(voucher.discount_value));
      const cap =
        voucher.discount_type === "percentage" &&
        voucher.max_discount_amount != null
          ? `, tối đa ${vnd.format(Number(voucher.max_discount_amount))}`
          : "";
      const scope =
        voucher.applicable_scope && voucher.applicable_scope !== "all"
          ? ", giới hạn theo tour"
          : "";
      const expiry = new Date(voucher.expiry_date).toLocaleDateString("vi-VN", {
        timeZone: "Asia/Ho_Chi_Minh",
      });
      return `${voucher.code}: giảm ${amount}${cap}, đơn từ ${vnd.format(Number(voucher.min_order_value))}${scope}. Hạn ${expiry}. ${voucherAudienceLabel(voucher.eligible_tiers)}.`;
    });
    const cards = found
      .filter((item) => item.pricing.appliedPromoType)
      .map((item) => item.card);
    const lines = [
      cards.length ? "Các thẻ bên dưới có ưu đãi theo lịch khởi hành." : "",
      ...offers,
      offers.length
        ? "Gửi mã, tên tour và số khách để mình kiểm tra điều kiện cho chuyến đi của bạn."
        : "",
    ].filter(Boolean);
    return asResponse(
      lines.join("\n") ||
        "Mình chưa thấy ưu đãi công khai đang áp dụng cho yêu cầu này.",
      cards,
      found.length === 1 ? referenceFor(found[0].card) : undefined,
    );
  }
}
