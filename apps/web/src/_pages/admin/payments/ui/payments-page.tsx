import { redirect } from "next/navigation";
import { LookupKind, Role } from "@repo/contracts";
import { leaveCursorOfFirstPage, lookupsApi, requireRole } from "#shared/api";
import { lookupOptionText, readerTimeZone } from "#shared/lib";
import {
  PageHeading,
  Pager,
  RefusedSearchNotice,
  StalePageNotice,
} from "#shared/ui";
import { readSetAsidePage } from "../api/read-set-aside";
import {
  activeFilters,
  firstPageHref,
  nextPageHref,
  readPaymentsSearch,
  viewHref,
  type SetAsideView,
} from "../lib/payments-search";
import { ListTabs, StatusTabs } from "./list-tabs";
import { PaymentsToolbar } from "./payments-toolbar";
import { SetAsideItems } from "./set-aside-items";

/** What each list is, said once under the tabs. */
const DESCRIPTIONS: Record<SetAsideView["list"], string> = {
  events:
    "Payment provider events the worker gave up on. Deploy the fix first, then retry: the handlers are safe to run again.",
  bounced:
    "Refunds the guest's bank sent back. The same card refuses them again, so the money goes back another way — record how.",
  "stuck-refunds":
    "Refunds owed to guests — for a cancelled stay, or for the unused nights of one ended early — that stopped retrying. Retrying sends what the stay still owes.",
  "stuck-payouts":
    "Host payouts that stopped retrying. Retrying sends the host's share again.",
};

/**
 * What the money paths set aside for a person, and what an admin does about each of it —
 * the screen the four admin notices lead to. Each tab is its own list of the API, newest
 * first and paged forwards; every read is `no-store`, and every action re-renders the page
 * without the row it handled.
 */
export const PaymentsPage = async ({
  searchParams,
}: PageProps<"/admin/payments">) => {
  const search = readPaymentsSearch(await searchParams);
  const { list, values, errors, view, canonical } = search;

  // Back to the very tab, filters and page after a sign-in, as the admin's listings come
  // back with theirs: a notice links straight to its row. The view's own address, which is
  // also where `canonical` would send it.
  await requireRole(Role.ADMIN, viewHref(search));

  // One view, one address — see `canonical` in `bookings-search.ts`.
  if (canonical !== null) redirect(canonical);

  // A question the contract refuses is not put to the API at all. The names of the rows the
  // id filters name are read beside the list — the chips read them, and so do the boxes.
  const [result, listing, guest, host, zone] = await Promise.all([
    view === null ? null : readSetAsidePage(view),
    lookupsApi.optionOf(LookupKind.listings, values.listingId),
    lookupsApi.optionOf(LookupKind.guests, values.guestId),
    lookupsApi.optionOf(LookupKind.hosts, values.hostId),
    readerTimeZone(),
  ]);
  leaveCursorOfFirstPage(
    search.cursor,
    result?.page ?? null,
    firstPageHref(search),
  );
  const filters = activeFilters(list, values, {
    listing: listing && lookupOptionText(listing),
    guest: guest && lookupOptionText(guest),
    host: host && lookupOptionText(host),
  });

  return (
    <div className="flex flex-col gap-6">
      <PageHeading
        title="Payments"
        description="Money that waits for a person: what the background jobs gave up on, newest first."
      />

      <div className="flex flex-col gap-3">
        <ListTabs current={list} />
        <p className="text-sm text-muted-foreground">{DESCRIPTIONS[list]}</p>
        {list === "bounced" && <StatusTabs values={values} />}
      </div>

      <PaymentsToolbar
        list={list}
        values={values}
        errors={errors}
        filters={filters}
        listing={listing}
        guest={guest}
        host={host}
      />

      {view === null ? (
        <RefusedSearchNotice />
      ) : result === null ? (
        <StalePageNotice firstPageHref={firstPageHref(search)} />
      ) : (
        <>
          <SetAsideItems
            result={result}
            view={view}
            filters={filters}
            zone={zone}
          />
          <Pager
            previousHref={
              result.page.previousCursor === undefined
                ? null
                : nextPageHref(search, result.page.previousCursor)
            }
            nextHref={
              result.page.nextCursor !== null
                ? nextPageHref(search, result.page.nextCursor)
                : null
            }
            firstHref={
              search.cursor !== undefined ? firstPageHref(search) : null
            }
          />
        </>
      )}
    </div>
  );
};
