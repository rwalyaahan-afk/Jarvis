import { useEffect, useState } from 'react';
import { AudioWaveform, FileText, MapPin, Mic, Scale, Sparkles } from 'lucide-react';
import type { MemoryItem, TodoItem, WeatherSnapshot } from '../../shared/types';
import type { ChatThread } from '../../shared/threads';
import { MapsLabPanel } from './MapsLabPanel';
import { LiveVoicePanel } from './LiveVoicePanel';
import { DocAnalyzerPanel } from './DocAnalyzerPanel';
import { SmartSearchPanel } from './SmartSearchPanel';
import { DecisionsPanel } from './DecisionsPanel';

export type LabsTabId = 'maps' | 'voice' | 'transcribe' | 'docs' | 'search' | 'decide';

interface LabsViewProps {
  weather: WeatherSnapshot | null;
  memories: MemoryItem[];
  todos: TodoItem[];
  threads: ChatThread[];
  initialTab?: LabsTabId;
  onOpenThread: (threadId: string) => void;
  onToast: (title: string, detail: string) => void;
}

export function LabsView({
  weather,
  memories,
  todos,
  threads,
  initialTab,
  onOpenThread,
  onToast,
}: LabsViewProps) {
  const [activeTab, setActiveTab] = useState<LabsTabId>(initialTab ?? 'maps');

  useEffect(() => {
    if (initialTab) setActiveTab(initialTab);
  }, [initialTab]);

  const tabs: Array<{ id: LabsTabId; label: string; icon: typeof MapPin }> = [
    { id: 'maps', label: 'Maps & Places', icon: MapPin },
    { id: 'voice', label: 'Live Voice', icon: AudioWaveform },
    { id: 'transcribe', label: 'Transcribe', icon: Mic },
    { id: 'docs', label: 'Docs & Files', icon: FileText },
    { id: 'search', label: 'Smart Search', icon: Sparkles },
    { id: 'decide', label: 'Decide & Score', icon: Scale },
  ];

  return (
    <main id="main-workspace" className="mx-auto max-w-[1600px] space-y-4 px-4 py-4 lg:px-6">
      <div className="hud-panel flex flex-wrap items-center justify-between gap-3 rounded-md px-4 py-3">
        <div>
          <h1 className="font-display text-base font-bold tracking-wider text-[#00f0ff]">
            J.A.R.V.I.S. Labs
          </h1>
          <p className="text-xs text-slate-400">
            Live maps, real-time voice, transcription, document analysis, semantic search, and calibrated decisions
          </p>
        </div>
        <nav aria-label="Labs tools" className="flex flex-wrap items-center gap-1 rounded border border-white/15 bg-slate-950/80 p-0.5">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                aria-pressed={active}
                className={`inline-flex items-center gap-1.5 rounded px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-[#00f0ff] font-semibold text-[#060a0f]'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {tab.label}
              </button>
            );
          })}
        </nav>
      </div>

      {activeTab === 'maps' && <MapsLabPanel weather={weather} onToast={onToast} />}
      {activeTab === 'voice' && <LiveVoicePanel mode="voice" onToast={onToast} />}
      {activeTab === 'transcribe' && <LiveVoicePanel mode="transcribe" onToast={onToast} />}
      {activeTab === 'docs' && <DocAnalyzerPanel onToast={onToast} />}
      {activeTab === 'search' && (
        <SmartSearchPanel
          memories={memories}
          todos={todos}
          threads={threads}
          onOpenThread={onOpenThread}
        />
      )}
      {activeTab === 'decide' && <DecisionsPanel />}
    </main>
  );
}
