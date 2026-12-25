import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { ChevronDown, ChevronUp, RotateCcw } from 'lucide-react';
import {
  MATERIAL_ORDER,
  MATERIALS,
  type CadShapeType,
  type ComputedPartMetrics,
  type MaterialId,
} from '../../shared/workshop';
import {
  buildCompositeCadModel,
  disposeObjectTree,
  type CadViewMode,
} from '../utils/cadModels';

interface CadHologramViewportProps {
  shapeType: CadShapeType;
  partName: string;
  material: MaterialId;
  scale: number;
  wallThicknessMm: number;
  metrics: ComputedPartMetrics;
  onMaterialChange: (m: MaterialId) => void;
  onScaleChange: (s: number) => void;
  onWallChange: (w: number) => void;
}

export function CadHologramViewport({
  shapeType,
  partName,
  material,
  scale,
  wallThicknessMm,
  metrics,
  onMaterialChange,
  onScaleChange,
  onWallChange,
}: CadHologramViewportProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [viewMode, setViewMode] = useState<CadViewMode>('hybrid');
  const [dockOpen, setDockOpen] = useState(true);

  const sceneRef = useRef<THREE.Scene | null>(null);
  const modelHolderRef = useRef<THREE.Group | null>(null);
  const targetScaleRef = useRef(scale);
  const requestRenderRef = useRef<() => void>(() => {});
  const resetCamRef = useRef<() => void>(() => {});

  // Keep target scale synced for smooth exponential damping
  useEffect(() => {
    targetScaleRef.current = scale;
    requestRenderRef.current();
  }, [scale]);

  // Initialize Three.js WebGL scene once
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = (() => {
      const probe = document.createElement('canvas');
      const gl = probe.getContext('webgl2');
      if (!gl) return true;
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
      const gpu = String(gl.getParameter(param));
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    })();

    const width = container.clientWidth || 640;
    const height = container.clientHeight || 420;

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x060a0f);
    scene.fog = new THREE.FogExp2(0x060a0f, 0.085);
    sceneRef.current = scene;

    // Studio reflection environment for crisp brushed metals
    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    const camera = new THREE.PerspectiveCamera(40, width / height, 0.1, 60);
    camera.position.set(4.5, 3.05, 5.25);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(0, 0.72, 0);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.07;
    controls.minDistance = 1.8;
    controls.maxDistance = 11;
    controls.maxPolarAngle = Math.PI * 0.49;
    controls.update();

    // 3-point lighting rig (warm key, cool hemisphere fill, cyan rim)
    const hemi = new THREE.HemisphereLight(0x9bd7ff, 0x101826, 1.0);
    scene.add(hemi);

    const key = new THREE.DirectionalLight(0xfff1dc, 2.2);
    key.position.set(4.5, 6.2, 4.0);
    key.castShadow = !isSoftwareGl;
    key.shadow.mapSize.set(1024, 1024);
    key.shadow.camera.left = -3.5;
    key.shadow.camera.right = 3.5;
    key.shadow.camera.top = 3.5;
    key.shadow.camera.bottom = -3.5;
    key.shadow.bias = -0.0005;
    key.shadow.normalBias = 0.02;
    scene.add(key);

    const rim = new THREE.DirectionalLight(0x00f0ff, 1.15);
    rim.position.set(-4.2, 3.0, -3.5);
    scene.add(rim);

    // Holographic workshop grid + radial turntable ring
    const grid = new THREE.GridHelper(12, 24, 0x00f0ff, 0x123244);
    const gridMats = Array.isArray(grid.material) ? grid.material : [grid.material];
    gridMats.forEach((m) => {
      m.transparent = true;
      m.opacity = 0.36;
      m.polygonOffset = true;
      m.polygonOffsetFactor = -1;
      m.polygonOffsetUnits = -1;
    });
    scene.add(grid);

    const outerRing = new THREE.Mesh(
      new THREE.RingGeometry(1.78, 1.84, 64),
      new THREE.MeshBasicMaterial({
        color: 0x00f0ff,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.42,
      })
    );
    outerRing.rotation.x = -Math.PI / 2;
    outerRing.position.y = 0.015;
    scene.add(outerRing);

    const innerRing = new THREE.Mesh(
      new THREE.RingGeometry(1.22, 1.25, 64),
      new THREE.MeshBasicMaterial({
        color: 0xffb020,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.28,
      })
    );
    innerRing.rotation.x = -Math.PI / 2;
    innerRing.position.y = 0.018;
    scene.add(innerRing);

    const shadowPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(14, 14),
      new THREE.ShadowMaterial({ opacity: 0.42 })
    );
    shadowPlane.rotation.x = -Math.PI / 2;
    shadowPlane.receiveShadow = true;
    scene.add(shadowPlane);

    const modelHolder = new THREE.Group();
    scene.add(modelHolder);
    modelHolderRef.current = modelHolder;

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    let frameId = 0;
    let renderBusy = false;
    let renderDirty = false;
    let disposed = false;

    const afterDraw = (cb: () => void) => {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (typeof gl.fenceSync !== 'function') {
        frameId = window.setTimeout(cb, 80);
        return;
      }
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) return;
        const st = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (st === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    };

    const requestRender = () => {
      if (disposed) return;
      if (renderBusy) {
        renderDirty = true;
        return;
      }
      renderBusy = true;
      frameId = requestAnimationFrame(() => {
        if (disposed) return;
        renderDirty = false;

        // Smooth scale interpolation toward target
        const currScale = modelHolder.scale.x;
        const tgtScale = THREE.MathUtils.clamp(targetScaleRef.current, 0.5, 1.75);
        const nextScale = THREE.MathUtils.damp(currScale, tgtScale, 10, 0.032);
        modelHolder.scale.setScalar(nextScale);
        if (Math.abs(nextScale - tgtScale) > 0.004) {
          renderDirty = true;
        }

        controls.update();
        renderer.render(scene, camera);
        const done = () => {
          renderBusy = false;
          if (renderDirty && !disposed) requestRender();
        };
        if (isSoftwareGl) afterDraw(done);
        else done();
      });
    };

    requestRenderRef.current = requestRender;
    resetCamRef.current = () => {
      camera.position.set(4.5, 3.05, 5.25);
      controls.target.set(0, 0.72, 0);
      controls.update();
      requestRender();
    };

    controls.addEventListener('change', requestRender);

    const resizeObserver = new ResizeObserver(() => {
      if (disposed || !container) return;
      const w = container.clientWidth || 640;
      const h = container.clientHeight || 420;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      requestRender();
    });
    resizeObserver.observe(container);

    requestRender();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      resizeObserver.disconnect();
      controls.removeEventListener('change', requestRender);
      controls.dispose();
      disposeObjectTree(scene);
      scene.environment?.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  // Swap procedural composite CAD mesh whenever parameters change
  useEffect(() => {
    const holder = modelHolderRef.current;
    if (!holder) return;

    while (holder.children.length > 0) {
      const child = holder.children[0];
      holder.remove(child);
      disposeObjectTree(child);
    }

    const built = buildCompositeCadModel(shapeType, material, viewMode, wallThicknessMm);
    holder.add(built);
    requestRenderRef.current();
  }, [material, shapeType, viewMode, wallThicknessMm]);

  const activeMat = MATERIALS[material];

  return (
    <div
      data-testid="cad-hologram-viewport"
      className="relative h-[430px] w-full overflow-hidden rounded-md border border-[#00f0ff]/25 bg-[#060a0f]"
    >
      {/* Isolated WebGL canvas container (zero backdrop-filter over canvas) */}
      <div ref={mountRef} className="h-full w-full" />

      {/* Top-Left Minimal Spec & Live Dimensions Overlay */}
      <div className="pointer-events-none absolute left-3 top-3 rounded border border-[#00f0ff]/25 bg-[#060a0f]/88 px-3 py-1.5 font-mono text-[11px] tabular-nums">
        <p className="font-display text-xs font-semibold text-[#00f0ff]">{partName}</p>
        <p className="text-[10px] text-slate-300">
          {metrics.scaledDimsMm.x} × {metrics.scaledDimsMm.y} × {metrics.scaledDimsMm.z} mm ·{' '}
          <span className="text-[#ffb020]">{activeMat.shortName}</span>
        </p>
      </div>

      {/* Collapsible Single-Row Bottom Control Dock */}
      <div className="absolute bottom-2.5 left-1/2 z-10 flex w-[min(97%,760px)] -translate-x-1/2 flex-col items-center">
        <button
          type="button"
          onClick={() => setDockOpen((v) => !v)}
          className="inline-flex items-center gap-1 rounded-t border border-b-0 border-[#00f0ff]/30 bg-[#060a0f]/92 px-2.5 py-0.5 font-mono text-[10px] text-slate-300 hover:text-[#00f0ff]"
        >
          {dockOpen ? <ChevronDown className="h-3 w-3" /> : <ChevronUp className="h-3 w-3" />}
          {dockOpen ? 'Hide Controls' : 'Show Controls'}
        </button>

        {dockOpen && (
          <div className="flex w-full flex-nowrap items-center justify-between gap-2 overflow-x-auto rounded-md border border-[#00f0ff]/30 bg-[#060a0f]/94 px-2.5 py-1.5">
            {/* Material Swatches */}
            <div className="flex items-center gap-1 shrink-0">
              {MATERIAL_ORDER.map((mId) => (
                <button
                  key={mId}
                  type="button"
                  onClick={() => onMaterialChange(mId)}
                  aria-pressed={material === mId}
                  className={`rounded px-1.5 py-0.5 font-mono text-[10px] transition-colors whitespace-nowrap shrink-0 ${
                    material === mId
                      ? 'bg-[#00f0ff] font-semibold text-[#060a0f]'
                      : 'border border-white/15 bg-slate-950/70 text-slate-300 hover:border-[#00f0ff]/50'
                  }`}
                >
                  {mId === 'carbon_fiber' ? 'CF' : MATERIALS[mId].shortName}
                </button>
              ))}
            </div>

            {/* Sliders */}
            <div className="flex items-center gap-2 font-mono text-[10px] tabular-nums shrink-0">
              <label className="flex items-center gap-1 text-slate-300">
                <span>Scale</span>
                <input
                  type="range"
                  min="0.6"
                  max="1.65"
                  step="0.05"
                  value={scale}
                  onChange={(e) => onScaleChange(Number(e.target.value))}
                  className="w-12 accent-[#00f0ff]"
                />
                <span className="w-8 text-[#00f0ff]">{scale.toFixed(1)}×</span>
              </label>

              <label className="flex items-center gap-1 text-slate-300">
                <span>Wall</span>
                <input
                  type="range"
                  min="1.0"
                  max="6.0"
                  step="0.2"
                  value={wallThicknessMm}
                  onChange={(e) => onWallChange(Number(e.target.value))}
                  className="w-12 accent-[#ffb020]"
                />
                <span className="w-8 text-[#ffb020]">{wallThicknessMm.toFixed(1)}</span>
              </label>
            </div>

            {/* View mode + reset */}
            <div className="flex items-center gap-1 shrink-0">
              {(['solid', 'hybrid', 'wireframe'] as CadViewMode[]).map((vm) => (
                <button
                  key={vm}
                  type="button"
                  onClick={() => setViewMode(vm)}
                  className={`rounded px-1.5 py-0.5 font-mono text-[10px] capitalize whitespace-nowrap shrink-0 ${
                    viewMode === vm
                      ? 'bg-[#ffb020] font-semibold text-[#060a0f]'
                      : 'border border-white/15 bg-slate-950/70 text-slate-300 hover:text-white'
                  }`}
                >
                  {vm === 'wireframe' ? 'Wire' : vm}
                </button>
              ))}
              <button
                type="button"
                onClick={() => resetCamRef.current()}
                title="Reset 3D camera"
                aria-label="Reset 3D camera"
                className="flex h-5 w-5 items-center justify-center rounded border border-white/15 bg-slate-950/70 text-slate-300 hover:border-[#00f0ff]/50 hover:text-[#00f0ff] shrink-0"
              >
                <RotateCcw className="h-2.5 w-2.5" />
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
