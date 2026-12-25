import { useState, type FormEvent } from 'react';
import { CheckSquare, Plus, Square, Trash2 } from 'lucide-react';
import type { PanelId, PanelState, TodoItem } from '../../shared/types';
import { HudPanel } from './HudPanel';

interface TodoNotesPanelProps {
  todos: TodoItem[];
  state: PanelState;
  onStateChange: (panel: PanelId, nextState: PanelState) => void;
  onAddTodo: (text: string) => void;
  onToggleTodo: (id: string) => void;
  onDeleteTodo: (id: string) => void;
  onClearDone: () => void;
}

export function TodoNotesPanel({
  todos,
  state,
  onStateChange,
  onAddTodo,
  onToggleTodo,
  onDeleteTodo,
  onClearDone,
}: TodoNotesPanelProps) {
  const [draft, setDraft] = useState('');
  const doneCount = todos.filter((t) => t.done).length;

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = draft.trim();
    if (!trimmed) return;
    onAddTodo(trimmed);
    setDraft('');
  };

  return (
    <HudPanel
      id="todos"
      title="To-Do Notes"
      subtitle={`${todos.length - doneCount} active · ${doneCount} completed`}
      state={state}
      onStateChange={onStateChange}
      headerExtra={
        doneCount > 0 && (
          <button
            type="button"
            onClick={onClearDone}
            className="rounded px-2 py-1 text-[11px] text-slate-400 hover:bg-rose-500/15 hover:text-rose-200 whitespace-nowrap shrink-0"
          >
            Clear Done
          </button>
        )
      }
    >
      <form onSubmit={handleSubmit} className="mb-3 flex items-center gap-2">
        <label htmlFor="todo-input" className="sr-only">
          Add a task or quick note
        </label>
        <input
          id="todo-input"
          type="text"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="Add task or note..."
          className="min-w-0 flex-1 rounded border border-white/15 bg-slate-950/75 px-2.5 py-1.5 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none"
        />
        <button
          type="submit"
          aria-label="Add task"
          className="inline-flex h-7 items-center justify-center rounded px-2.5 hud-accent-btn"
        >
          <Plus className="h-3.5 w-3.5" />
        </button>
      </form>

      <div className="max-h-52 space-y-1.5 overflow-y-auto pr-1">
        {todos.length === 0 ? (
          <p className="py-5 text-center text-xs text-slate-400">
            No tasks or notes yet.
          </p>
        ) : (
          todos.map((item) => (
            <div
              key={item.id}
              className="flex items-start justify-between gap-2 border-b border-white/10 pb-1.5"
            >
              <button
                type="button"
                onClick={() => onToggleTodo(item.id)}
                className="flex min-w-0 flex-1 items-start gap-2 text-left text-xs focus-visible:outline-none"
                aria-label={`${item.done ? 'Mark incomplete' : 'Mark complete'}: ${item.text}`}
              >
                {item.done ? (
                  <CheckSquare className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-400" />
                ) : (
                  <Square className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" />
                )}
                <span
                  className={
                    item.done ? 'line-through text-slate-500' : 'text-slate-100'
                  }
                >
                  {item.text}
                </span>
              </button>
              <button
                type="button"
                onClick={() => onDeleteTodo(item.id)}
                aria-label={`Delete task ${item.text}`}
                className="shrink-0 rounded p-1 text-slate-500 hover:bg-rose-500/20 hover:text-rose-300"
              >
                <Trash2 className="h-3 w-3" />
              </button>
            </div>
          ))
        )}
      </div>
    </HudPanel>
  );
}
