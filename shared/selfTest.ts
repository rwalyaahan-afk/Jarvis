export type DiagnosticCheckId = 'memory' | 'network' | 'audio' | 'permissions';

export type DiagnosticStatus = 'pending' | 'scanning' | 'pass' | 'warn' | 'fail';

export interface DiagnosticCheckResult {
  id: DiagnosticCheckId;
  label: string;
  status: DiagnosticStatus;
  metric: string;
  detail: string;
  commentary: string;
}

export interface MemoryProbeInput {
  deviceMemoryGb: number | null;
  jsHeapUsedMb: number | null;
  jsHeapLimitMb: number | null;
}

export interface NetworkProbeInput {
  online: boolean;
  latencyMs: number | null;
  downlinkMbps: number | null;
  effectiveType: string | null;
}

export interface AudioProbeInput {
  ttsSupported: boolean;
  voiceCount: number;
  webAudioSupported: boolean;
}

export type SinglePermissionState = 'granted' | 'prompt' | 'denied' | 'unsupported';

export interface PermissionsProbeInput {
  micState: SinglePermissionState;
  camState: SinglePermissionState;
}

export interface OverallVerdict {
  passCount: number;
  warnCount: number;
  failCount: number;
  totalCount: number;
  scorePercent: number;
  headline: string;
  spokenSummary: string;
}

/**
 * Detects natural-language voice or text triggers for the JARVIS self-test protocol.
 */
export function detectDiagnosticsCommand(rawText: string): boolean {
  const cleaned = rawText
    .trim()
    .replace(/^(?:hey|hi|ok|okay|yo)?\s*jarvis[\s,.:!?-]*/i, '')
    .replace(/^(?:please|can you|could you|just)\s+/i, '')
    .replace(/[.!?]+$/g, '')
    .trim();

  if (!cleaned) return false;

  return /^(?:run|start|execute|initiate|do|perform)\s+(?:a\s+|the\s+)?(?:system\s+|full\s+|hud\s+)?(?:diagnostics?|self[\s-]?test|health\s+check|system\s+check)(?:\s+protocol)?$/i.test(
    cleaned
  ) || /^(?:diagnostics?|self[\s-]?test)(?:\s+protocol)?$/i.test(cleaned);
}

export function evaluateMemoryProbe(input: MemoryProbeInput): DiagnosticCheckResult {
  const heapRatio =
    input.jsHeapUsedMb !== null && input.jsHeapLimitMb && input.jsHeapLimitMb > 0
      ? input.jsHeapUsedMb / input.jsHeapLimitMb
      : null;

  const metricParts: string[] = [];
  if (input.deviceMemoryGb !== null) metricParts.push(`${input.deviceMemoryGb} GB RAM`);
  if (input.jsHeapUsedMb !== null) {
    metricParts.push(
      input.jsHeapLimitMb !== null
        ? `${input.jsHeapUsedMb.toFixed(0)}/${input.jsHeapLimitMb.toFixed(0)} MB heap`
        : `${input.jsHeapUsedMb.toFixed(0)} MB heap`
    );
  }
  const metric = metricParts.length > 0 ? metricParts.join(' · ') : 'Browser-capped';

  if (heapRatio !== null && heapRatio >= 0.85) {
    return {
      id: 'memory',
      label: 'System Memory',
      status: 'warn',
      metric,
      detail: `JS heap utilization at ${Math.round(heapRatio * 100)}%.`,
      commentary:
        'Memory is running rather cozy, sir. Perhaps close a few of those "I will definitely read this later" tabs.',
    };
  }

  if (input.deviceMemoryGb !== null && input.deviceMemoryGb <= 2) {
    return {
      id: 'memory',
      label: 'System Memory',
      status: 'warn',
      metric,
      detail: 'Modest device memory detected; keeping HUD lightweight.',
      commentary:
        'Compact memory footprint — efficient, minimalist, and only slightly dramatic under heavy multitasking.',
    };
  }

  if (metricParts.length === 0) {
    return {
      id: 'memory',
      label: 'System Memory',
      status: 'pass',
      metric,
      detail: 'This browser shields exact RAM figures for privacy.',
      commentary:
        'Your browser refuses to reveal exact RAM numbers. Very mysterious — I respect the secrecy.',
    };
  }

  return {
    id: 'memory',
    label: 'System Memory',
    status: 'pass',
    metric,
    detail:
      heapRatio !== null
        ? `JS heap operating cleanly at ${Math.round(heapRatio * 100)}% capacity.`
        : 'Sufficient headroom reported by the browser.',
    commentary:
      'Memory banks are crisp and uncrowded. Plenty of room for tea, music, and mild world domination.',
  };
}

export function evaluateNetworkProbe(input: NetworkProbeInput): DiagnosticCheckResult {
  if (!input.online) {
    return {
      id: 'network',
      label: 'Network Latency',
      status: 'fail',
      metric: 'OFFLINE',
      detail: 'No active network connection reported by the browser.',
      commentary:
        'We appear to be unplugged from the grid, sir. Great for meditation, less ideal for streaming.',
    };
  }

  const parts: string[] = [];
  if (input.latencyMs !== null) parts.push(`${Math.round(input.latencyMs)} ms RTT`);
  if (input.effectiveType) parts.push(input.effectiveType.toUpperCase());
  if (input.downlinkMbps !== null) parts.push(`${input.downlinkMbps} Mb/s`);
  const metric = parts.length > 0 ? parts.join(' · ') : 'Online';

  if (input.latencyMs === null) {
    return {
      id: 'network',
      label: 'Network Latency',
      status: 'warn',
      metric,
      detail: 'Online, but the local ping endpoint did not respond in time.',
      commentary:
        'The uplink claims to be awake, yet refused my polite knock. Keep an eye on the Wi-Fi.',
    };
  }

  if (input.latencyMs >= 450) {
    return {
      id: 'network',
      label: 'Network Latency',
      status: 'warn',
      metric,
      detail: 'Elevated round-trip latency detected.',
      commentary:
        'Packets are strolling back at a leisurely tea-break pace. Usable, though not exactly Stark fiber.',
    };
  }

  if (input.latencyMs <= 90) {
    return {
      id: 'network',
      label: 'Network Latency',
      status: 'pass',
      metric,
      detail: 'Rapid round-trip response from local server.',
      commentary:
        'Blazingly responsive — my thoughts are arriving before you finish reconsidering them.',
    };
  }

  return {
    id: 'network',
    label: 'Network Latency',
    status: 'pass',
    metric,
    detail: 'Stable uplink latency within nominal range.',
    commentary: 'Connection is steady and civilized. Zero dropped sarcasm detected.',
  };
}

export function evaluateAudioProbe(input: AudioProbeInput): DiagnosticCheckResult {
  const parts: string[] = [];
  parts.push(input.ttsSupported ? `${input.voiceCount} voices` : 'No TTS');
  parts.push(input.webAudioSupported ? 'WebAudio OK' : 'No WebAudio');
  const metric = parts.join(' · ');

  if (!input.ttsSupported && !input.webAudioSupported) {
    return {
      id: 'audio',
      label: 'Audio Synthesis',
      status: 'fail',
      metric,
      detail: 'Speech synthesis and Web Audio APIs are unavailable.',
      commentary:
        'No voice box detected. I shall have to communicate strictly through brooding silence and text.',
    };
  }

  if (!input.ttsSupported || input.voiceCount === 0) {
    return {
      id: 'audio',
      label: 'Audio Synthesis',
      status: 'warn',
      metric,
      detail: input.ttsSupported
        ? 'Speech synthesis is ready, though voices are still loading.'
        : 'Speech synthesis is unsupported; UI chimes remain active.',
      commentary:
        'Vocal cords are warming up slowly. Chimes work, and text remains gloriously articulate.',
    };
  }

  return {
    id: 'audio',
    label: 'Audio Synthesis',
    status: 'pass',
    metric,
    detail: `Speech synthesis online with ${input.voiceCount} system voice${input.voiceCount === 1 ? '' : 's'}.`,
    commentary:
      'Vocal matrix tuned and silky smooth. Ready to announce videos with unwarranted elegance.',
  };
}

export function evaluatePermissionsProbe(input: PermissionsProbeInput): DiagnosticCheckResult {
  const label = (s: SinglePermissionState) =>
    s === 'granted' ? 'Granted' : s === 'denied' ? 'Blocked' : s === 'unsupported' ? 'N/A' : 'Prompt';
  const metric = `Mic: ${label(input.micState)} · Cam: ${label(input.camState)}`;

  if (input.micState === 'denied' && input.camState === 'denied') {
    return {
      id: 'permissions',
      label: 'Camera & Mic',
      status: 'fail',
      metric,
      detail: 'Both microphone and camera permissions are blocked in browser settings.',
      commentary:
        'Both ears and eyes are firmly taped shut in browser settings. Very stealthy, if a trifle quiet.',
    };
  }

  if (input.micState === 'denied' || input.camState === 'denied') {
    const blockedWhich = input.micState === 'denied' ? 'Microphone' : 'Camera';
    return {
      id: 'permissions',
      label: 'Camera & Mic',
      status: 'warn',
      metric,
      detail: `${blockedWhich} access is blocked; unlock it in your browser address bar if needed.`,
      commentary: `${blockedWhich} access is locked down tight. I can still read your typing without judging.`,
    };
  }

  if (input.micState === 'granted' && input.camState === 'granted') {
    return {
      id: 'permissions',
      label: 'Camera & Mic',
      status: 'pass',
      metric,
      detail: 'Microphone and camera access are both granted.',
      commentary:
        'Eyes and ears wide open — purely for helpful assistant duties, naturally.',
    };
  }

  if (input.micState === 'granted') {
    return {
      id: 'permissions',
      label: 'Camera & Mic',
      status: 'pass',
      metric,
      detail: 'Microphone granted for voice commands; camera awaits opt-in.',
      commentary:
        'Voice uplink is hot and camera politely remains shuttered until you ask. Proper manners.',
    };
  }

  return {
    id: 'permissions',
    label: 'Camera & Mic',
    status: 'warn',
    metric,
    detail: 'Permissions will prompt only when you tap Speak or use the camera.',
    commentary:
      'Standing by politely for microphone and camera clearance. No eavesdropping without an invitation.',
  };
}

export function buildOverallVerdict(results: DiagnosticCheckResult[]): OverallVerdict {
  const totalCount = results.length;
  const passCount = results.filter((r) => r.status === 'pass').length;
  const warnCount = results.filter((r) => r.status === 'warn').length;
  const failCount = results.filter((r) => r.status === 'fail').length;
  const weighted = passCount + warnCount * 0.65;
  const scorePercent = totalCount > 0 ? Math.round((weighted / totalCount) * 100) : 0;

  if (failCount === 0 && warnCount === 0) {
    return {
      passCount,
      warnCount,
      failCount,
      totalCount,
      scorePercent,
      headline: `${passCount}/${totalCount} Systems Nominal`,
      spokenSummary:
        'Diagnostics complete. All systems are nominal — I am dangerously well prepared for your next command.',
    };
  }

  if (failCount === 0) {
    return {
      passCount,
      warnCount,
      failCount,
      totalCount,
      scorePercent,
      headline: `${passCount}/${totalCount} Nominal · ${warnCount} Advisory`,
      spokenSummary: `Diagnostics complete with ${passCount} nominal systems and ${warnCount} minor advisor${warnCount === 1 ? 'y' : 'ies'}. Nothing a calm cup of tea cannot handle.`,
    };
  }

  return {
    passCount,
    warnCount,
    failCount,
    totalCount,
    scorePercent,
    headline: `${passCount}/${totalCount} Nominal · ${failCount} Offline`,
    spokenSummary: `Diagnostics complete. ${failCount} subsystem${failCount === 1 ? ' is' : 's are'} offline, though I remain remarkably composed under pressure.`,
  };
}
