import { tourIntentSchema } from "shared";
import type { AiChatResponse } from "shared";

export const AI_CHAT_STORAGE_PREFIX = "journitrip_ai_chat_v2:";
export const MAX_AI_CHAT_TURNS = 40;
export type AiChatTurn = { message: string; imagePreview?: string; response: AiChatResponse };

export function aiChatStorageKey(token: string | null): string {
  try {
    const payload = JSON.parse(atob(token!.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")));
    if (Number.isInteger(payload.accountId) && payload.accountId > 0) {
      return `${AI_CHAT_STORAGE_PREFIX}${payload.accountId}`;
    }
  } catch { /* Anonymous conversations have their own namespace. */ }
  return `${AI_CHAT_STORAGE_PREFIX}guest`;
}

export function parseAiChatTurns(raw: string | null): AiChatTurn[] {
  try {
    const turns: unknown = JSON.parse(raw ?? "[]");
    if (!Array.isArray(turns)) return [];
    return turns.slice(-MAX_AI_CHAT_TURNS).filter((turn): turn is AiChatTurn => {
      if (!turn || typeof turn.message !== "string" || turn.message.length > 1000) return false;
      const response = turn.response;
      return response && typeof response.reply === "string" && response.reply.length <= 20000
        && Array.isArray(response.tours) && response.tours.length <= 5
        && response.tours.every((tour: { id?: unknown; title?: unknown; url?: unknown }) =>
          Number.isInteger(tour?.id) && Number(tour.id) > 0 && typeof tour.title === "string"
          && typeof tour.url === "string" && /^\/tours\/[1-9]\d*$/.test(tour.url))
        && (!response.context || tourIntentSchema.safeParse(response.context).success);
    }).map(({ message, response }) => ({ message, response }));
  } catch { return []; }
}
