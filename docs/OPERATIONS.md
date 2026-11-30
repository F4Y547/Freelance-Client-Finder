# Operations: backup, recovery, worker, deployment

## Database (PostgreSQL / Neon)

Production uses the pooled `DATABASE_URL` at runtime and `DATABASE_URL_UNPOOLED`
for migrations. No SQLite file is involved.

### Backup

```powershell
.\deploy\backup-db.cmd          # keeps the last 30 archives (pg_dump -Fc)
.\deploy\backup-db.cmd 90       # keep 90 instead
```

Requires `pg_dump` on `PATH` (or set `PG_DUMP=C:\path\to\pg_dump.exe`).
Archives are written to `deploy/backups/clientfinder-<timestamp>.dump`.
The connection string is never logged.

### Restore

```powershell
$env:PGRESTORE_SRC = "deploy\backups\clientfinder-20261130-120000.dump"
.\deploy\restore-db.cmd
```

Restore is **destructive to the target database**: it drops and recreates the
`public` schema before restoring. The script refuses to run unless
`CONFIRM_RESTORE=YES` is also set, and it never touches the source archive.

```powershell
$env:CONFIRM_RESTORE = "YES"
.\deploy\restore-db.cmd
```

Rollback path: keep the pre-change archive from `deploy/backups`, restore it
with the commands above, then run `npx prisma migrate deploy` to bring the
schema in line with the code version you rolled back to.

### Migrations

```bash
npx prisma migrate deploy     # CI and production
npm run db:push               # convenience for a local, disposable DB only
```

## Background worker

`npm run worker` runs campaign scheduling, recurring discovery and follow-up
processing. It does **not** require Docker. With `REDIS_URL` set, jobs are
distributed across workers through a Redis list; without it, the worker polls
the database every 30 seconds on that single instance.

## Deployment verification

```bash
npm ci
npx prisma migrate deploy
npm run lint
npm test
npm run build
npm start                    # or: deploy\start-prod.cmd on Windows
npm run worker               # separate long-lived process
```

The Next.js app needs only Node.js and PostgreSQL. Docker is required only for
the optional Google Maps scraper (`npm run scraper:up`) and is not part of the
web/worker runtime.

## Environment

All credentials stay in environment variables / `.env` (gitignored). See
`.env.example` for the full list, including optional `REDIS_URL`, OAuth client
credentials and the payment provider keys. No secrets are stored in the
repository.
