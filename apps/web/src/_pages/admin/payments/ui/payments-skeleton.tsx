import { Skeleton } from "@repo/ui/components/skeleton";
import {
  DEFAULT_SET_ASIDE_LIST,
  SET_ASIDE_LISTS,
  type SetAsideList,
} from "#shared/config";
import {
  ButtonSkeleton,
  FilterToolbarSkeleton,
  PageHeadingSkeleton,
  SkeletonByParam,
  TextSkeleton,
} from "#shared/ui";
import { PAYMENTS_HEADING } from "../lib/payments-heading";
import {
  LIST_DESCRIPTIONS,
  LIST_LABELS,
  STATUS_LABELS,
} from "../lib/payments-search";

/** The wait `app/admin/payments/loading.tsx` draws — every read of the screen is `no-store`. */
export const PaymentsSkeleton = () => (
  <div className="flex flex-col gap-6">
    <PageHeadingSkeleton {...PAYMENTS_HEADING} />

    {/* The tabs and the line saying what the list is. */}
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap gap-2">
        {SET_ASIDE_LISTS.map((list) => (
          <ButtonSkeleton key={list} size="sm">
            {LIST_LABELS[list]}
          </ButtonSkeleton>
        ))}
      </div>
      <SkeletonByParam
        name="list"
        cases={Object.fromEntries(
          SET_ASIDE_LISTS.map((list) => [
            list,
            <ListLine key={list} list={list} />,
          ]),
        )}
      >
        <ListLine list={DEFAULT_SET_ASIDE_LIST} />
      </SkeletonByParam>
    </div>

    <FilterToolbarSkeleton sorted={false} tab="status" />

    <div className="grid gap-4 lg:grid-cols-2">
      {[0, 1, 2, 3].map((index) => (
        <Skeleton key={index} className="h-40 w-full rounded-xl" />
      ))}
    </div>
  </div>
);

/** What the list is, and the two halves the bounced refunds have. */
const ListLine = ({ list }: { list: SetAsideList }) => (
  <>
    <TextSkeleton className="text-sm">{LIST_DESCRIPTIONS[list]}</TextSkeleton>
    {list === "bounced" && (
      <div className="flex flex-wrap gap-2">
        {Object.values(STATUS_LABELS).map((label) => (
          <ButtonSkeleton key={label} size="sm">
            {label}
          </ButtonSkeleton>
        ))}
      </div>
    )}
  </>
);
