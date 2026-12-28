import { createZodDto } from "nestjs-zod";
import {
  createPhotoSchema,
  listingPhotoListSchema,
  photoOrderSchema,
  photoUploadSchema,
} from "@repo/contracts";
import { EXAMPLE_ID, withExample } from "../../../common/api-example";

export class CreatePhotoDto extends createZodDto(
  withExample(createPhotoSchema, {
    contentType: "image/jpeg",
    sizeBytes: 2_400_000,
  }),
) {}

export class PhotoOrderDto extends createZodDto(
  withExample(photoOrderSchema, { photoIds: [EXAMPLE_ID.photo] }),
) {}

export class PhotoUploadDto extends createZodDto(photoUploadSchema) {}

export class ListingPhotoListDto extends createZodDto(listingPhotoListSchema) {}
