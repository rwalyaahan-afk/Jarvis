import * as THREE from 'three';
import type { CadShapeType, MaterialId } from '../../shared/workshop';
import { MATERIALS } from '../../shared/workshop';

export type CadViewMode = 'hybrid' | 'solid' | 'wireframe';

function createPrimaryMaterial(materialId: MaterialId, viewMode: CadViewMode): THREE.MeshPhysicalMaterial {
  const mat = MATERIALS[materialId];
  return new THREE.MeshPhysicalMaterial({
    color: mat.colorHex,
    metalness: mat.metalness,
    roughness: mat.roughness,
    clearcoat: mat.clearcoat,
    clearcoatRoughness: 0.25,
    wireframe: viewMode === 'wireframe',
    transparent: viewMode === 'hybrid' || viewMode === 'wireframe',
    opacity: viewMode === 'wireframe' ? 0.9 : viewMode === 'hybrid' ? 0.92 : 1,
    emissive: viewMode === 'wireframe' ? mat.wireframeHex : 0x05141c,
    emissiveIntensity: viewMode === 'wireframe' ? 0.55 : 0.14,
  });
}

function createAccentMaterial(colorHex: number, emissiveIntensity = 0.7): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color: colorHex,
    metalness: 0.5,
    roughness: 0.25,
    emissive: colorHex,
    emissiveIntensity,
  });
}

function createDarkTrimMaterial(): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color: 0x161f2c,
    metalness: 0.65,
    roughness: 0.58,
  });
}

function addEdgeOverlay(group: THREE.Group, colorHex: number, opacity: number) {
  const overlays: Array<{ parent: THREE.Object3D; lines: THREE.LineSegments }> = [];
  group.traverse((child) => {
    if ((child as THREE.Mesh).isMesh) {
      const mesh = child as THREE.Mesh;
      const edges = new THREE.EdgesGeometry(mesh.geometry, 26);
      const lineMat = new THREE.LineBasicMaterial({
        color: colorHex,
        transparent: true,
        opacity,
      });
      const lines = new THREE.LineSegments(edges, lineMat);
      overlays.push({ parent: mesh, lines });
    }
  });
  for (const { parent, lines } of overlays) {
    parent.add(lines);
  }
}

export function buildCompositeCadModel(
  shapeType: CadShapeType,
  materialId: MaterialId,
  viewMode: CadViewMode,
  wallThicknessMm: number
): THREE.Group {
  const root = new THREE.Group();
  const primary = createPrimaryMaterial(materialId, viewMode);
  const trim = createDarkTrimMaterial();
  const cyanGlow = createAccentMaterial(0x00f0ff, 0.85);
  const amberGlow = createAccentMaterial(0xffb020, 0.75);
  const wallFactor = THREE.MathUtils.clamp(0.88 + wallThicknessMm * 0.04, 0.92, 1.24);

  const mk = (geo: THREE.BufferGeometry, mat: THREE.Material) => {
    const m = new THREE.Mesh(geo, mat);
    m.castShadow = true;
    m.receiveShadow = true;
    return m;
  };

  if (shapeType === 'magnetic_boot') {
    // 1. Armored soleplate
    const sole = mk(new THREE.BoxGeometry(1.05 * wallFactor, 0.16, 2.05), trim);
    sole.position.set(0, 0.08, 0.12);
    root.add(sole);

    // 2. Front & heel magnetic flux rings
    const frontRing = mk(new THREE.TorusGeometry(0.32, 0.055, 16, 36), cyanGlow);
    frontRing.rotation.x = Math.PI / 2;
    frontRing.position.set(0, 0.02, 0.58);
    root.add(frontRing);

    const heelRing = mk(new THREE.TorusGeometry(0.26, 0.05, 16, 36), amberGlow);
    heelRing.rotation.x = Math.PI / 2;
    heelRing.position.set(0, 0.02, -0.45);
    root.add(heelRing);

    // 3. Toe cap sculpted bevel block
    const toeShape = new THREE.Shape();
    toeShape.moveTo(-0.48, -0.15);
    toeShape.lineTo(0.48, -0.15);
    toeShape.quadraticCurveTo(0.46, 0.62, 0, 0.72);
    toeShape.quadraticCurveTo(-0.46, 0.62, -0.48, -0.15);
    const toeGeo = new THREE.ExtrudeGeometry(toeShape, {
      depth: 0.42,
      bevelEnabled: true,
      bevelThickness: 0.08,
      bevelSize: 0.06,
      bevelSegments: 3,
    });
    toeGeo.rotateX(Math.PI / 2);
    const toe = mk(toeGeo, primary);
    toe.position.set(0, 0.66, 0.42);
    root.add(toe);

    // 4. Shin cuff collar
    const cuff = mk(new THREE.CylinderGeometry(0.48 * wallFactor, 0.56 * wallFactor, 1.45, 20), primary);
    cuff.position.set(0, 1.18, -0.26);
    root.add(cuff);

    // 5. Rear stabilizer fin
    const fin = mk(new THREE.BoxGeometry(0.22, 1.1, 0.34), trim);
    fin.position.set(0, 0.88, -0.78);
    fin.rotation.x = 0.14;
    root.add(fin);

    // 6. Dual ankle hydraulic pistons
    for (const side of [-1, 1]) {
      const piston = mk(new THREE.CylinderGeometry(0.06, 0.06, 0.92, 14), trim);
      piston.position.set(side * 0.52 * wallFactor, 0.78, -0.24);
      piston.rotation.z = side * -0.08;
      root.add(piston);

      const collar = mk(new THREE.CylinderGeometry(0.095, 0.095, 0.16, 14), amberGlow);
      collar.position.set(side * 0.54 * wallFactor, 0.48, -0.24);
      root.add(collar);
    }

    // 7. Upper telemetry ring
    const topBand = mk(new THREE.TorusGeometry(0.49 * wallFactor, 0.035, 12, 32), cyanGlow);
    topBand.rotation.x = Math.PI / 2;
    topBand.position.set(0, 1.82, -0.26);
    root.add(topBand);
  } else if (shapeType === 'pickleball_paddle') {
    // 1. Rounded beveled paddle blade
    const bladeShape = new THREE.Shape();
    const w = 0.86;
    const h = 1.18;
    const r = 0.22;
    bladeShape.moveTo(-w + r, 0);
    bladeShape.lineTo(w - r, 0);
    bladeShape.quadraticCurveTo(w, 0, w, r);
    bladeShape.lineTo(w, h - r);
    bladeShape.quadraticCurveTo(w, h, w - r, h);
    bladeShape.lineTo(-w + r, h);
    bladeShape.quadraticCurveTo(-w, h, -w, h - r);
    bladeShape.lineTo(-w, r);
    bladeShape.quadraticCurveTo(-w, 0, -w + r, 0);

    const depth = 0.14 * wallFactor;
    const bladeGeo = new THREE.ExtrudeGeometry(bladeShape, {
      depth,
      bevelEnabled: true,
      bevelThickness: 0.025,
      bevelSize: 0.025,
      bevelSegments: 3,
    });
    const blade = mk(bladeGeo, primary);
    blade.position.set(0, 1.05, -depth / 2);
    root.add(blade);

    // 2. Perimeter bumper rim glow accent
    const stripGeo = new THREE.BoxGeometry(w * 2.02, 0.045, depth + 0.06);
    const strip = mk(stripGeo, cyanGlow);
    strip.position.set(0, 2.24, 0);
    root.add(strip);

    // 3. Center sweet-spot calibration ring
    const sweet = mk(new THREE.TorusGeometry(0.32, 0.018, 12, 36), amberGlow);
    sweet.position.set(0, 1.66, depth / 2 + 0.03);
    root.add(sweet);

    const sweetBack = sweet.clone();
    sweetBack.position.z = -(depth / 2 + 0.03);
    root.add(sweetBack);

    // 4. Throat neck taper
    const neck = mk(new THREE.BoxGeometry(0.36, 0.26, depth * 1.1), trim);
    neck.position.set(0, 0.94, 0);
    root.add(neck);

    // 5. Octagonal wrapped handle
    const handle = mk(new THREE.CylinderGeometry(0.14, 0.155, 0.88, 8), trim);
    handle.position.set(0, 0.48, 0);
    root.add(handle);

    // 6. Collar ferrule + flared butt cap
    const collar = mk(new THREE.CylinderGeometry(0.165, 0.165, 0.08, 16), cyanGlow);
    collar.position.set(0, 0.86, 0);
    root.add(collar);

    const butt = mk(new THREE.CylinderGeometry(0.19, 0.21, 0.12, 8), primary);
    butt.position.set(0, 0.06, 0);
    root.add(butt);
  } else if (shapeType === 'fire_bot') {
    // 1. Mobile octagonal chassis base
    const base = mk(new THREE.CylinderGeometry(1.02, 1.1, 0.26, 8), primary);
    base.position.set(0, 0.22, 0);
    root.add(base);

    // 2. Four caster wheel pods
    for (let i = 0; i < 4; i += 1) {
      const ang = (i * Math.PI) / 2 + Math.PI / 4;
      const wheel = mk(new THREE.CylinderGeometry(0.16, 0.16, 0.12, 16), trim);
      wheel.rotation.z = Math.PI / 2;
      wheel.position.set(Math.cos(ang) * 0.85, 0.16, Math.sin(ang) * 0.85);
      root.add(wheel);
    }

    // 3. Central rotary turret collar
    const turret = mk(new THREE.CylinderGeometry(0.36, 0.46, 0.3, 20), trim);
    turret.position.set(0, 0.48, 0);
    root.add(turret);

    // 4. Lower articulated boom arm
    const lowerArm = mk(new THREE.BoxGeometry(0.24 * wallFactor, 1.25, 0.28), primary);
    lowerArm.position.set(0, 1.1, -0.14);
    lowerArm.rotation.x = 0.24;
    root.add(lowerArm);

    // 5. Elbow servo joint
    const elbow = mk(new THREE.CylinderGeometry(0.22, 0.22, 0.46, 16), amberGlow);
    elbow.rotation.z = Math.PI / 2;
    elbow.position.set(0, 1.66, -0.28);
    root.add(elbow);

    // 6. Upper gantry arm
    const upperArm = mk(new THREE.BoxGeometry(0.2, 1.05, 0.22), primary);
    upperArm.position.set(0, 1.98, 0.18);
    upperArm.rotation.x = -0.78;
    root.add(upperArm);

    // 7. CO2 Extinguisher nozzle head
    const nozzle = mk(new THREE.CylinderGeometry(0.08, 0.18, 0.44, 16), trim);
    nozzle.rotation.x = Math.PI / 2;
    nozzle.position.set(0, 2.28, 0.72);
    root.add(nozzle);

    const nozzleRing = mk(new THREE.TorusGeometry(0.16, 0.025, 10, 24), cyanGlow);
    nozzleRing.position.set(0, 2.28, 0.92);
    root.add(nozzleRing);

    // 8. Amber optical beacon
    const beacon = mk(new THREE.SphereGeometry(0.12, 16, 12), amberGlow);
    beacon.position.set(0, 0.4, 0.8);
    root.add(beacon);
  } else if (shapeType === 'arc_housing') {
    // 1. Base pedestal ring
    const base = mk(new THREE.CylinderGeometry(0.95, 1.05, 0.16, 32), trim);
    base.position.set(0, 0.08, 0);
    root.add(base);

    // 2. Outer containment torus
    const outer = mk(new THREE.TorusGeometry(0.92, 0.18 * wallFactor, 20, 48), primary);
    outer.position.set(0, 1.24, 0);
    root.add(outer);

    // 3. Glowing plasma core ring
    const plasma = mk(new THREE.TorusGeometry(0.62, 0.06, 16, 42), cyanGlow);
    plasma.position.set(0, 1.24, 0);
    root.add(plasma);

    // 4. Center reactor core disc
    const core = mk(new THREE.CylinderGeometry(0.28, 0.28, 0.24, 6), amberGlow);
    core.rotation.x = Math.PI / 2;
    core.position.set(0, 1.24, 0);
    root.add(core);

    // 5. Ten radial copper/cooling fins around outer torus
    for (let i = 0; i < 10; i += 1) {
      const a = (i / 10) * Math.PI * 2;
      const fin = mk(new THREE.BoxGeometry(0.16, 0.42, 0.42), trim);
      fin.position.set(Math.cos(a) * 0.92, 1.24 + Math.sin(a) * 0.92, 0);
      fin.rotation.z = a + Math.PI / 2;
      root.add(fin);
    }

    // 6. Vertical mounting pylon
    const pylon = mk(new THREE.BoxGeometry(0.32, 0.36, 0.38), trim);
    pylon.position.set(0, 0.26, 0);
    root.add(pylon);
  } else if (shapeType === 'drone_chassis') {
    // 1. Hexagonal central fuselage
    const hub = mk(new THREE.CylinderGeometry(0.62, 0.54, 0.28 * wallFactor, 6), primary);
    hub.position.set(0, 0.64, 0);
    root.add(hub);

    // 2. Belly optical gimbal sphere
    const gimbal = mk(new THREE.SphereGeometry(0.22, 18, 14), trim);
    gimbal.position.set(0, 0.38, 0.24);
    root.add(gimbal);

    const lens = mk(new THREE.TorusGeometry(0.1, 0.025, 10, 20), cyanGlow);
    lens.position.set(0, 0.38, 0.44);
    root.add(lens);

    // 3. Four swept rotor arms + motor bells + guards
    for (let i = 0; i < 4; i += 1) {
      const ang = (i * Math.PI) / 2 + Math.PI / 4;
      const arm = mk(new THREE.BoxGeometry(0.14, 0.1, 1.25), primary);
      arm.position.set(Math.cos(ang) * 0.72, 0.66, Math.sin(ang) * 0.72);
      arm.rotation.y = -ang + Math.PI / 2;
      root.add(arm);

      const motor = mk(new THREE.CylinderGeometry(0.16, 0.18, 0.16, 16), trim);
      motor.position.set(Math.cos(ang) * 1.22, 0.74, Math.sin(ang) * 1.22);
      root.add(motor);

      const guard = mk(new THREE.TorusGeometry(0.36, 0.025, 10, 28), i < 2 ? cyanGlow : amberGlow);
      guard.rotation.x = Math.PI / 2;
      guard.position.set(Math.cos(ang) * 1.22, 0.78, Math.sin(ang) * 1.22);
      root.add(guard);

      const leg = mk(new THREE.CylinderGeometry(0.035, 0.035, 0.62, 10), trim);
      leg.position.set(Math.cos(ang) * 0.45, 0.31, Math.sin(ang) * 0.45);
      root.add(leg);
    }

    // 4. Top telemetry fin
    const fin = mk(new THREE.BoxGeometry(0.08, 0.32, 0.42), amberGlow);
    fin.position.set(0, 0.92, -0.18);
    root.add(fin);
  } else {
    // 'bracket_mount' — Precision L-bracket with gusset ribs & counterbored bolt bosses
    const shape = new THREE.Shape();
    shape.moveTo(0, 0);
    shape.lineTo(1.85, 0);
    shape.lineTo(1.85, 0.28 * wallFactor);
    shape.lineTo(0.32 * wallFactor, 0.28 * wallFactor);
    shape.lineTo(0.32 * wallFactor, 1.55);
    shape.lineTo(0, 1.55);
    shape.closePath();

    const bracketGeo = new THREE.ExtrudeGeometry(shape, {
      depth: 1.25,
      bevelEnabled: true,
      bevelThickness: 0.04,
      bevelSize: 0.03,
      bevelSegments: 2,
    });
    const body = mk(bracketGeo, primary);
    body.position.set(-0.92, 0, -0.625);
    root.add(body);

    // Reinforcement triangular gussets
    const gussetShape = new THREE.Shape();
    gussetShape.moveTo(0, 0);
    gussetShape.lineTo(1.15, 0);
    gussetShape.lineTo(0, 1.05);
    gussetShape.closePath();
    const gussetGeo = new THREE.ExtrudeGeometry(gussetShape, {
      depth: 0.12,
      bevelEnabled: true,
      bevelThickness: 0.015,
      bevelSize: 0.015,
      bevelSegments: 2,
    });
    for (const zOff of [-0.46, 0.34]) {
      const g = mk(gussetGeo, trim);
      g.position.set(-0.6, 0.28 * wallFactor, zOff);
      root.add(g);
    }

    // Mounting flange bolt collars
    for (const [x, z] of [
      [0.42, -0.35],
      [0.42, 0.35],
    ]) {
      const boss = mk(new THREE.CylinderGeometry(0.14, 0.16, 0.12, 18), cyanGlow);
      boss.position.set(x, 0.34 * wallFactor, z);
      root.add(boss);
    }

    // Vertical shaft alignment ring
    const ring = mk(new THREE.TorusGeometry(0.24, 0.04, 14, 30), amberGlow);
    ring.rotation.y = Math.PI / 2;
    ring.position.set(-0.92, 1.02, 0);
    root.add(ring);
  }

  // Ensure bottom sits cleanly on y = 0 ground plane
  const box = new THREE.Box3().setFromObject(root);
  if (Number.isFinite(box.min.y)) {
    root.position.y -= box.min.y;
  }

  if (viewMode === 'hybrid') {
    addEdgeOverlay(root, MATERIALS[materialId].wireframeHex, 0.38);
  }

  return root;
}

export function disposeObjectTree(obj: THREE.Object3D): void {
  obj.traverse((child) => {
    if ((child as THREE.Mesh).isMesh || (child as THREE.LineSegments).isLineSegments) {
      const renderable = child as THREE.Mesh | THREE.LineSegments;
      renderable.geometry?.dispose();
      const mat = renderable.material;
      if (Array.isArray(mat)) {
        mat.forEach((m) => m.dispose());
      } else {
        mat?.dispose();
      }
    }
  });
}
