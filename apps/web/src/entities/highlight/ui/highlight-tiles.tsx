import Link from "next/link";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@repo/ui/components/card";
import { ROUTES } from "#shared/config";
import type { Highlight } from "../model/highlights";

/** Highlights as tiles, each leading to its section of `/readme`. */
export const HighlightTiles = ({
  highlights,
}: {
  highlights: readonly Highlight[];
}) => (
  <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
    {highlights.map(({ title, description, section, icon: Icon }) => (
      <Link
        key={title}
        href={ROUTES.readmeSection(section)}
        className="flex rounded-xl ring-ring/50 transition-shadow duration-200 outline-none hover:ring-3 focus-visible:ring-3"
      >
        <Card className="w-full">
          <CardHeader className="flex items-center gap-3">
            <span
              aria-hidden
              className="grid size-8 shrink-0 place-items-center rounded-lg bg-muted"
            >
              <Icon className="size-4" />
            </span>
            <CardTitle>{title}</CardTitle>
          </CardHeader>
          <CardContent>
            <CardDescription>{description}</CardDescription>
          </CardContent>
        </Card>
      </Link>
    ))}
  </div>
);
