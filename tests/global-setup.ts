// The test database is a disposable Postgres database supplied through
// TEST_DATABASE_URL. Its schema is provisioned by `prisma migrate deploy`
// before Jest starts; tests clean rows themselves via resetDb().
export default async function globalSetup() {}
