import { useCallback, useEffect, useRef, useState, type ChangeEvent } from 'react';
import {
  Camera,
  CameraOff,
  CheckCircle2,
  RefreshCw,
  ScanFace,
  ShieldCheck,
  Upload,
  UserCheck,
} from 'lucide-react';
import {
  addAdaptiveFaceTemplate,
  compareFaceAgainstProfile,
  extractFaceSignatureFromRgba,
  type BiometricProfile,
} from '../../shared/biometrics';
import { playHudChime } from '../hooks/useVoiceEngine';
import {
  clearBiometricProfile,
  loadBiometricProfile,
  saveBiometricProfile,
} from '../utils/storage';
import type { AuthMethod } from './BootSequenceOverlay';

interface BiometricAuthGateProps {
  sfxEnabled?: boolean;
  onAuthenticated: (method: AuthMethod) => void;
}

type FaceIdStep = 'enroll' | 'verify' | 'granted';

const FACE_PASS_THRESHOLD = 60;
const FACE_INSTANT_UNLOCK_THRESHOLD = 74;
const RING_RADIUS = 104;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

export function BiometricAuthGate({ sfxEnabled = true, onAuthenticated }: BiometricAuthGateProps) {
  const [profile, setProfile] = useState<BiometricProfile | null>(() => loadBiometricProfile());
  const [step, setStep] = useState<FaceIdStep>(() =>
    loadBiometricProfile() ? 'verify' : 'enroll'
  );

  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [faceMatchScore, setFaceMatchScore] = useState(0);
  const [lockProgress, setLockProgress] = useState(0);
  const [captureFlash, setCaptureFlash] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string>(() =>
    loadBiometricProfile()
      ? 'Look at your camera to verify your identity with Face ID.'
      : 'First-time setup: Capture your picture to enroll Face ID.'
  );

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const captureCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const camStreamRef = useRef<MediaStream | null>(null);
  const unlockedRef = useRef(false);

  const stopCamera = useCallback(() => {
    if (camStreamRef.current) {
      camStreamRef.current.getTracks().forEach((t) => t.stop());
      camStreamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraActive(false);
  }, []);

  const finishUnlock = useCallback(
    (method: AuthMethod, message: string) => {
      if (unlockedRef.current) return;
      unlockedRef.current = true;
      stopCamera();
      setLockProgress(100);
      setStep('granted');
      setStatusMessage(message);
      playHudChime('unlock', sfxEnabled);
      window.setTimeout(() => {
        onAuthenticated(method);
      }, 200);
    },
    [onAuthenticated, sfxEnabled, stopCamera]
  );

  const startCamera = useCallback(async () => {
    setCameraError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError('Camera API unavailable in this browser. Upload a photo or use fallback below.');
      return;
    }
    stopCamera();
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: { ideal: 480 }, height: { ideal: 360 } },
        audio: false,
      });
      camStreamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => {});
      }
      setCameraActive(true);
    } catch {
      setCameraError('Camera permission denied or no webcam detected.');
      setCameraActive(false);
    }
  }, [stopCamera]);

  useEffect(() => {
    if (step === 'enroll' || step === 'verify') {
      startCamera().catch(() => {});
    } else {
      stopCamera();
    }
    return () => {
      stopCamera();
    };
  }, [startCamera, step, stopCamera]);

  const extractFromSource = useCallback(
    (source: HTMLVideoElement | HTMLImageElement, mirror: boolean) => {
      const canvas = captureCanvasRef.current;
      if (!canvas) return null;

      const w = 128;
      const h = 128;
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) return null;

      const srcW =
        source instanceof HTMLVideoElement ? source.videoWidth : source.naturalWidth;
      const srcH =
        source instanceof HTMLVideoElement ? source.videoHeight : source.naturalHeight;
      if (!srcW || !srcH) return null;

      // Center-square cover crop so Face ID matches consistently regardless of aspect ratio
      const side = Math.min(srcW, srcH);
      const sx = (srcW - side) / 2;
      const sy = (srcH - side) / 2;

      ctx.save();
      if (mirror) {
        ctx.translate(w, 0);
        ctx.scale(-1, 1);
      }
      ctx.drawImage(source, sx, sy, side, side, 0, 0, w, h);
      ctx.restore();

      const cropX = Math.floor(w * 0.16);
      const cropY = Math.floor(h * 0.12);
      const cropW = Math.floor(w * 0.68);
      const cropH = Math.floor(h * 0.76);
      const imgData = ctx.getImageData(cropX, cropY, cropW, cropH);
      const extracted = extractFaceSignatureFromRgba(imgData.data, cropW, cropH);
      const thumbnail = canvas.toDataURL('image/jpeg', 0.78);
      return { ...extracted, thumbnail };
    },
    []
  );

  // Fast, adaptive Face ID live camera verification loop
  useEffect(() => {
    if (step !== 'verify' || !cameraActive || !profile) return;
    if (profile.faceMethod === 'fallback') return;

    const intervalId = window.setInterval(() => {
      if (unlockedRef.current) return;
      const video = videoRef.current;
      if (!video || video.readyState < 2) return;

      const live = extractFromSource(video, true);
      if (!live) return;

      const score = compareFaceAgainstProfile(profile, live.signature, live.histogram);
      setFaceMatchScore(score);

      if (score >= FACE_INSTANT_UNLOCK_THRESHOLD) {
        // High-confidence match: unlock immediately on first frame and learn lighting
        const adapted = addAdaptiveFaceTemplate(profile, live.signature, live.histogram);
        saveBiometricProfile(adapted);
        finishUnlock('face', `Face ID matched (${score}%). Welcome back.`);
        return;
      }

      if (score >= FACE_PASS_THRESHOLD) {
        setLockProgress((prev) => {
          const next = Math.min(100, prev + 52);
          if (next >= 100) {
            const adapted = addAdaptiveFaceTemplate(profile, live.signature, live.histogram);
            saveBiometricProfile(adapted);
            finishUnlock('face', `Face ID matched (${score}%). Welcome back.`);
          } else {
            setStatusMessage(`Recognized (${score}%). Unlocking...`);
          }
          return next;
        });
      } else {
        setLockProgress((prev) => Math.max(0, prev - 6));
        setStatusMessage(
          `Scanning... ${score}% match. Face the camera or tap "It's Me" to re-learn this lighting.`
        );
      }
    }, 150);

    return () => window.clearInterval(intervalId);
  }, [cameraActive, extractFromSource, finishUnlock, profile, step]);

  const handleConfirmItsMe = () => {
    if (!profile) return;
    const video = videoRef.current;
    if (video && video.readyState >= 2) {
      const live = extractFromSource(video, true);
      if (live) {
        const adapted = addAdaptiveFaceTemplate(profile, live.signature, live.histogram);
        saveBiometricProfile(adapted);
        setProfile(adapted);
      }
    }
    finishUnlock('face', 'Identity confirmed & lighting calibrated. Welcome back.');
  };

  const handleEnrollCapture = () => {
    const video = videoRef.current;
    if (!video || video.readyState < 2) {
      setCameraError('Webcam frame is not ready yet. Allow camera access or upload a photo.');
      return;
    }
    const captured = extractFromSource(video, true);
    if (!captured) {
      setCameraError('Could not read camera frame. Please try again.');
      return;
    }

    setCaptureFlash(true);
    window.setTimeout(() => setCaptureFlash(false), 260);

    const newProfile: BiometricProfile = {
      label: 'Authorized User',
      faceSignature: captured.signature,
      faceHistogram: captured.histogram,
      faceThumbnailDataUrl: captured.thumbnail,
      faceMethod: 'camera',
      enrolledAt: new Date().toISOString(),
    };
    saveBiometricProfile(newProfile);
    setProfile(newProfile);
    finishUnlock('face', 'Face ID enrolled & saved locally. Initializing HUD...');
  };

  const handlePhotoUpload = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = typeof reader.result === 'string' ? reader.result : '';
      if (!dataUrl) return;
      const img = new Image();
      img.onload = () => {
        const extracted = extractFromSource(img, false);
        if (!extracted) {
          setCameraError('Could not process that image. Please try another photo.');
          return;
        }
        const newProfile: BiometricProfile = {
          label: 'Authorized User',
          faceSignature: extracted.signature,
          faceHistogram: extracted.histogram,
          faceThumbnailDataUrl: extracted.thumbnail,
          faceMethod: 'upload',
          enrolledAt: new Date().toISOString(),
        };
        saveBiometricProfile(newProfile);
        setProfile(newProfile);
        finishUnlock('face', 'Face ID picture enrolled locally. Initializing HUD...');
      };
      img.onerror = () => setCameraError('Invalid image file selected.');
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleEnrollFallback = () => {
    const newProfile: BiometricProfile = {
      label: 'Authorized User',
      faceSignature: new Array<number>(48).fill(0.5),
      faceHistogram: new Array<number>(12).fill(0.25),
      faceThumbnailDataUrl: null,
      faceMethod: 'fallback',
      enrolledAt: new Date().toISOString(),
    };
    saveBiometricProfile(newProfile);
    setProfile(newProfile);
    finishUnlock('fallback', 'Local profile saved without camera. Initializing HUD...');
  };

  const handleResetFaceId = () => {
    unlockedRef.current = false;
    stopCamera();
    clearBiometricProfile();
    setProfile(null);
    setFaceMatchScore(0);
    setLockProgress(0);
    setCameraError(null);
    setStatusMessage('Face ID cleared. Capture a new picture to re-enroll.');
    setStep('enroll');
  };

  const ringOffset = RING_CIRCUMFERENCE * (1 - lockProgress / 100);
  const isMatched = step === 'granted' || (step === 'verify' && faceMatchScore >= FACE_PASS_THRESHOLD);
  const showFallbackUnlock =
    step === 'verify' && (Boolean(cameraError) || profile?.faceMethod === 'fallback');

  return (
    <div
      data-testid="biometric-auth-gate"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#04070D]/95 p-4 backdrop-blur-xl"
    >
      <canvas ref={captureCanvasRef} className="hidden" aria-hidden="true" />
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        onChange={handlePhotoUpload}
        className="hidden"
        aria-label="Upload Face ID picture"
      />

      <div className="hud-panel relative w-full max-w-md overflow-hidden rounded-xl p-6 sm:p-7">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-white/10 pb-4">
          <div className="flex items-center gap-3">
            <div
              className={`flex h-10 w-10 items-center justify-center rounded-lg border transition-colors ${
                step === 'granted'
                  ? 'border-emerald-400/50 bg-emerald-500/15 text-emerald-300'
                  : 'border-cyan-400/40 bg-cyan-500/10 text-cyan-300'
              }`}
            >
              {step === 'granted' ? (
                <ShieldCheck className="h-5 w-5" />
              ) : (
                <ScanFace className="h-5 w-5" />
              )}
            </div>
            <div>
              <h1 className="font-display text-lg font-semibold tracking-wide text-cyan-100">
                {step === 'enroll'
                  ? 'Set Up Face ID'
                  : step === 'granted'
                    ? 'Identity Verified'
                    : 'Face ID'}
              </h1>
              <p className="text-xs text-slate-400">
                {step === 'enroll'
                  ? 'Save your reference photo locally'
                  : step === 'granted'
                    ? 'Unlocking JARVIS HUD'
                    : 'Live webcam check · No voice'}
              </p>
            </div>
          </div>

          {profile && step !== 'granted' && (
            <button
              type="button"
              onClick={handleResetFaceId}
              className="inline-flex items-center gap-1 rounded border border-white/15 bg-slate-950/60 px-2.5 py-1 text-[11px] text-slate-300 hover:border-cyan-400/45 hover:text-cyan-100 whitespace-nowrap shrink-0"
            >
              <RefreshCw className="h-3 w-3 shrink-0" />
              Reset Face ID
            </button>
          )}
        </div>

        {/* Face ID Squircle Viewfinder + Circular Progress Ring */}
        <div className="mt-6 flex flex-col items-center">
          <div className="relative flex h-60 w-60 items-center justify-center">
            {/* Outer Progress Ring */}
            <svg
              className="pointer-events-none absolute inset-0 h-full w-full -rotate-90"
              viewBox="0 0 228 228"
              aria-hidden="true"
            >
              <circle
                cx="114"
                cy="114"
                r={RING_RADIUS}
                fill="none"
                stroke="rgba(56, 189, 248, 0.14)"
                strokeWidth="4"
              />
              <circle
                cx="114"
                cy="114"
                r={RING_RADIUS}
                fill="none"
                stroke={isMatched ? '#34d399' : '#22d3ee'}
                strokeWidth="4"
                strokeLinecap="round"
                strokeDasharray={RING_CIRCUMFERENCE}
                strokeDashoffset={step === 'granted' ? 0 : ringOffset}
                className="transition-all duration-200"
              />
            </svg>

            {/* Camera Window */}
            <div
              className={`relative h-48 w-48 overflow-hidden rounded-[28px] border-2 bg-[#050a14] transition-colors ${
                isMatched ? 'border-emerald-400/90' : 'border-cyan-400/45'
              }`}
            >
              <video
                ref={videoRef}
                autoPlay
                playsInline
                muted
                className={`h-full w-full -scale-x-100 object-cover transition-opacity duration-300 ${
                  cameraActive ? 'opacity-100' : 'opacity-0'
                }`}
              />

              {/* Flash on capture */}
              {captureFlash && (
                <div className="pointer-events-none absolute inset-0 bg-white/80 transition-opacity" />
              )}

              {/* Idle / Missing Camera Placeholder */}
              {!cameraActive && step !== 'granted' && (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 p-4 text-center text-xs text-slate-400">
                  <CameraOff className="h-8 w-8 text-cyan-400/55" />
                  <span className="leading-snug">
                    {cameraError ? 'Webcam unavailable' : 'Starting camera...'}
                  </span>
                </div>
              )}

              {/* Granted Checkmark Overlay */}
              {step === 'granted' && (
                <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#04070D]/80 text-emerald-300">
                  <CheckCircle2 className="h-14 w-14" />
                  <span className="mt-2 font-mono text-xs tracking-wider">UNLOCKED</span>
                </div>
              )}

              {/* Face ID Corner Brackets */}
              {step !== 'granted' && (
                <div className="pointer-events-none absolute inset-4">
                  <span
                    className={`absolute left-0 top-0 h-5 w-5 rounded-tl-lg border-l-2 border-t-2 ${
                      isMatched ? 'border-emerald-400' : 'border-cyan-300'
                    }`}
                  />
                  <span
                    className={`absolute right-0 top-0 h-5 w-5 rounded-tr-lg border-r-2 border-t-2 ${
                      isMatched ? 'border-emerald-400' : 'border-cyan-300'
                    }`}
                  />
                  <span
                    className={`absolute bottom-0 left-0 h-5 w-5 rounded-bl-lg border-b-2 border-l-2 ${
                      isMatched ? 'border-emerald-400' : 'border-cyan-300'
                    }`}
                  />
                  <span
                    className={`absolute bottom-0 right-0 h-5 w-5 rounded-br-lg border-b-2 border-r-2 ${
                      isMatched ? 'border-emerald-400' : 'border-cyan-300'
                    }`}
                  />
                </div>
              )}

              {/* Sweeping Scan Beam */}
              {cameraActive && step === 'verify' && (
                <div
                  className={`pointer-events-none absolute left-3 right-3 h-0.5 rounded-full shadow-[0_0_12px_2px_rgba(34,211,238,0.8)] animate-faceid-scan ${
                    isMatched ? 'bg-emerald-300' : 'bg-cyan-300'
                  }`}
                />
              )}
            </div>
          </div>

          {/* Match Metric Readout */}
          {step === 'verify' && (
            <div className="mt-3 flex items-center gap-3 font-mono text-[11px] tabular-nums">
              <span className={isMatched ? 'text-emerald-300 font-semibold' : 'text-cyan-200'}>
                {cameraActive
                  ? `Match ${faceMatchScore}% / ${FACE_PASS_THRESHOLD}%`
                  : 'Camera standby'}
              </span>
              {profile?.faceThumbnailDataUrl && (
                <div className="flex items-center gap-1.5 rounded border border-white/10 bg-slate-950/70 px-1.5 py-0.5">
                  <img
                    src={profile.faceThumbnailDataUrl}
                    alt="Enrolled Face ID reference"
                    className="h-5 w-5 rounded object-cover"
                  />
                  <span className="text-[10px] text-slate-400">Saved face</span>
                </div>
              )}
            </div>
          )}

          {step === 'enroll' && (
            <div className="mt-3 flex items-center gap-1.5 font-mono text-[11px] text-slate-400">
              <UserCheck className="h-3.5 w-3.5 text-cyan-400/75" />
              <span>Stored strictly on this device</span>
            </div>
          )}

          <p className="mt-3 text-center text-xs text-slate-300">{statusMessage}</p>
          {cameraError && (
            <p className="mt-1.5 text-center font-mono text-[11px] text-amber-300" role="alert">
              {cameraError}
            </p>
          )}
        </div>

        {/* Action Controls */}
        {step !== 'granted' && (
          <div className="mt-5 flex flex-col gap-2">
            {step === 'enroll' ? (
              <>
                <button
                  type="button"
                  onClick={handleEnrollCapture}
                  disabled={!cameraActive}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-cyan-400 px-4 py-2.5 text-xs font-semibold text-slate-950 transition-colors hover:bg-cyan-300 disabled:cursor-not-allowed disabled:opacity-45"
                >
                  <ScanFace className="h-4 w-4" />
                  Capture Face ID Photo
                </button>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-white/15 bg-slate-950/70 px-3 py-2 text-xs text-slate-200 hover:border-cyan-400/45"
                  >
                    <Upload className="h-3.5 w-3.5" />
                    Upload Picture
                  </button>
                  <button
                    type="button"
                    onClick={handleEnrollFallback}
                    className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-700 bg-slate-950/60 px-3 py-2 text-xs text-slate-300 hover:border-cyan-400/40"
                  >
                    Skip (Fallback)
                  </button>
                </div>

                {!cameraActive && (
                  <button
                    type="button"
                    onClick={startCamera}
                    className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-cyan-400/35 bg-cyan-500/10 px-3 py-2 text-xs text-cyan-100 hover:bg-cyan-500/20"
                  >
                    <Camera className="h-3.5 w-3.5" />
                    Retry Webcam
                  </button>
                )}
              </>
            ) : (
              <div className="flex flex-wrap items-center justify-center gap-2">
                {cameraActive && (
                  <button
                    type="button"
                    onClick={handleConfirmItsMe}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-400 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-emerald-300"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    It&apos;s Me · Enter
                  </button>
                )}

                <button
                  type="button"
                  onClick={startCamera}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-400/35 bg-cyan-500/10 px-4 py-2 text-xs font-medium text-cyan-100 hover:bg-cyan-500/20"
                >
                  <Camera className="h-3.5 w-3.5" />
                  {cameraActive ? 'Rescan Camera' : 'Enable Webcam'}
                </button>

                {showFallbackUnlock && (
                  <button
                    type="button"
                    onClick={() =>
                      finishUnlock('fallback', 'Unlocked via fallback (no webcam detected).')
                    }
                    className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-400 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-emerald-300"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Continue Without Camera
                  </button>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
