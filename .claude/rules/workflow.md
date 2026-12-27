# Way of working

## Order of work on a task

1. First read the existing code next to the place being changed — style, naming and approach come from the neighbouring files, not from general habits.
2. Change the minimum necessary. Do not refactor things nobody asked about along the way.
3. After the changes, run from the root:

```sh
pnpm lint
pnpm check-types
```

For changes in `apps/api`, additionally `pnpm test`.

Run `pnpm test:e2e` yourself whenever a change can reach the database, the queue or the HTTP surface — do not hold back or ask first. The database it wipes is the local development one from `docker-compose.yml`, which holds only demo data the seed writes back (`pnpm --filter @repo/api db:seed`). This does not extend to a reset the Prisma CLI guards (see "Resetting the local dev database" in `apps/api/CLAUDE.md`), nor to any deployed database.

Run `pnpm test:browser` the same way whenever a change can reach a screen — anything in `apps/web`, `@repo/ui` or `@repo/contracts`, or an API answer a page reads. It starts and wipes only a stack of its own (the Compose project `booking-e2e`), never the development one, and needs Docker.

4. Code formatting is done by `pnpm lint:fix` from the root — Prettier is wired into ESLint through the `prettier/prettier` rule. `pnpm format` remains for `.md`, which ESLint does not parse. Do not align code by hand and do not argue with Prettier.

## Style

- The language of code, names and comments is English. Comments only where the "why" is not obvious; do not retell the code.
- The rule covers comments in every file of the repository, not only `.ts`/`.tsx`: `docker-compose.yml`, `.env.example`, `.gitignore`, `schema.prisma`, the ESLint and tsup configs are English too.
- Strings addressed to a developer are English as well: test descriptions in `it(...)`/`describe(...)` and the fixtures next to them, Nest exception messages, error texts in the `@repo/contracts` schemas, the output of scripts such as the seed and the demo data it writes.
- Documentation is English: every `README.md`, `CLAUDE.md`, `docs/`, this file and the rest of `.claude/`.
- **The whole repository is English, the interface included.** Labels, headings, button texts, `aria-label`s and the `lang` of the document in `apps/web` are English too — there is no Russian anywhere in the tree. That also keeps one language on both sides of the wire: messages from the `@repo/contracts` schemas and from API exceptions reach the interface as they are.
- When i18n appears, Russian comes back as a translation catalogue, not as a string typed into a component.
- The conversation with the user is in Russian — it is not part of the tree. Commit messages follow "Git" below.
- TypeScript strict in every package, `apps/api` included: no `any`, no `@ts-ignore`, no `!` to silence `noUncheckedIndexedAccess`. If a type is not inferred — describe it explicitly.
- Do not add new dependencies without need; first check whether something suitable is already in the repository.
- A dependency that is added goes in at its latest published version, checked against the npm registry at the time (`npm view <pkg> version`, or the package page on npmjs.com) rather than taken from memory or from an older example — the latest one at least a day old: pnpm's `minimumReleaseAge` (1 day by default) refuses a younger release, in the lockfile too, so `npm view <pkg> time` decides between the newest two. The same holds for its companion packages (`@types/*`, a framework adapter), which have to agree with it. A version is held back only for a reason written down next to it — `@nestjs/bullmq` pinned to `11.x` in `apps/api/CLAUDE.md` is the model.
- Date arithmetic goes through `date-fns` v4, with the zone passed as the `in` option (`{ in: tz("UTC") }` from `@date-fns/tz` for the contract's `YYYY-MM-DD` days): `parseISO`, `addDays`, `eachDayOfInterval`, `differenceInCalendarDays`, `getISODay`, `format(day, "yyyy-MM-dd")`. Do not hand-roll it with `86_400_000`, `Date.parse(...T00:00:00.000Z)`, `toISOString().slice(0, 10)` or a `getUTCDay` shift.

## Git

- The main branch is `main`. Work happens in a separate branch off `main`, and the PR is opened into it.
- Commit and push only when explicitly asked.
- One commit is one meaningful change. Every commit message is written in the style of the existing history (`git log`): English, lowercase, a numbered list with one line per point — `1) ...`, `2) ...` — and, when the commit brings new functionality, a first line `add features:` above the list. No `Co-Authored-By` or other trailers.

  ```
  add features:
  1) reviews system api
  2) reviews system frontend
  ```

  ```
  1) migrate railway config from railway.json to railway.ts (IaC)
  2) start api with plain node instead of pnpm start
  ```

- A pull request's title and description carry no attribution to an AI tool either: no `Generated with Claude Code` line, no robot emoji, no `Co-Authored-By`.
- Do not commit `.env` or the contents of `dist/`, `.next/`, `.turbo/`, `coverage/`.

## Documentation

When commands, environment variables or the set of packages change — update the file of `docs/` that holds them and `CLAUDE.md` in the same change.

The root `README.md` is the pitch: what the project is, its architecture and decisions, how to try it and start it. Everything longer is in one file of `docs/`, listed in the README's "Documentation" table — environment variables in `docs/configuration.md`, the shared commands in `docs/development.md` — and nowhere else. A new subject goes into the file it belongs to, not back into the README. Package READMEs are short: purpose, links to those and only what is specific to the package. Do not duplicate the shared instructions in them — those drift apart first.
