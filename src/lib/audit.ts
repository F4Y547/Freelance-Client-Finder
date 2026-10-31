import { db } from "./db"

export async function logAudit(
  userId: string,
  action: string,
  resource: string,
  resourceId?: string,
  details?: Record<string, unknown>,
  ipAddress?: string
) {
  return db.auditLog.create({
    data: {
      userId,
      action,
      resource,
      resourceId,
      details: details ? JSON.stringify(details) : undefined,
      ipAddress,
    },
  })
}
