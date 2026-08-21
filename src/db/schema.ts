import { relations, type InferSelectModel } from "drizzle-orm";
import {
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";

/**
 * A ProseMirror document. Stored whole as jsonb on every save — no deltas or
 * steps, which would be CRDT territory and is explicitly out of scope.
 */
export type DocJSON = { type: "doc"; content?: unknown[] };

export const users = pgTable("users", {
  // Readable slugs rather than uuids: the seed is deterministic, the cookie
  // value is legible in devtools during a demo, and every FK type lines up.
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
});

export const documents = pgTable(
  "documents",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    ownerId: text("owner_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    title: text("title").notNull().default("Untitled document"),
    content: jsonb("content").$type<DocJSON>().notNull(),
    // Optimistic-concurrency counter. Every write is a single-statement
    // compare-and-swap on this column; see actions/documents.ts.
    version: integer("version").notNull().default(1),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    // Equality on the leading column, sort on the trailing one, so Postgres
    // can skip the sort node for the owned-documents listing.
    index("documents_owner_idx").on(t.ownerId, t.updatedAt.desc()),
  ],
);

export const documentShares = pgTable(
  "document_shares",
  {
    documentId: uuid("document_id")
      .notNull()
      .references(() => documents.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    // Serves the by-document lookup in requireDocumentAccess.
    primaryKey({ columns: [t.documentId, t.userId] }),
    // The PK cannot serve `WHERE user_id = ?` (document_id leads), so the
    // "shared with me" listing needs its own index.
    index("shares_user_idx").on(t.userId),
  ],
);

export const usersRelations = relations(users, ({ many }) => ({
  documents: many(documents),
  shares: many(documentShares),
}));

export const documentsRelations = relations(documents, ({ many, one }) => ({
  shares: many(documentShares),
  owner: one(users, {
    fields: [documents.ownerId],
    references: [users.id],
  }),
}));

export const documentSharesRelations = relations(documentShares, ({ one }) => ({
  document: one(documents, {
    fields: [documentShares.documentId],
    references: [documents.id],
  }),
  user: one(users, {
    fields: [documentShares.userId],
    references: [users.id],
  }),
}));

export type User = InferSelectModel<typeof users>;
export type Document = InferSelectModel<typeof documents>;
