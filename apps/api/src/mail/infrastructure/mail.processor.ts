import { Processor, WorkerHost, OnWorkerEvent } from "@nestjs/bullmq";
import { Logger, type OnModuleDestroy } from "@nestjs/common";
import { UnrecoverableError, type Job } from "bullmq";
import { addHours } from "date-fns";
import {
  describeJobFailure,
  logJobFailure,
  reportJobFailure,
} from "../../common/job-failure";
import { RedisOutage } from "../../common/redis-outage";
import { RetryLaterError } from "../../common/retry-later.error";
import { MailDeliveryService } from "../application/mail-delivery.service";
import {
  isPermanentMailFailure,
  MailDeferredError,
  mailFailureText,
} from "../application/ports/mail-gateway";
import {
  MAIL_SEND_ATTEMPTS,
  MailAccountDeliveryStopped,
  MailAttemptsExhausted,
  MailRetryExpired,
  mailDeliveryKey,
  type MailAttempt,
  type QueuedMail,
} from "../application/mail-task";
import {
  MailOutboxRepository,
  readMailAttempt,
} from "./mail-outbox.repository";

/**
 * A task the outbox has set aside. `expected` marks the outcomes the mail rules choose on
 * purpose (the retry window closed, account mail stopped), which the outbox records for the
 * admin and Sentry does not need to hear about.
 */
class MailSetAside extends UnrecoverableError {
  constructor(
    reason: string,
    readonly expected: boolean,
  ) {
    super("Mail delivery set aside: " + reason);
  }
}

/**
 * The error a failed send reports to Sentry. A provider's error quotes the recipient, so the
 * report keeps only what `mailFailureText` lets through, with the frames of the error as
 * thrown, so its stack and grouping are still the code that failed.
 */
function mailFailureReport(error: Error): Error {
  const report = new Error(mailFailureText(error));
  report.name = error.name;
  const frames = (error.stack ?? "")
    .split("\n")
    .filter((line) => line.trimStart().startsWith("at "));
  report.stack = [`${report.name}: ${report.message}`, ...frames].join("\n");
  return report;
}

@Processor("mail", { limiter: { max: 10, duration: 1000 } })
export class MailProcessor extends WorkerHost implements OnModuleDestroy {
  private readonly logger = new Logger(MailProcessor.name);
  private readonly outage = new RedisOutage(this.logger, "Mail worker");

  constructor(
    private readonly mailDeliveryService: MailDeliveryService,
    private readonly outbox: MailOutboxRepository,
  ) {
    super();
  }

  async onModuleDestroy() {
    // The worker acknowledges Postgres after the provider returns.
    await this.worker.close();
  }

  async process(job: Job<QueuedMail>) {
    if (!job.id) return;
    if (!job.data.fromOutbox)
      await this.outbox.adopt(
        job.data,
        new Date(job.timestamp),
        Math.max(job.attemptsMade, job.attemptsStarted - 1),
      );
    const attempt = await this.outbox.begin(job.data);
    if (!attempt) return;
    if (attempt.sendAttempts >= MAIL_SEND_ATTEMPTS) {
      return this.setAside(job.data, "Mail delivery attempts exhausted", false);
    }
    // Resend can forget an accepted request once its idempotency window has elapsed.
    if (
      attempt.sendAttempts > 0 &&
      attempt.startedAt &&
      addHours(attempt.startedAt, 24).getTime() <= Date.now()
    ) {
      return this.setAside(job.data, MailRetryExpired.reason, true);
    }

    let delivery: MailAttempt;
    try {
      delivery = readMailAttempt(job.data.id, attempt, job.data.deliveryRound);
    } catch {
      // A fresh payload could differ from one the provider has already accepted.
      return this.setAside(
        job.data,
        "Stored mail delivery could not be read",
        false,
      );
    }

    let emailId: string | void;
    try {
      emailId = await this.mailDeliveryService.deliver(
        job.data,
        mailDeliveryKey(job.data, attempt.providerRetry),
        delivery,
      );
    } catch (error) {
      if (error instanceof MailDeferredError) {
        await this.outbox.defer(job.data, error.retryAt);
        this.logger.warn(
          `Mail deferred until ${error.retryAt.toISOString()} (job ${job.id}, request ${job.data.requestId ?? "background"})`,
        );
        return;
      }
      if (error instanceof RetryLaterError) throw error;
      if (
        error instanceof MailRetryExpired ||
        error instanceof MailAccountDeliveryStopped
      )
        return this.setAside(job.data, error.message, true);

      const exhausted = error instanceof MailAttemptsExhausted;
      const cause = exhausted ? error.cause : error;
      const permanent = isPermanentMailFailure(cause);
      const detail = mailFailureText(cause);
      const reason =
        exhausted && !permanent
          ? "Mail delivery attempts exhausted: " + detail
          : detail;
      if (
        await this.outbox.recordFailure(
          job.data,
          reason,
          permanent || exhausted,
        )
      ) {
        throw new MailSetAside(reason, false);
      }
      throw error;
    }
    await this.outbox.complete(job.data, emailId);
  }

  private async setAside(task: QueuedMail, reason: string, expected: boolean) {
    if (await this.outbox.recordFailure(task, reason, true))
      throw new MailSetAside(reason, expected);
  }

  @OnWorkerEvent("failed") failed(
    job: Job<QueuedMail> | undefined,
    error: Error,
  ) {
    const requestId = job?.data.requestId ?? "background";
    const context = { requestId: job?.data.requestId ?? undefined };
    if (error instanceof UnrecoverableError) {
      if (!(error instanceof MailSetAside && error.expected))
        reportJobFailure(job, error, context);
      this.logger.error(
        `Mail delivery failed (job ${job?.id ?? "unknown"}, request ${requestId}): ${error.message}`,
      );
      return;
    }
    if (error instanceof RetryLaterError) {
      logJobFailure(this.logger, job, error);
      return;
    }
    reportJobFailure(job, mailFailureReport(error), context);
    const logged = new Error(
      `Mail delivery failed (request ${requestId}): ${mailFailureText(error)}`,
    );
    this.logger.error(describeJobFailure(job, logged), logged.stack);
  }

  @OnWorkerEvent("error") error(error: Error) {
    this.outage.report(error, this.worker.getBackend());
  }
}
