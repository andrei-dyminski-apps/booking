import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Res,
  StreamableFile,
} from "@nestjs/common";
import {
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiProduces,
  ApiServiceUnavailableResponse,
  ApiTags,
} from "@nestjs/swagger";
import { Throttle } from "@nestjs/throttler";
import {
  PHOTO_FILES,
  Role,
  photoFileSchema,
  type ListingPhoto,
  type PhotoFile,
  type PhotoFormat,
  type PhotoUpload,
} from "@repo/contracts";
import type { Response } from "express";
import { ZodValidationPipe } from "nestjs-zod";
import type { AuthenticatedUser } from "../../auth/auth.types";
import { CurrentUser } from "../../auth/decorators/current-user.decorator";
import { Public } from "../../auth/decorators/public.decorator";
import { Roles } from "../../auth/decorators/roles.decorator";
import { ApiErrorDto } from "../../common/dto/api-error.dto";
import { ParseIdPipe } from "../../common/parse-id.pipe";
import { PHOTO_READS, PHOTO_UPLOADS } from "../../common/throttle";
import { PhotoService } from "../application/photo.service";
import {
  CreatePhotoDto,
  ListingPhotoListDto,
  PhotoOrderDto,
  PhotoUploadDto,
} from "./dto/photo.dto";

const NO_SUCH_LISTING = {
  description:
    "The listing does not exist, is retired, or belongs to another owner",
  type: ApiErrorDto,
};

const NO_SUCH_PHOTO = {
  description: "The photo does not exist, or is another owner's",
  type: ApiErrorDto,
};

/**
 * A photo never passes through this API on its way in: `POST /listings/:id/photos` answers
 * with an address of the bucket's, the browser sends the file there, and
 * `POST /photos/:id/uploaded` says it is done. The worker makes of it what visitors are
 * served, and the public read below hands that out.
 */
@ApiTags("Photos")
@Controller()
export class PhotoController {
  constructor(private readonly photoService: PhotoService) {}

  @Post("listings/:id/photos")
  @Throttle(PHOTO_UPLOADS)
  @Roles(Role.USER, Role.ADMIN)
  @ApiOperation({ summary: "Add a photo: where to upload the file" })
  @ApiCreatedResponse({ type: PhotoUploadDto })
  @ApiNotFoundResponse(NO_SUCH_LISTING)
  @ApiForbiddenResponse({
    description: "The listing has as many photos as it may",
    type: ApiErrorDto,
  })
  @ApiServiceUnavailableResponse({
    description: "Photos are not configured on this API",
    type: ApiErrorDto,
  })
  create(
    @Param("id", ParseIdPipe) id: string,
    @Body() dto: CreatePhotoDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<PhotoUpload> {
    return this.photoService.create(id, dto, user);
  }

  @Patch("listings/:id/photos/order")
  @Roles(Role.USER, Role.ADMIN)
  @ApiOperation({ summary: "Put a listing's photos in order" })
  @ApiOkResponse({ type: ListingPhotoListDto })
  @ApiNotFoundResponse(NO_SUCH_LISTING)
  @ApiConflictResponse({
    description:
      "The order does not name exactly the photos the listing has now",
    type: ApiErrorDto,
  })
  reorder(
    @Param("id", ParseIdPipe) id: string,
    @Body() dto: PhotoOrderDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<ListingPhoto[]> {
    return this.photoService.reorder(id, dto, user);
  }

  @Post("photos/:id/uploaded")
  @HttpCode(HttpStatus.NO_CONTENT)
  @Roles(Role.USER, Role.ADMIN)
  @ApiOperation({
    summary: "Say that a photo's file is uploaded, for it to be prepared",
  })
  @ApiNoContentResponse()
  @ApiNotFoundResponse(NO_SUCH_PHOTO)
  markUploaded(
    @Param("id", ParseIdPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<void> {
    return this.photoService.markUploaded(id, user);
  }

  @Delete("photos/:id")
  @HttpCode(HttpStatus.NO_CONTENT)
  @Roles(Role.USER, Role.ADMIN)
  @ApiOperation({ summary: "Remove a photo" })
  @ApiNoContentResponse()
  @ApiNotFoundResponse(NO_SUCH_PHOTO)
  remove(
    @Param("id", ParseIdPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<void> {
    return this.photoService.remove(id, user);
  }

  /**
   * Kept for good by whoever asked: another photo is another id, so what an address shows
   * never changes. The header is set once there is something to keep, so a refusal is not.
   */
  @Get("photos/:id/:file")
  @Public()
  @Throttle(PHOTO_READS)
  @ApiOperation({ summary: "A photo as visitors are served it" })
  @ApiParam({ name: "file", enum: PHOTO_FILES })
  @ApiProduces("image/avif", "image/webp")
  @ApiOkResponse({
    schema: { type: "string", format: "binary" },
  })
  @ApiNotFoundResponse({
    description: "The photo does not exist, or is not ready to be shown",
    type: ApiErrorDto,
  })
  async read(
    @Param("id", ParseIdPipe) id: string,
    @Param("file", new ZodValidationPipe(photoFileSchema)) file: PhotoFile,
    @Res({ passthrough: true }) response: Response,
  ): Promise<StreamableFile> {
    const { body, sizeBytes } = await this.photoService.read(id, file);
    const format = file.split(".")[1] as PhotoFormat;

    response.setHeader("Cache-Control", "public, max-age=31536000, immutable");

    return new StreamableFile(body, {
      type: `image/${format}`,
      length: sizeBytes,
    });
  }
}
