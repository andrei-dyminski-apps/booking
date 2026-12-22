import { redirect } from "next/navigation";
import { UsersIcon } from "lucide-react";
import { Role } from "@repo/contracts";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@repo/ui/components/empty";
import { leaveCursorOfFirstPage, requireRole } from "#shared/api";
import { ROUTES } from "#shared/config";
import { readerTimeZone } from "#shared/lib";
import {
  NoMatchesNotice,
  PageHeading,
  Pager,
  RefusedSearchNotice,
  StalePageNotice,
} from "#shared/ui";
import { readUsersPage } from "../api/read-users-page";
import { activeFilters, readUsersSearch, usersHref } from "../lib/users-search";
import { UserCard } from "./user-card";
import { UsersToolbar } from "./users-toolbar";

/**
 * Every account on the site, a keyset page at a time, each leading to its own page where
 * it is blocked or reopened. The screen has the stays screen's
 * shape — the filters in the URL, one search at one address, a page that reads `no-store`
 * — because it is the same kind of list.
 */
export const UsersPage = async ({
  searchParams,
}: PageProps<"/admin/users">) => {
  const viewer = await requireRole(Role.ADMIN, ROUTES.adminUsers);
  const { query, errors, values, canonical } = readUsersSearch(
    await searchParams,
  );

  // One search, one address — see `canonical` in `bookings-search.ts`.
  if (canonical !== null) redirect(canonical);

  const [page, zone] = await Promise.all([
    query === null ? null : readUsersPage(query),
    readerTimeZone(),
  ]);
  const staleCursor = query !== null && page === null;
  leaveCursorOfFirstPage(query?.cursor, page, usersHref(values));
  const filters = activeFilters(values);

  return (
    <div className="flex flex-col gap-6">
      <PageHeading
        title="Users"
        description="Every account, newest first. Open one to block it, or see its stays and listings."
      />

      <UsersToolbar values={values} errors={errors} filters={filters} />

      {staleCursor && <StalePageNotice firstPageHref={usersHref(values)} />}

      {page !== null &&
        (page.items.length === 0 ? (
          filters.length > 0 ? (
            <NoMatchesNotice />
          ) : (
            // Unreachable while somebody is signed in to read it, and written anyway: the
            // list is the API's answer, not an assumption about who asked.
            <Empty className="border">
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <UsersIcon />
                </EmptyMedia>
                <EmptyTitle>No accounts</EmptyTitle>
                <EmptyDescription>Nobody has registered yet.</EmptyDescription>
              </EmptyHeader>
            </Empty>
          )
        ) : (
          <ul role="list" className="grid gap-4 *:grid lg:grid-cols-2">
            {page.items.map((user) => (
              <li key={user.id}>
                <UserCard user={user} viewer={viewer} readerTimeZone={zone} />
              </li>
            ))}
          </ul>
        ))}

      {query === null && <RefusedSearchNotice />}

      {page !== null && (
        <Pager
          previousHref={
            page.previousCursor === undefined
              ? null
              : usersHref(values, page.previousCursor)
          }
          nextHref={
            page.nextCursor !== null ? usersHref(values, page.nextCursor) : null
          }
          firstHref={query?.cursor !== undefined ? usersHref(values) : null}
        />
      )}
    </div>
  );
};
