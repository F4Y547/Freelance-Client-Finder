import type { Prisma } from "@prisma/client"

export const IMPORT_PROVIDER_ID = "import"

/**
 * CSV imports are private prospects; scraped catalog rows are shared. Every
 * query that exposes a Business to an authenticated user must include this
 * predicate so one account cannot read or mutate another account's import.
 */
export function visibleBusinessFilter(userId: string): Prisma.BusinessWhereInput {
  return {
    OR: [
      { providerId: { not: IMPORT_PROVIDER_ID } },
      { ownerId: userId },
    ],
  }
}
