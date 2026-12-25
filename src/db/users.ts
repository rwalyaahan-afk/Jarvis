import { desc, eq } from 'drizzle-orm';
import { db } from './index.ts';
import { chatThreads, decisionHistory, memories, todos, users } from './schema.ts';
import type { MemoryItem, TodoItem } from '../../shared/types.ts';
import type { ChatThread } from '../../shared/threads.ts';

export async function getOrCreateUser(
  uid: string,
  email: string,
  displayName?: string | null,
  photoUrl?: string | null
) {
  try {
    const now = new Date();
    const result = await db
      .insert(users)
      .values({
        uid,
        email,
        displayName: displayName ?? null,
        photoUrl: photoUrl ?? null,
        createdAt: now,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: {
          email,
          displayName: displayName ?? null,
          photoUrl: photoUrl ?? null,
          updatedAt: now,
        },
      })
      .returning();
    return result[0];
  } catch (error) {
    console.error('Database user upsert failed:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function loadUserWorkspace(uid: string) {
  try {
    const [user] = await db.select().from(users).where(eq(users.uid, uid)).limit(1);
    if (!user) {
      return { memories: [] as MemoryItem[], todos: [] as TodoItem[], threads: [] as ChatThread[], decisions: [] };
    }

    const [memRows, todoRows, threadRows, decisionRows] = await Promise.all([
      db
        .select()
        .from(memories)
        .where(eq(memories.userId, user.id))
        .orderBy(desc(memories.updatedAt)),
      db
        .select()
        .from(todos)
        .where(eq(todos.userId, user.id))
        .orderBy(desc(todos.createdAt)),
      db
        .select()
        .from(chatThreads)
        .where(eq(chatThreads.userId, user.id))
        .orderBy(desc(chatThreads.updatedAt)),
      db
        .select()
        .from(decisionHistory)
        .where(eq(decisionHistory.userId, user.id))
        .orderBy(desc(decisionHistory.createdAt))
        .limit(20),
    ]);

    return {
      memories: memRows.map((m) => ({
        key: m.memoryKey,
        value: m.value,
        createdAt: m.createdAt.toISOString(),
        updatedAt: m.updatedAt.toISOString(),
      })),
      todos: todoRows.map((t) => ({
        id: t.clientId,
        text: t.text,
        done: t.done,
        createdAt: t.createdAt.toISOString(),
      })),
      threads: threadRows.map((th) => ({
        id: th.clientId,
        title: th.title,
        pinned: th.pinned,
        persona: th.persona as ChatThread['persona'],
        responseStyle: th.responseStyle as ChatThread['responseStyle'],
        messages: Array.isArray(th.messages) ? (th.messages as ChatThread['messages']) : [],
        createdAt: th.updatedAt.toISOString(),
        updatedAt: th.updatedAt.toISOString(),
      })),
      decisions: decisionRows.map((d) => ({
        id: String(d.id),
        kind: d.kind,
        prompt: d.prompt,
        question: d.question,
        result: d.result,
        createdAt: d.createdAt.toISOString(),
      })),
    };
  } catch (error) {
    console.error('Database workspace load failed:', error);
    throw new Error('Failed to load synced workspace data.', { cause: error });
  }
}

export async function syncUserWorkspace(
  userId: number,
  payload: {
    memories?: MemoryItem[];
    todos?: TodoItem[];
    threads?: ChatThread[];
  }
) {
  try {
    await db.transaction(async (tx) => {
      if (Array.isArray(payload.memories)) {
        await tx.delete(memories).where(eq(memories.userId, userId));
        if (payload.memories.length > 0) {
          await tx.insert(memories).values(
            payload.memories.slice(0, 150).map((m) => ({
              userId,
              memoryKey: String(m.key).slice(0, 120),
              value: String(m.value).slice(0, 2000),
              createdAt: m.createdAt ? new Date(m.createdAt) : new Date(),
              updatedAt: m.updatedAt ? new Date(m.updatedAt) : new Date(),
            }))
          );
        }
      }

      if (Array.isArray(payload.todos)) {
        await tx.delete(todos).where(eq(todos.userId, userId));
        if (payload.todos.length > 0) {
          await tx.insert(todos).values(
            payload.todos.slice(0, 150).map((t) => ({
              userId,
              clientId: String(t.id).slice(0, 120),
              text: String(t.text).slice(0, 500),
              done: Boolean(t.done),
              createdAt: t.createdAt ? new Date(t.createdAt) : new Date(),
            }))
          );
        }
      }

      if (Array.isArray(payload.threads)) {
        await tx.delete(chatThreads).where(eq(chatThreads.userId, userId));
        if (payload.threads.length > 0) {
          await tx.insert(chatThreads).values(
            payload.threads.slice(0, 40).map((th) => ({
              userId,
              clientId: String(th.id).slice(0, 120),
              title: String(th.title).slice(0, 160),
              pinned: Boolean(th.pinned),
              persona: String(th.persona || 'jarvis').slice(0, 40),
              responseStyle: String(th.responseStyle || 'balanced').slice(0, 40),
              messages: Array.isArray(th.messages) ? th.messages.slice(-80) : [],
              updatedAt: th.updatedAt ? new Date(th.updatedAt) : new Date(),
            }))
          );
        }
      }
    });
  } catch (error) {
    console.error('Database workspace sync failed:', error);
    throw new Error('Failed to save workspace data to cloud database.', { cause: error });
  }
}

export async function recordDecisionEntry(
  userId: number,
  entry: { kind: string; prompt: string; question: string; result: unknown }
) {
  try {
    const [inserted] = await db
      .insert(decisionHistory)
      .values({
        userId,
        kind: entry.kind.slice(0, 32),
        prompt: entry.prompt.slice(0, 4000),
        question: entry.question.slice(0, 1000),
        result: entry.result as Record<string, unknown>,
      })
      .returning();
    return inserted;
  } catch (error) {
    console.error('Database decision insert failed:', error);
    throw new Error('Failed to record decision history.', { cause: error });
  }
}
