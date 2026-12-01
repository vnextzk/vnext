import { VnextError, createId } from "@vnext/shared";
import { messageRecipients, messages } from "@vnext/shared/db/schema";
import { and, count, desc, eq, inArray, isNull, ne, or } from "drizzle-orm";
import { Hono } from "hono";
import { requireUser } from "../lib/auth.js";
import { createDb } from "../lib/db.js";
import { jsonOk } from "../lib/http.js";
import type { Env, Locale, Variables } from "../types.js";

export const messageRoutes = new Hono<{ Bindings: Env; Variables: Variables }>();

messageRoutes.use("*", requireUser);

async function findVisibleMessage(
  db: ReturnType<typeof createDb>,
  userId: string,
  messageId: string,
) {
  const [message] = await db
    .select()
    .from(messages)
    .where(
      and(
        eq(messages.id, messageId),
        ne(messages.status, "archived"),
        ne(messages.status, "deleted"),
      ),
    )
    .limit(1);
  if (!message) {
    throw new VnextError("NOT_FOUND", "Message not found.");
  }
  const [receipt] = await db
    .select()
    .from(messageRecipients)
    .where(and(eq(messageRecipients.userId, userId), eq(messageRecipients.messageId, messageId)))
    .limit(1);
  if (message.targetType !== "all" && !receipt) {
    throw new VnextError("NOT_FOUND", "Message not found.");
  }
  if (receipt?.deletedAt) {
    throw new VnextError("NOT_FOUND", "Message not found.");
  }
  return { message, receipt };
}

async function upsertReceipt(
  db: ReturnType<typeof createDb>,
  input: {
    userId: string;
    messageId: string;
    receiptId?: string;
    readAt?: Date | null;
    deletedAt?: Date | null;
  },
) {
  if (input.receiptId) {
    await db
      .update(messageRecipients)
      .set({
        readAt: input.readAt,
        deletedAt: input.deletedAt,
      })
      .where(eq(messageRecipients.id, input.receiptId));
    return;
  }
  await db.insert(messageRecipients).values({
    id: createId("msgr"),
    messageId: input.messageId,
    userId: input.userId,
    readAt: input.readAt,
    deletedAt: input.deletedAt,
    createdAt: new Date(),
  });
}

function normalizeMessageLocale(locale: Locale) {
  if (locale === "en-US") return "en";
  if (locale === "ja-JP") return "ja";
  if (locale === "ko-KR") return "ko";
  return locale;
}

function localizeMessageText(value: unknown, locale: Locale) {
  if (typeof value !== "string") {
    return "";
  }
  const parsed = parseLocalizedText(value);
  if (!parsed) {
    return value;
  }
  const preferred = normalizeMessageLocale(locale);
  return (
    readNonEmpty(parsed[preferred]) ??
    readNonEmpty(parsed[locale]) ??
    readNonEmpty(parsed.en) ??
    readNonEmpty(parsed["zh-CN"]) ??
    Object.values(parsed).find((item) => typeof item === "string" && item.trim()) ??
    ""
  );
}

function parseLocalizedText(value: string) {
  if (!value.trim().startsWith("{")) {
    return null;
  }
  try {
    const parsed = JSON.parse(value);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
  } catch {}
  return null;
}

function readNonEmpty(value: unknown) {
  return typeof value === "string" && value.trim() ? value : undefined;
}

messageRoutes.get("/", async (c) => {
  const user = c.get("user");
  if (!user) {
    throw new VnextError("UNAUTHORIZED", "Login required.");
  }
  const page = Math.max(1, Number(c.req.query("page") ?? "1"));
  const pageSize = Math.min(50, Math.max(1, Number(c.req.query("page_size") ?? "20")));
  const offset = (page - 1) * pageSize;
  const unreadOnly = c.req.query("unread") === "true";
  const db = createDb(c.env);
  const recipientRows = await db
    .select({ messageId: messageRecipients.messageId })
    .from(messageRecipients)
    .where(eq(messageRecipients.userId, user.id));
  const recipientMessageIds = recipientRows.map((row) => row.messageId);
  const visibleWhere = and(
    ne(messages.status, "archived"),
    ne(messages.status, "deleted"),
    recipientMessageIds.length > 0
      ? or(eq(messages.targetType, "all"), inArray(messages.id, recipientMessageIds))
      : eq(messages.targetType, "all"),
  );
  const rows = await db
    .select()
    .from(messages)
    .where(visibleWhere)
    .orderBy(desc(messages.createdAt));

  const receipts =
    rows.length === 0
      ? []
      : await db
          .select()
          .from(messageRecipients)
          .where(
            and(
              eq(messageRecipients.userId, user.id),
              inArray(
                messageRecipients.messageId,
                rows.map((row) => row.id),
              ),
            ),
          );
  const receiptByMessageId = new Map(receipts.map((receipt) => [receipt.messageId, receipt]));
  const locale = c.get("locale");
  const visible = rows
    .map((message) => ({
      id: message.id,
      title: localizeMessageText(message.title, locale),
      content: localizeMessageText(message.content, locale),
      type: message.type,
      level: message.level,
      source: message.source,
      targetType: message.targetType,
      sentAt: message.sentAt,
      createdAt: message.createdAt,
      readAt: receiptByMessageId.get(message.id)?.readAt ?? null,
      deletedAt: receiptByMessageId.get(message.id)?.deletedAt ?? null,
    }))
    .filter((message) => !message.deletedAt)
    .filter((message) => (unreadOnly ? !message.readAt : true));
  const paged = visible.slice(offset, offset + pageSize);
  return jsonOk(c, { items: paged, page, page_size: pageSize, total: visible.length });
});

messageRoutes.get("/unread-count", async (c) => {
  const user = c.get("user");
  if (!user) {
    throw new VnextError("UNAUTHORIZED", "Login required.");
  }
  const db = createDb(c.env);
  const allRows = await db
    .select({ id: messages.id })
    .from(messages)
    .where(
      and(
        eq(messages.targetType, "all"),
        ne(messages.status, "archived"),
        ne(messages.status, "deleted"),
      ),
    );
  const allIds = allRows.map((row) => row.id);
  const [{ userUnread }] = await db
    .select({ userUnread: count() })
    .from(messageRecipients)
    .innerJoin(messages, eq(messages.id, messageRecipients.messageId))
    .where(
      and(
        eq(messageRecipients.userId, user.id),
        isNull(messageRecipients.readAt),
        isNull(messageRecipients.deletedAt),
        ne(messages.status, "archived"),
        ne(messages.status, "deleted"),
        eq(messages.targetType, "user"),
      ),
    );
  const allReceipts =
    allIds.length === 0
      ? []
      : await db
          .select({
            messageId: messageRecipients.messageId,
            readAt: messageRecipients.readAt,
            deletedAt: messageRecipients.deletedAt,
          })
          .from(messageRecipients)
          .where(
            and(
              eq(messageRecipients.userId, user.id),
              inArray(messageRecipients.messageId, allIds),
            ),
          );
  const allReceiptByMessageId = new Map(allReceipts.map((receipt) => [receipt.messageId, receipt]));
  const allUnread = allIds.filter((id) => {
    const receipt = allReceiptByMessageId.get(id);
    return !receipt?.readAt && !receipt?.deletedAt;
  }).length;
  return jsonOk(c, { unread_count: userUnread + allUnread });
});

messageRoutes.post("/:messageId/read", async (c) => {
  const user = c.get("user");
  if (!user) {
    throw new VnextError("UNAUTHORIZED", "Login required.");
  }
  const messageId = c.req.param("messageId");
  const db = createDb(c.env);
  const { receipt } = await findVisibleMessage(db, user.id, messageId);
  await upsertReceipt(db, {
    receiptId: receipt?.id,
    messageId,
    userId: user.id,
    readAt: new Date(),
    deletedAt: null,
  });
  return jsonOk(c, { message_id: messageId, read: true });
});

messageRoutes.post("/read-all", async (c) => {
  const user = c.get("user");
  if (!user) {
    throw new VnextError("UNAUTHORIZED", "Login required.");
  }
  const db = createDb(c.env);
  const receiptRows = await db
    .select()
    .from(messageRecipients)
    .where(eq(messageRecipients.userId, user.id));
  const receiptByMessageId = new Map(receiptRows.map((receipt) => [receipt.messageId, receipt]));
  const recipientMessageIds = receiptRows.map((row) => row.messageId);
  const visibleMessages = await db
    .select({ id: messages.id })
    .from(messages)
    .where(
      and(
        ne(messages.status, "archived"),
        ne(messages.status, "deleted"),
        recipientMessageIds.length > 0
          ? or(eq(messages.targetType, "all"), inArray(messages.id, recipientMessageIds))
          : eq(messages.targetType, "all"),
      ),
    );
  const now = new Date();
  for (const message of visibleMessages) {
    const receipt = receiptByMessageId.get(message.id);
    if (receipt?.readAt || receipt?.deletedAt) {
      continue;
    }
    await upsertReceipt(db, {
      receiptId: receipt?.id,
      messageId: message.id,
      userId: user.id,
      readAt: now,
      deletedAt: null,
    });
  }
  return jsonOk(c, { read: true });
});

messageRoutes.delete("/:messageId", async (c) => {
  const user = c.get("user");
  if (!user) {
    throw new VnextError("UNAUTHORIZED", "Login required.");
  }
  const messageId = c.req.param("messageId");
  const db = createDb(c.env);
  const { receipt } = await findVisibleMessage(db, user.id, messageId);
  await upsertReceipt(db, {
    receiptId: receipt?.id,
    messageId,
    userId: user.id,
    readAt: receipt?.readAt ?? null,
    deletedAt: new Date(),
  });
  return jsonOk(c, { message_id: messageId, deleted: true });
});
