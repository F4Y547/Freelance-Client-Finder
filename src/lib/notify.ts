import { db } from "./db"

export async function createNotification(
  userId: string,
  type: string,
  title: string,
  body: string
) {
  try {
    await db.notification.create({
      data: { userId, type, title, body },
    })
  } catch (e) {
    console.error("Failed to create notification:", e)
  }
}
