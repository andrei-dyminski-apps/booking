import { Module } from "@nestjs/common";
import { BookingModule } from "../booking/booking.module";
import { NotificationModule } from "../notification/notification.module";
import { PhotoModule } from "../photo/photo.module";
import { PrismaModule } from "../prisma/prisma.module";
import { ListingController } from "./listing.controller";
import { ListingRepository } from "./listing.repository";
import { ListingService } from "./listing.service";

@Module({
  // BookingModule for its repository alone: the availability of a listing is read from the
  // bookings against it, and that query belongs to the repository that owns those rows.
  // PhotoModule for its storage: the edit form offers an upload only where there is one.
  imports: [PrismaModule, BookingModule, NotificationModule, PhotoModule],
  controllers: [ListingController],
  providers: [ListingService, ListingRepository],
  // ReviewService asks it whether a listing is still offered before answering for its
  // reviews — "still offered" is `STILL_OFFERED`, and this class is where it is spelled.
  exports: [ListingRepository],
})
export class ListingModule {}
