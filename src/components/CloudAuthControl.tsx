import { useEffect, useState } from 'react';
import { Cloud, Loader2, LogIn, LogOut } from 'lucide-react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { auth, authFetch, logOut, signInWithGoogle } from '../lib/firebase';
import type { MemoryItem, TodoItem } from '../../shared/types';
import type { ChatThread } from '../../shared/threads';

interface CloudAuthControlProps {
  memories: MemoryItem[];
  todos: TodoItem[];
  threads: ChatThread[];
  onApplyCloudWorkspace: (data: {
    memories: MemoryItem[];
    todos: TodoItem[];
    threads: ChatThread[];
  }) => void;
  onToast: (title: string, detail: string) => void;
}

export function CloudAuthControl({
  memories,
  todos,
  threads,
  onApplyCloudWorkspace,
  onToast,
}: CloudAuthControlProps) {
  const [user, setUser] = useState<User | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
    });
    return () => unsub();
  }, []);

  const handleSignIn = async () => {
    setBusy(true);
    try {
      await signInWithGoogle();
      const res = await authFetch('/api/cloud/workspace');
      if (res.ok) {
        const data = (await res.json()) as {
          memories?: MemoryItem[];
          todos?: TodoItem[];
          threads?: ChatThread[];
        };
        const hasCloudData =
          (data.memories?.length ?? 0) > 0 ||
          (data.todos?.length ?? 0) > 0 ||
          (data.threads?.length ?? 0) > 0;
        if (hasCloudData) {
          onApplyCloudWorkspace({
            memories: data.memories ?? memories,
            todos: data.todos ?? todos,
            threads: data.threads ?? threads,
          });
          onToast('Cloud Synced', 'Loaded your saved data from PostgreSQL.');
        } else {
          await authFetch('/api/cloud/workspace', {
            method: 'PUT',
            body: JSON.stringify({ memories, todos, threads }),
          });
          onToast('Cloud Ready', 'Your local workspace is now backed up.');
        }
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Sign-in failed or was cancelled.';
      onToast('Sign-In Notice', msg);
    } finally {
      setBusy(false);
    }
  };

  const handleSyncNow = async () => {
    if (!user || busy) return;
    setBusy(true);
    try {
      const res = await authFetch('/api/cloud/workspace', {
        method: 'PUT',
        body: JSON.stringify({ memories, todos, threads }),
      });
      if (!res.ok) {
        const err = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(err.error || 'Sync failed.');
      }
      onToast('Synced to Cloud', 'Memories, tasks, and chats saved.');
    } catch (err) {
      onToast('Sync Notice', err instanceof Error ? err.message : 'Could not sync right now.');
    } finally {
      setBusy(false);
    }
  };

  const handleSignOut = async () => {
    await logOut();
    onToast('Signed Out', 'Local workspace remains available.');
  };

  if (!user) {
    return (
      <button
        type="button"
        onClick={() => handleSignIn().catch(() => {})}
        disabled={busy}
        className="inline-flex h-7 items-center gap-1 rounded border border-white/15 bg-slate-950/70 px-2.5 text-[11px] text-slate-200 hover:bg-white/10 whitespace-nowrap shrink-0 disabled:opacity-50"
      >
        {busy ? <Loader2 className="h-3 w-3 animate-spin" /> : <LogIn className="h-3 w-3" />}
        Sign In
      </button>
    );
  }

  return (
    <div className="flex items-center gap-1 shrink-0">
      <button
        type="button"
        onClick={() => handleSyncNow().catch(() => {})}
        disabled={busy}
        title={`Save to Cloud (${user.email ?? 'Signed in'})`}
        className="inline-flex h-7 items-center gap-1 rounded border border-emerald-400/35 bg-emerald-500/10 px-2 text-[11px] text-emerald-200 hover:bg-emerald-500/20 whitespace-nowrap shrink-0 disabled:opacity-50"
      >
        {busy ? <Loader2 className="h-3 w-3 animate-spin" /> : <Cloud className="h-3 w-3" />}
        Sync
      </button>
      <button
        type="button"
        onClick={() => handleSignOut().catch(() => {})}
        title={`Sign out (${user.email ?? 'Account'})`}
        aria-label="Sign out"
        className="inline-flex h-7 items-center justify-center rounded border border-white/15 bg-slate-950/70 px-1.5 text-slate-300 hover:bg-white/10"
      >
        <LogOut className="h-3 w-3" />
      </button>
    </div>
  );
}
