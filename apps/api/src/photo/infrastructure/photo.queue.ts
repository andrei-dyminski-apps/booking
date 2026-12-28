import { InjectQueue } from "@nestjs/bullmq";
import {
  Injectable,
  Logger,
  type OnApplicationBootstrap,
} from "@nestjs/common";
import { type Job, Queue } from "bullmq";
import { DISPOSABLE, registerSweep } from "../../common/job-options";
import { RedisOutage } from "../../common/redis-outage";
import { PhotoJobs } from "../application/ports/photo-jobs";

export const PHOTO_QUEUE = "photos";

export const PROCESS_PHOTO_JOB = "process-photo";

export const SWEEP_PHOTOS_JOB = "sweep-photos";

const SWEEP_INTERVAL_MS = 60 * 1000;

const SWEEP_SCHEDULER_ID = "photos-sweep";

export type ProcessPhotoJobData = { photoId: string };

export type SweepPhotosJobData = Record<string, never>;

export type PhotoJobData = ProcessPhotoJobData | SweepPhotosJobData;

/** What the worker is handed: the name decides the data. */
export type PhotoJob =
  | Job<ProcessPhotoJobData, void, typeof PROCESS_PHOTO_JOB>
  | Job<SweepPhotosJobData, void, typeof SWEEP_PHOTOS_JOB>;

@Injectable()
export class PhotoQueue extends PhotoJobs implements OnApplicationBootstrap {
  private readonly logger = new Logger(PhotoQueue.name);

  private readonly redisOutage = new RedisOutage(
    this.logger,
    `The ${PHOTO_QUEUE} queue`,
  );

  constructor(
    @InjectQueue(PHOTO_QUEUE) private readonly queue: Queue<PhotoJobData>,
  ) {
    super();
    queue.on("error", (error) => {
      this.redisOutage.report(error, queue.getBackend());
    });
  }

  /** Not awaited: a Redis that is slow must not hold the API's boot open. */
  onApplicationBootstrap(): void {
    void registerSweep<PhotoJob["name"]>(
      this.queue,
      this.logger,
      {
        schedulerId: SWEEP_SCHEDULER_ID,
        name: SWEEP_PHOTOS_JOB,
        every: SWEEP_INTERVAL_MS,
      },
      `Could not register the ${SWEEP_PHOTOS_JOB} schedule — removed photos will stay in the bucket`,
    );
  }

  /**
   * One job per photo, so the sweep queueing one that still waits or runs is the same job.
   * The tries are for a bucket that does not answer, a growing pause between them; when they
   * run out the sweep starts them again.
   */
  async process(photoId: string): Promise<void> {
    try {
      await this.queue.add(
        PROCESS_PHOTO_JOB,
        { photoId },
        {
          jobId: `photo-${photoId}`,
          attempts: 8,
          backoff: { type: "exponential", delay: 5_000 },
          ...DISPOSABLE,
        },
      );
    } catch (error) {
      this.logger.warn(
        `Could not queue photo ${photoId}, leaving it to the sweep: ${String(error)}`,
      );
    }
  }
}
