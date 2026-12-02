import {
  Body,
  Controller,
  HttpCode,
  Post,
  Req,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import type { Request } from "express";
import type { AuthenticatedUser } from "../../common/auth";
import { OptionalJwtAuthGuard } from "../auth/optional-jwt.guard";
import { AiChatDto, AiChatImageDto } from "./ai-chat.dto";
import { AiChatService } from "./ai-chat.service";

@Controller("ai/chat")
export class AiChatController {
  constructor(private readonly chat: AiChatService) {}

  @Post()
  @HttpCode(200)
  @UseGuards(OptionalJwtAuthGuard)
  ask(@Body() body: AiChatDto, @Req() request: Request & { user?: AuthenticatedUser }) {
    return this.chat.ask(body, request.user?.isStaff ? undefined : request.user?.accountId);
  }

  @Post("image")
  @HttpCode(200)
  @UseGuards(OptionalJwtAuthGuard)
  @UseInterceptors(FileInterceptor("image", { limits: { fileSize: 10 * 1024 * 1024 } }))
  askWithImage(
    @UploadedFile() file: Express.Multer.File,
    @Body() body: AiChatImageDto,
  ) {
    return this.chat.askWithImage(file, body.message);
  }
}
