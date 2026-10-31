# Contributing to ClientFinder

Thanks for considering a contribution. This guide covers the local setup, the standards we
follow, and what a good pull request looks like.

## Before you start

- Search [existing issues](https://github.com/F4Y547/Freelance-Client-Finder/issues) and pull
  requests before opening a new one.
- For a substantial feature, open an issue first so the approach can be agreed before code is
  written.
- For security issues, follow [SECURITY.md](SECURITY.md) instead of opening a public issue.
- By participating, you agree to the [Code of Conduct](CODE_OF_CONDUCT.md).

## Local setup

```bash
git clone https://github.com/F4Y547/Freelance-Client-Finder.git
cd Freelance-Client-Finder
npm install
cp .env.example .env
npm run db:push
npm run dev
```

Set `JWT_SECRET` and `APP_SECRET` in `.env`. The app runs at `http://localhost:3000`.

Optional services:

```bash
npm run scraper:up      # Google Maps scraper on 127.0.0.1:8080
npm run db:seed         # skills, services, categories
npm run db:seed:billing # Free / Pro / Business plans
npm run db:seed:businesses
```

## Development workflow

1. Create a branch from `main`:
   ```bash
   git switch -c feat/short-description
   ```
2. Make the smallest change that solves the problem.
3. Add or update tests for behavior changes.
4. Run the checks below.
5. Open a pull request using the template.

## Checks

```bash
npm run lint
npm test
npm run build
```

For UI changes, also verify the affected flow in a real browser at desktop and mobile widths.
Include before/after screenshots in the pull request.

## Coding standards

- **TypeScript first.** Avoid `any`; prefer explicit types and Zod validation at trust boundaries.
- **Match the existing structure.** Route handlers live in `src/app/api`, shared logic in
  `src/lib`, UI primitives in `src/components/ui`.
- **Authorize every object access server-side.** Do not rely on the UI hiding an action.
- **Validate input with Zod** and return stable JSON errors.
- **Use parameterized Prisma queries** and transactions for multi-step writes.
- **Handle loading, empty, error, and success states** in UI.
- **Keep secrets out of the repo.** Never commit `.env`, cookies, local databases, or logs.
- **Write commit messages that explain why**, not just what. Example:
  `fix: scope scrape jobs to their owner so one user cannot ingest another's results`

## Adding a dependency

Prefer the smallest dependency that solves the problem. In the pull request, explain why the
dependency is needed and what was considered instead. Keep runtime dependencies out of
`devDependencies` and vice versa.

## Database changes

- Update `prisma/schema.prisma`.
- Run `npm run db:push` locally and verify the affected flows.
- Make migrations reversible or document the forward fix.
- Add a test that covers the new relation or constraint.
- Do not commit `prisma/*.db`.

## Pull request checklist

- [ ] One concern per pull request.
- [ ] Tests added or updated.
- [ ] `npm run lint`, `npm test`, and `npm run build` pass.
- [ ] No secrets or local data included.
- [ ] Documentation updated when behavior or configuration changes.
- [ ] UI changes include screenshots and responsive checks.

## Review process

A maintainer will review for correctness, security, scope, and consistency with the existing
architecture. Expect questions about edge cases and failure modes. Small, focused pull requests
move fastest.

## License

By contributing, you agree that your contribution may be used in this repository under the terms
described in [LICENSE](LICENSE).
