import { MailModule } from "./mail/mail.module";
import { BullModule } from "@nestjs/bullmq";
import { Module } from "@nestjs/common";
import { APP_FILTER, APP_GUARD, APP_PIPE } from "@nestjs/core";
import { ThrottlerGuard, ThrottlerModule } from "@nestjs/throttler";
import { SentryModule } from "@sentry/nestjs/setup";
import { LoggerModule } from "nestjs-pino";
import { ZodValidationPipe } from "nestjs-zod";
import { AccountModule } from "./account/account.module";
import { ApiErrorFilter } from "./common/api-error.filter";
import { AppController } from "./app.controller";
import { AppService } from "./app.service";
import { AuthModule } from "./auth/auth.module";
import { JwtAuthGuard } from "./auth/guards/jwt-auth.guard";
import { RolesGuard } from "./auth/guards/roles.guard";
import { BookingModule } from "./booking/booking.module";
import { loggerParams } from "./common/logging";
import { requireRedisUrl } from "./common/redis-url";
import { API_WIDE } from "./common/throttle";
import { ConversationModule } from "./conversation/conversation.module";
import { EventsModule } from "./events/events.module";
import { HealthModule } from "./health/health.module";
import { ListingModule } from "./listing/listing.module";
import { LookupModule } from "./lookup/lookup.module";
import { NotificationModule } from "./notification/notification.module";
import { PaymentModule } from "./payment/payment.module";
import { PayoutModule } from "./payout/payout.module";
import { PhotoModule } from "./photo/photo.module";
import { PushModule } from "./push/push.module";
import { ReviewModule } from "./review/review.module";
import { UserModule } from "./user/user.module";
import { WaitlistModule } from "./waitlist/waitlist.module";

@Module({
  imports: [
    SentryModule.forRoot(),
    // The structured logger and the request log — see `loggerParams`.
    LoggerModule.forRoot(loggerParams()),
    // A ceiling per address for the whole API: this one only keeps a single client from
    // monopolising the service. What a route actually needs lives next to it, in both
    // directions — @Throttle in AuthController tightens it to 10 where an attempt costs
    // 64 MB of argon2, and in ListingController it widens it for the three public reads,
    // whose address is the frontend's rather than a visitor's once they are cached there.
    ThrottlerModule.forRoot({
      throttlers: [API_WIDE],
    }),
    // Backs the delayed job that releases an unpaid hold. No fallback URL, the same rule
    // as the JWT secrets and DATABASE_URL: a missing REDIS_URL stops the process at boot.
    // Read in a factory rather than in the decorator argument, because the argument is
    // evaluated when this file is imported: the throw would then be an import error, and
    // every spec that so much as mentions AppModule would fail before Nest is involved.
    BullModule.forRootAsync({
      useFactory: () => ({ connection: { url: requireRedisUrl() } }),
    }),
    AccountModule,
    AuthModule,
    BookingModule,
    ConversationModule,
    EventsModule,
    HealthModule,
    MailModule,
    ListingModule,
    LookupModule,
    NotificationModule,
    PaymentModule,
    PayoutModule,
    PhotoModule,
    PushModule,
    ReviewModule,
    UserModule,
    WaitlistModule,
  ],
  controllers: [AppController],
  providers: [
    AppService,
    // Validates bodies and params against the @repo/contracts schemas on every route.
    { provide: APP_PIPE, useClass: ZodValidationPipe },
    // Puts a `code` on every refusal an HttpException turns into — see ApiErrorFilter.
    { provide: APP_FILTER, useClass: ApiErrorFilter },
    // Order matters: guards run in the order they are registered, and the limiter has to
    // answer 429 before JwtAuthGuard verifies anything — an unauthenticated flood of
    // /auth/login is otherwise a flood of argon2 hashes, 64 MB of memory each.
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    // Closes every route by default; @Public() is what opens one.
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    // After it, and for the same reason the limiter comes first: this one reads the user
    // JwtAuthGuard put on the request. It does nothing until a route carries @Roles().
    { provide: APP_GUARD, useClass: RolesGuard },
  ],
})
export class AppModule {}
