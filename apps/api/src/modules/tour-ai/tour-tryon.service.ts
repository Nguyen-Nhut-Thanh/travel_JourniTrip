import { Injectable, Logger, NotFoundException, ServiceUnavailableException, HttpException } from "@nestjs/common";
import { PrismaService } from "../../infrastructure/database/prisma.service";
import { VirtualTryOnDto } from "./dto/tour-tryon.dto";

type AiJob = {
  job_id: string;
  status: "queued" | "running" | "completed" | "failed";
  stage: "queued" | "preparing" | "catvton" | "refining" | "completed" | "failed";
  costume_id: number;
  costume_name: string;
  message: string;
  expires_at: number;
  result: { success: boolean; result_image_url: string; costume_id: number; message: string } | null;
};

@Injectable()
export class TourTryOnService {
  private readonly logger = new Logger(TourTryOnService.name);

  constructor(private readonly prisma: PrismaService) {}

  async getCostumesByTour(tourId: number) {
    return this.prisma.tour_costumes.findMany({
      where: { tour_id: tourId, is_active: true },
      orderBy: { costume_id: "asc" },
    });
  }

  private async requestJob(path: string, payload?: object): Promise<AiJob> {
    const origin = process.env.AI_SERVICE_URL?.trim().replace(/\/+$/, "") || "http://127.0.0.1:8000";
    const token = process.env.AI_SERVICE_TOKEN?.trim();
    try {
      const res = await fetch(`${origin}/api/try-on${path}`, {
        method: payload ? "POST" : "GET",
        headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        ...(payload ? { body: JSON.stringify(payload) } : {}),
        signal: AbortSignal.timeout(15_000),
        cache: "no-store",
      });
      if (res.status === 404) throw new NotFoundException("Tác vụ không tồn tại hoặc đã hết hạn. Vui lòng tạo lại ảnh.");
      if (res.status === 429) throw new HttpException("Hàng đợi thử đồ đang đầy. Vui lòng thử lại sau.", 429);
      if (!res.ok) throw new Error(`AI service status ${res.status}`);
      const job = await res.json() as AiJob;
      if (!job || typeof job.job_id !== "string" || !["queued", "running", "completed", "failed"].includes(job.status)
        || !["queued", "preparing", "catvton", "refining", "completed", "failed"].includes(job.stage)
        || typeof job.costume_id !== "number" || typeof job.costume_name !== "string"
        || typeof job.message !== "string" || !Number.isFinite(job.expires_at)
        || (job.status === "completed" && (!job.result?.success || typeof job.result.result_image_url !== "string"))) {
        throw new Error("Invalid AI job response");
      }
      return job;
    } catch (error) {
      if (error instanceof HttpException) throw error;
      this.logger.warn(`Try-on job request failed: ${error instanceof Error ? error.name : "unknown"}`);
      throw new ServiceUnavailableException("Chưa kết nối được dịch vụ thử đồ. Vui lòng thử lại sau.");
    }
  }

  private publicJob(job: AiJob) {
    return {
      jobId: job.job_id, status: job.status, stage: job.stage,
      costumeId: job.costume_id, costumeName: job.costume_name,
      message: job.message, expiresAt: job.expires_at * 1000,
      resultImageUrl: job.status === "completed" ? job.result!.result_image_url : null,
    };
  }

  async createTryOnJob(dto: VirtualTryOnDto, accountId?: number) {
    const costume = await this.prisma.tour_costumes.findUnique({ where: { costume_id: dto.costumeId } });
    if (!costume || !costume.is_active) {
      throw new NotFoundException("Không tìm thấy trang phục đã chọn hoặc trang phục tạm ngưng áp dụng.");
    }
    const isBase64 = dto.userImage.startsWith("data:");
    const job = await this.requestJob("/jobs", {
      user_image_base64: isBase64 ? dto.userImage : null,
      user_image_url: isBase64 ? null : dto.userImage,
      costume_id: costume.costume_id, costume_name: costume.name,
      costume_image_url: costume.image_url, cloth_type: costume.cloth_type || "overall",
      use_gpt_refine: dto.useGptRefine ?? true,
    });
    try {
      const user = accountId ? await this.prisma.users.findUnique({
        where: { account_id: accountId }, select: { user_id: true },
      }) : null;
      await this.prisma.user_costume_tryon_logs.create({ data: {
        tour_id: costume.tour_id, costume_id: costume.costume_id, user_id: user?.user_id ?? null,
        session_id: job.job_id, original_image: dto.userImage.slice(0, 500), status: "pending",
      } });
    } catch {
      this.logger.warn("Could not save pending try-on log");
    }
    return this.publicJob(job);
  }

  async getTryOnJob(jobId: string) {
    // The unguessable ID is a bearer capability for guests; never enumerate jobs.
    if (!/^[A-Za-z0-9_-]{32,100}$/.test(jobId)) throw new NotFoundException("Không tìm thấy tác vụ thử đồ.");
    const job = await this.requestJob(`/jobs/${encodeURIComponent(jobId)}`);
    if (job.status === "completed" || job.status === "failed") {
      try {
        await this.prisma.user_costume_tryon_logs.updateMany({
          where: { session_id: job.job_id, status: "pending" },
          data: { status: job.status === "completed" ? "success" : "failed",
            result_image: job.result?.result_image_url.slice(0, 500) ?? null },
        });
      } catch {
        this.logger.warn("Could not update try-on log");
      }
    }
    return this.publicJob(job);
  }
}
