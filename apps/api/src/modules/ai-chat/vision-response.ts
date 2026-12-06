export type VisionRecognizePayload = {
  identified: boolean;
  accepted: boolean;
  status: "recognized" | "unknown" | "uncertain";
  source: "resnet50" | "openai_vision" | "none";
  class_key?: string | null;
  landmark_name: string;
  city_province: string;
  aliases: string[];
  description: string;
  confidence: number | null;
};

/** Validate the service boundary; a TypeScript cast does not validate JSON. */
export function parseVisionResponse(value: unknown): VisionRecognizePayload {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Invalid vision response");
  const v = value as Record<string, unknown>;
  const validText = (x: unknown, limit: number): x is string => typeof x === "string" && x.length <= limit;
  if (typeof v.identified !== "boolean" || typeof v.accepted !== "boolean"
      || !["recognized", "unknown", "uncertain"].includes(v.status as string)
      || !["resnet50", "openai_vision", "none"].includes(v.source as string)
      || !validText(v.landmark_name, 160) || !validText(v.city_province, 160)
      || !validText(v.description, 800) || !Array.isArray(v.aliases) || v.aliases.length > 20
      || !v.aliases.every(a => validText(a, 160) && a.trim().length > 0)
      || !(v.confidence === null || (typeof v.confidence === "number" && Number.isFinite(v.confidence) && v.confidence >= 0 && v.confidence <= 1))
      || !(v.class_key == null || validText(v.class_key, 100))) throw new Error("Invalid vision response");
  if (v.accepted !== v.identified || (v.status === "recognized") !== v.accepted
      || (v.accepted && (v.source === "none" || !v.landmark_name.trim()))
      || (!v.accepted && (v.source !== "none" || v.landmark_name || v.city_province || v.aliases.length || v.class_key != null))
      || (v.source === "resnet50" && (!v.class_key || v.confidence === null))
      || (v.source !== "resnet50" && v.confidence !== null)) throw new Error("Inconsistent vision response");
  return v as VisionRecognizePayload;
}
