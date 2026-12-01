import { VnextError, createId, localizedValue } from "@vnext/shared";
import { announcementReads, announcements } from "@vnext/shared/db/schema";
import { desc, eq } from "drizzle-orm";
import { Hono } from "hono";
import { requireUser } from "../lib/auth.js";
import { createDb } from "../lib/db.js";
import { jsonOk } from "../lib/http.js";
import type { Env, Locale, Variables } from "../types.js";

export const announcementRoutes = new Hono<{ Bindings: Env; Variables: Variables }>();

announcementRoutes.get("/active", async (c) => {
  const db = createDb(c.env);
  const rows = await db
    .select()
    .from(announcements)
    .where(eq(announcements.status, "published"))
    .orderBy(desc(announcements.updatedAt))
    .limit(10);

  if (rows.length === 0) {
    return jsonOk(c, { announcement: null, announcements: [] });
  }

  const locale = normalizeAnnouncementLocale(c.req.query("locale") || c.get("locale"));

  const items = rows
    .map((announcement) => ({
      id: announcement.id,
      title: localizedAnnouncementValue(safeJsonParseObj(announcement.title), locale),
      content: localizedAnnouncementValue(safeJsonParseObj(announcement.content), locale),
      level: announcement.level,
      published_at: announcement.publishedAt,
    }))
    .filter((announcement) => announcement.title.length > 0);
  const announcement = items[0] ?? null;

  return jsonOk(c, {
    announcement,
    announcements: items,
  });
});

function normalizeAnnouncementLocale(locale: string | Locale) {
  if (locale === "en-US") return "en";
  if (locale === "ja-JP") return "ja";
  if (locale === "ko-KR") return "ko";
  return locale;
}

function localizedAnnouncementValue(value: Record<string, string> | null, locale: string) {
  return (
    localizedValue(value, locale) || localizedValue(value, "en") || localizedValue(value, "zh-CN") || ""
  );
}

function safeJsonParseObj(v: string | null | undefined): Record<string, string> | null {
  if (!v) return null;
  try {
    return JSON.parse(v);
  } catch {
    return null;
  }
}

announcementRoutes.post("/:announcementId/read", requireUser, async (c) => {
  const user = c.get("user");
  if (!user) {
    throw new VnextError("UNAUTHORIZED", "Login required.");
  }

  const announcementId = c.req.param("announcementId");
  const db = createDb(c.env);
  const [announcement] = await db
    .select({ id: announcements.id })
    .from(announcements)
    .where(eq(announcements.id, announcementId))
    .limit(1);
  if (!announcement) {
    throw new VnextError("NOT_FOUND", "Announcement not found.");
  }

  try {
    await db.insert(announcementReads).values({
      id: createId("annr"),
      announcementId,
      userId: user.id,
      readAt: new Date(),
    });
  } catch {
    // Already read is an idempotent success.
  }

  return jsonOk(c, { announcement_id: announcementId, read: true });
});
