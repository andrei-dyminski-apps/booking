import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
} from "@nestjs/common";
import {
  LISTING_ADDRESS_CONFIRMATION_REQUIRED,
  RATE_UNDER_NON_REFUNDABLE_POLICY,
  Role,
  type AvailabilityQuery,
  type CreateListingInput,
  type EditableListing,
  type Listing,
  type ListingAvailability,
  type ListingDetail,
  type ListingPage,
  type ListingQuery,
  type UpdateListingInput,
} from "@repo/contracts";
import type { AuthenticatedUser } from "../auth/auth.types";
import { ownsOrIsAdmin } from "../auth/ownership";
import { BookingRepository } from "../booking/infrastructure/booking.repository";
import { apiException } from "../common/api-exception";
import { pageCursors, readPageCursor, seekPage } from "../common/paging";
import { NotificationService } from "../notification/notification.service";
import { PhotoStorage } from "../photo/application/ports/photo-storage";
import { decodeCursor, encodeCursor } from "./catalogue-cursor";
import { listingNotFound } from "./listing-not-found";
import {
  ListingAddressConfirmationRequiredError,
  ListingChangedError,
  ListingLocationLockedError,
  OwnerNotFoundError,
  RateUnderNonRefundablePolicyError,
  type LocationLockReason,
} from "./listing.errors";
import { sessionNotFound } from "../common/session-errors";
import { ListingRepository, type ListingUpdate } from "./listing.repository";

/**
 * One sentence per refusal. A booking ever made fixes the city and the country, and the way
 * to a different property is a new listing. A guest still to arrive is due at the street
 * address: support (an admin) can correct it for the same property.
 */
const LOCATION_LOCKED_MESSAGES: Record<LocationLockReason, string> = {
  place:
    "This listing has been booked, so its city and country cannot change. Create a new listing for a different property",
  address:
    "Guests with upcoming stays are due at this check-in address. Contact support to correct it",
};
/**
 * Which roles may reach these methods at all is decided before them, by RolesGuard on the
 * controller. What is left here is the part a guard cannot answer: whether the row the
 * caller named is theirs.
 */
@Injectable()
export class ListingService {
  constructor(
    private readonly listingRepository: ListingRepository,
    // The availability of a listing is a question about the stays taken against it, and
    // the rows are bookings: the query and the date mapping stay in the repository that
    // owns them rather than being written a second time in this module.
    private readonly bookingRepository: BookingRepository,
    private readonly notificationService: NotificationService,
    private readonly photoStorage: PhotoStorage,
  ) {}

  /**
   * The catalogue. The filters and the ordering are the client's, the cursor is this API's
   * own — an unreadable one is a `400` rather than a silent first page, because a client
   * that got it from `nextCursor` cannot produce a broken one, and answering a different
   * question than the one asked is worse than saying so.
   *
   * `nextCursor` is issued from the last row of the page and only when there is another
   * page: a cursor on the last page would invite one more request for an empty list. It
   * carries the sort it was issued under, so the page after it is the next page of the
   * same list.
   */
  async findPage(query: ListingQuery): Promise<ListingPage> {
    const { page, cursor } = await seekPage(
      readPageCursor(query.cursor, query.sort, decodeCursor),
      (at) => this.listingRepository.findPage(query, at),
    );

    return {
      items: page.items,
      ...pageCursors(page, cursor, (row) => encodeCursor(row, query.sort)),
    };
  }

  /**
   * When the listing is taken, for the window a calendar asks about. A retired listing
   * answers 404 here like everywhere else: its nights are not free, they are not offered.
   */
  async availability(
    id: string,
    window: AvailabilityQuery,
  ): Promise<ListingAvailability> {
    const listing = await this.getListing(id);

    return {
      listingId: listing.id,
      from: window.from,
      to: window.to,
      booked: await this.bookingRepository.findActiveRanges(listing.id, window),
    };
  }

  /** The owner's dashboard: their own listings, whether or not anything is booked on them. */
  findByOwner(ownerId: string): Promise<Listing[]> {
    return this.listingRepository.findByOwner(ownerId);
  }

  /** The listing with the exceptions to its price — what its own page needs to quote a stay. */
  async findOne(id: string): Promise<ListingDetail> {
    const listing = await this.listingRepository.findDetailById(id);

    if (listing === null) {
      throw listingNotFound(id);
    }

    return listing;
  }

  /**
   * The listing with its private address, for the form that edits it: its owner's, or any
   * listing to an admin — the two who may `PATCH` it. Anybody else is answered `404` rather
   * than the `PATCH`'s `403`: the address is what this read adds to the public one, and
   * the screen that asks is the owner's own section, where somebody else's row is not there
   * to be found.
   */
  async findEditable(
    id: string,
    user: AuthenticatedUser,
  ): Promise<EditableListing> {
    const listing = await this.listingRepository.findEditable(
      id,
      user.role === Role.ADMIN ? undefined : user.id,
    );

    if (listing === null) throw listingNotFound(id);

    return { ...listing, photoUploads: this.photoStorage.enabled };
  }

  /** An account erased since its token was signed is an ended session, as at `/auth/me`. */
  async create(ownerId: string, input: CreateListingInput): Promise<Listing> {
    try {
      return await this.listingRepository.create(ownerId, input);
    } catch (error) {
      if (error instanceof OwnerNotFoundError) throw sessionNotFound();

      throw error;
    }
  }

  async update(
    id: string,
    input: UpdateListingInput,
    user: AuthenticatedUser,
  ): Promise<Listing> {
    const canCorrectBookedAddress = user.role === Role.ADMIN;
    const includeRetired =
      canCorrectBookedAddress &&
      input.address !== undefined &&
      Object.keys(input).every(
        (key) => key === "address" || key === "expectedUpdatedAt",
      );
    const current = await this.getListing(id, { includeRetired });
    this.assertMayManage(current, user);

    let updated: ListingUpdate | null;

    try {
      updated = await this.listingRepository.update(id, input, {
        canCorrectBookedAddress,
        includeRetired,
        ownerToNotify: current.ownerId === user.id ? null : current.ownerId,
      });
    } catch (error) {
      // Saved by somebody else since the caller read it: writing this copy over theirs
      // would undo a change nobody on this side has seen.
      if (error instanceof ListingChangedError) {
        throw apiException(
          ConflictException,
          "LISTING_CHANGED",
          "The listing was changed since you opened it. Reload the page to see the latest version",
        );
      }

      if (error instanceof ListingLocationLockedError) {
        throw apiException(
          ConflictException,
          "LISTING_LOCATION_LOCKED",
          LOCATION_LOCKED_MESSAGES[error.reason],
        );
      }

      // A street address stays true of one city: moving the listing without saying what
      // becomes of it would send guests to a street in the old place.
      if (error instanceof ListingAddressConfirmationRequiredError) {
        throw apiException(
          BadRequestException,
          "LISTING_ADDRESS_CONFIRMATION_REQUIRED",
          LISTING_ADDRESS_CONFIRMATION_REQUIRED,
        );
      }

      // A policy or a discount the contract passed on its own, refused beside the other
      // half already on the row — in the contract's words, as if the body had named both.
      if (error instanceof RateUnderNonRefundablePolicyError) {
        throw apiException(
          BadRequestException,
          "RATE_UNDER_NON_REFUNDABLE_POLICY",
          RATE_UNDER_NON_REFUNDABLE_POLICY,
        );
      }

      throw error;
    }

    // Retired between the read above and this update, by its owner or an admin.
    if (updated === null) {
      throw listingNotFound(id);
    }

    const { listing, notices } = updated;

    await Promise.all(
      notices.map(({ userId, created }) =>
        this.notificationService.publishCreated(userId, created),
      ),
    );

    return listing;
  }

  /**
   * Retires the listing rather than deleting the row, and the stays are the reason. A
   * booking names where it was, so the row has to outlive the offer — the FK is
   * `Restrict` and would refuse the delete outright, which used to reach the owner as a
   * `409` that anyone with one finished stay in their history could never get past. What
   * the owner asks for is that the listing stops being offered, and that is what happens:
   * it leaves the catalogue, leaves their dashboard, answers 404 and takes no new
   * bookings, while the stays already taken against it keep their record.
   *
   * Nothing else is protected by this, and that is the trade: the FK can no longer refuse
   * a booking against a retired listing, because the row is still there. The pre-flight
   * check in `BookingService.create` is the only thing standing there now, and phase 4 is
   * where it becomes atomic — the transaction that locks the listing row to settle
   * overlapping stays is the same one that has to see `deletedAt`.
   */
  async remove(id: string, user: AuthenticatedUser): Promise<void> {
    this.assertMayManage(await this.getListing(id), user);

    // The race the read above cannot close: another admin, or its owner in a second tab,
    // retired the listing first.
    if (!(await this.listingRepository.softDelete(id))) {
      throw listingNotFound(id);
    }
  }

  private async getListing(
    id: string,
    options?: { includeRetired: boolean },
  ): Promise<Listing> {
    const listing = await this.listingRepository.findById(id, options);

    if (listing === null) {
      throw listingNotFound(id);
    }

    return listing;
  }

  /**
   * 404 first, then 403: the listing catalogue is readable by every signed-in user, so
   * saying "this one exists but is not yours" reveals nothing the caller could not have
   * read from `GET /listings` a moment earlier.
   */
  private assertMayManage(listing: Listing, user: AuthenticatedUser): void {
    if (!ownsOrIsAdmin(user, listing.ownerId)) {
      throw apiException(
        ForbiddenException,
        "LISTING_NOT_OWNED",
        "This listing belongs to another owner",
      );
    }
  }
}
