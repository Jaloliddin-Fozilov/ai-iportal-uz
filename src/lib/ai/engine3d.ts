import * as THREE from 'three';
import type { SKRSContext2D } from '@napi-rs/canvas';

export type Object3DKind =
  | 'globe_network'
  | 'torus_knot'
  | 'planet_saturn'
  | 'atom_core'
  | 'dna_helix'
  | 'crystal_cluster'
  | 'city_blocks'
  | 'rocket_craft'
  | 'cube_matrix'
  | 'smartphone_3d'
  | 'laptop_3d'
  | 'coin_stack'
  | 'trophy_cup'
  | 'brain_neural'
  | 'heart_pulse'
  | 'hourglass_3d'
  | 'coffee_cup'
  | 'compass_star';

export interface Palette3D {
  primary: string;
  secondary: string;
  accent: string;
  text: string;
  isLight: boolean;
}

interface DrawableItem {
  z: number;
  kind: 'tri' | 'emoji' | 'dot';
  // Triangle fields
  x0?: number;
  y0?: number;
  x1?: number;
  y1?: number;
  x2?: number;
  y2?: number;
  fill?: string;
  stroke?: string;
  lineWidth?: number;
  // Emoji sprite fields
  emoji?: string;
  ex?: number;
  ey?: number;
  eSize?: number;
  eAlpha?: number;
  eRot?: number;
  // Particle/node dot fields
  dx?: number;
  dy?: number;
  dr?: number;
  dFill?: string;
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '').trim();
  const full = clean.length === 3
    ? clean.split('').map((c) => c + c).join('')
    : clean.padEnd(6, '0').slice(0, 6);
  const num = parseInt(full, 16);
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

function mixRgb(
  a: [number, number, number],
  b: [number, number, number],
  t: number
): [number, number, number] {
  const k = Math.max(0, Math.min(1, t));
  return [
    Math.round(a[0] + (b[0] - a[0]) * k),
    Math.round(a[1] + (b[1] - a[1]) * k),
    Math.round(a[2] + (b[2] - a[2]) * k),
  ];
}

function shadeTriangleColor(
  baseRgb: [number, number, number],
  rimRgb: [number, number, number],
  nx: number,
  ny: number,
  nz: number,
  alpha = 0.94
): string {
  // Key directional light (front-top-right, +y is up in Three.js) & secondary rim light
  const diff = Math.max(0, nx * 0.46 + ny * 0.62 + nz * 0.63);
  const rim = Math.max(0, nx * -0.72 + ny * -0.25 + nz * 0.35);
  const spec = Math.pow(Math.max(0, nz * 0.78 + nx * 0.38 + ny * 0.48), 10) * 0.75;

  const ambient = 0.28;
  const lit = ambient + diff * 0.80;
  let r = baseRgb[0] * lit + rimRgb[0] * rim * 0.48 + 255 * spec;
  let g = baseRgb[1] * lit + rimRgb[1] * rim * 0.48 + 255 * spec;
  let b = baseRgb[2] * lit + rimRgb[2] * rim * 0.48 + 255 * spec;

  r = Math.max(0, Math.min(255, Math.round(r)));
  g = Math.max(0, Math.min(255, Math.round(g)));
  b = Math.max(0, Math.min(255, Math.round(b)));
  return `rgba(${r},${g},${b},${alpha})`;
}

// Shared unit vectors to minimize allocations per frame
const KEY_CAM_DIST = 5.4;

function projectGeometryToDrawables(
  geom: THREE.BufferGeometry,
  matrix: THREE.Matrix4,
  centerX: number,
  centerY: number,
  fovScale: number,
  baseRgb: [number, number, number],
  rimRgb: [number, number, number],
  out: DrawableItem[],
  opts: {
    wireAlpha?: number;
    fillAlpha?: number;
    cullBackfaces?: boolean;
    wireOnly?: boolean;
  } = {}
): void {
  const posAttr = geom.getAttribute('position');
  if (!posAttr) return;

  const index = geom.getIndex();
  const {
    wireAlpha = 0.28,
    fillAlpha = 0.94,
    cullBackfaces = true,
    wireOnly = false,
  } = opts;

  const v0 = new THREE.Vector3();
  const v1 = new THREE.Vector3();
  const v2 = new THREE.Vector3();
  const edge1 = new THREE.Vector3();
  const edge2 = new THREE.Vector3();
  const normal = new THREE.Vector3();

  const triCount = index ? Math.floor(index.count / 3) : Math.floor(posAttr.count / 3);
  const wireColor = `rgba(${rimRgb[0]},${rimRgb[1]},${rimRgb[2]},${wireAlpha})`;

  for (let i = 0; i < triCount; i++) {
    const i0 = index ? index.getX(i * 3) : i * 3;
    const i1 = index ? index.getX(i * 3 + 1) : i * 3 + 1;
    const i2 = index ? index.getX(i * 3 + 2) : i * 3 + 2;

    v0.fromBufferAttribute(posAttr, i0).applyMatrix4(matrix);
    v1.fromBufferAttribute(posAttr, i1).applyMatrix4(matrix);
    v2.fromBufferAttribute(posAttr, i2).applyMatrix4(matrix);

    edge1.subVectors(v1, v0);
    edge2.subVectors(v2, v0);
    normal.crossVectors(edge1, edge2).normalize();

    // Camera sits at +Z looking toward origin; backfaces have normal.z <= 0
    if (cullBackfaces && normal.z <= -0.02) continue;

    const z0 = KEY_CAM_DIST - v0.z;
    const z1 = KEY_CAM_DIST - v1.z;
    const z2 = KEY_CAM_DIST - v2.z;
    if (z0 <= 0.4 || z1 <= 0.4 || z2 <= 0.4) continue;

    const p0 = fovScale / z0;
    const p1 = fovScale / z1;
    const p2 = fovScale / z2;

    const avgZ = (v0.z + v1.z + v2.z) / 3;
    out.push({
      z: avgZ,
      kind: 'tri',
      x0: centerX + v0.x * p0,
      y0: centerY - v0.y * p0,
      x1: centerX + v1.x * p1,
      y1: centerY - v1.y * p1,
      x2: centerX + v2.x * p2,
      y2: centerY - v2.y * p2,
      fill: wireOnly ? undefined : shadeTriangleColor(baseRgb, rimRgb, normal.x, normal.y, normal.z, fillAlpha),
      stroke: wireColor,
      lineWidth: wireOnly ? 1.4 : 0.7,
    });
  }
}

// Lazily cached Three.js geometries (created once, reused across every frame)
let geoCache: Record<string, THREE.BufferGeometry> | null = null;
function getGeometries() {
  if (geoCache) return geoCache;
  geoCache = {
    icosa: new THREE.IcosahedronGeometry(1.22, 1),
    icosaWire: new THREE.IcosahedronGeometry(1.26, 2),
    torusKnot: new THREE.TorusKnotGeometry(0.84, 0.27, 76, 12, 2, 3),
    sphere: new THREE.SphereGeometry(0.95, 18, 14),
    moon: new THREE.SphereGeometry(0.18, 10, 8),
    ringBig: new THREE.TorusGeometry(1.62, 0.065, 8, 42),
    ringOuter: new THREE.TorusGeometry(1.94, 0.04, 8, 42),
    atomRing: new THREE.TorusGeometry(1.56, 0.045, 8, 40),
    octa: new THREE.OctahedronGeometry(1.12, 0),
    smallOcta: new THREE.OctahedronGeometry(0.32, 0),
    box: new THREE.BoxGeometry(1, 1, 1),
    cone: new THREE.ConeGeometry(0.45, 0.9, 12),
    cylinder: new THREE.CylinderGeometry(0.45, 0.52, 1.35, 12),
    fin: new THREE.BoxGeometry(0.10, 0.55, 0.45),
    coinDisc: new THREE.CylinderGeometry(1.05, 1.05, 0.22, 24),
    cupCone: new THREE.CylinderGeometry(0.75, 0.42, 0.95, 16),
    saucer: new THREE.CylinderGeometry(1.12, 0.72, 0.14, 20),
    torusSmall: new THREE.TorusGeometry(0.55, 0.05, 8, 28),
    dodeca: new THREE.DodecahedronGeometry(0.95, 0),
  };
  return geoCache;
}

function buildTransform(
  tx: number,
  ty: number,
  tz: number,
  rx: number,
  ry: number,
  rz: number,
  sx = 1,
  sy = sx,
  sz = sx
): THREE.Matrix4 {
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'XYZ'));
  m.compose(new THREE.Vector3(tx, ty, tz), q, new THREE.Vector3(sx, sy, sz));
  return m;
}

/**
 * Renders a genuine Three.js 3D object + Z-sorted 3D orbiting emoji cloud directly onto a Skia Canvas2D context.
 */
export function render3DSceneObject(
  ctx: SKRSContext2D,
  opts: {
    objectKind: Object3DKind;
    centerX: number;
    centerY: number;
    size: number; // reference viewport diameter in px
    timeSec: number;
    progress: number;
    palette: Palette3D;
    orbitEmojis?: string[];
    emojiFontStack: string;
    alpha?: number;
  }
): void {
  const {
    objectKind,
    centerX,
    centerY,
    size,
    timeSec,
    progress,
    palette,
    orbitEmojis = [],
    emojiFontStack,
    alpha = 1,
  } = opts;

  const g = getGeometries();
  const primRgb = hexToRgb(palette.primary);
  const secRgb = hexToRgb(palette.secondary);
  const accRgb = hexToRgb(palette.accent);

  // Studio ambient spotlight halo behind the 3D sculpture + soft ground contact shadow
  ctx.save();
  ctx.globalAlpha = alpha * (palette.isLight ? 0.22 : 0.42);
  const haloR = size * 0.74;
  const halo = ctx.createRadialGradient(centerX, centerY, haloR * 0.08, centerX, centerY, haloR);
  halo.addColorStop(0, palette.primary);
  halo.addColorStop(0.55, `${palette.secondary}44`);
  halo.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(centerX, centerY, haloR, 0, Math.PI * 2);
  ctx.fill();

  const shadowY = centerY + size * 0.42;
  const shad = ctx.createRadialGradient(centerX, shadowY, 4, centerX, shadowY, size * 0.44);
  shad.addColorStop(0, palette.isLight ? 'rgba(15,23,42,0.22)' : 'rgba(0,0,0,0.52)');
  shad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = shad;
  ctx.save();
  ctx.translate(centerX, shadowY);
  ctx.scale(1.0, 0.32);
  ctx.beginPath();
  ctx.arc(0, 0, size * 0.44, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  ctx.restore();

  const enterScale = 0.68 + 0.32 * Math.min(1, progress * 3.8);
  const fovScale = size * 1.56 * enterScale;
  const drawables: DrawableItem[] = [];

  // Ambient tilted wireframe orbital ribbon around hero 3D sculpture
  const ribbonMat1 = buildTransform(0, 0, 0, 1.15, timeSec * 0.35, 0.45, 1.22);
  projectGeometryToDrawables(g.ringBig, ribbonMat1, centerX, centerY, fovScale, primRgb, secRgb, drawables, {
    wireOnly: true,
    wireAlpha: 0.24,
    cullBackfaces: false,
  });

  // 1. Project selected Three.js 3D sculpture
  if (objectKind === 'globe_network') {
    const rotY = timeSec * 0.55;
    const mCore = buildTransform(0, 0, 0, 0.25, rotY, 0.12, 0.96);
    projectGeometryToDrawables(g.icosa, mCore, centerX, centerY, fovScale, primRgb, secRgb, drawables, {
      fillAlpha: 0.78,
      wireAlpha: 0.6,
    });
    const mWire = buildTransform(0, 0, 0, 0.25, rotY * 1.05, 0.12, 1.02);
    projectGeometryToDrawables(g.icosaWire, mWire, centerX, centerY, fovScale, accRgb, primRgb, drawables, {
      wireOnly: true,
      wireAlpha: 0.38,
      cullBackfaces: false,
    });
    const mRing1 = buildTransform(0, 0, 0, Math.PI / 2.4, 0.3, timeSec * 0.9, 1.0);
    projectGeometryToDrawables(g.ringBig, mRing1, centerX, centerY, fovScale, secRgb, accRgb, drawables, {
      fillAlpha: 0.9,
    });
  } else if (objectKind === 'torus_knot') {
    const mKnot = buildTransform(0, 0, 0, timeSec * 0.45, timeSec * 0.7, 0.2, 1.04);
    projectGeometryToDrawables(g.torusKnot, mKnot, centerX, centerY, fovScale, primRgb, secRgb, drawables, {
      fillAlpha: 0.95,
      wireAlpha: 0.22,
    });
  } else if (objectKind === 'planet_saturn') {
    const mPlanet = buildTransform(0, 0, 0, 0.2, timeSec * 0.4, 0.18, 0.98);
    projectGeometryToDrawables(g.sphere, mPlanet, centerX, centerY, fovScale, primRgb, secRgb, drawables);
    const mRing = buildTransform(0, 0, 0, 1.18, 0.25, timeSec * 0.35, 1.02);
    projectGeometryToDrawables(g.ringBig, mRing, centerX, centerY, fovScale, secRgb, accRgb, drawables);
    const mRing2 = buildTransform(0, 0, 0, 1.18, 0.25, -timeSec * 0.2, 0.95);
    projectGeometryToDrawables(g.ringOuter, mRing2, centerX, centerY, fovScale, accRgb, primRgb, drawables);
    const mx = Math.cos(timeSec * 1.1) * 1.9;
    const mz = Math.sin(timeSec * 1.1) * 1.9;
    const mMoon = buildTransform(mx, Math.sin(timeSec * 1.1) * 0.35, mz, 0, timeSec, 0, 1);
    projectGeometryToDrawables(g.moon, mMoon, centerX, centerY, fovScale, accRgb, secRgb, drawables);
  } else if (objectKind === 'atom_core') {
    const mCore = buildTransform(0, 0, 0, timeSec * 0.8, timeSec * 1.1, 0, 0.45);
    projectGeometryToDrawables(g.sphere, mCore, centerX, centerY, fovScale, primRgb, accRgb, drawables);
    const tilts: [number, number, number][] = [
      [1.15, 0.3, timeSec * 0.9],
      [1.15, 2.35, -timeSec * 0.8],
      [0.45, 1.25, timeSec * 1.1],
    ];
    tilts.forEach(([rx, ry, rz], idx) => {
      const mr = buildTransform(0, 0, 0, rx, ry, rz, 0.95);
      const col = idx % 2 === 0 ? secRgb : primRgb;
      projectGeometryToDrawables(g.atomRing, mr, centerX, centerY, fovScale, col, accRgb, drawables);
      const angle = timeSec * (2.1 + idx * 0.4) + idx * 2;
      const ePos = new THREE.Vector3(Math.cos(angle) * 1.5, Math.sin(angle) * 1.5, 0)
        .applyEuler(new THREE.Euler(rx, ry, rz));
      const mElec = buildTransform(ePos.x, ePos.y, ePos.z, 0, 0, 0, 0.82);
      projectGeometryToDrawables(g.moon, mElec, centerX, centerY, fovScale, accRgb, col, drawables);
    });
  } else if (objectKind === 'dna_helix') {
    const pairs = 12;
    for (let i = 0; i < pairs; i++) {
      const y = (i / (pairs - 1) - 0.5) * 2.55;
      const ang = (i / pairs) * Math.PI * 2.4 + timeSec * 1.4;
      const r = 0.85;
      const x1 = Math.cos(ang) * r;
      const z1 = Math.sin(ang) * r;
      const x2 = -x1;
      const z2 = -z1;
      const m1 = buildTransform(x1, y, z1, 0, 0, 0, 0.9);
      const m2 = buildTransform(x2, y, z2, 0, 0, 0, 0.9);
      projectGeometryToDrawables(g.moon, m1, centerX, centerY, fovScale, primRgb, accRgb, drawables);
      projectGeometryToDrawables(g.moon, m2, centerX, centerY, fovScale, secRgb, accRgb, drawables);
      const rung = buildTransform(0, y, 0, 0, -ang, Math.PI / 2, 0.09, r * 2, 0.09);
      projectGeometryToDrawables(g.box, rung, centerX, centerY, fovScale, mixRgb(primRgb, secRgb, 0.5), accRgb, drawables);
    }
  } else if (objectKind === 'crystal_cluster') {
    const mMain = buildTransform(0, Math.sin(timeSec * 1.8) * 0.1, 0, 0.25, timeSec * 0.85, 0.15, 0.85, 1.35, 0.85);
    projectGeometryToDrawables(g.octa, mMain, centerX, centerY, fovScale, primRgb, secRgb, drawables, {
      fillAlpha: 0.88,
      wireAlpha: 0.55,
    });
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + timeSec * 0.95;
      const sx = Math.cos(a) * 1.55;
      const sz = Math.sin(a) * 1.55;
      const sy = Math.sin(timeSec * 2.2 + i) * 0.35;
      const ms = buildTransform(sx, sy, sz, timeSec, a, 0.3, 0.75, 1.15, 0.75);
      projectGeometryToDrawables(g.smallOcta, ms, centerX, centerY, fovScale, secRgb, accRgb, drawables);
    }
  } else if (objectKind === 'city_blocks') {
    const grid = 3;
    const spacing = 0.72;
    const pitch = 0.58;
    const yaw = 0.68 + Math.sin(timeSec * 0.4) * 0.25;
    const rootMat = buildTransform(0, -0.15, 0, pitch, yaw, 0, 1);

    for (let gx = 0; gx < grid; gx++) {
      for (let gz = 0; gz < grid; gz++) {
        const idx = gx * grid + gz;
        const baseH = 0.45 + ((idx * 37) % 10) * 0.14;
        const grow = Math.min(1, progress * 3.2 - idx * 0.06);
        if (grow <= 0.02) continue;
        const h = baseH * grow * (0.94 + 0.08 * Math.sin(timeSec * 2.5 + idx));
        const px = (gx - 1) * spacing;
        const pz = (gz - 1) * spacing;
        const localMat = buildTransform(px, h / 2 - 0.5, pz, 0, 0, 0, 0.48, h, 0.48);
        const worldMat = new THREE.Matrix4().multiplyMatrices(rootMat, localMat);
        const col = idx % 2 === 0 ? primRgb : secRgb;
        projectGeometryToDrawables(g.box, worldMat, centerX, centerY, fovScale, col, accRgb, drawables, {
          wireAlpha: 0.45,
        });
      }
    }
  } else if (objectKind === 'rocket_craft') {
    const hoverY = Math.sin(timeSec * 3.0) * 0.12;
    const rootMat = buildTransform(0, hoverY, 0, -0.25, timeSec * 0.75, -0.18, 0.95);
    const bodyMat = new THREE.Matrix4().multiplyMatrices(rootMat, buildTransform(0, 0, 0, 0, 0, 0, 1));
    const noseMat = new THREE.Matrix4().multiplyMatrices(rootMat, buildTransform(0, 1.12, 0, 0, 0, 0, 1));
    projectGeometryToDrawables(g.cylinder, bodyMat, centerX, centerY, fovScale, [235, 242, 250], primRgb, drawables);
    projectGeometryToDrawables(g.cone, noseMat, centerX, centerY, fovScale, primRgb, accRgb, drawables);
    for (let f = 0; f < 3; f++) {
      const a = (f / 3) * Math.PI * 2;
      const finLocal = buildTransform(Math.cos(a) * 0.52, -0.45, Math.sin(a) * 0.52, 0, -a, 0, 1);
      const finMat = new THREE.Matrix4().multiplyMatrices(rootMat, finLocal);
      projectGeometryToDrawables(g.fin, finMat, centerX, centerY, fovScale, secRgb, accRgb, drawables);
    }
  } else if (objectKind === 'smartphone_3d') {
    const rootMat = buildTransform(0, Math.sin(timeSec * 2.2) * 0.08, 0, 0.18, Math.sin(timeSec * 0.85) * 0.55 - 0.25, -0.06, 1.0);
    // Phone chassis + luminous screen + floating notification tiles
    const bodyMat = new THREE.Matrix4().multiplyMatrices(rootMat, buildTransform(0, 0, 0, 0, 0, 0, 1.15, 2.15, 0.16));
    const scrMat = new THREE.Matrix4().multiplyMatrices(rootMat, buildTransform(0, 0, 0.09, 0, 0, 0, 1.02, 1.98, 0.04));
    const camBar = new THREE.Matrix4().multiplyMatrices(rootMat, buildTransform(-0.26, 0.76, -0.1, 0, 0, 0, 0.46, 0.34, 0.05));
    const floatCard = new THREE.Matrix4().multiplyMatrices(rootMat, buildTransform(0.68, 0.35 + Math.sin(timeSec * 3) * 0.1, 0.38, 0, -0.2, 0, 0.78, 0.34, 0.06));
    projectGeometryToDrawables(g.box, bodyMat, centerX, centerY, fovScale, [36, 44, 62], secRgb, drawables, { wireAlpha: 0.45 });
    projectGeometryToDrawables(g.box, scrMat, centerX, centerY, fovScale, primRgb, accRgb, drawables, { fillAlpha: 0.92 });
    projectGeometryToDrawables(g.box, camBar, centerX, centerY, fovScale, [20, 24, 34], primRgb, drawables);
    projectGeometryToDrawables(g.box, floatCard, centerX, centerY, fovScale, secRgb, accRgb, drawables, { fillAlpha: 0.9 });
  } else if (objectKind === 'laptop_3d') {
    const rootMat = buildTransform(0, -0.1, 0, 0.42, Math.sin(timeSec * 0.7) * 0.48 - 0.35, 0, 0.95);
    const baseMat = new THREE.Matrix4().multiplyMatrices(rootMat, buildTransform(0, -0.35, 0.35, 0, 0, 0, 2.2, 0.10, 1.45));
    const lidMat = new THREE.Matrix4().multiplyMatrices(rootMat, buildTransform(0, 0.35, -0.45, -0.25, 0, 0, 2.2, 1.45, 0.08));
    const scrMat = new THREE.Matrix4().multiplyMatrices(rootMat, buildTransform(0, 0.35, -0.40, -0.25, 0, 0, 2.0, 1.28, 0.04));
    projectGeometryToDrawables(g.box, baseMat, centerX, centerY, fovScale, [70, 82, 102], secRgb, drawables);
    projectGeometryToDrawables(g.box, lidMat, centerX, centerY, fovScale, [42, 50, 68], primRgb, drawables);
    projectGeometryToDrawables(g.box, scrMat, centerX, centerY, fovScale, primRgb, accRgb, drawables, { fillAlpha: 0.95 });
  } else if (objectKind === 'coin_stack') {
    const spin = timeSec * 1.3;
    const coinPositions: [number, number, number, number][] = [
      [0, 0.15, 0, 1.05],
      [-1.15, -0.55, 0.3, 0.55],
      [1.15, 0.55, -0.3, 0.55],
    ];
    coinPositions.forEach(([cx, cy, cz, sc], idx) => {
      const m = buildTransform(cx, cy + Math.sin(timeSec * 2.2 + idx) * 0.1, cz, Math.PI / 2 - 0.25, spin + idx, 0.2, sc);
      projectGeometryToDrawables(g.coinDisc, m, centerX, centerY, fovScale, idx === 0 ? [245, 188, 42] : primRgb, accRgb, drawables, { wireAlpha: 0.35 });
    });
    const mRing = buildTransform(0, 0.15, 0, 1.15, 0.3, timeSec * 0.8, 0.98);
    projectGeometryToDrawables(g.ringBig, mRing, centerX, centerY, fovScale, secRgb, accRgb, drawables);
  } else if (objectKind === 'trophy_cup') {
    const hover = Math.sin(timeSec * 2.2) * 0.08;
    const rootMat = buildTransform(0, hover, 0, 0.22, timeSec * 0.85, 0, 0.95);
    const baseM = new THREE.Matrix4().multiplyMatrices(rootMat, buildTransform(0, -1.0, 0, 0, 0, 0, 0.95, 0.32, 0.95));
    const stemM = new THREE.Matrix4().multiplyMatrices(rootMat, buildTransform(0, -0.5, 0, 0, 0, 0, 0.32, 0.65, 0.32));
    const cupM = new THREE.Matrix4().multiplyMatrices(rootMat, buildTransform(0, 0.3, 0, 0, 0, 0, 1.15, 1.05, 1.15));
    const gemM = new THREE.Matrix4().multiplyMatrices(rootMat, buildTransform(0, 1.25 + hover, 0, timeSec, timeSec * 1.4, 0, 0.38));
    projectGeometryToDrawables(g.box, baseM, centerX, centerY, fovScale, [52, 60, 82], secRgb, drawables);
    projectGeometryToDrawables(g.cylinder, stemM, centerX, centerY, fovScale, [234, 179, 8], accRgb, drawables);
    projectGeometryToDrawables(g.cupCone, cupM, centerX, centerY, fovScale, [245, 192, 42], accRgb, drawables, { wireAlpha: 0.3 });
    projectGeometryToDrawables(g.octa, gemM, centerX, centerY, fovScale, primRgb, accRgb, drawables);
  } else if (objectKind === 'brain_neural') {
    const rotMat = buildTransform(0, 0, 0, 0.2, timeSec * 0.65, 0.1, 1.0);
    projectGeometryToDrawables(g.dodeca, rotMat, centerX, centerY, fovScale, primRgb, secRgb, drawables, {
      wireOnly: true,
      wireAlpha: 0.45,
      cullBackfaces: false,
    });
    const nodeCount = 14;
    for (let i = 0; i < nodeCount; i++) {
      const phi = Math.acos(1 - (2 * (i + 0.5)) / nodeCount);
      const theta = Math.PI * (1 + Math.sqrt(5)) * i + timeSec * 0.6;
      const rad = 1.08 + 0.16 * Math.sin(timeSec * 3 + i);
      const v = new THREE.Vector3(
        Math.sin(phi) * Math.cos(theta) * rad,
        Math.cos(phi) * rad,
        Math.sin(phi) * Math.sin(theta) * rad
      ).applyMatrix4(rotMat);
      const mNode = buildTransform(v.x, v.y, v.z, 0, 0, 0, 0.85);
      projectGeometryToDrawables(g.moon, mNode, centerX, centerY, fovScale, i % 2 === 0 ? secRgb : accRgb, primRgb, drawables);
    }
  } else if (objectKind === 'heart_pulse') {
    const beat = 1.0 + 0.14 * Math.pow(Math.max(0, Math.sin(timeSec * 4.2)), 4);
    const rootMat = buildTransform(0, 0, 0, 0.15, timeSec * 0.75, 0, beat);
    const leftLobe = new THREE.Matrix4().multiplyMatrices(rootMat, buildTransform(-0.48, 0.32, 0, 0, 0, 0, 0.62));
    const rightLobe = new THREE.Matrix4().multiplyMatrices(rootMat, buildTransform(0.48, 0.32, 0, 0, 0, 0, 0.62));
    const tipCone = new THREE.Matrix4().multiplyMatrices(rootMat, buildTransform(0, -0.45, 0, Math.PI, 0, 0, 1.85, 1.35, 1.25));
    projectGeometryToDrawables(g.sphere, leftLobe, centerX, centerY, fovScale, [239, 68, 68], secRgb, drawables);
    projectGeometryToDrawables(g.sphere, rightLobe, centerX, centerY, fovScale, [239, 68, 68], secRgb, drawables);
    projectGeometryToDrawables(g.cone, tipCone, centerX, centerY, fovScale, [220, 38, 38], accRgb, drawables);
    const pulseRing = buildTransform(0, 0, -0.3, 0.2, 0, timeSec, 1.0 + ((timeSec * 0.7) % 1) * 0.45);
    projectGeometryToDrawables(g.ringBig, pulseRing, centerX, centerY, fovScale, secRgb, accRgb, drawables, {
      wireOnly: true,
      wireAlpha: 0.4,
      cullBackfaces: false,
    });
  } else if (objectKind === 'hourglass_3d') {
    const rootMat = buildTransform(0, 0, 0, 0.24, timeSec * 0.65, Math.sin(timeSec) * 0.08, 0.95);
    const topCone = new THREE.Matrix4().multiplyMatrices(rootMat, buildTransform(0, 0.48, 0, Math.PI, 0, 0, 1.45, 1.05, 1.45));
    const botCone = new THREE.Matrix4().multiplyMatrices(rootMat, buildTransform(0, -0.48, 0, 0, 0, 0, 1.45, 1.05, 1.45));
    const capTop = new THREE.Matrix4().multiplyMatrices(rootMat, buildTransform(0, 1.02, 0, 0, 0, 0, 0.72, 0.65, 0.72));
    const capBot = new THREE.Matrix4().multiplyMatrices(rootMat, buildTransform(0, -1.02, 0, 0, 0, 0, 0.72, 0.65, 0.72));
    projectGeometryToDrawables(g.cone, topCone, centerX, centerY, fovScale, primRgb, accRgb, drawables, { fillAlpha: 0.62, wireAlpha: 0.55 });
    projectGeometryToDrawables(g.cone, botCone, centerX, centerY, fovScale, secRgb, accRgb, drawables, { fillAlpha: 0.72, wireAlpha: 0.55 });
    projectGeometryToDrawables(g.coinDisc, capTop, centerX, centerY, fovScale, [234, 179, 8], accRgb, drawables);
    projectGeometryToDrawables(g.coinDisc, capBot, centerX, centerY, fovScale, [234, 179, 8], accRgb, drawables);
  } else if (objectKind === 'coffee_cup') {
    const bob = Math.sin(timeSec * 2.2) * 0.08;
    const rootMat = buildTransform(0, -0.08 + bob, 0, 0.38, timeSec * 0.72, 0.06, 1.08);
    const saucerM = new THREE.Matrix4().multiplyMatrices(rootMat, buildTransform(0, -0.62, 0, 0, 0, 0, 1.08));
    const cupM = new THREE.Matrix4().multiplyMatrices(rootMat, buildTransform(0, -0.05, 0, 0, 0, 0, 1.08));
    const cremaM = new THREE.Matrix4().multiplyMatrices(rootMat, buildTransform(0, 0.44, 0, 0, 0, 0, 0.94, 0.45, 0.94));
    const rimM = new THREE.Matrix4().multiplyMatrices(rootMat, buildTransform(0, 0.45, 0, Math.PI / 2, 0, 0, 1.04));
    const handleM = new THREE.Matrix4().multiplyMatrices(rootMat, buildTransform(0.78, -0.02, 0, 0, 0, -Math.PI / 2, 0.56));
    projectGeometryToDrawables(g.saucer, saucerM, centerX, centerY, fovScale, [242, 236, 228], primRgb, drawables, { wireAlpha: 0.16 });
    projectGeometryToDrawables(g.cupCone, cupM, centerX, centerY, fovScale, [248, 243, 236], primRgb, drawables, { wireAlpha: 0.14 });
    projectGeometryToDrawables(g.coinDisc, cremaM, centerX, centerY, fovScale, [118, 62, 32], secRgb, drawables, { wireAlpha: 0.12 });
    projectGeometryToDrawables(g.torusSmall, rimM, centerX, centerY, fovScale, primRgb, accRgb, drawables, { wireAlpha: 0.25 });
    projectGeometryToDrawables(g.torusSmall, handleM, centerX, centerY, fovScale, [248, 243, 236], primRgb, drawables, { wireAlpha: 0.14 });
    for (let s = 0; s < 3; s++) {
      const sy = 0.72 + ((timeSec * 0.75 + s * 0.33) % 1) * 0.9;
      const sx = Math.sin(timeSec * 3.2 + s * 1.4) * 0.22;
      const steamM = buildTransform(sx, sy, 0, 0, timeSec + s, 0, 0.72);
      projectGeometryToDrawables(g.moon, steamM, centerX, centerY, fovScale, [255, 250, 244], accRgb, drawables, { fillAlpha: 0.52, wireAlpha: 0.1 });
    }
  } else if (objectKind === 'compass_star') {
    const ring1 = buildTransform(0, 0, 0, 0.35 + Math.sin(timeSec) * 0.2, timeSec * 0.75, 0, 0.95);
    const ring2 = buildTransform(0, 0, 0, 1.25, timeSec * -0.9, 0.4, 0.76);
    const needle = buildTransform(0, 0, 0, 0.25, timeSec * 1.4, Math.PI / 2, 0.45, 1.65, 0.45);
    projectGeometryToDrawables(g.ringBig, ring1, centerX, centerY, fovScale, primRgb, accRgb, drawables);
    projectGeometryToDrawables(g.ringBig, ring2, centerX, centerY, fovScale, secRgb, accRgb, drawables);
    projectGeometryToDrawables(g.octa, needle, centerX, centerY, fovScale, accRgb, primRgb, drawables);
  } else {
    // cube_matrix
    const rootMat = buildTransform(0, 0, 0, timeSec * 0.4, timeSec * 0.65, 0.15, 0.92);
    const offsets = [-0.55, 0.55];
    let idx = 0;
    for (const ox of offsets) {
      for (const oy of offsets) {
        for (const oz of offsets) {
          const breathe = 1 + 0.12 * Math.sin(timeSec * 2.4 + idx);
          const local = buildTransform(ox * breathe, oy * breathe, oz * breathe, 0, 0, 0, 0.72);
          const m = new THREE.Matrix4().multiplyMatrices(rootMat, local);
          projectGeometryToDrawables(
            g.box,
            m,
            centerX,
            centerY,
            fovScale,
            idx % 2 === 0 ? primRgb : secRgb,
            accRgb,
            drawables,
            { wireAlpha: 0.4 }
          );
          idx++;
        }
      }
    }
  }

  // 2. Add real 3D Z-sorted Orbiting Emojis around the 3D object
  if (orbitEmojis.length > 0) {
    const count = Math.min(6, orbitEmojis.length);
    for (let i = 0; i < count; i++) {
      const theta = (i / count) * Math.PI * 2 + timeSec * 1.15;
      const tilt = (i % 2 === 0 ? 1 : -1) * 0.42;
      const rad = 1.85;
      const ex3 = Math.cos(theta) * rad;
      const ez3 = Math.sin(theta) * rad;
      const ey3 = Math.sin(theta * 1.5 + i) * 0.65 + ez3 * Math.sin(tilt) * 0.35;

      const zCam = KEY_CAM_DIST - ez3;
      if (zCam > 0.6) {
        const p = fovScale / zCam;
        const depthFactor = clampRange((ez3 + rad) / (2 * rad), 0, 1); // 0 = back, 1 = front
        drawables.push({
          z: ez3,
          kind: 'emoji',
          emoji: orbitEmojis[i],
          ex: centerX + ex3 * p,
          ey: centerY - ey3 * p,
          eSize: Math.round(size * (0.14 + 0.10 * depthFactor)),
          eAlpha: 0.42 + 0.58 * depthFactor,
          eRot: Math.sin(timeSec * 2.0 + i) * 0.16,
        });
      }
    }
  }

  // 3. Painter's Algorithm Depth Sort (back-to-front: smallest Z drawn first, largest Z closest to camera drawn last!)
  drawables.sort((a, b) => a.z - b.z);

  ctx.save();
  ctx.globalAlpha = alpha;
  for (const item of drawables) {
    if (item.kind === 'tri') {
      ctx.beginPath();
      ctx.moveTo(item.x0!, item.y0!);
      ctx.lineTo(item.x1!, item.y1!);
      ctx.lineTo(item.x2!, item.y2!);
      ctx.closePath();
      if (item.fill) {
        ctx.fillStyle = item.fill;
        ctx.fill();
      }
      if (item.stroke) {
        ctx.strokeStyle = item.stroke;
        ctx.lineWidth = item.lineWidth || 0.8;
        ctx.stroke();
      }
    } else if (item.kind === 'dot') {
      ctx.fillStyle = item.dFill || palette.accent;
      ctx.beginPath();
      ctx.arc(item.dx!, item.dy!, item.dr || 3, 0, Math.PI * 2);
      ctx.fill();
    } else if (item.kind === 'emoji' && item.emoji) {
      ctx.save();
      ctx.globalAlpha = alpha * (item.eAlpha ?? 0.9);
      ctx.translate(item.ex!, item.ey!);
      ctx.rotate(item.eRot || 0);
      ctx.font = `${item.eSize}px ${emojiFontStack}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(item.emoji, 0, 0);
      ctx.restore();
    }
  }
  ctx.restore();
}

/**
 * Draws 3D Isometric Extruded Bars with bright top diamond caps & shaded right side bevels.
 */
export function draw3DBarColumn(
  ctx: SKRSContext2D,
  x: number,
  baselineY: number,
  barW: number,
  barH: number,
  depth: number,
  frontColor: string,
  topColor: string,
  sideColor: string
): void {
  const dx = depth * 0.72;
  const dy = depth * 0.48;
  const topY = baselineY - barH;

  // Front face
  ctx.fillStyle = frontColor;
  ctx.fillRect(x, topY, barW, barH);

  // Top 3D diamond cap
  ctx.fillStyle = topColor;
  ctx.beginPath();
  ctx.moveTo(x, topY);
  ctx.lineTo(x + dx, topY - dy);
  ctx.lineTo(x + barW + dx, topY - dy);
  ctx.lineTo(x + barW, topY);
  ctx.closePath();
  ctx.fill();

  // Right 3D extruded bevel face
  ctx.fillStyle = sideColor;
  ctx.beginPath();
  ctx.moveTo(x + barW, topY);
  ctx.lineTo(x + barW + dx, topY - dy);
  ctx.lineTo(x + barW + dx, baselineY - dy);
  ctx.lineTo(x + barW, baselineY);
  ctx.closePath();
  ctx.fill();
}

/**
 * Draws a receding 3D perspective Synthwave/Tech horizon floor grid.
 */
export function drawPerspectiveFloor3D(
  ctx: SKRSContext2D,
  w: number,
  h: number,
  timeSec: number,
  colorHex: string,
  alpha = 0.22
): void {
  const horizonY = h * 0.62;
  const vanishX = w / 2;
  const [r, g, b] = hexToRgb(colorHex);

  ctx.save();
  ctx.strokeStyle = `rgba(${r},${g},${b},${alpha})`;
  ctx.lineWidth = 1.2;

  // Radiating perspective rays from horizon vanishing point
  const rays = 14;
  for (let i = -rays; i <= rays; i++) {
    const bottomX = vanishX + i * (w * 0.14);
    ctx.beginPath();
    ctx.moveTo(vanishX, horizonY);
    ctx.lineTo(bottomX, h);
    ctx.stroke();
  }

  // Moving horizontal depth scanlines accelerating toward viewer
  const lines = 10;
  const phase = (timeSec * 0.6) % 1;
  for (let i = 0; i < lines; i++) {
    const t = ((i + phase) / lines);
    const y = horizonY + Math.pow(t, 2.2) * (h - horizonY);
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
    ctx.stroke();
  }
  ctx.restore();
}

function clampRange(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}
