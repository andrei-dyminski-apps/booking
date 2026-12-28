import { OnWorkerEvent, Processor, WorkerHost } from "@nestjs/bullmq";
import { Logger } from "@nestjs/common";
import { logJobFailure, unknownJob } from "../../common/job-failure";
import { RedisOutage } from "../../common/redis-outage";
import { PhotoProcessingService } from "../application/photo-processing.service";
import {
  PHOTO_QUEUE,
  PROCESS_PHOTO_JOB,
  SWEEP_PHOTOS_JOB,
  type PhotoJob,
} from "./photo.queue";

/**
 * One at a time per instance: a photo at the limits takes a couple of hundred megabytes
 * while it is decoded, more than the rest of the API together (`docs/development.md`).
 */
const WORKER_CONCURRENCY = 1;

@Processor(PHOTO_QUEUE, { concurrency: WORKER_CONCURRENCY })
export class PhotoProcessor extends WorkerHost {
  private readonly logger = new Logger(PhotoProcessor.name);

  private readonly redisOutage = new RedisOutage(
    this.logger,
    `The ${PHOTO_QUEUE} worker`,
  );

  constructor(private readonly photoProcessingService: PhotoProcessingService) {
    super();
  }

  async process(job: PhotoJob): Promise<void> {
    const { name, data } = job;

    switch (name) {
      case PROCESS_PHOTO_JOB:
        await this.photoProcessingService.process(data.photoId);

        return;
      case SWEEP_PHOTOS_JOB:
        await this.photoProcessingService.sweep();

        return;
      default:
        unknownJob(name);
    }
  }

  @OnWorkerEvent("failed")
  onFailed(job: PhotoJob | undefined, error: Error): void {
    logJobFailure(this.logger, job, error);
  }

  /** Registered with the worker as it is created, so not one error reaches stderr. */
  @OnWorkerEvent("error")
  onError(error: Error): void {
    this.redisOutage.report(error, this.worker.getBackend());
  }
}
