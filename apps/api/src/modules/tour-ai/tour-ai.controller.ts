import { Body, Controller, Get, Header, HttpCode, Param, ParseIntPipe, Post, Req, UseGuards } from "@nestjs/common";
import type { Request } from "express";
import type { AuthenticatedUser } from "../../common/auth/authenticated-request";
import { OptionalJwtAuthGuard } from "../auth/optional-jwt.guard";
import { TourCompareDto } from "./dto/tour-compare.dto";
import { TourRecommendationsDto } from "./dto/tour-recommendations.dto";
import { VirtualTryOnDto } from "./dto/tour-tryon.dto";
import { TourCompareService } from "./tour-compare.service";
import { TourRecommendationsService } from "./tour-recommendations.service";
import { TourTryOnService } from "./tour-tryon.service";

@Controller("ai")
export class TourAiController {
  constructor(
    private readonly compareService: TourCompareService,
    private readonly recommendationsService: TourRecommendationsService,
    private readonly tryonService: TourTryOnService,
  ) {}

  @Post("compare-tours")
  @HttpCode(200)
  async compareTours(@Body() body: TourCompareDto) {
    return this.compareService.compare(body.tourIds, body.includeAnalysis);
  }

  @Post("recommendations")
  @HttpCode(200)
  @UseGuards(OptionalJwtAuthGuard)
  async getRecommendations(
    @Body() body: TourRecommendationsDto,
    @Req() request: Request & { user?: AuthenticatedUser },
  ) {
    return this.recommendationsService.getRecommendations(body, request.user?.accountId);
  }

  @Get("tours/:tourId/costumes")
  async getTourCostumes(@Param("tourId", ParseIntPipe) tourId: number) {
    return this.tryonService.getCostumesByTour(tourId);
  }

  @Post(["virtual-tryon", "virtual-tryon/jobs"])
  @HttpCode(202)
  @Header("Cache-Control", "no-store")
  @UseGuards(OptionalJwtAuthGuard)
  async virtualTryOn(
    @Body() body: VirtualTryOnDto,
    @Req() request: Request & { user?: AuthenticatedUser },
  ) {
    return this.tryonService.createTryOnJob(body, request.user?.accountId);
  }

  @Get("virtual-tryon/jobs/:jobId")
  @Header("Cache-Control", "no-store")
  async getVirtualTryOnJob(@Param("jobId") jobId: string) {
    return this.tryonService.getTryOnJob(jobId);
  }
}
