import type { ReactNode } from "react";
import { MAX_LISTING_PHOTOS } from "@repo/contracts";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@repo/ui/components/card";

/** The card around the photos and around their wait, as wide as the form under it. */
export const PhotosFrame = ({ children }: { children: ReactNode }) => (
  <Card className="mx-auto w-full max-w-xl">
    <CardHeader>
      <CardTitle>Photos</CardTitle>
      <CardDescription>
        Up to {MAX_LISTING_PHOTOS}. The first one is the cover: what the
        catalogue and a shared link show.
      </CardDescription>
    </CardHeader>
    <CardContent className="flex flex-col gap-4">{children}</CardContent>
  </Card>
);
