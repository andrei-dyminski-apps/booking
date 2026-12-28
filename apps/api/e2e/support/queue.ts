import { getQueueToken } from "@nestjs/bullmq";
import type { INestApplication } from "@nestjs/common";
import type { Queue } from "bullmq";
import type { App } from "supertest/types";
import { BOOKING_EXPIRY_QUEUE } from "../../src/booking/infrastructure/booking-expiry.queue";
import { PAYMENT_EVENT_QUEUE } from "../../src/payment/infrastructure/payment-event.queue";
import { HOST_PAYOUT_QUEUE } from "../../src/payout/infrastructure/host-payout.queue";
import { PHOTO_QUEUE } from "../../src/photo/infrastructure/photo.queue";
import { PUSH_QUEUE } from "../../src/push/application/ports/push-jobs";
import { MailOutboxRelay } from "../../src/mail/infrastructure/mail-outbox.relay";
import { MailProcessor } from "../../src/mail/infrastructure/mail.processor";

/**
 * The e2e specs share one Redis as they share one database. A booking's hold-expiry job is
 * delayed 15 minutes and keyed by the (fresh) booking id (`hold-<id>`), so a leftover from
 * a previous run is harmless — but it still piles up in Redis. Draining the queue before
 * each test keeps that clean, the same intent as `resetDatabase`.
 */
export async function resetQueue(app: INestApplication<App>): Promise<void> {
  await bookingExpiryQueue(app).obliterate({ force: true });
  const { worker } = app.get(MailProcessor);
  await worker.pause();
  try {
    // The database has been reset. Let any handoff already in flight settle.
    await app.get(MailOutboxRelay).sweep();
    await app.get<Queue>(getQueueToken("mail")).obliterate();
  } finally {
    await worker.resume();
  }
  // A confirmed stay schedules its host's payout days ahead; those pile up the same way.
  await app
    .get<Queue>(getQueueToken(HOST_PAYOUT_QUEUE))
    .obliterate({ force: true });
  await app
    .get<Queue>(getQueueToken(PAYMENT_EVENT_QUEUE))
    .obliterate({ force: true });
  await app.get<Queue>(getQueueToken(PHOTO_QUEUE)).obliterate({ force: true });
  await app.get<Queue>(getQueueToken(PUSH_QUEUE)).obliterate({ force: true });
}

/** The queue itself, for the spec that drives a job rather than the API in front of it. */
export function bookingExpiryQueue(app: INestApplication<App>): Queue {
  return app.get<Queue>(getQueueToken(BOOKING_EXPIRY_QUEUE));
}
