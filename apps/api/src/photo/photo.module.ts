import { BullModule } from "@nestjs/bullmq";
import { Module } from "@nestjs/common";
import { PrismaModule } from "../prisma/prisma.module";
import { RealtimeModule } from "../realtime/realtime.module";
import { UnreadModule } from "../unread/unread.module";
import { PhotoProcessingService } from "./application/photo-processing.service";
import { PhotoService } from "./application/photo.service";
import { PhotoJobs } from "./application/ports/photo-jobs";
import { PhotoStorage } from "./application/ports/photo-storage";
import { PhotoProcessor } from "./infrastructure/photo.processor";
import { PHOTO_QUEUE, PhotoQueue } from "./infrastructure/photo.queue";
import { PhotoRepository } from "./infrastructure/photo.repository";
import { photoStorage } from "./infrastructure/s3-photo.storage";
import { PhotoController } from "./presentation/photo.controller";

/**
 * Imports nothing of `ListingModule`, which imports this one: whose a listing is, the
 * repository reads under the lock it takes on the row anyway.
 */
@Module({
  imports: [
    PrismaModule,
    RealtimeModule,
    UnreadModule,
    BullModule.registerQueue({ name: PHOTO_QUEUE }),
  ],
  controllers: [PhotoController],
  providers: [
    PhotoService,
    PhotoProcessingService,
    PhotoRepository,
    PhotoProcessor,
    { provide: PhotoJobs, useClass: PhotoQueue },
    { provide: PhotoStorage, useFactory: photoStorage },
  ],
  // For ListingService: whether the edit form may offer an upload.
  exports: [PhotoStorage],
})
export class PhotoModule {}
