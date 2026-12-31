export async function notify(db, { userId, title, message, bookingId, type = 'booking_status_change' }) {
  if (!userId) return;
  await db.collection('notifications').insertOne({
    userId: String(userId),
    type,
    title,
    message,
    relatedId: bookingId ? String(bookingId) : null,
    relatedType: bookingId ? 'booking' : null,
    read: false,
    createdAt: new Date(),
  });
}
