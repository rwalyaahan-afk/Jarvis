export type MaterialId = 'pla' | 'carbon_fiber' | 'aluminum_6061' | 'titanium';

export type CadShapeType =
  | 'magnetic_boot'
  | 'pickleball_paddle'
  | 'fire_bot'
  | 'arc_housing'
  | 'bracket_mount'
  | 'drone_chassis';

export interface MaterialSpec {
  id: MaterialId;
  name: string;
  shortName: string;
  densityGPerCm3: number;
  costPerKgUsd: number;
  minSafeWallMm: number;
  maxTempC: number;
  tensileMpa: number;
  finishNote: string;
  colorHex: number;
  metalness: number;
  roughness: number;
  clearcoat: number;
  wireframeHex: number;
  nozzleTempC: number;
  bedTempC: number;
  processLabel: string;
}

export interface BomItem {
  id: string;
  part: string;
  spec: string;
  qty: number;
  unitCostUsd: number;
  source: string;
}

export interface CadSpec {
  name: string;
  shapeType: CadShapeType;
  dimensionsMm: { x: number; y: number; z: number };
  scale: number;
  wallThicknessMm: number;
  infillPercent: number;
  material: MaterialId;
  volumeFraction: number;
  summary: string;
}

export interface WorkshopProject {
  id: string;
  name: string;
  category: string;
  status: 'Active' | 'Prototype' | 'Recall' | 'Needs Review';
  updatedAt: string;
  spec: CadSpec;
  bottleneck: string;
  warnings: string[];
  bom: BomItem[];
  isBuiltIn?: boolean;
}

export interface ComputedPartMetrics {
  scaledDimsMm: { x: number; y: number; z: number };
  volumeCm3: number;
  weightGrams: number;
  estimatedMaterialCostUsd: number;
  estimatedFabricationCostUsd: number;
  estimatedPrintMinutes: number;
  structuralWarnings: string[];
  safetyRating: 'Nominal' | 'Caution' | 'Critical';
}

export interface PrintJobState {
  id: string;
  partName: string;
  materialName: string;
  progress: number;
  status: 'idle' | 'heating' | 'printing' | 'paused' | 'complete';
  nozzleTempC: number;
  targetNozzleC: number;
  bedTempC: number;
  targetBedC: number;
  etaMinutes: number;
  currentLayer: number;
  totalLayers: number;
  gcodeLine: string;
}

export interface PartOrderSpec {
  id: string;
  partName: string;
  process: '3D Print (SLS/FDM)' | 'CNC Milling' | 'Custom PCB + Frame';
  material: MaterialId;
  quantity: number;
  tolerance: string;
  estimatedPriceUsd: number;
  leadTimeDays: number;
  status: 'draft' | 'confirmed';
  confirmedAt?: string;
}

export const MATERIAL_ORDER: MaterialId[] = [
  'pla',
  'carbon_fiber',
  'aluminum_6061',
  'titanium',
];

export const MATERIALS: Record<MaterialId, MaterialSpec> = {
  pla: {
    id: 'pla',
    name: 'PLA+ Polymer',
    shortName: 'PLA',
    densityGPerCm3: 1.24,
    costPerKgUsd: 24,
    minSafeWallMm: 2.0,
    maxTempC: 58,
    tensileMpa: 60,
    finishNote: 'Matte rapid-prototype polymer',
    colorHex: 0x3b829c,
    metalness: 0.08,
    roughness: 0.62,
    clearcoat: 0.15,
    wireframeHex: 0x00f0ff,
    nozzleTempC: 210,
    bedTempC: 60,
    processLabel: 'FDM Rapid Print',
  },
  carbon_fiber: {
    id: 'carbon_fiber',
    name: 'Carbon Fiber CF-Nylon',
    shortName: 'Carbon Fiber',
    densityGPerCm3: 1.38,
    costPerKgUsd: 92,
    minSafeWallMm: 1.8,
    maxTempC: 145,
    tensileMpa: 118,
    finishNote: 'High-stiffness matte weave composite',
    colorHex: 0x262d36,
    metalness: 0.25,
    roughness: 0.44,
    clearcoat: 0.45,
    wireframeHex: 0x00f0ff,
    nozzleTempC: 275,
    bedTempC: 95,
    processLabel: 'Composite FDM / Autoclave',
  },
  aluminum_6061: {
    id: 'aluminum_6061',
    name: 'Aluminum 6061-T6',
    shortName: 'Al 6061',
    densityGPerCm3: 2.7,
    costPerKgUsd: 48,
    minSafeWallMm: 1.5,
    maxTempC: 260,
    tensileMpa: 310,
    finishNote: 'Bead-blasted CNC structural alloy',
    colorHex: 0xb8c5d6,
    metalness: 0.9,
    roughness: 0.26,
    clearcoat: 0.2,
    wireframeHex: 0x38bdf8,
    nozzleTempC: 0,
    bedTempC: 0,
    processLabel: '5-Axis CNC Mill',
  },
  titanium: {
    id: 'titanium',
    name: 'Titanium Ti-6Al-4V',
    shortName: 'Titanium',
    densityGPerCm3: 4.43,
    costPerKgUsd: 165,
    minSafeWallMm: 1.2,
    maxTempC: 540,
    tensileMpa: 950,
    finishNote: 'Anodized aerospace brushed titanium',
    colorHex: 0x8f98a8,
    metalness: 0.96,
    roughness: 0.2,
    clearcoat: 0.3,
    wireframeHex: 0xffb020,
    nozzleTempC: 0,
    bedTempC: 0,
    processLabel: 'DMLS / Aerospace CNC',
  },
};

export const DEFAULT_WORKSHOP_PROJECTS: WorkshopProject[] = [
  {
    id: 'iron_man_magnetic_boots',
    name: 'Iron Man Magnetic Boots',
    category: 'Exosuit Propulsion',
    status: 'Needs Review',
    updatedAt: '2026-12-19T22:15:00.000Z',
    isBuiltIn: true,
    spec: {
      name: 'Iron Man Magnetic Boots',
      shapeType: 'magnetic_boot',
      dimensionsMm: { x: 135, y: 265, z: 310 },
      scale: 1,
      wallThicknessMm: 3.4,
      infillPercent: 65,
      material: 'titanium',
      volumeFraction: 0.34,
      summary: 'Dual-ring electromagnetic soleplate with articulated ankle actuators and thruster shroud.',
    },
    bottleneck:
      'In theory, sir — however, there is still the issue of power source density and ankle thermal dissipation above 180W continuous load.',
    warnings: [
      'Sustained levitation draws ~4.2 kW peak per boot; Li-Po packs fail thermal runaway margins.',
      'Titanium soleplate requires ceramic thermal standoffs around thruster coils.',
      'Verify ±0.05 mm concentricity on ankle hydraulic bearings before assembly.',
    ],
    bom: [
      { id: 'mb1', part: 'Soleplate Housing (Ti-6Al-4V)', spec: 'CNC Billet, 3.4 mm wall', qty: 2, unitCostUsd: 420, source: 'Stark Aerospace Fab' },
      { id: 'mb2', part: 'Neodymium Flux Ring Array', spec: 'N52H High-Temp Grade', qty: 4, unitCostUsd: 85, source: 'McMaster-Carr' },
      { id: 'mb3', part: 'Ankle Servo Piston Pair', spec: 'Brushless linear, 650N', qty: 2, unitCostUsd: 210, source: 'Actuonix Pro' },
      { id: 'mb4', part: 'Ceramic Heat Shield Liner', spec: 'Alumina silicate 2 mm', qty: 2, unitCostUsd: 54, source: 'Workshop Stock' },
    ],
  },
  {
    id: 'pickleball_paddle_v2',
    name: 'Pickleball Paddle v2',
    category: 'Sports Equipment',
    status: 'Prototype',
    updatedAt: '2026-12-19T18:40:00.000Z',
    isBuiltIn: true,
    spec: {
      name: 'Pickleball Paddle v2',
      shapeType: 'pickleball_paddle',
      dimensionsMm: { x: 203, y: 400, z: 16 },
      scale: 1,
      wallThicknessMm: 2.2,
      infillPercent: 35,
      material: 'carbon_fiber',
      volumeFraction: 0.42,
      summary: 'Raw T700 carbon face paddle with chamfered edge guard and octagonal telemetry grip.',
    },
    bottleneck:
      'Edge-guard adhesive softens above 48°C trunk storage temperatures unless vacuum-cured for 4 hours.',
    warnings: [
      'PLA substitution drops torsional stiffness by 52% — stick with CF-Nylon or epoxy carbon.',
      'Keep handle wall ≥ 2.0 mm to prevent crack propagation under high-impact smashes.',
    ],
    bom: [
      { id: 'pp1', part: 'T700 Raw Carbon Face Sheet', spec: '0.8 mm bidirectional weave', qty: 2, unitCostUsd: 18, source: 'Composite Lab' },
      { id: 'pp2', part: 'Polypropylene Honeycomb Core', spec: '14 mm aero-cell', qty: 1, unitCostUsd: 12, source: 'Workshop Stock' },
      { id: 'pp3', part: 'TPU Beveled Edge Guard', spec: 'Shore 95A perimeter', qty: 1, unitCostUsd: 4.5, source: 'FDM Print Queue' },
      { id: 'pp4', part: 'Octagonal Grip Wrap', spec: 'Perforated elastomer 1.8 mm', qty: 1, unitCostUsd: 6, source: 'Vendor Direct' },
    ],
  },
  {
    id: 'dume_fire_bot',
    name: 'DUM-E Fire Bot',
    category: 'Workshop Robotics',
    status: 'Active',
    updatedAt: '2026-12-19T14:20:00.000Z',
    isBuiltIn: true,
    spec: {
      name: 'DUM-E Fire Bot',
      shapeType: 'fire_bot',
      dimensionsMm: { x: 380, y: 620, z: 460 },
      scale: 1,
      wallThicknessMm: 3.0,
      infillPercent: 50,
      material: 'aluminum_6061',
      volumeFraction: 0.28,
      summary: 'Rolling articulated fire-suppression gantry with CO2 nozzle turret and optical flame beacon.',
    },
    bottleneck:
      'Wrist servo backlash of ±2.1° causes erratic foam aiming — strongly recommend a harmonic drive upgrade before any live fire drills.',
    warnings: [
      'Rear counterweight battery mass should exceed 3.8 kg to prevent forward tip during full reach.',
      'Solenoid nozzle valve requires 24V flyback diode protection on controller board.',
    ],
    bom: [
      { id: 'df1', part: 'Chassis Baseplate (6061-T6)', spec: '8 mm waterjet plate', qty: 1, unitCostUsd: 145, source: 'CNC Mill Queue' },
      { id: 'df2', part: 'CO2 Nozzle Turret Valve', spec: '24V high-flow brass', qty: 1, unitCostUsd: 68, source: 'McMaster-Carr' },
      { id: 'df3', part: 'Hydraulic Arm Link Set', spec: 'Anodized extrusion 40×40', qty: 2, unitCostUsd: 92, source: 'Workshop Stock' },
      { id: 'df4', part: 'Amber Warning Beacon', spec: 'LED strobe dome 24V', qty: 1, unitCostUsd: 19, source: 'Workshop Stock' },
    ],
  },
];

export function computePartMetrics(
  spec: CadSpec,
  scaleOverride?: number,
  wallOverrideMm?: number,
  materialOverride?: MaterialId
): ComputedPartMetrics {
  const materialId = materialOverride ?? spec.material;
  const mat = MATERIALS[materialId];
  const scale = Math.max(0.4, Math.min(2.2, scaleOverride ?? spec.scale));
  const wallMm = Math.max(0.8, Math.min(10, wallOverrideMm ?? spec.wallThicknessMm));

  const scaledDimsMm = {
    x: Math.round(spec.dimensionsMm.x * scale),
    y: Math.round(spec.dimensionsMm.y * scale),
    z: Math.round(spec.dimensionsMm.z * scale),
  };

  // Bounding volume in cm³ scaled by geometric fullness & wall thickness factor
  const boxVolumeCm3 = (scaledDimsMm.x * scaledDimsMm.y * scaledDimsMm.z) / 1000;
  const wallFactor = Math.min(1.45, 0.72 + wallMm / 10);
  const infillFactor = 0.35 + (Math.max(10, Math.min(100, spec.infillPercent)) / 100) * 0.65;
  const volumeCm3 = Number((boxVolumeCm3 * spec.volumeFraction * wallFactor * infillFactor).toFixed(1));
  const weightGrams = Math.round(volumeCm3 * mat.densityGPerCm3);

  const estimatedMaterialCostUsd = Number(((weightGrams / 1000) * mat.costPerKgUsd).toFixed(2));
  const fabMultiplier =
    materialId === 'titanium' ? 6.4 : materialId === 'aluminum_6061' ? 3.8 : materialId === 'carbon_fiber' ? 2.1 : 1.4;
  const estimatedFabricationCostUsd = Number(
    Math.max(14, estimatedMaterialCostUsd * fabMultiplier + 18).toFixed(2)
  );

  const estimatedPrintMinutes = Math.max(
    18,
    Math.round(
      (volumeCm3 / (materialId === 'pla' ? 1.55 : materialId === 'carbon_fiber' ? 1.15 : 0.9)) *
        (materialId === 'titanium' ? 1.35 : 1)
    )
  );

  const structuralWarnings: string[] = [];
  if (wallMm < mat.minSafeWallMm) {
    structuralWarnings.push(
      `Wall thickness (${wallMm.toFixed(1)} mm) is below recommended minimum (${mat.minSafeWallMm.toFixed(1)} mm) for ${mat.shortName}.`
    );
  }
  if (materialId === 'pla' && spec.shapeType === 'magnetic_boot') {
    structuralWarnings.push(
      'PLA thermal limit (58°C) is unsafe for electromagnetic propulsion loads. Switch to Titanium or Al 6061.'
    );
  }
  if (materialId === 'pla' && scaledDimsMm.y > 320 && wallMm < 2.8) {
    structuralWarnings.push(
      'Long PLA span (>320 mm) risks flex and creep under load. Increase wall thickness or use Carbon Fiber.'
    );
  }
  if (scale > 1.55) {
    structuralWarnings.push(
      `Scaled envelope (${scaledDimsMm.x}×${scaledDimsMm.y}×${scaledDimsMm.z} mm) exceeds standard 250 mm desktop build plate — split into keyed sections.`
    );
  }
  if (materialId === 'titanium' && estimatedFabricationCostUsd > 450) {
    structuralWarnings.push(
      `Estimated Ti-6Al-4V fabrication cost ($${estimatedFabricationCostUsd.toFixed(0)}) is high; consider Aluminum 6061-T6 for bench testing.`
    );
  }

  const safetyRating: ComputedPartMetrics['safetyRating'] =
    wallMm < mat.minSafeWallMm || (materialId === 'pla' && spec.shapeType === 'magnetic_boot')
      ? 'Critical'
      : structuralWarnings.length > 0
        ? 'Caution'
        : 'Nominal';

  return {
    scaledDimsMm,
    volumeCm3,
    weightGrams,
    estimatedMaterialCostUsd,
    estimatedFabricationCostUsd,
    estimatedPrintMinutes,
    structuralWarnings,
    safetyRating,
  };
}

export function generateGCodeLine(progressPct: number, spec: CadSpec): string {
  const mat = MATERIALS[spec.material];
  const layer = Math.max(1, Math.round((progressPct / 100) * Math.max(40, Math.round(spec.dimensionsMm.y / 0.28))));
  const z = (layer * 0.24).toFixed(2);
  const x = (45 + Math.sin(progressPct * 0.35) * 32).toFixed(2);
  const y = (62 + Math.cos(progressPct * 0.28) * 28).toFixed(2);
  const feed = mat.id === 'carbon_fiber' ? 'F1800' : 'F2400';
  return `G1 X${x} Y${y} Z${z} E${(progressPct * 4.72).toFixed(3)} ${feed} ; ${spec.name.slice(0, 18)}`;
}

export function matchWorkshopProject(
  query: string,
  projects: WorkshopProject[]
): WorkshopProject | null {
  const q = query.trim().toLowerCase();
  if (!q) return null;

  let best: { project: WorkshopProject; score: number } | null = null;
  for (const project of projects) {
    const name = project.name.toLowerCase();
    const cat = project.category.toLowerCase();
    const words = q.split(/\s+/).filter((w) => w.length >= 3);

    let score = 0;
    if (name === q) score = 1;
    else if (name.includes(q) || q.includes(name)) score = 0.92;
    else {
      const hits = words.filter((w) => name.includes(w) || cat.includes(w) || project.spec.shapeType.includes(w)).length;
      if (hits > 0) score = Math.min(0.88, 0.45 + (hits / Math.max(1, words.length)) * 0.42);
    }

    if (score >= 0.48 && (!best || score > best.score)) {
      best = { project, score };
    }
  }
  return best?.project ?? null;
}

export function buildOrderSpec(
  spec: CadSpec,
  metrics: ComputedPartMetrics,
  quantity: number,
  tolerance: string
): PartOrderSpec {
  const qty = Math.max(1, Math.min(500, Math.round(quantity)));
  const process: PartOrderSpec['process'] =
    spec.material === 'titanium' || spec.material === 'aluminum_6061'
      ? 'CNC Milling'
      : '3D Print (SLS/FDM)';
  const volumeDiscount = qty >= 10 ? 0.82 : qty >= 5 ? 0.9 : 1;
  const tolMultiplier = tolerance.includes('0.02') ? 1.35 : tolerance.includes('0.05') ? 1.15 : 1;
  const estimatedPriceUsd = Number(
    (metrics.estimatedFabricationCostUsd * qty * volumeDiscount * tolMultiplier).toFixed(2)
  );
  const leadTimeDays =
    process === 'CNC Milling' ? (spec.material === 'titanium' ? 7 : 4) : 2;

  return {
    id: `ord_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    partName: spec.name,
    process,
    material: spec.material,
    quantity: qty,
    tolerance,
    estimatedPriceUsd,
    leadTimeDays,
    status: 'draft',
  };
}
