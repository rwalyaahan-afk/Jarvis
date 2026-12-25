import { useCallback, useEffect, useRef, useState } from 'react';
import { extractWakeWordCommand } from '../../shared/jarvisCore';
import {
  loadVoiceSettings,
  saveVoiceSettings,
  type VoiceSettings,
} from '../utils/storage';

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  length: number;
  [index: number]: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike extends Event {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: SpeechRecognitionResultLike;
  };
}

interface SpeechRecognitionErrorEventLike extends Event {
  error: string;
}

interface SpeechRecognitionLike extends EventTarget {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  start: () => void;
  stop: () => void;
  abort: () => void;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

declare global {
  interface Window {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  }
}

export interface UseVoiceEngineOptions {
  onFinalTranscript: (transcript: string) => void;
  onWakeDetected?: () => void;
  onError?: (message: string) => void;
}

import { playHudChime, type HudSfxType } from '../utils/sfxEngine';
export { playHudChime, type HudSfxType };

export function useVoiceEngine({
  onFinalTranscript,
  onWakeDetected,
  onError,
}: UseVoiceEngineOptions) {
  const [settings, setSettings] = useState<VoiceSettings>(() => loadVoiceSettings());
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [isListening, setIsListening] = useState(false);
  const [continuousMode, setContinuousMode] = useState(false);
  const [wakeArmed, setWakeArmed] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [liveTranscript, setLiveTranscript] = useState('');
  const [audioLevel, setAudioLevel] = useState(0);
  const [recognitionSupported] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return Boolean(window.SpeechRecognition || window.webkitSpeechRecognition);
  });
  const [ttsSupported] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return 'speechSynthesis' in window;
  });

  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const continuousRef = useRef(continuousMode);
  const wakeArmedRef = useRef(wakeArmed);
  const awaitingWakeCommandRef = useRef(false);
  const shouldKeepListeningRef = useRef(false);
  const onFinalRef = useRef(onFinalTranscript);
  const onWakeRef = useRef(onWakeDetected);
  const onErrorRef = useRef(onError);
  const settingsRef = useRef(settings);

  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);

  useEffect(() => {
    onFinalRef.current = onFinalTranscript;
  }, [onFinalTranscript]);

  useEffect(() => {
    onWakeRef.current = onWakeDetected;
  }, [onWakeDetected]);

  useEffect(() => {
    onErrorRef.current = onError;
  }, [onError]);

  useEffect(() => {
    continuousRef.current = continuousMode;
  }, [continuousMode]);

  useEffect(() => {
    wakeArmedRef.current = wakeArmed;
  }, [wakeArmed]);

  useEffect(() => {
    settingsRef.current = settings;
    saveVoiceSettings(settings);
  }, [settings]);

  useEffect(() => {
    if (!ttsSupported) return;
    const synth = window.speechSynthesis;
    const loadVoices = () => {
      const raw = synth.getVoices();
      const seen = new Set<string>();
      const available = raw.filter((v) => {
        const key = `${v.voiceURI}::${v.lang}::${v.name}`;
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      });
      setVoices(available);
      if (available.length > 0 && !settingsRef.current.voiceURI) {
        const preferred =
          available.find(
            (v) => /en-GB/i.test(v.lang) && /male|daniel|oliver|george|arthur/i.test(v.name)
          ) ||
          available.find((v) => /en-GB/i.test(v.lang)) ||
          available.find((v) => /^en/i.test(v.lang)) ||
          available[0];
        if (preferred) {
          setSettings((prev) => ({ ...prev, voiceURI: preferred.voiceURI }));
        }
      }
    };
    loadVoices();
    synth.addEventListener?.('voiceschanged', loadVoices);
    return () => synth.removeEventListener?.('voiceschanged', loadVoices);
  }, [ttsSupported]);

  const stopAudioMeter = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      mediaStreamRef.current = null;
    }
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    analyserRef.current = null;
    setAudioLevel(0);
  }, []);

  const startAudioMeter = useCallback(async () => {
    if (!navigator.mediaDevices?.getUserMedia) return;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AudioCtx();
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      source.connect(analyser);

      mediaStreamRef.current = stream;
      audioCtxRef.current = ctx;
      analyserRef.current = analyser;

      const buffer = new Uint8Array(analyser.frequencyBinCount);
      const tick = () => {
        if (!analyserRef.current) return;
        analyserRef.current.getByteFrequencyData(buffer);
        let sum = 0;
        for (let i = 0; i < buffer.length; i += 1) sum += buffer[i];
        setAudioLevel(Math.min(1, sum / buffer.length / 88));
        rafRef.current = requestAnimationFrame(tick);
      };
      rafRef.current = requestAnimationFrame(tick);
    } catch {
      // Fallback gracefully when mic stream meter isn't available.
    }
  }, []);

  const stopSpeaking = useCallback(() => {
    if (!ttsSupported) return;
    window.speechSynthesis.cancel();
    setIsSpeaking(false);
  }, [ttsSupported]);

  const speak = useCallback(
    (text: string, override?: { pitch?: number; rate?: number }) => {
      if (!ttsSupported || settingsRef.current.muted || !text.trim()) return;
      try {
        window.speechSynthesis.cancel();
        const utterance = new SpeechSynthesisUtterance(text);
        utterance.rate = override?.rate ?? settingsRef.current.rate;
        utterance.pitch = override?.pitch ?? 0.94;
        const matchedVoice = voices.find((v) => v.voiceURI === settingsRef.current.voiceURI);
        if (matchedVoice) utterance.voice = matchedVoice;
        utterance.onstart = () => setIsSpeaking(true);
        utterance.onend = () => setIsSpeaking(false);
        utterance.onerror = () => setIsSpeaking(false);
        window.speechSynthesis.speak(utterance);
      } catch {
        setIsSpeaking(false);
      }
    },
    [ttsSupported, voices]
  );

  const stopListening = useCallback((silent = false) => {
    const wasActive = Boolean(recognitionRef.current);
    shouldKeepListeningRef.current = false;
    awaitingWakeCommandRef.current = false;
    setIsListening(false);
    setWakeArmed(false);
    stopAudioMeter();
    if (recognitionRef.current) {
      try {
        recognitionRef.current.onend = null;
        recognitionRef.current.stop();
      } catch {
        // Ignore stop errors.
      }
      recognitionRef.current = null;
    }
    if (wasActive && !silent) {
      playHudChime('voice_stop');
    }
  }, [stopAudioMeter]);

  const startListening = useCallback(
    (options?: { continuous?: boolean; wakeWord?: boolean }) => {
      if (!recognitionSupported) {
        onErrorRef.current?.('Speech recognition is not supported in this browser.');
        return;
      }
      const Ctor = window.SpeechRecognition || window.webkitSpeechRecognition;
      if (!Ctor) return;

      stopListening(true);
      stopSpeaking();

      const useWake = Boolean(options?.wakeWord);
      const useContinuous = Boolean(options?.continuous) || useWake;
      shouldKeepListeningRef.current = useContinuous;
      setWakeArmed(useWake);
      wakeArmedRef.current = useWake;
      setContinuousMode(Boolean(options?.continuous) && !useWake);
      awaitingWakeCommandRef.current = false;

      const recognition = new Ctor();
      recognition.continuous = useContinuous;
      recognition.interimResults = true;
      recognition.lang = 'en-US';

      recognition.onresult = (event: SpeechRecognitionEventLike) => {
        let interim = '';
        let finalChunk = '';
        for (let i = event.resultIndex; i < event.results.length; i += 1) {
          const result = event.results[i];
          const text = result[0]?.transcript ?? '';
          if (result.isFinal) finalChunk += text;
          else interim += text;
        }

        const display = (interim || finalChunk).trim();
        setLiveTranscript(display);

        if (!finalChunk.trim()) return;
        const spoken = finalChunk.trim();

        if (wakeArmedRef.current) {
          if (awaitingWakeCommandRef.current) {
            awaitingWakeCommandRef.current = false;
            setLiveTranscript('');
            onFinalRef.current(spoken);
            return;
          }

          const extracted = extractWakeWordCommand(spoken, 'jarvis');
          if (extracted === null) {
            return;
          }
          playHudChime('voice_wake');
          onWakeRef.current?.();
          setLiveTranscript('');
          if (extracted.length > 0) {
            onFinalRef.current(extracted);
          } else {
            awaitingWakeCommandRef.current = true;
            setLiveTranscript('Wake word heard — speak your command...');
          }
          return;
        }

        setLiveTranscript('');
        onFinalRef.current(spoken);
        if (!useContinuous) {
          stopListening();
        }
      };

      recognition.onerror = (event: SpeechRecognitionErrorEventLike) => {
        if (event.error !== 'no-speech' && event.error !== 'aborted') {
          onErrorRef.current?.(`Voice input error: ${event.error}`);
        }
        if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
          shouldKeepListeningRef.current = false;
          setContinuousMode(false);
          setWakeArmed(false);
          stopListening();
        }
      };

      recognition.onend = () => {
        if (shouldKeepListeningRef.current && (continuousRef.current || wakeArmedRef.current)) {
          try {
            recognition.start();
            return;
          } catch {
            // Fall through to idle state.
          }
        }
        setIsListening(false);
        stopAudioMeter();
      };

      recognitionRef.current = recognition;
      setIsListening(true);
      setLiveTranscript(useWake ? 'Listening for wake word "Hey JARVIS"...' : '');
      startAudioMeter().catch(() => {});

      try {
        recognition.start();
        playHudChime('voice_start');
      } catch (err) {
        setIsListening(false);
        stopAudioMeter();
        onErrorRef.current?.(
          err instanceof Error ? err.message : 'Unable to start voice recognition.'
        );
      }
    },
    [recognitionSupported, startAudioMeter, stopAudioMeter, stopListening, stopSpeaking]
  );

  const toggleContinuousMode = useCallback(() => {
    if (continuousMode) {
      setContinuousMode(false);
      stopListening();
    } else {
      startListening({ continuous: true, wakeWord: false });
    }
  }, [continuousMode, startListening, stopListening]);

  const toggleWakeWordMode = useCallback(() => {
    if (wakeArmed) {
      setSettings((prev) => ({ ...prev, wakeWordEnabled: false }));
      stopListening();
    } else {
      setSettings((prev) => ({ ...prev, wakeWordEnabled: true }));
      startListening({ continuous: true, wakeWord: true });
    }
  }, [startListening, stopListening, wakeArmed]);

  useEffect(() => {
    return () => {
      stopListening();
      stopSpeaking();
    };
  }, [stopListening, stopSpeaking]);

  return {
    recognitionSupported,
    ttsSupported,
    voices,
    muted: settings.muted,
    voiceURI: settings.voiceURI,
    isListening,
    continuousMode,
    wakeArmed,
    isSpeaking,
    liveTranscript,
    audioLevel,
    setMuted: (muted: boolean) => {
      setSettings((prev) => ({ ...prev, muted }));
      if (muted) stopSpeaking();
    },
    setVoiceURI: (voiceURI: string) => setSettings((prev) => ({ ...prev, voiceURI })),
    startListening,
    stopListening,
    toggleContinuousMode,
    toggleWakeWordMode,
    speak,
    stopSpeaking,
  };
}
