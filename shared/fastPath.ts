import { THEME_LABELS, resolveTheme } from './jarvisCore';
import type { JarvisClientAction, TodoItem, WeatherSnapshot } from './types';

export interface FastPathContext {
  weather: WeatherSnapshot | null;
  todos: TodoItem[];
  now?: Date;
}

export interface FastPathResult {
  reply: string;
  toolsCalled: string[];
  actions: JarvisClientAction[];
}

/**
 * Matches everyday JARVIS commands locally (< 1 ms, zero network latency)
 * so common voice/text actions respond instantly instead of waiting on an LLM turn.
 */
export function matchFastPathCommand(rawText: string, ctx: FastPathContext): FastPathResult | null {
  const cleaned = rawText
    .trim()
    .replace(/^(?:hey|hi|ok|okay|yo)?\s*jarvis[\s,.:!?-]*/i, '')
    .replace(/^(?:please|can you|could you|just)\s+/i, '')
    .replace(/[.!?]+$/g, '')
    .trim();

  if (!cleaned) return null;
  const now = ctx.now ?? new Date();

  // 1. Time / Date
  if (/^(?:what(?:'s| is)\s+(?:the\s+)?(?:current\s+)?time(?:\s+right now|\s+now)?|what\s+time\s+is\s+it(?:\s+right now|\s+now)?|tell me the time|time(?:\s+now)?)$/i.test(cleaned)) {
    const timeStr = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: true });
    return {
      reply: `It's ${timeStr}.`,
      toolsCalled: ['get_current_time'],
      actions: [],
    };
  }

  if (/^(?:what(?:'s| is)\s+(?:today'?s\s+)?date|what day is (?:it|today)|today'?s date)$/i.test(cleaned)) {
    const dateStr = now.toLocaleDateString([], {
      weekday: 'long',
      month: 'long',
      day: 'numeric',
      year: 'numeric',
    });
    return {
      reply: `Today is ${dateStr}.`,
      toolsCalled: ['get_current_time'],
      actions: [],
    };
  }

  // 2. Weather
  const weatherMatch = cleaned.match(
    /^(?:what(?:'s| is)\s+(?:the\s+)?weather|how(?:'s| is)\s+(?:the\s+)?weather|check\s+(?:the\s+)?weather|weather)(?:\s+(?:in|for|at)\s+(.+))?$/i
  );
  if (weatherMatch) {
    const city = weatherMatch[1]?.trim() || undefined;
    if (!city && ctx.weather) {
      return {
        reply: `${ctx.weather.locationName}: ${ctx.weather.temperatureC}°C, ${ctx.weather.conditionLabel}. Feels like ${ctx.weather.apparentTemperatureC}°C.`,
        toolsCalled: ['get_weather'],
        actions: [{ type: 'REFRESH_WEATHER' }],
      };
    }
    return {
      reply: city ? `Checking live weather for ${city}...` : 'Refreshing local weather now.',
      toolsCalled: ['get_weather'],
      actions: [{ type: 'REFRESH_WEATHER', query: city }],
    };
  }

  // 3. Timers & Pomodoro
  if (/^(?:stop|cancel|pause|reset)\s+(?:the\s+)?(?:timer|pomodoro|countdown)$/i.test(cleaned)) {
    return {
      reply: 'Timer stopped.',
      toolsCalled: ['stop_timer'],
      actions: [{ type: 'STOP_TIMER' }],
    };
  }

  const pomodoroMatch = cleaned.match(/^(?:start|set)\s+(?:a\s+)?(?:(\d{1,2})\s*(?:m|min|mins|minute|minutes)\s+)?pomodoro(?:\s+timer)?$/i);
  if (pomodoroMatch) {
    const mins = pomodoroMatch[1] ? Math.max(1, Math.min(90, Number(pomodoroMatch[1]))) : 25;
    return {
      reply: `Starting a ${mins}-minute Pomodoro focus timer.`,
      toolsCalled: ['start_pomodoro'],
      actions: [{ type: 'START_TIMER', label: 'Pomodoro Focus', durationSeconds: mins * 60, mode: 'pomodoro' }],
    };
  }

  const primaryTimerMatch = cleaned.match(
    /^(?:set|start)\s+(?:a\s+)?(?:(\w+)\s+)?timer(?:\s+for)?\s+(\d{1,3})\s*(s|sec|secs|second|seconds|m|min|mins|minute|minutes|h|hr|hrs|hour|hours)$/i
  );
  const altTimerMatch = !primaryTimerMatch
    ? cleaned.match(
        /^(?:set|start)\s+(?:a\s+)?(\d{1,3})[\s-]*(s|sec|secs|second|seconds|m|min|mins|minute|minutes|h|hr|hrs|hour|hours)\s+timer$/i
      )
    : null;
  if (primaryTimerMatch || altTimerMatch) {
    const rawLabel = primaryTimerMatch ? primaryTimerMatch[1] || '' : '';
    const amount = Number(primaryTimerMatch ? primaryTimerMatch[2] : altTimerMatch![1]);
    const unit = (primaryTimerMatch ? primaryTimerMatch[3] : altTimerMatch![2]).toLowerCase();
    const mult = unit.startsWith('h') ? 3600 : unit.startsWith('m') ? 60 : 1;
    const totalSeconds = Math.max(5, Math.min(24 * 3600, Math.round(amount * mult)));
    const label = rawLabel
      ? `${rawLabel.charAt(0).toUpperCase()}${rawLabel.slice(1)} Timer`
      : `${amount}${unit.startsWith('h') ? 'h' : unit.startsWith('m') ? 'm' : 's'} Timer`;
    const unitWord = unit.startsWith('h')
      ? amount === 1 ? 'hour' : 'hours'
      : unit.startsWith('m')
        ? amount === 1 ? 'minute' : 'minutes'
        : amount === 1 ? 'second' : 'seconds';
    return {
      reply: `${label} set for ${amount} ${unitWord}.`,
      toolsCalled: ['set_timer'],
      actions: [{ type: 'START_TIMER', label, durationSeconds: totalSeconds, mode: 'timer' }],
    };
  }

  // 4. Add / List To-Do Notes
  const addTodoMatch = cleaned.match(/^(?:add\s+(?:a\s+)?(?:to[\s-]?do|task|note)|remind me to)\s+(.+)$/i);
  if (addTodoMatch && addTodoMatch[1].trim()) {
    const text = addTodoMatch[1].trim();
    const todo: TodoItem = {
      id: `todo_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      text,
      done: false,
      createdAt: now.toISOString(),
    };
    return {
      reply: `Added to your list: "${text}".`,
      toolsCalled: ['add_todo'],
      actions: [{ type: 'ADD_TODO', todo }],
    };
  }

  if (/^(?:show|list|read)\s+(?:my\s+)?(?:to[\s-]?dos?|tasks|notes)$/i.test(cleaned)) {
    const open = ctx.todos.filter((t) => !t.done);
    if (open.length === 0) {
      return {
        reply: 'Your to-do list is completely clear.',
        toolsCalled: ['list_todos'],
        actions: [],
      };
    }
    const lines = open.slice(0, 6).map((t) => `- ${t.text}`).join('\n');
    return {
      reply: `You have ${open.length} open task${open.length === 1 ? '' : 's'}:\n${lines}`,
      toolsCalled: ['list_todos'],
      actions: [],
    };
  }

  // 5. Theme switching
  const themeMatch = cleaned.match(/^(?:switch to|change to|set|enable)\s+(.+?)\s+(?:theme|mode|hud)$/i);
  if (themeMatch) {
    const resolved = resolveTheme(themeMatch[1]);
    if (resolved) {
      return {
        reply: `Theme switched to ${THEME_LABELS[resolved]}.`,
        toolsCalled: ['set_theme'],
        actions: [{ type: 'SET_THEME', theme: resolved }],
      };
    }
  }

  return null;
}

/**
 * Generates a crisp instant reply when Gemini invokes a self-contained tool
 * so the server can skip a slow second round-trip LLM call.
 */
export function buildInstantToolReply(
  results: Array<{ name: string; result: Record<string, unknown> }>
): string | null {
  if (results.length === 0) return null;
  const parts: string[] = [];

  for (const { name, result } of results) {
    if (result.ok === false) return null;
    switch (name) {
      case 'play_video':
        parts.push(`Video playing — command running. Loading "${String(result.query ?? 'video')}" inside the HUD.`);
        break;
      case 'control_video':
        parts.push(result.action === 'next' ? 'Skipping to the next video.' : 'Video closed.');
        break;
      case 'get_current_time':
        parts.push(`It's ${String(result.time ?? '')} on ${String(result.date ?? '')}.`);
        break;
      case 'set_timer': {
        const secs = Number(result.durationSeconds ?? 0);
        const label = String(result.label ?? 'Timer');
        const desc = secs >= 60 ? `${Math.round(secs / 60)} min` : `${secs} sec`;
        parts.push(`${label} started (${desc}).`);
        break;
      }
      case 'start_pomodoro':
        parts.push(`Pomodoro focus timer started (${String(result.minutes ?? 25)} min).`);
        break;
      case 'stop_timer':
        parts.push('Timer stopped.');
        break;
      case 'add_todo': {
        const todo = result.todo as { text?: string } | undefined;
        parts.push(`Added to your list: "${todo?.text ?? 'task'}".`);
        break;
      }
      case 'set_theme':
        parts.push(`Theme switched to ${String(result.label ?? result.theme ?? 'new theme')}.`);
        break;
      case 'set_persona':
        parts.push(`Switched to ${String(result.label ?? result.persona ?? 'new mode')}.`);
        break;
      case 'save_memory': {
        const mem = result.memory as { key?: string; value?: string } | undefined;
        parts.push(`Got it — remembered ${mem?.key ?? 'that'} as "${mem?.value ?? ''}".`);
        break;
      }
      case 'house_party_protocol':
        parts.push('House Party Protocol engaged. Deploying all autonomous suits.');
        break;
      default:
        // Any query tool (recall/search/weather/list) still gets a synthesized Gemini reply
        return null;
    }
  }

  return parts.join(' ');
}
