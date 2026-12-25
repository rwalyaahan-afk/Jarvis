import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  AlertTriangle,
  Box,
  Camera,
  CameraOff,
  CheckCircle2,
  ClipboardList,
  Cpu,
  FolderSearch,
  Mic,
  MicOff,
  Package,
  Printer,
  Save,
  ScanLine,
  Search,
  Send,
  ShoppingBag,
  Upload,
} from 'lucide-react';
import {
  MATERIALS,
  buildOrderSpec,
  computePartMetrics,
  generateGCodeLine,
  matchWorkshopProject,
  type BomItem,
  type CadShapeType,
  type MaterialId,
  type PartOrderSpec,
  type PrintJobState,
  type WorkshopProject,
} from '../../shared/workshop';
import { playHudChime } from '../hooks/useVoiceEngine';
import { CadHologramViewport } from './CadHologramViewport';

interface WorkshopViewProps {
  projects: WorkshopProject[];
  orders: PartOrderSpec[];
  sfxEnabled: boolean;
  isListening: boolean;
  recognitionSupported: boolean;
  lastVoiceTranscript: string;
  onUpdateProjects: (next: WorkshopProject[]) => void;
  onUpdateOrders: (next: PartOrderSpec[]) => void;
  onSpeak: (text: string) => void;
  onStartVoice: () => void;
  onStopVoice: () => void;
  onToast: (title: string, detail: string) => void;
}

interface WorkshopMessage {
  id: string;
  role: 'user' | 'jarvis' | 'alert';
  text: string;
  time: string;
}

interface ScanResult {
  diagnosis: string;
  defects: string[];
  partName: string;
  shapeType: CadShapeType;
  recommendedMaterial: MaterialId;
  dimensionsMm: { x: number; y: number; z: number };
  wallThicknessMm: number;
  infillPercent: number;
  warnings: string[];
  bom: BomItem[];
}

export function WorkshopView({
  projects,
  orders,
  sfxEnabled,
  isListening,
  recognitionSupported,
  lastVoiceTranscript,
  onUpdateProjects,
  onUpdateOrders,
  onSpeak,
  onStartVoice,
  onStopVoice,
  onToast,
}: WorkshopViewProps) {
  const [centerMode, setCenterMode] = useState<'cad' | 'scan'>('cad');
  const [rightTab, setRightTab] = useState<'console' | 'bom' | 'fab'>('console');
  const [vaultQuery, setVaultQuery] = useState('');
  const [activeId, setActiveId] = useState<string>(projects[0]?.id ?? 'iron_man_magnetic_boots');
  const [recalledId, setRecalledId] = useState<string | null>(null);

  const activeProject = useMemo(
    () => projects.find((p) => p.id === activeId) ?? projects[0],
    [activeId, projects]
  );

  // Live parametric slider state linked to active project
  const [scale, setScale] = useState<number>(activeProject?.spec.scale ?? 1);
  const [wallMm, setWallMm] = useState<number>(activeProject?.spec.wallThicknessMm ?? 3.0);
  const [material, setMaterial] = useState<MaterialId>(activeProject?.spec.material ?? 'titanium');

  useEffect(() => {
    if (!activeProject) return;
    setScale(activeProject.spec.scale);
    setWallMm(activeProject.spec.wallThicknessMm);
    setMaterial(activeProject.spec.material);
  }, [activeProject]);

  const metrics = useMemo(
    () =>
      computePartMetrics(
        activeProject.spec,
        scale,
        wallMm,
        material
      ),
    [activeProject, material, scale, wallMm]
  );

  // Console chat state
  const [messages, setMessages] = useState<WorkshopMessage[]>([
    {
      id: 'w_init',
      role: 'jarvis',
      text: 'Workshop online, sir. Select a schematic from the vault, describe a part to generate in 3D, or switch to Camera Scan to diagnose a component.',
      time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    },
  ]);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);

  // Camera scan state
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [camActive, setCamActive] = useState(false);
  const [camError, setCamError] = useState<string | null>(null);
  const [uploadedPreview, setUploadedPreview] = useState<string | null>(null);
  const [scanning, setScanning] = useState(false);
  const [scanResult, setScanResult] = useState<ScanResult | null>(null);

  // 3D Printer Queue simulation
  const [printJob, setPrintJob] = useState<PrintJobState>({
    id: 'idle',
    partName: 'Standby',
    materialName: '—',
    progress: 0,
    status: 'idle',
    nozzleTempC: 24,
    targetNozzleC: 210,
    bedTempC: 22,
    targetBedC: 60,
    etaMinutes: 0,
    currentLayer: 0,
    totalLayers: 180,
    gcodeLine: '; Printer idle — queue a CAD part to begin.',
  });

  // Order draft state
  const [orderQty, setOrderQty] = useState(1);
  const [orderTol, setOrderTol] = useState('±0.05 mm');
  const [orderDraft, setOrderDraft] = useState<PartOrderSpec | null>(null);

  const pushMsg = useCallback((role: WorkshopMessage['role'], text: string) => {
    setMessages((prev) => [
      ...prev,
      {
        id: `wm_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
        role,
        text,
        time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      },
    ]);
  }, []);

  const stopWebcam = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) videoRef.current.srcObject = null;
    setCamActive(false);
  }, []);

  const startWebcam = useCallback(async () => {
    setCamError(null);
    setUploadedPreview(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setCamError('Webcam API unavailable in this browser. Upload a photo instead.');
      return;
    }
    stopWebcam();
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => {});
      }
      setCamActive(true);
    } catch {
      setCamError('Webcam permission denied or no camera detected. Upload a photo below.');
    }
  }, [stopWebcam]);

  useEffect(() => {
    if (centerMode !== 'scan') stopWebcam();
    return () => stopWebcam();
  }, [centerMode, stopWebcam]);

  // Simulated 3D Printer progress tick
  useEffect(() => {
    if (printJob.status !== 'heating' && printJob.status !== 'printing') return;
    const id = window.setInterval(() => {
      setPrintJob((prev) => {
        if (prev.status === 'heating') {
          const nextNozzle = Math.min(prev.targetNozzleC, prev.nozzleTempC + 28);
          const nextBed = Math.min(prev.targetBedC, prev.bedTempC + 10);
          const ready = nextNozzle >= prev.targetNozzleC && nextBed >= prev.targetBedC;
          return {
            ...prev,
            nozzleTempC: nextNozzle,
            bedTempC: nextBed,
            status: ready ? 'printing' : 'heating',
            gcodeLine: ready ? 'G28 ; Homing axes — print initiated' : `M109 S${prev.targetNozzleC} ; Heating nozzle...`,
          };
        }

        const nextProg = Math.min(100, prev.progress + 3.5);
        const done = nextProg >= 100;
        if (done) {
          playHudChime('unlock', sfxEnabled);
          onToast('Print Complete', `${prev.partName} finished fabricating.`);
          onSpeak(`Print job complete, sir. ${prev.partName} is ready on the bed.`);
        }
        return {
          ...prev,
          progress: Number(nextProg.toFixed(1)),
          status: done ? 'complete' : 'printing',
          currentLayer: Math.round((nextProg / 100) * prev.totalLayers),
          etaMinutes: done ? 0 : Math.max(1, Math.round((1 - nextProg / 100) * metrics.estimatedPrintMinutes)),
          gcodeLine: done
            ? 'M84 ; Motors disabled — part complete'
            : generateGCodeLine(nextProg, activeProject.spec),
        };
      });
    }, 650);
    return () => window.clearInterval(id);
  }, [activeProject.spec, metrics.estimatedPrintMinutes, onSpeak, onToast, printJob.status, sfxEnabled]);

  const handleStartPrint = useCallback(() => {
    const mat = MATERIALS[material];
    const targetNoz = mat.nozzleTempC > 0 ? mat.nozzleTempC : 265;
    const targetBed = mat.bedTempC > 0 ? mat.bedTempC : 85;
    setPrintJob({
      id: `job_${Date.now()}`,
      partName: activeProject.name,
      materialName: mat.shortName,
      progress: 0,
      status: 'heating',
      nozzleTempC: 32,
      targetNozzleC: targetNoz,
      bedTempC: 24,
      targetBedC: targetBed,
      etaMinutes: metrics.estimatedPrintMinutes,
      currentLayer: 0,
      totalLayers: Math.max(80, Math.round(metrics.scaledDimsMm.y / 0.3)),
      gcodeLine: `M104 S${targetNoz} ; Queuing ${activeProject.name}`,
    });
    setRightTab('fab');
    playHudChime('command', sfxEnabled);
    const reply = `Queued ${activeProject.name} in ${mat.shortName}, sir. Heating nozzle to ${targetNoz}°C now.`;
    pushMsg('jarvis', reply);
    onSpeak(reply);
  }, [activeProject.name, material, metrics.estimatedPrintMinutes, metrics.scaledDimsMm.y, onSpeak, pushMsg, sfxEnabled]);

  const handlePrepareOrder = useCallback(() => {
    const draftSpec = buildOrderSpec(
      { ...activeProject.spec, scale, wallThicknessMm: wallMm, material },
      metrics,
      orderQty,
      orderTol
    );
    setOrderDraft(draftSpec);
    setRightTab('fab');
    playHudChime('ping', sfxEnabled);
    const reply = `Drafted ${draftSpec.process} order for ${draftSpec.quantity}× ${draftSpec.partName} at $${draftSpec.estimatedPriceUsd.toFixed(2)}. Awaiting your confirmation, sir.`;
    pushMsg('jarvis', reply);
    onSpeak('Order draft prepared, sir. Please confirm before dispatch.');
  }, [activeProject.spec, material, metrics, onSpeak, orderQty, orderTol, pushMsg, scale, sfxEnabled, wallMm]);

  const handleConfirmOrder = () => {
    if (!orderDraft) return;
    const confirmed: PartOrderSpec = {
      ...orderDraft,
      status: 'confirmed',
      confirmedAt: new Date().toISOString(),
    };
    onUpdateOrders([confirmed, ...orders]);
    setOrderDraft(null);
    playHudChime('unlock', sfxEnabled);
    pushMsg('jarvis', `Done, sir. Fabrication order #${confirmed.id.slice(-5).toUpperCase()} dispatched (${confirmed.quantity}× ${confirmed.partName}, $${confirmed.estimatedPriceUsd.toFixed(2)}).`);
    onSpeak('Done, sir.');
    onToast('Order Confirmed', `${confirmed.partName} dispatched.`);
  };

  const handleSaveCurrentToVault = () => {
    const updated: WorkshopProject = {
      ...activeProject,
      updatedAt: new Date().toISOString(),
      spec: { ...activeProject.spec, scale, wallThicknessMm: wallMm, material },
    };
    onUpdateProjects(projects.map((p) => (p.id === updated.id ? updated : p)));
    playHudChime('ping', sfxEnabled);
    pushMsg('jarvis', `Saved updated tolerances for ${updated.name}, sir.`);
    onToast('Schematic Saved', updated.name);
  };

  const handleUploadImage = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    stopWebcam();
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setUploadedPreview(reader.result);
        setScanResult(null);
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleScanObject = async () => {
    let dataUrl = uploadedPreview;
    if (!dataUrl && videoRef.current && videoRef.current.readyState >= 2) {
      const c = document.createElement('canvas');
      const v = videoRef.current;
      const sc = Math.min(1, 960 / (v.videoWidth || 640));
      c.width = Math.round((v.videoWidth || 640) * sc);
      c.height = Math.round((v.videoHeight || 480) * sc);
      const ctx = c.getContext('2d');
      if (ctx) {
        ctx.drawImage(v, 0, 0, c.width, c.height);
        dataUrl = c.toDataURL('image/jpeg', 0.82);
      }
    }
    if (!dataUrl) {
      setCamError('Enable webcam or upload a photo before scanning.');
      playHudChime('alert', sfxEnabled);
      return;
    }

    const base64 = dataUrl.split(',')[1] || '';
    const mimeMatch = dataUrl.match(/^data:(image\/[a-z]+);/i);
    const mimeType = mimeMatch ? mimeMatch[1] : 'image/jpeg';

    setScanning(true);
    setCamError(null);
    playHudChime('command', sfxEnabled);

    try {
      const res = await fetch('/api/workshop/scan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ imageBase64: base64, mimeType }),
      });
      const data = (await res.json()) as ScanResult & { error?: string };
      if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
      setScanResult(data);
      playHudChime('ping', sfxEnabled);
      pushMsg('jarvis', data.diagnosis);
      onSpeak(data.diagnosis);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Optical scan failed.';
      setCamError(msg);
      playHudChime('alert', sfxEnabled);
      pushMsg('alert', msg);
    } finally {
      setScanning(false);
    }
  };

  const handleBuildReplacement3D = () => {
    if (!scanResult) return;
    const created: WorkshopProject = {
      id: `scan_${Date.now()}`,
      name: scanResult.partName,
      category: 'Scanned Replacement',
      status: 'Prototype',
      updatedAt: new Date().toISOString(),
      spec: {
        name: scanResult.partName,
        shapeType: scanResult.shapeType,
        dimensionsMm: scanResult.dimensionsMm,
        scale: 1,
        wallThicknessMm: scanResult.wallThicknessMm,
        infillPercent: scanResult.infillPercent,
        material: scanResult.recommendedMaterial,
        volumeFraction: 0.36,
        summary: scanResult.diagnosis,
      },
      bottleneck: scanResult.warnings[0] || 'Verify physical dimensions with calipers before fabrication.',
      warnings: scanResult.warnings,
      bom: scanResult.bom.length > 0 ? scanResult.bom : activeProject.bom,
    };
    onUpdateProjects([created, ...projects]);
    setActiveId(created.id);
    setCenterMode('cad');
    playHudChime('unlock', sfxEnabled);
    const reply = `Rendering ${created.name} in 3D now, sir. Recommended material: ${MATERIALS[created.spec.material].shortName}.`;
    pushMsg('jarvis', reply);
    onSpeak(reply);
  };

  const handleWorkshopCommand = useCallback(
    async (rawText: string) => {
      const text = rawText.trim();
      if (!text || busy) return;
      pushMsg('user', text);
      setDraft('');
      setBusy(true);
      playHudChime('command', sfxEnabled);

      const lower = text.toLowerCase();

      // Fast deterministic local recall / action routing
      if (/\b(pull up|show|recall|load|open)\b.*\b(boot|paddle|dum-?e|fire bot|everything on)\b/.test(lower)) {
        const hit = matchWorkshopProject(text, projects);
        if (hit) {
          setActiveId(hit.id);
          setRecalledId(hit.id);
          setCenterMode('cad');
          setRightTab('bom');
          playHudChime('ping', sfxEnabled);
          const reply = `Pulling up ${hit.name}, sir. Note the primary bottleneck: ${hit.bottleneck}`;
          pushMsg('jarvis', reply);
          onSpeak(reply);
          setBusy(false);
          return;
        }
      }

      if (/\bscan this|scan object|open camera|camera scan\b/.test(lower)) {
        setCenterMode('scan');
        pushMsg('jarvis', 'Switching viewport to Optical Scan Mode, sir.');
        onSpeak('Switching viewport to optical scan mode, sir.');
        setBusy(false);
        return;
      }

      if (/\b(print it|send to 3d printer|start print|queue print)\b/.test(lower)) {
        handleStartPrint();
        setBusy(false);
        return;
      }

      if (/\b(order it|confirm order|order custom part)\b/.test(lower)) {
        handlePrepareOrder();
        setBusy(false);
        return;
      }

      // CAD Generation route if user describes designing/building a part
      const isDesignBrief = /\b(design|build|create|generate|redesign|model|draft)\b/.test(lower);
      try {
        if (isDesignBrief) {
          const res = await fetch('/api/workshop/design', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ prompt: text }),
          });
          const data = await res.json();
          if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
          const created: WorkshopProject = {
            id: `cad_${Date.now()}`,
            name: data.name,
            category: data.category || 'Custom Prototype',
            status: 'Prototype',
            updatedAt: new Date().toISOString(),
            spec: {
              name: data.name,
              shapeType: data.shapeType,
              dimensionsMm: data.dimensionsMm,
              scale: 1,
              wallThicknessMm: data.wallThicknessMm,
              infillPercent: data.infillPercent,
              material: data.material,
              volumeFraction: 0.34,
              summary: data.summary,
            },
            bottleneck: data.bottleneck,
            warnings: Array.isArray(data.warnings) ? data.warnings : [],
            bom: Array.isArray(data.bom) ? data.bom : [],
          };
          onUpdateProjects([created, ...projects]);
          setActiveId(created.id);
          setCenterMode('cad');
          playHudChime('unlock', sfxEnabled);
          pushMsg('jarvis', data.reply);
          onSpeak(data.reply);
        } else {
          const res = await fetch('/api/workshop/chat', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ message: text, activeProject, projects }),
          });
          const data = await res.json();
          if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
          if (data.matchedProjectId) {
            const matched = projects.find((p) => p.id === data.matchedProjectId);
            if (matched) {
              setActiveId(matched.id);
              setRecalledId(matched.id);
              setCenterMode('cad');
              setRightTab('bom');
            }
          }
          if (data.action === 'print') handleStartPrint();
          if (data.action === 'order_draft') handlePrepareOrder();
          if (data.action === 'scan') setCenterMode('scan');
          pushMsg('jarvis', data.reply);
          onSpeak(data.reply);
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Unable to reach Workshop AI.';
        pushMsg('alert', msg);
        playHudChime('alert', sfxEnabled);
      } finally {
        setBusy(false);
      }
    },
    [
      activeProject,
      busy,
      handlePrepareOrder,
      handleStartPrint,
      onSpeak,
      onUpdateProjects,
      projects,
      pushMsg,
      sfxEnabled,
    ]
  );

  // Trigger voice transcript inside Workshop when active
  const lastProcessedVoiceRef = useRef('');
  useEffect(() => {
    if (!lastVoiceTranscript || lastVoiceTranscript === lastProcessedVoiceRef.current) return;
    lastProcessedVoiceRef.current = lastVoiceTranscript;
    handleWorkshopCommand(lastVoiceTranscript).catch(() => {});
  }, [handleWorkshopCommand, lastVoiceTranscript]);

  const filteredVault = useMemo(() => {
    const q = vaultQuery.trim().toLowerCase();
    if (!q) return projects;
    return projects.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q) ||
        p.bottleneck.toLowerCase().includes(q)
    );
  }, [projects, vaultQuery]);

  const totalBomCost = useMemo(
    () => activeProject.bom.reduce((acc, item) => acc + item.qty * item.unitCostUsd, 0),
    [activeProject.bom]
  );

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    handleWorkshopCommand(draft).catch(() => {});
  };

  return (
    <div
      data-testid="jarvis-workshop-view"
      className="mx-auto grid max-w-[1600px] grid-cols-1 gap-4 px-4 py-4 lg:grid-cols-[296px_minmax(0,1fr)_356px] lg:px-6"
    >
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        onChange={handleUploadImage}
        className="hidden"
        aria-label="Upload object photo for scanning"
      />

      {/* LEFT PANEL: Project & Schematic Vault */}
      <aside className="rounded-md border border-[#00f0ff]/25 bg-[#060a0f]/92 p-4 flex flex-col gap-3">
        <div className="flex items-center justify-between border-b border-white/10 pb-2.5">
          <div className="flex items-center gap-2">
            <FolderSearch className="h-4 w-4 text-[#00f0ff]" />
            <div>
              <h2 className="font-display text-sm font-semibold text-white">Schematic Vault</h2>
              <p className="font-mono text-[10px] text-slate-400">{projects.length} saved assemblies</p>
            </div>
          </div>
        </div>

        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-500" />
          <input
            type="text"
            value={vaultQuery}
            onChange={(e) => setVaultQuery(e.target.value)}
            placeholder="Search schematics..."
            className="w-full rounded border border-white/15 bg-slate-950/80 py-1.5 pl-8 pr-2.5 text-xs text-white placeholder:text-slate-500 focus:border-[#00f0ff]/55 focus:outline-none"
          />
        </div>

        <div className="space-y-2 overflow-y-auto max-h-[540px] pr-0.5">
          {filteredVault.map((proj) => {
            const isSelected = proj.id === activeProject.id;
            const isRecalled = proj.id === recalledId;
            return (
              <button
                key={proj.id}
                type="button"
                onClick={() => {
                  setActiveId(proj.id);
                  setRecalledId(null);
                  setCenterMode('cad');
                  playHudChime('panel_open', sfxEnabled);
                }}
                className={`w-full rounded border p-3 text-left transition-colors ${
                  isSelected
                    ? 'border-[#00f0ff]/75 bg-[#00f0ff]/10'
                    : isRecalled
                      ? 'border-[#ffb020]/70 bg-[#ffb020]/10'
                      : 'border-white/10 bg-slate-950/60 hover:border-[#00f0ff]/40'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <span className="font-display text-xs font-semibold text-white">{proj.name}</span>
                  <span
                    className={`rounded px-1.5 py-0.5 font-mono text-[9px] shrink-0 ${
                      proj.status === 'Needs Review'
                        ? 'bg-[#ffb020]/20 text-[#ffb020]'
                        : 'bg-[#00f0ff]/15 text-[#00f0ff]'
                    }`}
                  >
                    {proj.status}
                  </span>
                </div>
                <p className="mt-1 font-mono text-[10px] text-slate-400">
                  {proj.category} · {MATERIALS[proj.spec.material].shortName}
                </p>
                <p className="mt-1 line-clamp-2 text-[11px] text-slate-300/85">
                  {proj.bottleneck}
                </p>
              </button>
            );
          })}
        </div>
      </aside>

      {/* CENTER HERO VIEWPORT: CAD Hologram / Camera Scan */}
      <section className="space-y-3 min-w-0">
        {/* Mode Switch Header */}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-[#00f0ff]/25 bg-[#060a0f]/92 px-3 py-2">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setCenterMode('cad')}
              className={`inline-flex items-center gap-1.5 rounded px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                centerMode === 'cad'
                  ? 'bg-[#00f0ff] font-semibold text-[#060a0f]'
                  : 'border border-white/15 text-slate-300 hover:text-white'
              }`}
            >
              <Box className="h-3.5 w-3.5" />
              3D CAD Hologram
            </button>
            <button
              type="button"
              onClick={() => setCenterMode('scan')}
              className={`inline-flex items-center gap-1.5 rounded px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                centerMode === 'scan'
                  ? 'bg-[#ffb020] font-semibold text-[#060a0f]'
                  : 'border border-white/15 text-slate-300 hover:text-white'
              }`}
            >
              <ScanLine className="h-3.5 w-3.5" />
              Live Camera Scan
            </button>
          </div>

          <span className="font-mono text-[10px] text-slate-400">
            {centerMode === 'cad' ? 'DRAG TO ORBIT · SCROLL TO ZOOM' : 'OPTICAL DEFECT DIAGNOSTICS'}
          </span>
        </div>

        {/* Hero Viewport */}
        {centerMode === 'cad' ? (
          <>
            <CadHologramViewport
              shapeType={activeProject.spec.shapeType}
              partName={activeProject.name}
              material={material}
              scale={scale}
              wallThicknessMm={wallMm}
              metrics={metrics}
              onMaterialChange={setMaterial}
              onScaleChange={setScale}
              onWallChange={setWallMm}
            />

            {/* Parametric Metrics Readout Strip */}
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-5 font-mono tabular-nums">
              <div className="rounded border border-white/10 bg-[#060a0f]/90 px-3 py-2">
                <p className="text-[10px] text-slate-400">Weight</p>
                <p className="text-sm font-semibold text-white">{metrics.weightGrams} g</p>
              </div>
              <div className="rounded border border-white/10 bg-[#060a0f]/90 px-3 py-2">
                <p className="text-[10px] text-slate-400">Est. Fab Cost</p>
                <p className="text-sm font-semibold text-[#00f0ff]">${metrics.estimatedFabricationCostUsd.toFixed(0)}</p>
              </div>
              <div className="rounded border border-white/10 bg-[#060a0f]/90 px-3 py-2">
                <p className="text-[10px] text-slate-400">Print / Fab</p>
                <p className="text-sm font-semibold text-white">{metrics.estimatedPrintMinutes} min</p>
              </div>
              <div className="rounded border border-white/10 bg-[#060a0f]/90 px-3 py-2">
                <p className="text-[10px] text-slate-400">Infill</p>
                <p className="text-sm font-semibold text-white">{activeProject.spec.infillPercent}%</p>
              </div>
              <div className="rounded border border-white/10 bg-[#060a0f]/90 px-3 py-2">
                <p className="text-[10px] text-slate-400">Integrity</p>
                <p
                  className={`text-sm font-semibold ${
                    metrics.safetyRating === 'Critical'
                      ? 'text-rose-400'
                      : metrics.safetyRating === 'Caution'
                        ? 'text-[#ffb020]'
                        : 'text-emerald-300'
                  }`}
                >
                  {metrics.safetyRating}
                </p>
              </div>
            </div>

            {/* Action Buttons */}
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleStartPrint}
                className="inline-flex items-center gap-1.5 rounded bg-[#00f0ff] px-4 py-2 text-xs font-semibold text-[#060a0f] hover:opacity-90"
              >
                <Printer className="h-3.5 w-3.5" />
                Send to 3D Printer
              </button>
              <button
                type="button"
                onClick={handlePrepareOrder}
                className="inline-flex items-center gap-1.5 rounded border border-[#ffb020]/60 bg-[#ffb020]/15 px-4 py-2 text-xs font-semibold text-[#ffb020] hover:bg-[#ffb020]/25"
              >
                <ShoppingBag className="h-3.5 w-3.5" />
                Order Custom Part
              </button>
              <button
                type="button"
                onClick={handleSaveCurrentToVault}
                className="inline-flex items-center gap-1.5 rounded border border-white/20 bg-slate-950/75 px-3 py-2 text-xs text-slate-200 hover:border-[#00f0ff]/50"
              >
                <Save className="h-3.5 w-3.5" />
                Save to Vault
              </button>
            </div>
          </>
        ) : (
          <div className="rounded-md border border-[#00f0ff]/25 bg-[#060a0f]/92 p-4 space-y-3">
            <div className="relative h-[320px] w-full overflow-hidden rounded border border-[#00f0ff]/30 bg-black flex items-center justify-center">
              {uploadedPreview ? (
                <img
                  src={uploadedPreview}
                  alt="Uploaded object for defect scan"
                  className="h-full w-full object-contain"
                />
              ) : (
                <video
                  ref={videoRef}
                  autoPlay
                  playsInline
                  muted
                  className={`h-full w-full object-cover ${camActive ? 'opacity-100' : 'opacity-0'}`}
                />
              )}

              {!camActive && !uploadedPreview && (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 p-4 text-center text-xs text-slate-400">
                  <CameraOff className="h-8 w-8 text-[#00f0ff]/55" />
                  <span>Open your webcam or upload a photo to scan for damage &amp; redesign.</span>
                </div>
              )}

              {scanning && (
                <div className="pointer-events-none absolute inset-0">
                  <div className="absolute left-0 right-0 h-1 bg-[#00f0ff] shadow-[0_0_20px_4px_#00f0ff] animate-faceid-scan" />
                  <div className="absolute bottom-3 left-1/2 -translate-x-1/2 rounded bg-[#060a0f]/90 px-3 py-1 font-mono text-[11px] text-[#00f0ff]">
                    ANALYZING GEOMETRY &amp; DEFECTS...
                  </div>
                </div>
              )}
            </div>

            {camError && (
              <p className="font-mono text-xs text-[#ffb020]" role="alert">{camError}</p>
            )}

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={startWebcam}
                className="inline-flex items-center gap-1.5 rounded border border-[#00f0ff]/40 bg-[#00f0ff]/10 px-3 py-2 text-xs text-[#00f0ff] hover:bg-[#00f0ff]/20"
              >
                <Camera className="h-3.5 w-3.5" />
                {camActive ? 'Restart Webcam' : 'Enable Webcam'}
              </button>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded border border-white/20 bg-slate-950/75 px-3 py-2 text-xs text-slate-200 hover:border-[#00f0ff]/50"
              >
                <Upload className="h-3.5 w-3.5" />
                Upload Photo
              </button>
              <button
                type="button"
                disabled={scanning || (!camActive && !uploadedPreview)}
                onClick={handleScanObject}
                className="ml-auto inline-flex items-center gap-1.5 rounded bg-[#ffb020] px-4 py-2 text-xs font-semibold text-[#060a0f] hover:opacity-90 disabled:opacity-45"
              >
                <ScanLine className="h-3.5 w-3.5" />
                {scanning ? 'Scanning...' : 'SCAN OBJECT'}
              </button>
            </div>

            {scanResult && (
              <div className="rounded border border-[#00f0ff]/35 bg-slate-950/80 p-3 space-y-2">
                <p className="text-xs leading-relaxed text-cyan-100">{scanResult.diagnosis}</p>
                {scanResult.defects.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {scanResult.defects.map((d, i) => (
                      <span
                        key={i}
                        className="rounded border border-[#ffb020]/40 bg-[#ffb020]/10 px-2 py-0.5 font-mono text-[10px] text-[#ffb020]"
                      >
                        {d}
                      </span>
                    ))}
                  </div>
                )}
                <button
                  type="button"
                  onClick={handleBuildReplacement3D}
                  className="inline-flex items-center gap-1.5 rounded bg-[#00f0ff] px-3.5 py-1.5 text-xs font-semibold text-[#060a0f] hover:opacity-90"
                >
                  <Box className="h-3.5 w-3.5" />
                  Build Replacement in 3D
                </button>
              </div>
            )}
          </div>
        )}

        {/* Active Bottleneck Banner */}
        <div className="flex items-start gap-2.5 rounded border border-[#ffb020]/35 bg-[#ffb020]/8 px-3.5 py-2.5 text-xs text-amber-100">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#ffb020]" />
          <div>
            <span className="font-mono text-[10px] uppercase tracking-wider text-[#ffb020]">
              Engineering Bottleneck · {activeProject.name}
            </span>
            <p className="mt-0.5 text-slate-200">{activeProject.bottleneck}</p>
          </div>
        </div>
      </section>

      {/* RIGHT PANEL: Engineering Console, BOM & Fab Queue */}
      <aside className="rounded-md border border-[#00f0ff]/25 bg-[#060a0f]/92 flex flex-col overflow-hidden">
        {/* Tabs */}
        <div className="grid grid-cols-3 border-b border-white/10 font-mono text-[11px]">
          <button
            type="button"
            onClick={() => setRightTab('console')}
            className={`flex items-center justify-center gap-1 py-2.5 px-1 transition-colors whitespace-nowrap ${
              rightTab === 'console'
                ? 'border-b-2 border-[#00f0ff] bg-[#00f0ff]/10 text-[#00f0ff] font-semibold'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <Cpu className="h-3.5 w-3.5 shrink-0" />
            Console
          </button>
          <button
            type="button"
            onClick={() => setRightTab('bom')}
            className={`flex items-center justify-center gap-1 py-2.5 px-1 transition-colors whitespace-nowrap ${
              rightTab === 'bom'
                ? 'border-b-2 border-[#00f0ff] bg-[#00f0ff]/10 text-[#00f0ff] font-semibold'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <ClipboardList className="h-3.5 w-3.5 shrink-0" />
            BOM
          </button>
          <button
            type="button"
            onClick={() => setRightTab('fab')}
            className={`flex items-center justify-center gap-1 py-2.5 px-1 transition-colors whitespace-nowrap ${
              rightTab === 'fab'
                ? 'border-b-2 border-[#ffb020] bg-[#ffb020]/10 text-[#ffb020] font-semibold'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <Printer className="h-3.5 w-3.5 shrink-0" />
            Fab Queue
          </button>
        </div>

        {/* Tab Body */}
        {rightTab === 'console' && (
          <div className="flex flex-1 flex-col p-3 gap-2.5">
            <div className="flex-1 space-y-2.5 overflow-y-auto max-h-[380px] min-h-[260px] pr-1">
              {messages.map((m) => (
                <div
                  key={m.id}
                  className={`flex flex-col ${m.role === 'user' ? 'items-end' : 'items-start'}`}
                >
                  <span className="mb-0.5 font-mono text-[9px] text-slate-500">
                    {m.role === 'user' ? 'YOU' : m.role === 'alert' ? 'ALERT' : 'J.A.R.V.I.S.'} · {m.time}
                  </span>
                  <div
                    className={`max-w-[92%] rounded border px-3 py-2 text-xs leading-relaxed ${
                      m.role === 'user'
                        ? 'border-white/25 bg-white/10 text-white'
                        : m.role === 'alert'
                          ? 'border-[#ffb020]/45 bg-[#ffb020]/10 text-amber-100'
                          : 'border-[#00f0ff]/25 bg-slate-950/80 text-cyan-50'
                    }`}
                  >
                    {m.text}
                  </div>
                </div>
              ))}
              {busy && (
                <div className="font-mono text-[11px] text-[#00f0ff]">Computing engineering response...</div>
              )}
            </div>

            <div className="flex flex-wrap gap-1">
              {[
                'Pull up everything on Iron Man boots',
                'Design a drone chassis in carbon fiber',
                'Order it',
              ].map((chip) => (
                <button
                  key={chip}
                  type="button"
                  disabled={busy}
                  onClick={() => handleWorkshopCommand(chip).catch(() => {})}
                  className="rounded border border-white/15 bg-slate-950/70 px-2 py-1 text-[10px] text-slate-300 hover:border-[#00f0ff]/50 hover:text-white"
                >
                  {chip}
                </button>
              ))}
            </div>

            <form onSubmit={handleSubmit} className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={!recognitionSupported}
                onClick={isListening ? onStopVoice : onStartVoice}
                aria-label={isListening ? 'Stop voice command' : 'Speak workshop command'}
                className={`flex h-9 w-9 shrink-0 items-center justify-center rounded border ${
                  isListening
                    ? 'border-rose-400 bg-rose-500/20 text-rose-200'
                    : 'border-white/20 bg-slate-950/80 text-[#00f0ff] hover:border-[#00f0ff]/60'
                }`}
              >
                {isListening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
              </button>
              <input
                type="text"
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                placeholder="Describe a part or ask J.A.R.V.I.S..."
                className="min-w-0 flex-1 rounded border border-white/20 bg-slate-950/85 px-2.5 py-2 text-xs text-white placeholder:text-slate-500 focus:border-[#00f0ff]/60 focus:outline-none"
              />
              <button
                type="submit"
                disabled={busy || !draft.trim()}
                aria-label="Send workshop command"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded bg-[#00f0ff] text-[#060a0f] disabled:opacity-40"
              >
                <Send className="h-3.5 w-3.5" />
              </button>
            </form>
          </div>
        )}

        {rightTab === 'bom' && (
          <div className="space-y-3 overflow-y-auto p-3 max-h-[540px]">
            <div>
              <h3 className="font-mono text-[10px] uppercase tracking-wider text-slate-400">
                Structural Warnings
              </h3>
              <ul className="mt-1.5 space-y-1.5">
                {[...metrics.structuralWarnings, ...activeProject.warnings].length === 0 ? (
                  <li className="rounded border border-emerald-400/25 bg-emerald-500/10 px-2.5 py-1.5 text-xs text-emerald-200">
                    No critical structural warnings at current parameters.
                  </li>
                ) : (
                  [...metrics.structuralWarnings, ...activeProject.warnings].map((w, i) => (
                    <li
                      key={i}
                      className="rounded border border-[#ffb020]/30 bg-[#ffb020]/10 px-2.5 py-1.5 text-[11px] text-amber-100"
                    >
                      {w}
                    </li>
                  ))
                )}
              </ul>
            </div>

            <div>
              <div className="mb-1.5 flex items-center justify-between font-mono text-[10px]">
                <span className="uppercase tracking-wider text-slate-400">Bill of Materials</span>
                <span className="text-[#00f0ff] font-semibold">Total ${totalBomCost.toFixed(2)}</span>
              </div>
              <div className="space-y-1.5">
                {activeProject.bom.map((item) => (
                  <div
                    key={item.id}
                    className="rounded border border-white/10 bg-slate-950/70 px-2.5 py-2 text-[11px]"
                  >
                    <div className="flex items-center justify-between font-medium text-white">
                      <span>{item.part}</span>
                      <span className="font-mono text-[#00f0ff]">
                        ${(item.qty * item.unitCostUsd).toFixed(0)}
                      </span>
                    </div>
                    <p className="font-mono text-[10px] text-slate-400">
                      Qty {item.qty} · {item.spec} · {item.source}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {rightTab === 'fab' && (
          <div className="space-y-4 overflow-y-auto p-3 max-h-[540px]">
            {/* 3D Printer Queue Card */}
            <div className="rounded border border-[#00f0ff]/30 bg-slate-950/75 p-3 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 font-display text-xs font-semibold text-[#00f0ff]">
                  <Printer className="h-3.5 w-3.5" />
                  3D Printer Queue
                </span>
                <span className="font-mono text-[10px] uppercase text-slate-300">
                  {printJob.status}
                </span>
              </div>
              <p className="text-xs text-white font-medium">{printJob.partName}</p>
              <div className="h-2 w-full overflow-hidden rounded-full bg-slate-800">
                <div
                  className="h-full bg-[#00f0ff] transition-all duration-300"
                  style={{ width: `${printJob.progress}%` }}
                />
              </div>
              <div className="grid grid-cols-3 gap-1.5 font-mono text-[10px] tabular-nums text-slate-300">
                <div>Nozzle: <strong className="text-[#ffb020]">{printJob.nozzleTempC}°C</strong></div>
                <div>Bed: <strong className="text-white">{printJob.bedTempC}°C</strong></div>
                <div>ETA: <strong className="text-[#00f0ff]">{printJob.etaMinutes}m</strong></div>
              </div>
              <div className="rounded bg-black/70 px-2 py-1.5 font-mono text-[10px] text-emerald-300 truncate">
                {printJob.gcodeLine}
              </div>
              <button
                type="button"
                onClick={handleStartPrint}
                className="w-full rounded bg-[#00f0ff] py-1.5 text-xs font-semibold text-[#060a0f] hover:opacity-90"
              >
                {printJob.status === 'printing' ? 'Restart Job' : 'Queue Active Part'}
              </button>
            </div>

            {/* Custom Part Order Card */}
            <div className="rounded border border-[#ffb020]/35 bg-slate-950/75 p-3 space-y-2.5">
              <span className="inline-flex items-center gap-1.5 font-display text-xs font-semibold text-[#ffb020]">
                <Package className="h-3.5 w-3.5" />
                Order Custom Part
              </span>

              <div className="grid grid-cols-2 gap-2 font-mono text-[11px]">
                <label className="block text-slate-400">
                  Quantity
                  <input
                    type="number"
                    min={1}
                    max={250}
                    value={orderQty}
                    onChange={(e) => setOrderQty(Math.max(1, Number(e.target.value) || 1))}
                    className="mt-1 w-full rounded border border-white/15 bg-black/60 px-2 py-1 text-white"
                  />
                </label>
                <label className="block text-slate-400">
                  Tolerance
                  <select
                    value={orderTol}
                    onChange={(e) => setOrderTol(e.target.value)}
                    className="mt-1 w-full rounded border border-white/15 bg-black/60 px-2 py-1 text-white"
                  >
                    <option value="±0.2 mm">±0.2 mm (Std)</option>
                    <option value="±0.05 mm">±0.05 mm (CNC)</option>
                    <option value="±0.02 mm">±0.02 mm (Aero)</option>
                  </select>
                </label>
              </div>

              {!orderDraft ? (
                <button
                  type="button"
                  onClick={handlePrepareOrder}
                  className="w-full rounded border border-[#ffb020]/60 bg-[#ffb020]/15 py-1.5 text-xs font-semibold text-[#ffb020] hover:bg-[#ffb020]/25"
                >
                  Generate Order Spec Card
                </button>
              ) : (
                <div className="rounded border border-[#ffb020]/60 bg-black/60 p-2.5 space-y-2 text-[11px] font-mono">
                  <p className="font-sans font-semibold text-white">{orderDraft.partName}</p>
                  <p className="text-slate-300">{orderDraft.process} · {MATERIALS[orderDraft.material].shortName}</p>
                  <p className="text-slate-300">Qty {orderDraft.quantity} · Tol {orderDraft.tolerance} · {orderDraft.leadTimeDays}d</p>
                  <p className="text-sm font-bold text-[#ffb020]">Est. ${orderDraft.estimatedPriceUsd.toFixed(2)}</p>
                  <div className="flex gap-1.5">
                    <button
                      type="button"
                      onClick={() => setOrderDraft(null)}
                      className="flex-1 rounded border border-white/20 py-1.5 text-xs text-slate-300"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={handleConfirmOrder}
                      className="flex-1 inline-flex items-center justify-center gap-1 rounded bg-emerald-400 py-1.5 text-xs font-bold text-slate-950 hover:bg-emerald-300"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      CONFIRM ORDER
                    </button>
                  </div>
                </div>
              )}

              {orders.length > 0 && (
                <div className="border-t border-white/10 pt-2 space-y-1">
                  <p className="font-mono text-[10px] text-slate-400">Confirmed Orders</p>
                  {orders.slice(0, 3).map((ord) => (
                    <div key={ord.id} className="flex items-center justify-between font-mono text-[10px] text-emerald-300">
                      <span className="truncate">{ord.quantity}× {ord.partName}</span>
                      <span>${ord.estimatedPriceUsd.toFixed(0)} ✓</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </aside>
    </div>
  );
}
