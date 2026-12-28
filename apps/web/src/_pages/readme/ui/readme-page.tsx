import type { Metadata } from "next";
import { ExternalLinkIcon } from "lucide-react";
import { HIGHLIGHTS, HighlightTiles } from "#entities/highlight";
import {
  README_SOURCES,
  REPOSITORY_URL,
  ROUTES,
  SITE_NAME,
  type ReadmeFile,
} from "#shared/config";
import { ButtonLink, PageHeading } from "#shared/ui";
import readme from "../../../../../../README.md";
import api from "../../../../../../docs/api.md";
import authentication from "../../../../../../docs/authentication.md";
import bookingAndPayments from "../../../../../../docs/booking-and-payments.md";
import catalogue from "../../../../../../docs/catalogue.md";
import deployment from "../../../../../../docs/deployment.md";
import development from "../../../../../../docs/development.md";
import frontend from "../../../../../../docs/frontend.md";
import notifications from "../../../../../../docs/notifications.md";
import { readmeSections } from "../lib/readme-sections";
import { ReadmeMarkdown } from "./readme-markdown";

const TITLE = "Under the hood";
const DESCRIPTION = `How ${SITE_NAME} is built: its architecture, the decisions behind it, and how bookings, payments, sessions and deployment work.`;

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: ROUTES.readme },
};

const TEXTS: Record<ReadmeFile, string> = {
  "README.md": readme,
  "docs/api.md": api,
  "docs/authentication.md": authentication,
  "docs/booking-and-payments.md": bookingAndPayments,
  "docs/catalogue.md": catalogue,
  "docs/deployment.md": deployment,
  "docs/development.md": development,
  "docs/frontend.md": frontend,
  "docs/notifications.md": notifications,
};

// The files are text of the build, so they are cut once per server and not per request.
const SECTIONS = README_SOURCES.flatMap(({ file, sections }) =>
  readmeSections(TEXTS[file], sections).map((section) => ({
    ...section,
    file,
  })),
);
const ANCHORS: ReadonlySet<string> = new Set(SECTIONS.map(({ id }) => id));

export const ReadmePage = () => (
  <div className="flex flex-col gap-6">
    <div className="flex flex-wrap items-end justify-between gap-3">
      <PageHeading title={TITLE} description={DESCRIPTION} />
      <ButtonLink
        href={`${REPOSITORY_URL}#readme`}
        target="_blank"
        rel="noopener noreferrer"
        variant="outline"
      >
        Full README on GitHub
        <ExternalLinkIcon aria-hidden />
        <span className="sr-only"> (opens in a new tab)</span>
      </ButtonLink>
    </div>

    <section aria-label="Highlights">
      <HighlightTiles highlights={HIGHLIGHTS} />
    </section>

    <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_14rem]">
      <nav
        aria-labelledby="readme-contents"
        className="flex flex-col gap-2 text-sm lg:sticky lg:top-[calc(var(--app-header-height)+(--spacing(6)))] lg:order-last lg:self-start"
      >
        <h2 id="readme-contents" className="font-medium">
          On this page
        </h2>
        <ul role="list" className="flex flex-col">
          {SECTIONS.filter(({ level }) => level === 2).map(({ id, title }) => (
            <li key={id}>
              <a
                href={`#${id}`}
                className="inline-block py-1 text-muted-foreground hover:text-foreground"
              >
                {title}
              </a>
            </li>
          ))}
        </ul>
      </nav>

      <article className="flex max-w-4xl min-w-0 flex-col gap-4 text-muted-foreground">
        {SECTIONS.map(({ id, title, level, body, file }) => (
          <section key={id} className="flex flex-col gap-4">
            {level === 2 ? (
              <h2
                id={id}
                className="mt-4 border-b pb-2 text-xl font-semibold tracking-tight text-foreground sm:text-2xl"
              >
                {title}
              </h2>
            ) : (
              <h3
                id={id}
                className="mt-2 text-lg font-semibold tracking-tight text-foreground"
              >
                {title}
              </h3>
            )}
            <ReadmeMarkdown file={file} anchors={ANCHORS}>
              {body}
            </ReadmeMarkdown>
          </section>
        ))}
      </article>
    </div>
  </div>
);
