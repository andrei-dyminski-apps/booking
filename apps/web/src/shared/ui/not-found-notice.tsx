import { CompassIcon } from "lucide-react";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@repo/ui/components/empty";
import { ROUTES } from "../config";
import { ButtonLink } from "./button-link";

/**
 * The screen of an address with nothing behind it: what `notFound()` renders, and what a
 * listing's page renders itself where the document has to carry it.
 */
export const NotFoundNotice = () => (
  <Empty className="border">
    <EmptyHeader>
      <EmptyMedia variant="icon">
        <CompassIcon />
      </EmptyMedia>
      <EmptyTitle>There is nothing at this address</EmptyTitle>
      <EmptyDescription>
        The page may have been taken down, or the link may be mistyped.
      </EmptyDescription>
    </EmptyHeader>
    <EmptyContent>
      <ButtonLink href={ROUTES.catalogue}>Browse the stays</ButtonLink>
      <ButtonLink href={ROUTES.home} variant="ghost">
        Back to the start
      </ButtonLink>
    </EmptyContent>
  </Empty>
);
