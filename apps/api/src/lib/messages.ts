import { VnextError, createId } from "@vnext/shared";
import { messageRecipients, messageTemplates, messages, users } from "@vnext/shared/db/schema";
import { and, eq, inArray } from "drizzle-orm";
import type { createDb } from "./db.js";

type Db = ReturnType<typeof createDb>;
type LocalizedText = Record<string, string>;

export type MessageLevel = "info" | "warning" | "critical";
export type MessageType = "admin" | "system";
export type MessageScenario = "manual" | "project_delete" | "plan_change";

type SendMessageInput = {
  title: string | LocalizedText;
  content: string | LocalizedText;
  type: MessageType;
  level: MessageLevel;
  source: "manual" | "template" | "system";
  targetType: "user" | "all";
  templateId?: string | null;
  senderAdminUserId?: string | null;
  metadata?: Record<string, unknown>;
};

export async function createMessage(db: Db, input: SendMessageInput) {
  const now = new Date();
  const messageId = createId("msg");
  await db.insert(messages).values({
    id: messageId,
    title: typeof input.title === "string" ? input.title : JSON.stringify(input.title),
    content: typeof input.content === "string" ? input.content : JSON.stringify(input.content),
    type: input.type,
    level: input.level,
    source: input.source,
    templateId: input.templateId ?? null,
    targetType: input.targetType,
    senderAdminUserId: input.senderAdminUserId ?? null,
    metadataJson: input.metadata ?? {},
    status: "sent",
    sentAt: now,
    createdAt: now,
    updatedAt: now,
  });
  return messageId;
}

export async function createMessageRecipients(db: Db, messageId: string, userIds: string[]) {
  const now = new Date();
  for (const userId of userIds) {
    await db.insert(messageRecipients).values({
      id: createId("msgr"),
      messageId,
      userId,
      readAt: null,
      deletedAt: null,
      createdAt: now,
    });
  }
}

export async function sendUserMessage(
  db: Db,
  input: Omit<SendMessageInput, "targetType"> & {
    userId: string;
  },
) {
  const messageId = await createMessage(db, { ...input, targetType: "user" });
  await createMessageRecipients(db, messageId, [input.userId]);
  return messageId;
}

export async function sendAdminMessage(
  db: Db,
  input: Omit<SendMessageInput, "targetType"> & {
    targetType: "user" | "all";
    userIds?: string[];
  },
) {
  const messageId = await createMessage(db, input);
  if (input.targetType === "user") {
    await createMessageRecipients(db, messageId, input.userIds ?? []);
  }
  return messageId;
}

export async function sendTemplateMessage(
  db: Db,
  input: {
    templateId: string;
    userId: string;
    variables: Record<string, unknown>;
    senderAdminUserId?: string | null;
    metadata?: Record<string, unknown>;
  },
) {
  const [template] = await db
    .select()
    .from(messageTemplates)
    .where(and(eq(messageTemplates.id, input.templateId), eq(messageTemplates.status, "active")))
    .limit(1);
  if (!template) {
    throw new VnextError("MESSAGE_TEMPLATE_NOT_FOUND", "Message template not found.");
  }
  const rendered = renderMessageTemplate(template, input.variables);
  return sendUserMessage(db, {
    userId: input.userId,
    title: rendered.title,
    content: rendered.content,
    type: "system",
    level: template.level as MessageLevel,
    source: "template",
    templateId: template.id,
    senderAdminUserId: input.senderAdminUserId ?? null,
    metadata: {
      ...(input.metadata ?? {}),
      template_code: template.code,
      variables: input.variables,
    },
  });
}

function readLocalizedTemplate(value: unknown): string | LocalizedText {
  if (!value) return "";
  if (typeof value !== "string") {
    return isLocalizedText(value) ? value : String(value);
  }
  try {
    const parsed = JSON.parse(value);
    if (isLocalizedText(parsed)) {
      return parsed;
    }
  } catch {
    return value;
  }
  return value;
}

function isLocalizedText(value: unknown): value is LocalizedText {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return false;
  }
  return Object.values(value).every((item) => typeof item === "string");
}

export function renderMessageTemplate(
  template: {
    titleTemplate: unknown;
    contentTemplate: unknown;
    variablesJson: unknown;
  },
  variables: Record<string, unknown>,
) {
  const allowedVariables = parseVariables(template.variablesJson);
  const render = (text: string) =>
    text.replace(/#([a-zA-Z0-9_]+)#/g, (match, key: string) => {
      if (!allowedVariables.has(key)) {
        return match;
      }
      const value = variables[key];
      return value === null || value === undefined ? "" : String(value);
    });
  const renderLocalized = (value: string | LocalizedText) => {
    if (typeof value === "string") {
      return render(value);
    }
    return Object.fromEntries(
      Object.entries(value).map(([locale, text]) => [locale, render(text)]),
    );
  };
  const titleText = readLocalizedTemplate(template.titleTemplate);
  const contentText = readLocalizedTemplate(template.contentTemplate);
  return {
    title: renderLocalized(titleText),
    content: renderLocalized(contentText),
  };
}

export function parseVariables(value: unknown) {
  if (Array.isArray(value)) {
    return new Set(value.filter((item): item is string => typeof item === "string"));
  }
  if (typeof value === "string") {
    try {
      const parsed = JSON.parse(value);
      if (Array.isArray(parsed)) {
        return new Set(parsed.filter((item): item is string => typeof item === "string"));
      }
    } catch {}
  }
  return new Set<string>();
}

export async function requireUserIds(db: Db, userIds: string[]) {
  const uniqueIds = [...new Set(userIds)];
  if (uniqueIds.length === 0) {
    throw new VnextError("BAD_REQUEST", "At least one recipient is required.");
  }
  const rows = await db.select({ id: users.id }).from(users).where(inArray(users.id, uniqueIds));
  if (rows.length !== uniqueIds.length) {
    throw new VnextError("USER_NOT_FOUND", "Recipient user not found.");
  }
  return uniqueIds;
}
