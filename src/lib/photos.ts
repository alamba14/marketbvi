// Where a photo lives. Demo: a small JPEG kept in the row ("data:…").
// Real app: a name in the private `photos` bucket ("2026-12/<random>.jpg").
export const PHOTO_BUCKET = "photos";

export const isInlinePhoto = (v: string) => v.startsWith("data:");

/** A fresh, unguessable name for a new photo, grouped by month (America/Tortola). */
export function newPhotoName(now: Date, id: string): string {
  const t = new Date(now.getTime() - 4 * 3600_000); // UTC−4, no DST
  const month = `${t.getUTCFullYear()}-${String(t.getUTCMonth() + 1).padStart(2, "0")}`;
  return `${month}/${id}.jpg`;
}

/** Real photo names are month/uuid.jpg — nothing else is accepted as a stored name. */
export const isPhotoName = (v: string) => /^\d{4}-\d{2}\/[0-9a-f-]{36}\.jpg$/.test(v);
