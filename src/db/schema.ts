import { relations } from 'drizzle-orm';
import {
  integer,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp,
  boolean,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  displayName: text('display_name'),
  photoUrl: text('photo_url'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const memories = pgTable(
  'memories',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    memoryKey: text('memory_key').notNull(),
    value: text('value').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('memories_user_key_idx').on(table.userId, table.memoryKey)]
);

export const todos = pgTable(
  'todos',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    clientId: text('client_id').notNull(),
    text: text('text').notNull(),
    done: boolean('done').default(false).notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('todos_user_client_idx').on(table.userId, table.clientId)]
);

export const chatThreads = pgTable(
  'chat_threads',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    clientId: text('client_id').notNull(),
    title: text('title').notNull(),
    pinned: boolean('pinned').default(false).notNull(),
    persona: text('persona').default('jarvis').notNull(),
    responseStyle: text('response_style').default('balanced').notNull(),
    messages: jsonb('messages').notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('chat_threads_user_client_idx').on(table.userId, table.clientId)]
);

export const decisionHistory = pgTable('decision_history', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  kind: text('kind').notNull(),
  prompt: text('prompt').notNull(),
  question: text('question').notNull(),
  result: jsonb('result').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const usersRelations = relations(users, ({ many }) => ({
  memories: many(memories),
  todos: many(todos),
  chatThreads: many(chatThreads),
  decisionHistory: many(decisionHistory),
}));

export const memoriesRelations = relations(memories, ({ one }) => ({
  owner: one(users, { fields: [memories.userId], references: [users.id] }),
}));

export const todosRelations = relations(todos, ({ one }) => ({
  owner: one(users, { fields: [todos.userId], references: [users.id] }),
}));

export const chatThreadsRelations = relations(chatThreads, ({ one }) => ({
  owner: one(users, { fields: [chatThreads.userId], references: [users.id] }),
}));

export const decisionHistoryRelations = relations(decisionHistory, ({ one }) => ({
  owner: one(users, { fields: [decisionHistory.userId], references: [users.id] }),
}));
