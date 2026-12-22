import type { ReactNode } from "react";
import { FieldError } from "@repo/ui/components/field";
import { cn } from "@repo/ui/lib/utils";
import { fieldMessages } from "../lib";
import { CONTENT_FRAME_EDGE } from "./content-frame";
import { FilterChips, type FilterChip } from "./filter-chips";
import { StickyToolbar } from "./sticky-toolbar";
import { ToolbarHeightScript } from "./toolbar-height-script";

export const FilterToolbar = ({
  children,
  filters,
  clearHref,
  errors,
  controlsClassName,
}: {
  children: ReactNode;
  filters: FilterChip[];
  clearHref: string | null;
  errors: string[];
  controlsClassName?: string;
}) => (
  <>
    <StickyToolbar
      className={cn(
        CONTENT_FRAME_EDGE,
        "sticky top-(--app-header-height) z-20 flex flex-col gap-2 border-b border-transparent bg-background py-2 data-stuck:border-border",
      )}
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <div
          className={cn(
            "flex min-w-0 flex-wrap items-center gap-2",
            controlsClassName,
          )}
        >
          {children}
        </div>
        <FilterChips filters={filters} clearHref={clearHref} />
      </div>

      <FieldError errors={fieldMessages(errors)} />
    </StickyToolbar>
    <ToolbarHeightScript />
  </>
);
