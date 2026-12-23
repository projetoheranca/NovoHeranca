"use client";

import { useEffect, useRef, useState, useMemo, useCallback } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { BetaBadge } from '@/components/ui/beta-badge';
import {
  Search,
  Sparkles,
  PlusCircle,
  Eye,
  ZoomIn,
  ZoomOut,
  Orbit,
  RefreshCw,
  BookOpen,
  MessageCircle,
  ChevronLeft,
  ChevronRight,
  X,
  Zap,
  Layers,
  TreePine,
  ArrowDown,
  Scan,
  Hand,
  Wand2,
} from 'lucide-react';
import {
  SIMULATION_GENEALOGICAL_FAMILY,
  classifyGenealogicalTier,
  classifyGenerationTier,
  computeGenealogicalCardPositions,
  type CardPosition3D,
  type GenerationTierInfo,
} from '@/lib/legacy/genealogy-utils';
import {
  buildFruitBirthSystem,
  buildOrchardGenesisSystem,
  easeOutBack,
  type FruitBirthFX,
  type GenesisFruitTarget,
  type OrchardGenesisFX,
} from '@/lib/legacy/tree-genesis-fx';
import type { UnifiedTreeMember } from '@/lib/types';

export interface TreeShowcaseLabels {
  brandBadge?: string;
  title?: string;
  subtitle?: string;
  simulateBtn?: string;
  myFamilyBtn?: string;
  addBtn?: string;
  replayGenesis?: string;
  timelineBtn?: string;
  chatBtn?: string;
  gestureDesktop?: string;
  gestureMobile?: string;
  demoModeHint?: string;
}

interface GenealogicalTree3DProps {
  members: UnifiedTreeMember[];
  guardianKeyId?: string | null;
  initialFocusMemberId?: string | null;
  onAddMember: () => void;
  onOpenTimeline: (member: UnifiedTreeMember) => void;
  onOpenChat: (member: UnifiedTreeMember) => void;
  /** Enables public landing/showcase mode (compact chrome, demo copy, safe CTAs). */
  showcaseMode?: boolean;
  /** Hides the O Fio da Vida panel underneath (used on the home page to keep section vertical rhythm clean). */
  hideLineagePanel?: boolean;
  /** Optional custom height Tailwind classes for the 3D WebGL shell. */
  canvasHeightClass?: string;
  /** Optional localized UI strings (used by the IP-aware home page). */
  labels?: TreeShowcaseLabels;
  /** Wait until the canvas is visible in viewport before starting the orchard genesis intro. */
  deferGenesisUntilVisible?: boolean;
}

type FruitEntry = {
  mesh: THREE.Mesh;
  member: UnifiedTreeMember;
  fruitIndex: number;
  baseX: number;
  baseY: number;
  baseZ: number;
  originX: number;
  originY: number;
  originZ: number;
  tier: number;
  isHovered: boolean;
  /** 0..1 eased hover amount (animated every frame so hover lift/scale never "pops") */
  hoverMix: number;
  isGuardian: boolean;
};

type LineageEntry = {
  index: number;
  member: UnifiedTreeMember;
  isGuardian: boolean;
  genInfo: GenerationTierInfo;
  eloOrder: number;
};

/**
 * Camera flight: the orbit target travels linearly while the camera distance is interpolated
 * logarithmically (constant perceived zoom speed, like Google Earth), so the destination portrait
 * stays on screen during the whole flight instead of shooting off-frame.
 */
type FlyAnim = {
  startTime: number;
  duration: number;
  startTarget: THREE.Vector3;
  endTarget: THREE.Vector3;
  startDir: THREE.Vector3;
  endDir: THREE.Vector3;
  startDist: number;
  endDist: number;
  ease: 'inOut' | 'out';
};

type CameraView = { cam: THREE.Vector3; target: THREE.Vector3 };

/** Imperative bridge between React callbacks and the Three.js camera rig living inside the scene effect */
type TreeSceneApi = {
  getHomeView: () => CameraView;
  getFruitView: (fruitIndex: number) => CameraView | null;
  zoomBy: (factor: number) => void;
  replayGenesis: () => void;
  triggerFruitBirth: (targets?: GenesisFruitTarget[]) => void;
};

// ---------------------------------------------------------------------------------------------
// Camera rig constants
// ---------------------------------------------------------------------------------------------
const CAMERA_FOV = 40;
const TAN_HALF_FOV = Math.tan(THREE.MathUtils.degToRad(CAMERA_FOV) / 2);
/** World Y where the root flare meets the meadow */
const TREE_BASE_Y = 0;
/** Fraction (from the bottom of the viewport) where the tree base sits in the home view */
const TREE_BASE_SCREEN_FRAC_WIDE = 0.186;
const TREE_BASE_SCREEN_FRAC_PORTRAIT = 0.24;
/** Fraction (from the bottom of /img/tree-park-bg.jpg) of the sunlit central meadow, between the two stone path bends */
const MEADOW_ANCHOR_V = 0.195;
const PARK_IMG_ASPECT = 1920 / 1080;
const BACKDROP_Z = -14;
const BACKDROP_BLEED = 1.09;
/** Portrait card plane size (must match createGenealogicalCardMesh) */
const CARD_W = 5.5;
const CARD_H = 3.45;
/** Orbit pivot bounds: keep the explorer around the oak (never lost in the sky or the park edges) */
const TARGET_Z_MIN = -1.5;
const TARGET_Z_MAX = 2.6;
const TREE_PAN_HALF_X = 30;
const TREE_PAN_MIN_Y = 0.5;
const TREE_PAN_MAX_Y = 46;
/** Camera never passes through the portrait cards (z≈2.3) */
const CAMERA_Z_MIN = 5.4;
const CAMERA_MIN_DISTANCE = 5;
const ZOOM_SMOOTHING = 13;
const AUTO_ROTATE_SPEED = 0.6;
const SPARK_Z_MIN = -3.6;
const SPARK_Z_MAX = 1.7;

function createFlyAnim(
  startCam: THREE.Vector3,
  startTarget: THREE.Vector3,
  endCam: THREE.Vector3,
  endTarget: THREE.Vector3,
  duration?: number,
  ease: FlyAnim['ease'] = 'inOut'
): FlyAnim {
  const startOffset = startCam.clone().sub(startTarget);
  const endOffset = endCam.clone().sub(endTarget);
  const startDist = Math.max(startOffset.length(), 1e-3);
  const endDist = Math.max(endOffset.length(), 1e-3);
  const zoomRatio = Math.abs(Math.log(endDist / startDist));
  const travel = startTarget.distanceTo(endTarget);
  const autoDuration = THREE.MathUtils.clamp(560 + zoomRatio * 170 + travel * 7, 560, 1350);
  return {
    startTime: performance.now(),
    duration: duration ?? autoDuration,
    startTarget: startTarget.clone(),
    endTarget: endTarget.clone(),
    startDir: startOffset.normalize(),
    endDir: endOffset.normalize(),
    startDist,
    endDist,
    ease,
  };
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number
) {
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + width - radius, y);
  ctx.quadraticCurveTo(x + width, y, x + width, y + radius);
  ctx.lineTo(x + width, y + height - radius);
  ctx.quadraticCurveTo(x + width, y + height, x + width - radius, y + height);
  ctx.lineTo(x + radius, y + height);
  ctx.quadraticCurveTo(x, y + height, x, y + height - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function drawCoverImage(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  x: number,
  y: number,
  w: number,
  h: number
) {
  const imgRatio = img.naturalWidth / img.naturalHeight;
  const targetRatio = w / h;
  let sx = 0;
  let sy = 0;
  let sw = img.naturalWidth;
  let sh = img.naturalHeight;
  if (imgRatio > targetRatio) {
    sw = img.naturalHeight * targetRatio;
    sx = (img.naturalWidth - sw) / 2;
  } else {
    sh = img.naturalWidth / targetRatio;
    sy = (img.naturalHeight - sh) / 2;
  }
  ctx.drawImage(img, sx, sy, sw, sh, x, y, w, h);
}

function drawMolduraCornerAccents(
  ctx: CanvasRenderingContext2D,
  ox: number,
  oy: number,
  w: number,
  h: number,
  inset: number,
  armLen: number,
  strokeColor: string
) {
  ctx.save();
  ctx.strokeStyle = strokeColor;
  ctx.lineWidth = 4;
  ctx.lineCap = 'round';
  const corners = [
    [ox + inset, oy + inset, 1, 1],
    [ox + w - inset, oy + inset, -1, 1],
    [ox + inset, oy + h - inset, 1, -1],
    [ox + w - inset, oy + h - inset, -1, -1],
  ];
  for (const [cx, cy, dx, dy] of corners) {
    ctx.beginPath();
    ctx.moveTo(cx + dx * armLen, cy);
    ctx.lineTo(cx, cy);
    ctx.lineTo(cx, cy + dy * armLen);
    ctx.stroke();
  }
  ctx.restore();
}

function buildPBRTextures() {
  const wrapRepeat = (tex: THREE.CanvasTexture, rx: number, ry: number) => {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(rx, ry);
    return tex;
  };

  // 1. Bokeh glow
  const bokehCanvas = document.createElement('canvas');
  bokehCanvas.width = 128;
  bokehCanvas.height = 128;
  const bCtx = bokehCanvas.getContext('2d')!;
  const bGrad = bCtx.createRadialGradient(64, 64, 2, 64, 64, 62);
  bGrad.addColorStop(0, 'rgba(255, 250, 235, 1)');
  bGrad.addColorStop(0.25, 'rgba(245, 209, 148, 0.75)');
  bGrad.addColorStop(0.6, 'rgba(217, 119, 6, 0.22)');
  bGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  bCtx.fillStyle = bGrad;
  bCtx.fillRect(0, 0, 128, 128);
  const bokehTex = new THREE.CanvasTexture(bokehCanvas);
  bokehTex.colorSpace = THREE.SRGBColorSpace;

  // 2. Oak Bark Albedo + Bump
  const barkW = 512;
  const barkH = 512;
  const albedoCanvas = document.createElement('canvas');
  const bumpCanvas = document.createElement('canvas');
  albedoCanvas.width = bumpCanvas.width = barkW;
  albedoCanvas.height = bumpCanvas.height = barkH;
  const aCtx = albedoCanvas.getContext('2d')!;
  const hCtx = bumpCanvas.getContext('2d')!;

  const baseGrad = aCtx.createLinearGradient(0, 0, 0, barkH);
  baseGrad.addColorStop(0, '#7c5233');
  baseGrad.addColorStop(0.5, '#6b4428');
  baseGrad.addColorStop(1, '#7c5233');
  aCtx.fillStyle = baseGrad;
  aCtx.fillRect(0, 0, barkW, barkH);

  hCtx.fillStyle = '#606060';
  hCtx.fillRect(0, 0, barkW, barkH);

  for (let i = 0; i < 450; i++) {
    const x = (i / 450) * barkW + Math.sin(i * 11.7) * 5;
    const width = 1.2 + (i % 5) * 1.1;
    const isCrevice = i % 4 === 0;
    aCtx.strokeStyle = isCrevice
      ? 'rgba(46, 26, 13, 0.72)'
      : i % 2 === 0
        ? 'rgba(182, 130, 86, 0.62)'
        : 'rgba(146, 98, 60, 0.56)';
    aCtx.lineWidth = width;
    aCtx.beginPath();

    hCtx.strokeStyle = isCrevice ? 'rgba(20, 20, 20, 0.85)' : 'rgba(225, 225, 225, 0.6)';
    hCtx.lineWidth = width;
    hCtx.beginPath();

    for (let y = -16; y <= barkH + 16; y += 24) {
      const wave = Math.sin((y / barkH) * Math.PI * 4 + i * 0.5) * 5;
      if (y === -16) {
        aCtx.moveTo(x + wave, y);
        hCtx.moveTo(x + wave, y);
      } else {
        aCtx.lineTo(x + wave, y);
        hCtx.lineTo(x + wave, y);
      }
    }
    aCtx.stroke();
    hCtx.stroke();
  }

  const barkAlbedo = wrapRepeat(new THREE.CanvasTexture(albedoCanvas), 1, 1);
  barkAlbedo.colorSpace = THREE.SRGBColorSpace;
  const barkBump = wrapRepeat(new THREE.CanvasTexture(bumpCanvas), 1, 1);

  // 3. Moss Carpet
  const mossCanvas = document.createElement('canvas');
  mossCanvas.width = 256;
  mossCanvas.height = 256;
  const msCtx = mossCanvas.getContext('2d')!;
  msCtx.fillStyle = '#1d4d35';
  msCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 500; i++) {
    const mx = (i * 97.3) % 256;
    const my = (i * 179.7) % 256;
    const mr = 3 + (i % 6) * 1.8;
    const tone = i % 5;
    msCtx.fillStyle =
      tone === 0
        ? 'rgba(21, 128, 61, 0.68)'
        : tone === 1
          ? 'rgba(34, 197, 94, 0.45)'
          : tone === 2
            ? 'rgba(134, 239, 172, 0.28)'
            : tone === 3
              ? 'rgba(217, 119, 6, 0.30)'
              : 'rgba(22, 101, 52, 0.72)';
    msCtx.beginPath();
    msCtx.arc(mx, my, mr, 0, Math.PI * 2);
    msCtx.fill();
  }
  const mossAlbedo = wrapRepeat(new THREE.CanvasTexture(mossCanvas), 3, 3);
  mossAlbedo.colorSpace = THREE.SRGBColorSpace;

  // 4. Botanical Oak Foliage
  const folCanvas = document.createElement('canvas');
  const folBumpCanvas = document.createElement('canvas');
  folCanvas.width = folBumpCanvas.width = 512;
  folCanvas.height = folBumpCanvas.height = 512;
  const fCtx2 = folCanvas.getContext('2d')!;
  const fbCtx = folBumpCanvas.getContext('2d')!;

  const fBaseGrad = fCtx2.createRadialGradient(256, 256, 60, 256, 256, 340);
  fBaseGrad.addColorStop(0, '#164a32');
  fBaseGrad.addColorStop(0.6, '#103825');
  fBaseGrad.addColorStop(1, '#0b291b');
  fCtx2.fillStyle = fBaseGrad;
  fCtx2.fillRect(0, 0, 512, 512);

  fbCtx.fillStyle = '#3a3a3a';
  fbCtx.fillRect(0, 0, 512, 512);

  const drawOakLeaf = (ctx: CanvasRenderingContext2D, sz: number) => {
    ctx.beginPath();
    ctx.moveTo(0, -sz);
    ctx.bezierCurveTo(sz * 0.42, -sz * 0.75, sz * 0.52, -sz * 0.55, sz * 0.32, -sz * 0.4);
    ctx.bezierCurveTo(sz * 0.62, -sz * 0.25, sz * 0.68, 0.05, sz * 0.38, 0.2);
    ctx.bezierCurveTo(sz * 0.58, 0.42, sz * 0.44, 0.72, 0, sz);
    ctx.bezierCurveTo(-sz * 0.44, 0.72, -sz * 0.58, 0.42, -sz * 0.38, 0.2);
    ctx.bezierCurveTo(-sz * 0.68, 0.05, -sz * 0.62, -sz * 0.25, -sz * 0.32, -sz * 0.4);
    ctx.bezierCurveTo(-sz * 0.52, -sz * 0.55, -sz * 0.42, -sz * 0.75, 0, -sz);
    ctx.closePath();
    ctx.fill();
  };

  const leafColors = [
    '#0d3b25',
    '#14532d',
    '#1b6b3a',
    '#237a45',
    '#2f8f53',
    '#3f9d5a',
    '#52a862',
    '#79ad52',
    '#c68a2b',
  ];

  for (let i = 0; i < 1100; i++) {
    const lx = (i * 277.3) % 512;
    const ly = (i * 449.1) % 512;
    const ang = (i * 0.83) % (Math.PI * 2);
    const sz = 10 + (i % 7) * 2.1;
    const colIdx = (i + Math.floor(i / 11)) % leafColors.length;

    fCtx2.save();
    fCtx2.translate(lx, ly);
    fCtx2.rotate(ang);
    fCtx2.fillStyle = leafColors[colIdx];
    drawOakLeaf(fCtx2, sz);
    fCtx2.restore();

    fbCtx.save();
    fbCtx.translate(lx, ly);
    fbCtx.rotate(ang);
    fbCtx.fillStyle = colIdx >= 6 ? '#d0d0d0' : '#888888';
    drawOakLeaf(fbCtx, sz * 0.95);
    fbCtx.restore();
  }

  const foliageAlbedo = wrapRepeat(new THREE.CanvasTexture(folCanvas), 1.5, 1.5);
  foliageAlbedo.colorSpace = THREE.SRGBColorSpace;
  const foliageBump = wrapRepeat(new THREE.CanvasTexture(folBumpCanvas), 1.5, 1.5);

  // 5. Feathered Botanical Oak Leaf Sprig Cluster (alpha-cutout for painterly outer canopy silhouette)
  const sprigCanvas = document.createElement('canvas');
  sprigCanvas.width = 512;
  sprigCanvas.height = 512;
  const sCtx = sprigCanvas.getContext('2d')!;
  sCtx.clearRect(0, 0, 512, 512);

  const sprigPalette = [
    '#2f5224',
    '#3e6b2c',
    '#4f7d32',
    '#66943c',
    '#7da846',
    '#9bb853',
    '#c7b552',
    '#dfb455',
  ];
  for (let i = 0; i < 28; i++) {
    const ring = i < 10 ? 0.35 : 0.72;
    const angle = (i / (i < 10 ? 10 : 18)) * Math.PI * 2 + (i % 3) * 0.22;
    const dist = ring * (95 + ((i * 37) % 65));
    const lx = 256 + Math.cos(angle) * dist;
    const ly = 256 + Math.sin(angle) * dist;
    const sz = 52 + (i % 5) * 10;
    sCtx.save();
    sCtx.translate(lx, ly);
    sCtx.rotate(angle + Math.PI / 2 + Math.sin(i * 2.1) * 0.35);
    const col = sprigPalette[(i + (lx < 260 && ly < 260 ? 3 : 0)) % sprigPalette.length];
    sCtx.fillStyle = col;
    drawOakLeaf(sCtx, sz);
    // Subtle sunlit midrib vein
    sCtx.strokeStyle = 'rgba(255, 240, 185, 0.24)';
    sCtx.lineWidth = 2;
    sCtx.beginPath();
    sCtx.moveTo(0, sz * 0.75);
    sCtx.lineTo(0, -sz * 0.75);
    sCtx.stroke();
    sCtx.restore();
  }
  const leafSprigTex = new THREE.CanvasTexture(sprigCanvas);
  leafSprigTex.colorSpace = THREE.SRGBColorSpace;
  leafSprigTex.anisotropy = 4;

  // 6. Soft Sunlit Meadow Ground Contact Shadow (replaces artificial floating cylinder mound)
  const shadowCanvas = document.createElement('canvas');
  shadowCanvas.width = 512;
  shadowCanvas.height = 512;
  const shCtx = shadowCanvas.getContext('2d')!;
  shCtx.clearRect(0, 0, 512, 512);
  const shGrad = shCtx.createRadialGradient(256, 256, 24, 256, 256, 248);
  shGrad.addColorStop(0, 'rgba(28, 42, 16, 0.68)');
  shGrad.addColorStop(0.32, 'rgba(34, 52, 20, 0.48)');
  shGrad.addColorStop(0.65, 'rgba(42, 64, 24, 0.18)');
  shGrad.addColorStop(1, 'rgba(42, 64, 24, 0)');
  shCtx.fillStyle = shGrad;
  shCtx.fillRect(0, 0, 512, 512);
  const groundShadowTex = new THREE.CanvasTexture(shadowCanvas);

  return {
    bokehTex,
    barkAlbedo,
    barkBump,
    mossAlbedo,
    foliageAlbedo,
    foliageBump,
    leafSprigTex,
    groundShadowTex,
  };
}

function buildSculptedBranchGeometry(
  curve: THREE.CatmullRomCurve3,
  radiusStart: number,
  radiusEnd: number,
  tubularSegments = 28,
  radialSegments = 14,
  fluteAmp = 0.06
) {
  const frames = curve.computeFrenetFrames(tubularSegments, false);
  const vertices: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const vTemp = new THREE.Vector3();
  const nTemp = new THREE.Vector3();

  for (let i = 0; i <= tubularSegments; i++) {
    const u = i / tubularSegments;
    const point = curve.getPointAt(u);
    const N = frames.normals[i];
    const B = frames.binormals[i];
    const baseRadius = radiusStart * Math.pow(1 - u, 0.82) + radiusEnd * Math.pow(u, 0.82);

    for (let j = 0; j <= radialSegments; j++) {
      const v = (j / radialSegments) * Math.PI * 2;
      const flute = Math.sin(v * 6 + u * 6) * fluteAmp * (1 - u * 0.5);
      const r = Math.max(0.012, baseRadius * (1 + flute));

      const cosV = -Math.cos(v);
      const sinV = Math.sin(v);

      nTemp
        .set(cosV * N.x + sinV * B.x, cosV * N.y + sinV * B.y, cosV * N.z + sinV * B.z)
        .normalize();

      vTemp.copy(point).addScaledVector(nTemp, r);
      vertices.push(vTemp.x, vTemp.y, vTemp.z);
      normals.push(nTemp.x, nTemp.y, nTemp.z);
      uvs.push(j / radialSegments, u * 2.0);
    }
  }

  for (let i = 0; i < tubularSegments; i++) {
    for (let j = 0; j < radialSegments; j++) {
      const a = i * (radialSegments + 1) + (j + 1);
      const b = i * (radialSegments + 1) + j;
      const c = (i + 1) * (radialSegments + 1) + j;
      const d = (i + 1) * (radialSegments + 1) + (j + 1);
      indices.push(a, b, d, b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function createGenealogicalCardMesh(
  member: UnifiedTreeMember,
  idx: number,
  isGuardian: boolean,
  pos: CardPosition3D
) {
  const canvas = document.createElement('canvas');
  canvas.width = 1280;
  canvas.height = 800;
  const ctx = canvas.getContext('2d')!;

  const tierInfo = pos.item?.tierInfo || classifyGenealogicalTier(member, isGuardian, idx);
  const ox = 32;
  const oy = 32;
  const cardW = 1216;
  const cardH = 736;
  const cornerR = 48;

  // Shadow
  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.45)';
  ctx.shadowBlur = 32;
  ctx.shadowOffsetY = 16;
  ctx.fillStyle = '#ffffff';
  drawRoundedRectPath(ctx, ox, oy, cardW, cardH, cornerR);
  ctx.fill();
  ctx.restore();

  // Base ivory/emerald card
  const bgGrad = ctx.createLinearGradient(ox, oy, ox, oy + cardH);
  if (isGuardian) {
    bgGrad.addColorStop(0, '#ffffff');
    bgGrad.addColorStop(0.45, '#f4fbf7');
    bgGrad.addColorStop(1, '#e3f6ec');
  } else {
    bgGrad.addColorStop(0, '#ffffff');
    bgGrad.addColorStop(0.45, '#fdfbf7');
    bgGrad.addColorStop(1, '#f6eee2');
  }
  ctx.fillStyle = bgGrad;
  drawRoundedRectPath(ctx, ox, oy, cardW, cardH, cornerR);
  ctx.fill();

  // Metallic gold / emerald bevel border
  const goldGrad = ctx.createLinearGradient(ox, oy, ox + cardW, oy + cardH);
  if (isGuardian) {
    goldGrad.addColorStop(0, '#065f46');
    goldGrad.addColorStop(0.25, '#059669');
    goldGrad.addColorStop(0.5, '#6ee7b7');
    goldGrad.addColorStop(0.75, '#10b981');
    goldGrad.addColorStop(1, '#064e3b');
  } else {
    goldGrad.addColorStop(0, '#92400e');
    goldGrad.addColorStop(0.25, '#d97706');
    goldGrad.addColorStop(0.5, '#fef08a');
    goldGrad.addColorStop(0.75, '#f59e0b');
    goldGrad.addColorStop(1, '#78350f');
  }

  ctx.lineWidth = 14;
  ctx.strokeStyle = goldGrad;
  drawRoundedRectPath(ctx, ox, oy, cardW, cardH, cornerR);
  ctx.stroke();

  ctx.lineWidth = 3;
  ctx.strokeStyle = isGuardian ? 'rgba(5, 150, 105, 0.55)' : 'rgba(180, 130, 60, 0.55)';
  drawRoundedRectPath(ctx, ox + 16, oy + 16, cardW - 32, cardH - 32, cornerR - 12);
  ctx.stroke();

  drawMolduraCornerAccents(ctx, ox, oy, cardW, cardH, 22, 28, isGuardian ? '#10b981' : '#f59e0b');

  // Square portrait frame
  const photoX = ox + 44;
  const photoY = oy + 44;
  const photoSize = cardH - 88;
  const photoCornerR = 36;

  const renderPhotoContent = (sourceImg: HTMLImageElement | null = null) => {
    ctx.save();
    ctx.shadowColor = 'rgba(0, 0, 0, 0.35)';
    ctx.shadowBlur = 18;
    ctx.shadowOffsetY = 8;
    ctx.fillStyle = '#000000';
    drawRoundedRectPath(ctx, photoX, photoY, photoSize, photoSize, photoCornerR);
    ctx.fill();
    ctx.restore();

    ctx.save();
    drawRoundedRectPath(ctx, photoX, photoY, photoSize, photoSize, photoCornerR);
    ctx.clip();

    if (sourceImg && sourceImg.complete && sourceImg.naturalWidth > 0) {
      drawCoverImage(ctx, sourceImg, photoX, photoY, photoSize, photoSize);
    } else {
      const phGrad = ctx.createLinearGradient(photoX, photoY, photoX + photoSize, photoY + photoSize);
      if (isGuardian) {
        phGrad.addColorStop(0, '#047857');
        phGrad.addColorStop(1, '#064e3b');
      } else {
        phGrad.addColorStop(0, '#d97706');
        phGrad.addColorStop(1, '#92400e');
      }
      ctx.fillStyle = phGrad;
      ctx.fillRect(photoX, photoY, photoSize, photoSize);

      const rawName = (member.name || 'Membro').trim();
      const nameParts = rawName.split(/\s+/);
      const initials =
        nameParts.length >= 2
          ? (nameParts[0][0] + nameParts[1][0]).toUpperCase()
          : rawName.slice(0, 2).toUpperCase();

      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 150px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(initials, photoX + photoSize / 2, photoY + photoSize / 2);
    }
    ctx.restore();

    ctx.save();
    ctx.lineWidth = 10;
    ctx.strokeStyle = goldGrad;
    drawRoundedRectPath(ctx, photoX, photoY, photoSize, photoSize, photoCornerR);
    ctx.stroke();

    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
    drawRoundedRectPath(ctx, photoX + 6, photoY + 6, photoSize - 12, photoSize - 12, photoCornerR - 6);
    ctx.stroke();
    ctx.restore();
  };

  renderPhotoContent(null);

  // Right-side info column
  const infoLeftX = photoX + photoSize + 44;
  const infoWidth = ox + cardW - 36 - infoLeftX;

  const pillY = oy + 56;
  const pillH = 68;
  const badgeText = (
    isGuardian ? 'GUARDIÃO DA CHAVE' : member.relationship || tierInfo.badge || 'FAMÍLIA'
  ).toUpperCase();
  ctx.font = 'bold 32px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
  const pillW = Math.min(infoWidth, ctx.measureText(badgeText).width + 44);

  ctx.fillStyle = isGuardian ? '#059669' : tierInfo.color || '#b45309';
  drawRoundedRectPath(ctx, infoLeftX, pillY, pillW, pillH, 18);
  ctx.fill();

  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(badgeText, infoLeftX + 22, pillY + pillH / 2);

  // Name
  const rawName = (member.name || 'Membro da Família').trim();
  let nameFontSize = 54;
  ctx.font = `bold ${nameFontSize}px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif`;
  while (nameFontSize > 34 && ctx.measureText(rawName).width > infoWidth) {
    nameFontSize -= 2;
    ctx.font = `bold ${nameFontSize}px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif`;
  }
  let displayName = rawName;
  if (ctx.measureText(displayName).width > infoWidth) {
    while (displayName.length > 4 && ctx.measureText(displayName + '...').width > infoWidth) {
      displayName = displayName.slice(0, -1);
    }
    displayName += '...';
  }

  ctx.fillStyle = '#0f172a';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(displayName, infoLeftX, oy + 245);

  // Age & relationship
  ctx.font = 'bold 36px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
  ctx.fillStyle = '#334155';
  const ageDetail = member.age ? `${member.age} anos` : 'Vínculo Familiar';
  const relDetail = member.relationship ? ` • ${member.relationship}` : '';
  let metaLine = ageDetail + relDetail;
  if (ctx.measureText(metaLine).width > infoWidth) metaLine = ageDetail;
  ctx.fillText(metaLine, infoLeftX, oy + 370);

  // Status badge
  const statusY = oy + 460;
  const statusH = 56;
  const statusLabel = member.isDigitalRelative
    ? 'Avatar Digital Ativo'
    : isGuardian
      ? 'Guardião do Legado'
      : member.isRecipient
        ? 'Herdeiro Digital'
        : 'Memória Preservada';
  ctx.font = 'bold 28px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
  const statusW = Math.min(infoWidth, ctx.measureText(statusLabel).width + 36);

  ctx.fillStyle = member.isDigitalRelative ? 'rgba(16, 185, 129, 0.15)' : 'rgba(217, 119, 6, 0.14)';
  ctx.strokeStyle = member.isDigitalRelative ? '#10b981' : '#d97706';
  ctx.lineWidth = 2.5;
  drawRoundedRectPath(ctx, infoLeftX, statusY, statusW, statusH, 16);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = member.isDigitalRelative ? '#065f46' : '#92400e';
  ctx.fillText(statusLabel, infoLeftX + 18, statusY + statusH / 2);

  // Minha Herança Digital seal
  const sealY = oy + 580;
  ctx.strokeStyle = 'rgba(180, 130, 60, 0.35)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(infoLeftX, sealY);
  ctx.lineTo(infoLeftX + infoWidth, sealY);
  ctx.stroke();

  ctx.font = 'italic 24px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
  ctx.fillStyle = '#64748b';
  ctx.fillText('Minha Herança Digital • Árvore', infoLeftX, sealY + 44);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;

  if (member.avatarUrl && typeof Image !== 'undefined') {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      renderPhotoContent(img);
      tex.needsUpdate = true;
    };
    img.src = member.avatarUrl;
  }

  const cardGeo = new THREE.PlaneGeometry(CARD_W, CARD_H);
  const cardMat = new THREE.MeshBasicMaterial({
    map: tex,
    transparent: true,
    alphaTest: 0.15,
    side: THREE.DoubleSide,
    depthTest: true,
    depthWrite: true,
    fog: false,
    toneMapped: false,
  });

  const mesh = new THREE.Mesh(cardGeo, cardMat);
  mesh.renderOrder = 999;
  mesh.position.set(pos.x, pos.y, pos.z);
  mesh.userData = {
    member,
    fruitIndex: idx,
    baseX: pos.x,
    baseY: pos.y,
    baseZ: pos.z,
    isGuardian,
  };

  return { mesh, tex };
}

export function GenealogicalTree3D({
  members,
  guardianKeyId = null,
  initialFocusMemberId = null,
  onAddMember,
  onOpenTimeline,
  onOpenChat,
  showcaseMode = false,
  hideLineagePanel = false,
  canvasHeightClass,
  labels,
  deferGenesisUntilVisible = false,
}: GenealogicalTree3DProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const fallbackBgRef = useRef<HTMLDivElement>(null);
  const fioViewportRef = useRef<HTMLDivElement>(null);
  const fioPanelRef = useRef<HTMLDivElement>(null);

  const [simMode, setSimMode] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [showSearchDropdown, setShowSearchDropdown] = useState(false);
  const [activeFruitIndex, setActiveFruitIndex] = useState<number | null>(null);
  const [showScrollHint, setShowScrollHint] = useState(false);
  const [fioShowAllMode, setFioShowAllMode] = useState(false);
  const [fioSurgeKey, setFioSurgeKey] = useState(0);
  const [autoRotateOn, setAutoRotateOn] = useState(false);
  const [showGestureHint, setShowGestureHint] = useState(true);
  const [webglUnavailable, setWebglUnavailable] = useState(false);

  // Refs for Three.js scene objects
  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const canopyGroupRef = useRef<THREE.Group | null>(null);
  const soulNetworkGroupRef = useRef<THREE.Group | null>(null);
  const soulWebLinesRef = useRef<THREE.LineSegments | null>(null);
  const fruitsRef = useRef<FruitEntry[]>([]);
  const flyAnimRef = useRef<FlyAnim | null>(null);
  const activeFruitIndexRef = useRef<number | null>(null);
  const sceneApiRef = useRef<TreeSceneApi | null>(null);
  const hasPlayedInitialBirthRef = useRef(false);
  const deferGenesisRef = useRef(deferGenesisUntilVisible);
  deferGenesisRef.current = deferGenesisUntilVisible;

  const activeFamily = useMemo(() => {
    if (simMode) return SIMULATION_GENEALOGICAL_FAMILY;
    return members.length > 0 ? members : [];
  }, [simMode, members]);

  const orderedLineage = useMemo<LineageEntry[]>(() => {
    const entries: LineageEntry[] = activeFamily.map((member, index) => ({
      index,
      member,
      isGuardian: guardianKeyId === member.id || Boolean(member.isGuardian),
      genInfo: classifyGenerationTier(member, index),
      eloOrder: index + 1,
    }));

    const real = entries.filter((e) => !e.member.isSimulated);
    real.sort((a, b) => {
      if (a.genInfo.tier !== b.genInfo.tier) return a.genInfo.tier - b.genInfo.tier;
      const ageA = parseInt(String(a.member.age ?? ''), 10) || 0;
      const ageB = parseInt(String(b.member.age ?? ''), 10) || 0;
      return ageB - ageA;
    });
    const sim = entries.filter((e) => e.member.isSimulated);
    const combined = [...real, ...sim];
    combined.forEach((item, idx) => {
      item.eloOrder = idx + 1;
    });
    return combined;
  }, [activeFamily, guardianKeyId]);

  const searchMatches = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    return activeFamily
      .map((member, index) => ({ member, index }))
      .filter(
        ({ member, index }) =>
          member.name.toLowerCase().includes(q) ||
          (member.relationship || '').toLowerCase().includes(q) ||
          String(index + 1) === q
      )
      .slice(0, 10);
  }, [searchQuery, activeFamily]);

  const computeTreeCameraFrame = useCallback((aspectRatio: number) => {
    const aspectSafe = aspectRatio || 1.6;
    // Below ~0.7 (tall phones) we let the outer canopy tips crop slightly rather than shrinking the oak to a twig
    const fitAspect = Math.max(aspectSafe, 0.7);
    const fitHeightZ = 69.5 / (2 * TAN_HALF_FOV);
    const fitWidthZ = 82.0 / (2 * TAN_HALF_FOV * fitAspect);
    const camZ = Math.max(fitHeightZ, fitWidthZ);
    // Tree base sits at a fixed fraction from the bottom of the viewport (slightly higher on portrait screens,
    // where the header pills wrap onto the sky), so the oak is always grounded at the same place on screen.
    const portraitMix = THREE.MathUtils.clamp((1.2 - aspectSafe) / 0.5, 0, 1);
    const baseFrac = THREE.MathUtils.lerp(TREE_BASE_SCREEN_FRAC_WIDE, TREE_BASE_SCREEN_FRAC_PORTRAIT, portraitMix);
    const visibleHeightAtTree = 2 * camZ * TAN_HALF_FOV;
    return {
      targetY: TREE_BASE_Y + visibleHeightAtTree * (0.5 - baseFrac),
      camZ,
    };
  }, []);

  const resetCameraView = useCallback(() => {
    setActiveFruitIndex(null);
    activeFruitIndexRef.current = null;
    setShowScrollHint(false);
    const cam = cameraRef.current;
    const ctrl = controlsRef.current;
    const api = sceneApiRef.current;
    if (!cam || !ctrl || !api) return;
    const home = api.getHomeView();
    flyAnimRef.current = createFlyAnim(cam.position, ctrl.target, home.cam, home.target);
  }, []);

  const flyToFruit = useCallback((fruitIndex: number) => {
    const cam = cameraRef.current;
    const ctrl = controlsRef.current;
    const view = sceneApiRef.current?.getFruitView(fruitIndex);
    if (!cam || !ctrl || !view) return;

    setActiveFruitIndex(fruitIndex);
    activeFruitIndexRef.current = fruitIndex;
    setFioShowAllMode(false);
    setShowScrollHint(true);
    setShowGestureHint(false);
    setFioSurgeKey((k) => k + 1);

    ctrl.autoRotate = false;
    setAutoRotateOn(false);
    flyAnimRef.current = createFlyAnim(cam.position, ctrl.target, view.cam, view.target);
  }, []);

  const navigateAdjacent = useCallback(
    (direction: number) => {
      const total = fruitsRef.current.length;
      if (total === 0) return;
      const cur = activeFruitIndexRef.current ?? 0;
      const nextIdx = (cur + direction + total) % total;
      flyToFruit(nextIdx);
    },
    [flyToFruit]
  );

  const zoomCamera = useCallback((zoomIn: boolean) => {
    // Smooth, accumulative zoom (rapid clicks stack instead of restarting) toward the screen centre
    sceneApiRef.current?.zoomBy(zoomIn ? 0.7 : 1 / 0.7);
  }, []);

  const replayGenesis = useCallback(() => {
    setActiveFruitIndex(null);
    activeFruitIndexRef.current = null;
    setShowScrollHint(false);
    const api = sceneApiRef.current;
    const cam = cameraRef.current;
    const ctrl = controlsRef.current;
    if (!api) return;
    if (cam && ctrl) {
      const home = api.getHomeView();
      flyAnimRef.current = createFlyAnim(cam.position, ctrl.target, home.cam, home.target, 700, 'out');
    }
    api.replayGenesis();
  }, []);

  // Initialize Three.js scene once
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const width = container.clientWidth || 960;
    const height = container.clientHeight || 620;
    const aspect = width / height || 1.55;
    const isCoarsePointer =
      typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
    const reducedMotion =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
    } catch {
      setWebglUnavailable(true);
      return;
    }

    const scene = new THREE.Scene();
    // Subtle warm golden-hour atmospheric distance haze matching the park horizon
    scene.fog = new THREE.Fog(0xf0d2a4, 185, 390);
    sceneRef.current = scene;

    const { targetY: initialCamY, camZ: initialCamZ } = computeTreeCameraFrame(aspect);
    const camera = new THREE.PerspectiveCamera(CAMERA_FOV, aspect, 0.1, 1000);
    camera.position.set(0, initialCamY, initialCamZ);
    cameraRef.current = camera;

    // Phones/tablets: cap at 1.75x (visually identical, ~25% fewer pixels to shade); adaptive downgrade below
    const maxPixelRatio = isCoarsePointer ? 1.75 : 2;
    let currentPixelRatio = Math.min(window.devicePixelRatio || 1, maxPixelRatio);
    renderer.setPixelRatio(currentPixelRatio);
    renderer.setSize(width, height);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.06;
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.outline = 'none';
    container.innerHTML = '';
    container.appendChild(renderer.domElement);
    rendererRef.current = renderer;

    // Subtle soft IBL environment so painted bark, foliage, and golden acorns catch warm daylight
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const envRT = pmremGenerator.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envRT.texture;
    if ('environmentIntensity' in scene) {
      (scene as THREE.Scene & { environmentIntensity: number }).environmentIntensity = 0.28;
    }

    // 3D Park Scenic Backdrop placed inside the WebGL scene behind the oak so zooming, panning,
    // and orbiting move the camera smoothly through the entire park & tree together with real depth parallax.
    const backdropBounds = { bgW: 180, bgH: 101.25, centerY: initialCamY };

    const parkBackdropGeo = new THREE.PlaneGeometry(1, 1);
    const parkBackdropMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0,
      toneMapped: false,
      fog: false,
      depthWrite: true,
    });
    const parkBackdropMesh = new THREE.Mesh(parkBackdropGeo, parkBackdropMat);
    parkBackdropMesh.renderOrder = -10;
    scene.add(parkBackdropMesh);

    /**
     * Sizes & places the painted park so that, seen from the home camera:
     *  1. the oak's root flare (y = TREE_BASE_Y) lands exactly on the sunlit central meadow of the painting
     *     (MEADOW_ANCHOR_V from the bottom) on EVERY aspect ratio — desktop, ultrawide, tablet or phone;
     *  2. the plane still covers the whole frustum with a safety bleed on every side.
     * The CSS fallback (shown while the texture streams in) is cropped identically, so the swap is seamless.
     */
    const updateParkBackdrop = (viewW: number, viewH: number) => {
      const viewAspect = viewW / viewH || 1.6;
      const { targetY, camZ } = computeTreeCameraFrame(viewAspect);
      const distToBg = camZ - BACKDROP_Z;
      const visH = 2 * distToBg * TAN_HALF_FOV;
      const visW = visH * viewAspect;
      const bleedH = visH * (BACKDROP_BLEED - 1) * 0.5;
      const visBottom = targetY - visH / 2 - bleedH;
      const visTop = targetY + visH / 2 + bleedH;
      // Where the root flare projects onto the backdrop plane, along the home camera's line of sight
      const anchorY = targetY + (TREE_BASE_Y - targetY) * (distToBg / camZ);
      const bgH = Math.max(
        (anchorY - visBottom) / MEADOW_ANCHOR_V,
        (visTop - anchorY) / (1 - MEADOW_ANCHOR_V),
        (visW * BACKDROP_BLEED) / PARK_IMG_ASPECT
      );
      const bgW = bgH * PARK_IMG_ASPECT;
      const centerY = anchorY + bgH * (0.5 - MEADOW_ANCHOR_V);
      parkBackdropMesh.scale.set(bgW, bgH, 1);
      parkBackdropMesh.position.set(0, centerY, BACKDROP_Z);
      backdropBounds.bgW = bgW;
      backdropBounds.bgH = bgH;
      backdropBounds.centerY = centerY;

      const fallbackEl = fallbackBgRef.current;
      if (fallbackEl) {
        const sizeW = (bgW / visW) * viewW;
        const sizeH = (bgH / visH) * viewH;
        const offsetX = ((visW - bgW) / 2 / visW) * viewW;
        const offsetY = ((targetY + visH / 2 - (centerY + bgH / 2)) / visH) * viewH;
        fallbackEl.style.backgroundSize = `${sizeW.toFixed(1)}px ${sizeH.toFixed(1)}px`;
        fallbackEl.style.backgroundPosition = `${offsetX.toFixed(1)}px ${offsetY.toFixed(1)}px`;
      }
      return { targetY, camZ };
    };
    updateParkBackdrop(width, height);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.075;
    controls.maxDistance = initialCamZ;
    controls.minDistance = CAMERA_MIN_DISTANCE;
    controls.minAzimuthAngle = -0.14;
    controls.maxAzimuthAngle = 0.14;
    controls.minPolarAngle = Math.PI / 2 - 0.09;
    controls.maxPolarAngle = Math.PI / 2 + 0.09;
    controls.target.set(0, initialCamY, 0);
    controls.autoRotate = false;
    controls.autoRotateSpeed = AUTO_ROTATE_SPEED;
    controls.enablePan = true;
    controls.screenSpacePanning = true;
    controls.enableZoom = true;
    // Pinch zoom (touch) is handled by OrbitControls toward the fingers; mouse wheel / trackpad
    // are intercepted below for a smooth, eased zoom-to-cursor.
    controls.zoomToCursor = true;
    controls.zoomSpeed = 1.0;
    controls.rotateSpeed = 0.55;
    // Map-style exploration: drag = move around the tree (the orbit is only a gentle ±8° parallax,
    // so it lives on right-drag / shift+drag where it doesn't hijack the primary gesture)
    controls.mouseButtons = { LEFT: THREE.MOUSE.PAN, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.ROTATE };
    controls.touches = { ONE: THREE.TOUCH.PAN, TWO: THREE.TOUCH.DOLLY_PAN };
    controlsRef.current = controls;

    // Eased wheel / button zoom state (pivot under the cursor)
    const zoomState = { goalDist: null as number | null, ndc: new THREE.Vector2(), until: 0 };

    const onControlStart = () => {
      flyAnimRef.current = null;
      zoomState.goalDist = null;
      setShowGestureHint(false);
    };
    controls.addEventListener('start', onControlStart);

    // Golden-Hour Park Lighting (matched to the upper-left sunset sun in /img/tree-park-bg.jpg)
    scene.add(new THREE.AmbientLight(0xfff4de, 0.32));
    scene.add(new THREE.HemisphereLight(0xfff1cc, 0x4f6d31, 1.25));

    // Primary sunset sun streaming from upper-left
    const keySun = new THREE.DirectionalLight(0xffe4b0, 2.35);
    keySun.position.set(-34, 36, 26);
    scene.add(keySun);

    // Soft cool sky fill on the opposite (right) shadow side for natural painterly depth
    const fillSun = new THREE.DirectionalLight(0xd6e6ff, 0.72);
    fillSun.position.set(30, 24, 22);
    scene.add(fillSun);

    // Warm golden backlight rim along the sunlit left crown edges
    const foliageBacklight = new THREE.DirectionalLight(0xffcf77, 1.55);
    foliageBacklight.position.set(-26, 30, -28);
    scene.add(foliageBacklight);

    const goldenCanopyLight = new THREE.PointLight(0xfbbf24, 1.7, 58, 0.7);
    goldenCanopyLight.position.set(-4, 20.0, 7.5);
    scene.add(goldenCanopyLight);

    const heartCoreLight = new THREE.PointLight(0xf59e0b, 1.45, 44, 0.7);
    heartCoreLight.position.set(-2, 8.0, 6.0);
    scene.add(heartCoreLight);

    // Build Procedural Oak Tree with instant canvas fallback + crisp 1K painterly PBR textures
    const pbr = buildPBRTextures();
    const treeGroup = new THREE.Group();

    const barkMat = new THREE.MeshStandardMaterial({
      map: pbr.barkAlbedo,
      bumpMap: pbr.barkBump,
      bumpScale: 0.28,
      color: 0xd4a47b,
      roughness: 0.86,
      metalness: 0.02,
      emissive: 0x221206,
      emissiveIntensity: 0.14,
      side: THREE.DoubleSide,
    });
    const sunlitFoliageMat = new THREE.MeshStandardMaterial({
      map: pbr.foliageAlbedo,
      bumpMap: pbr.foliageBump,
      bumpScale: 0.2,
      color: 0xb4ce76,
      roughness: 0.74,
      metalness: 0.02,
      emissive: 0x1a280a,
      emissiveIntensity: 0.08,
    });
    const deepFoliageMat = new THREE.MeshStandardMaterial({
      map: pbr.foliageAlbedo,
      bumpMap: pbr.foliageBump,
      bumpScale: 0.18,
      color: 0x5d8442,
      roughness: 0.86,
      metalness: 0.02,
      emissive: 0x0e1c0a,
      emissiveIntensity: 0.07,
    });
    const oliveFoliageMat = new THREE.MeshStandardMaterial({
      map: pbr.foliageAlbedo,
      bumpMap: pbr.foliageBump,
      bumpScale: 0.18,
      color: 0xd6d27a,
      roughness: 0.7,
      metalness: 0.02,
      emissive: 0x242609,
      emissiveIntensity: 0.09,
    });
    const goldenAcornMat = new THREE.MeshStandardMaterial({
      color: 0xfbbf24,
      roughness: 0.24,
      metalness: 0.78,
      emissive: 0xd97706,
      emissiveIntensity: 0.5,
    });
    const acornCapMat = new THREE.MeshStandardMaterial({ color: 0x6b4226, roughness: 0.84, metalness: 0.04 });

    // Upgrade bark & foliage materials with our custom 1K painterly PBR textures matching the park art style
    const texLoader = new THREE.TextureLoader();
    const loadedExternalTextures: THREE.Texture[] = [];
    let isDisposed = false;

    texLoader.load(
      '/img/tree-park-bg.jpg',
      (t) => {
        if (isDisposed) {
          t.dispose();
          return;
        }
        t.colorSpace = THREE.SRGBColorSpace;
        t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
        t.minFilter = THREE.LinearMipmapLinearFilter;
        t.magFilter = THREE.LinearFilter;
        t.needsUpdate = true;
        loadedExternalTextures.push(t);
        parkBackdropMat.map = t;
        parkBackdropMat.opacity = 1;
        parkBackdropMat.transparent = false;
        parkBackdropMat.needsUpdate = true;
        if (fallbackBgRef.current) {
          fallbackBgRef.current.style.opacity = '0';
        }
      },
      undefined,
      () => {}
    );

    const applyLoadedTex = (
      url: string,
      rx: number,
      ry: number,
      isSRGB: boolean,
      onReady: (t: THREE.Texture) => void
    ) => {
      texLoader.load(
        url,
        (t) => {
          if (isDisposed) {
            t.dispose();
            return;
          }
          t.wrapS = THREE.RepeatWrapping;
          t.wrapT = THREE.RepeatWrapping;
          t.repeat.set(rx, ry);
          t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
          if (isSRGB) t.colorSpace = THREE.SRGBColorSpace;
          t.needsUpdate = true;
          loadedExternalTextures.push(t);
          onReady(t);
        },
        undefined,
        () => {}
      );
    };

    applyLoadedTex('/textures/oak-bark-albedo.jpg', 1.2, 2.8, true, (t) => {
      barkMat.map = t;
      barkMat.color.setHex(0xe8ccb0);
      barkMat.needsUpdate = true;
    });
    applyLoadedTex('/textures/oak-bark-bump.jpg', 1.2, 2.8, false, (t) => {
      barkMat.bumpMap = t;
      barkMat.needsUpdate = true;
    });
    applyLoadedTex('/textures/oak-foliage-albedo.jpg', 1.8, 1.8, true, (t) => {
      sunlitFoliageMat.map = t;
      sunlitFoliageMat.color.setHex(0xcae08f);
      sunlitFoliageMat.needsUpdate = true;
      deepFoliageMat.map = t;
      deepFoliageMat.color.setHex(0x769954);
      deepFoliageMat.needsUpdate = true;
      oliveFoliageMat.map = t;
      oliveFoliageMat.color.setHex(0xebd98d);
      oliveFoliageMat.needsUpdate = true;
    });
    applyLoadedTex('/textures/oak-foliage-bump.jpg', 1.8, 1.8, false, (t) => {
      sunlitFoliageMat.bumpMap = t;
      deepFoliageMat.bumpMap = t;
      oliveFoliageMat.bumpMap = t;
      sunlitFoliageMat.needsUpdate = true;
      deepFoliageMat.needsUpdate = true;
      oliveFoliageMat.needsUpdate = true;
    });

    // Soft Sunlit Meadow Ground Contact Shadow (angled slightly toward the eye-level camera so the oak sits visibly grounded in the grass)
    const groundShadowGeo = new THREE.PlaneGeometry(34, 13);
    const groundShadowMat = new THREE.MeshBasicMaterial({
      map: pbr.groundShadowTex,
      transparent: true,
      opacity: 0.84,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const groundShadowMesh = new THREE.Mesh(groundShadowGeo, groundShadowMat);
    groundShadowMesh.rotation.x = -Math.PI / 2 + 0.22;
    groundShadowMesh.position.set(2.4, -0.55, -0.8);
    treeGroup.add(groundShadowMesh);

    // Secondary tight root-anchor contact shadow directly under trunk flare
    const coreShadowGeo = new THREE.PlaneGeometry(18, 6.8);
    const coreShadowMat = new THREE.MeshBasicMaterial({
      map: pbr.groundShadowTex,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const coreShadowMesh = new THREE.Mesh(coreShadowGeo, coreShadowMat);
    coreShadowMesh.rotation.x = -Math.PI / 2 + 0.22;
    coreShadowMesh.position.set(0.4, -0.42, -0.55);
    treeGroup.add(coreShadowMesh);

    // Roots flaring smoothly into the sunlit meadow grass
    const genesisBranches: Array<{ curve: THREE.CatmullRomCurve3; r0: number; r1: number; isRoot?: boolean }> = [];
    const rootMeshes: THREE.Mesh[] = [];
    const rootPoints: number[][][] = [
      [[-0.4, 2.2, -0.2], [-2.2, 0.9, 0.3], [-5.0, 0.15, 0.7], [-8.0, -0.35, 1.0]],
      [[-0.6, 1.8, 0.3], [-2.0, 0.7, 1.4], [-4.2, 0.08, 2.2], [-6.2, -0.32, 2.6]],
      [[-0.5, 1.9, -0.5], [-2.6, 0.75, -1.2], [-5.4, 0.12, -1.8], [-7.8, -0.32, -2.1]],
      [[-0.3, 1.4, 0.5], [-1.4, 0.45, 1.7], [-3.1, -0.1, 2.4]],
      [[0.4, 2.2, -0.2], [2.2, 0.9, 0.3], [5.0, 0.15, 0.7], [8.0, -0.35, 1.0]],
      [[0.6, 1.8, 0.3], [2.0, 0.7, 1.4], [4.2, 0.08, 2.2], [6.2, -0.32, 2.6]],
      [[0.5, 1.9, -0.5], [2.6, 0.75, -1.2], [5.4, 0.12, -1.8], [7.8, -0.32, -2.1]],
      [[0.3, 1.4, 0.5], [1.4, 0.45, 1.7], [3.1, -0.1, 2.4]],
    ];
    rootPoints.forEach((pts) => {
      const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(p[0], p[1], p[2])));
      genesisBranches.push({ curve, r0: 0.58, r1: 0.07, isRoot: true });
      const rm = new THREE.Mesh(buildSculptedBranchGeometry(curve, 0.58, 0.07, 20, 12, 0.08), barkMat);
      rootMeshes.push(rm);
      treeGroup.add(rm);
    });

    const livingTreeGroup = new THREE.Group();
    treeGroup.add(livingTreeGroup);

    // Master trunk & scaffold pillars
    const trunkCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, -0.35, -0.55),
      new THREE.Vector3(-0.18, 2.8, -0.7),
      new THREE.Vector3(0.22, 6.8, -0.85),
      new THREE.Vector3(-0.12, 11.8, -0.95),
      new THREE.Vector3(0.15, 18.0, -1.0),
      new THREE.Vector3(-0.1, 26.0, -1.02),
      new THREE.Vector3(0.05, 33.5, -1.05),
      new THREE.Vector3(0, 39.5, -1.08),
    ]);
    const trunkMesh = new THREE.Mesh(buildSculptedBranchGeometry(trunkCurve, 1.8, 0.28, 40, 18, 0.08), barkMat);
    livingTreeGroup.add(trunkMesh);

    const boughMeshes: Array<{ mesh: THREE.Mesh; delay: number }> = [];
    const boughSpecs: Array<{ pts: number[][]; r0: number; r1: number }> = [
      { pts: [[-0.1, 2.4, -0.65], [-0.4, 4.4, -0.75], [-1.8, 6.8, -0.85], [-4.8, 9.8, -0.95], [-8.8, 13.2, -1.0], [-13.8, 16.8, -1.05]], r0: 1.08, r1: 0.24 },
      { pts: [[0.1, 2.4, -0.65], [0.4, 4.4, -0.75], [1.8, 6.8, -0.85], [4.8, 9.8, -0.95], [8.8, 13.2, -1.0], [13.8, 16.8, -1.05]], r0: 1.08, r1: 0.24 },
      { pts: [[-0.15, 3.6, -0.35], [-0.8, 5.0, -0.45], [-3.2, 6.4, -0.55], [-8.8, 7.6, -0.68], [-15.8, 8.6, -0.78], [-22.0, 9.6, -0.85]], r0: 0.52, r1: 0.09 },
      { pts: [[0.15, 3.6, -0.35], [0.8, 5.0, -0.45], [3.2, 6.4, -0.55], [8.8, 7.6, -0.68], [15.8, 8.6, -0.78], [22.0, 9.6, -0.85]], r0: 0.52, r1: 0.09 },
      { pts: [[-4.8, 9.8, -0.68], [-7.0, 11.5, -0.75], [-13.2, 13.3, -0.82], [-19.5, 15.0, -0.88], [-25.0, 16.8, -0.94]], r0: 0.44, r1: 0.08 },
      { pts: [[4.8, 9.8, -0.68], [7.0, 11.5, -0.75], [13.2, 13.3, -0.82], [19.5, 15.0, -0.88], [25.0, 16.8, -0.94]], r0: 0.44, r1: 0.08 },
      { pts: [[-8.8, 13.2, -0.8], [-11.5, 15.4, -0.85], [-17.0, 17.6, -0.9], [-23.5, 20.2, -0.96]], r0: 0.36, r1: 0.06 },
      { pts: [[8.8, 13.2, -0.8], [11.5, 15.4, -0.85], [17.0, 17.6, -0.9], [23.5, 20.2, -0.96]], r0: 0.36, r1: 0.06 },
      { pts: [[-0.05, 18.0, -0.82], [-0.8, 20.5, -0.85], [-5.0, 23.2, -0.9], [-12.5, 25.5, -0.94], [-20.5, 27.2, -0.97]], r0: 0.3, r1: 0.05 },
      { pts: [[0.05, 18.0, -0.82], [0.8, 20.5, -0.85], [5.0, 23.2, -0.9], [12.5, 25.5, -0.94], [20.5, 27.2, -0.97]], r0: 0.3, r1: 0.05 },
      { pts: [[-0.1, 23.5, -0.86], [-0.8, 26.0, -0.9], [-4.8, 29.0, -0.93], [-11.0, 32.8, -0.96]], r0: 0.25, r1: 0.04 },
      { pts: [[0.1, 23.5, -0.86], [0.8, 26.0, -0.9], [4.8, 29.0, -0.93], [11.0, 32.8, -0.96]], r0: 0.25, r1: 0.04 },
      { pts: [[0, 29.0, -0.9], [-0.6, 32.5, -0.92], [-3.2, 36.5, -0.95], [-6.8, 41.0, -0.97]], r0: 0.23, r1: 0.04 },
      { pts: [[0, 29.0, -0.9], [0.6, 32.5, -0.92], [3.2, 36.5, -0.95], [6.8, 41.0, -0.97]], r0: 0.23, r1: 0.04 },
    ];
    boughSpecs.forEach((spec, idx) => {
      const curve = new THREE.CatmullRomCurve3(spec.pts.map((p) => new THREE.Vector3(p[0], p[1], p[2])));
      genesisBranches.push({ curve, r0: spec.r0, r1: spec.r1 });
      const bm = new THREE.Mesh(buildSculptedBranchGeometry(curve, spec.r0, spec.r1, 22, 10, 0.05), barkMat);
      boughMeshes.push({ mesh: bm, delay: 0.14 + Math.min(0.18, idx * 0.012) });
      livingTreeGroup.add(bm);
    });

    // Multi-tier foliage canopy (warm sunlit left crown + deeper shaded right canopy matching park sun)
    const canopyGroup = new THREE.Group();
    canopyGroupRef.current = canopyGroup;

    const foliageDomes: Array<{ x: number; y: number; z: number; r: number; mat: THREE.Material }> = [
      { x: -20.5, y: 9.8, z: -1.1, r: 4.5, mat: oliveFoliageMat }, { x: 20.5, y: 9.8, z: -1.1, r: 4.5, mat: deepFoliageMat },
      { x: -13.5, y: 9.4, z: -1.25, r: 5.0, mat: sunlitFoliageMat }, { x: 13.5, y: 9.4, z: -1.25, r: 5.0, mat: deepFoliageMat },
      { x: -7.2, y: 10.2, z: -1.45, r: 4.6, mat: sunlitFoliageMat }, { x: 7.2, y: 10.2, z: -1.45, r: 4.6, mat: deepFoliageMat },

      { x: -23.5, y: 13.2, z: -1.25, r: 4.8, mat: oliveFoliageMat }, { x: 23.5, y: 13.2, z: -1.25, r: 4.8, mat: deepFoliageMat },
      { x: -16, y: 12.6, z: -1.0, r: 5.2, mat: sunlitFoliageMat }, { x: 16, y: 12.6, z: -1.0, r: 5.2, mat: sunlitFoliageMat },
      { x: -8, y: 12.4, z: -1.25, r: 5.4, mat: sunlitFoliageMat }, { x: 8, y: 12.4, z: -1.25, r: 5.4, mat: deepFoliageMat },
      { x: 0, y: 13.0, z: -1.55, r: 5.4, mat: deepFoliageMat },

      { x: -25, y: 16.8, z: -1.3, r: 5.0, mat: oliveFoliageMat }, { x: 25, y: 16.8, z: -1.3, r: 5.0, mat: deepFoliageMat },
      { x: -17, y: 16.2, z: -1.05, r: 5.5, mat: oliveFoliageMat }, { x: 17, y: 16.2, z: -1.05, r: 5.5, mat: sunlitFoliageMat },
      { x: -8.5, y: 16.0, z: -1.2, r: 5.6, mat: sunlitFoliageMat }, { x: 8.5, y: 16.0, z: -1.2, r: 5.6, mat: deepFoliageMat },
      { x: 0, y: 15.8, z: -1.35, r: 5.8, mat: deepFoliageMat },

      { x: -24, y: 21.4, z: -1.2, r: 4.8, mat: oliveFoliageMat }, { x: 24, y: 21.4, z: -1.2, r: 4.8, mat: sunlitFoliageMat },
      { x: -15.5, y: 20.8, z: -0.95, r: 5.4, mat: oliveFoliageMat }, { x: 15.5, y: 20.8, z: -0.95, r: 5.4, mat: sunlitFoliageMat },
      { x: -7, y: 20.2, z: -1.15, r: 5.6, mat: sunlitFoliageMat }, { x: 7, y: 20.2, z: -1.15, r: 5.6, mat: deepFoliageMat },
      { x: 0, y: 20.1, z: -1.0, r: 5.8, mat: sunlitFoliageMat },

      { x: -20, y: 25.8, z: -1.15, r: 4.6, mat: oliveFoliageMat }, { x: 20, y: 25.8, z: -1.15, r: 4.6, mat: sunlitFoliageMat },
      { x: -12, y: 25.2, z: -0.95, r: 5.2, mat: oliveFoliageMat }, { x: 12, y: 25.2, z: -0.95, r: 5.2, mat: sunlitFoliageMat },
      { x: -5, y: 24.8, z: -1.15, r: 5.4, mat: sunlitFoliageMat }, { x: 5, y: 24.8, z: -1.15, r: 5.4, mat: deepFoliageMat },
      { x: 0, y: 24.8, z: -1.1, r: 5.6, mat: deepFoliageMat },

      { x: -16, y: 31.0, z: -1.05, r: 4.8, mat: oliveFoliageMat }, { x: 16, y: 31.0, z: -1.05, r: 4.8, mat: sunlitFoliageMat },
      { x: -8, y: 31.4, z: -0.9, r: 5.2, mat: oliveFoliageMat }, { x: 8, y: 31.4, z: -0.9, r: 5.2, mat: sunlitFoliageMat },
      { x: 0, y: 32.2, z: -0.85, r: 5.4, mat: sunlitFoliageMat },

      { x: -12, y: 36.4, z: -1.0, r: 5.0, mat: oliveFoliageMat }, { x: 12, y: 36.4, z: -1.0, r: 5.0, mat: sunlitFoliageMat },
      { x: -5.5, y: 37.2, z: -0.92, r: 5.4, mat: oliveFoliageMat }, { x: 5.5, y: 37.2, z: -0.92, r: 5.4, mat: sunlitFoliageMat },
      { x: 0, y: 38.0, z: -1.05, r: 5.8, mat: sunlitFoliageMat },

      { x: -8.5, y: 41.5, z: -1.0, r: 4.8, mat: oliveFoliageMat }, { x: 8.5, y: 41.5, z: -1.0, r: 4.8, mat: sunlitFoliageMat },
      { x: -4.0, y: 42.6, z: -0.9, r: 5.2, mat: oliveFoliageMat }, { x: 4.0, y: 42.6, z: -0.9, r: 5.2, mat: sunlitFoliageMat },
      { x: 0, y: 43.6, z: -0.85, r: 5.6, mat: oliveFoliageMat },
    ];

    const domeEntries: Array<{ mesh: THREE.Mesh; baseScale: THREE.Vector3; delay: number }> = [];
    foliageDomes.forEach((d, idx) => {
      const geo = new THREE.SphereGeometry(d.r, 24, 18);
      const p = geo.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const vx = p.getX(i);
        const vy = p.getY(i);
        const vz = p.getZ(i);
        const wave =
          1.0 +
          Math.sin(vx * 0.72 + idx * 1.3) * Math.cos(vy * 0.72 + vz * 0.65) * 0.14 +
          Math.sin(vx * 1.9 + vy * 1.5) * Math.sin(vz * 1.9 + idx) * 0.06;
        p.setXYZ(i, vx * wave, vy * wave * 0.88, vz * wave);
      }
      geo.computeVertexNormals();
      const m = new THREE.Mesh(geo, d.mat);
      const depthJitter = ((idx % 5) - 2) * 0.42;
      const xWobble = Math.sin(idx * 2.13) * 0.45;
      const yWobble = Math.cos(idx * 1.71) * 0.32;
      m.position.set(d.x + xWobble, d.y + yWobble, d.z - 0.95 + depthJitter);
      // Mild tilt + plump rounded Z scale keeps every foliage cluster lush (never edge-on thin)
      m.rotation.set(
        Math.sin(idx * 1.37) * 0.16,
        Math.sin(idx * 2.41) * 0.28,
        Math.cos(idx * 0.93) * 0.22
      );
      const baseScale = new THREE.Vector3(1.12 + (idx % 3) * 0.04, 0.92 + ((idx + 1) % 3) * 0.03, 0.84);
      m.scale.copy(baseScale);
      const hNorm = THREE.MathUtils.clamp((d.y - 8) / 36, 0, 1);
      const rNorm = THREE.MathUtils.clamp(Math.abs(d.x) / 26, 0, 1);
      domeEntries.push({ mesh: m, baseScale, delay: 0.28 + hNorm * 0.2 + rNorm * 0.12 + (idx % 5) * 0.012 });
      canopyGroup.add(m);
    });

    // Feathered Painterly Oak-Leaf Fronds (InstancedMesh) wrapping canopy edges so silhouette looks organic & leafy
    const sprigGeo = new THREE.PlaneGeometry(5.8, 5.8);
    const sprigMat = new THREE.MeshStandardMaterial({
      map: pbr.leafSprigTex,
      alphaTest: 0.34,
      transparent: false,
      roughness: 0.78,
      metalness: 0.02,
      side: THREE.DoubleSide,
    });
    const sprigsPerDome = 7;
    const totalSprigs = foliageDomes.length * sprigsPerDome;
    const sprigMesh = new THREE.InstancedMesh(sprigGeo, sprigMat, totalSprigs);
    const dummy = new THREE.Object3D();
    const instColor = new THREE.Color();
    const sprigEntries: Array<{ pos: THREE.Vector3; rot: THREE.Euler; scale: number; delay: number }> = [];
    let sprigIdx = 0;

    foliageDomes.forEach((d, dIdx) => {
      for (let j = 0; j < sprigsPerDome; j++) {
        const seed = dIdx * 13.7 + j * 4.3;
        const theta = (j / sprigsPerDome) * Math.PI * 2 + (dIdx % 4) * 0.45;
        const radial = d.r * (0.72 + ((dIdx + j) % 3) * 0.16);
        const sx = d.x + Math.cos(theta) * radial * 1.04;
        const sy = d.y + Math.sin(theta) * radial * 0.84;
        const sz = d.z - 0.6 + Math.sin(seed) * 1.35;

        const pos = new THREE.Vector3(sx, sy, sz);
        const rot = new THREE.Euler(
          Math.sin(seed * 0.9) * 0.25,
          Math.cos(seed * 1.1) * 0.32,
          theta + Math.sin(seed) * 0.5
        );
        const scale = 0.72 + ((dIdx * 3 + j) % 5) * 0.12;
        dummy.position.copy(pos);
        dummy.rotation.copy(rot);
        dummy.scale.set(scale, scale, 1);
        dummy.updateMatrix();
        sprigMesh.setMatrixAt(sprigIdx, dummy.matrix);

        const hNorm = THREE.MathUtils.clamp((sy - 8) / 36, 0, 1);
        const rNorm = THREE.MathUtils.clamp(Math.abs(sx) / 26, 0, 1);
        sprigEntries.push({
          pos,
          rot,
          scale,
          delay: 0.34 + hNorm * 0.2 + rNorm * 0.12 + (j % 4) * 0.015,
        });

        // Upper-left sun-facing fronds catch warm golden sunset light; lower-right fronds stay rich shaded forest green
        const sunFactor = Math.max(0, Math.min(1, (-sx / 30 + (sy - 14) / 34) * 0.5 + 0.5));
        instColor.setRGB(
          0.56 + sunFactor * 0.44,
          0.68 + sunFactor * 0.3,
          0.38 + sunFactor * 0.16
        );
        sprigMesh.setColorAt(sprigIdx, instColor);
        sprigIdx++;
      }
    });
    sprigMesh.instanceMatrix.needsUpdate = true;
    if (sprigMesh.instanceColor) sprigMesh.instanceColor.needsUpdate = true;
    canopyGroup.add(sprigMesh);

    // Golden acorns (one shared geometry pair for all of them)
    const acornCoords = [
      [-7.5, 9.8], [7.5, 9.8], [-13.5, 10.2], [13.5, 10.2], [-9.5, 12.2], [9.5, 12.2],
      [-15.5, 13.8], [15.5, 13.8], [-6.5, 15.8], [6.5, 15.8], [-11.5, 18.5], [11.5, 18.5],
      [-8.0, 22.0], [8.0, 22.0], [-7.0, 31.5], [7.0, 31.5], [-3.5, 36.8], [3.5, 36.8], [0, 39.8],
    ];
    const acornBodyGeo = new THREE.SphereGeometry(0.24, 12, 10);
    acornBodyGeo.scale(1.0, 1.4, 1.0);
    const acornCapGeo = new THREE.CylinderGeometry(0.27, 0.16, 0.15, 12);
    const acornEntries: Array<{ group: THREE.Group; delay: number }> = [];
    acornCoords.forEach(([ax, ay], idx) => {
      const g = new THREE.Group();
      g.add(new THREE.Mesh(acornBodyGeo, goldenAcornMat));
      const cap = new THREE.Mesh(acornCapGeo, acornCapMat);
      cap.position.y = 0.22;
      g.add(cap);
      g.position.set(ax, ay, -0.32);
      const hNorm = THREE.MathUtils.clamp((ay - 8) / 34, 0, 1);
      acornEntries.push({ group: g, delay: 0.44 + hNorm * 0.22 + (idx % 4) * 0.02 });
      canopyGroup.add(g);
    });

    livingTreeGroup.add(canopyGroup);
    scene.add(treeGroup);

    // AAA GPU Orchard Genesis FX: partículas espirais formando o carvalho central, 4 árvores do pomar,
    // ondas luminosas no gramado e raios de sol volumétricos (substitui o antigo loop de pólen na CPU).
    const orchardFX: OrchardGenesisFX = buildOrchardGenesisSystem({
      trunkCurve,
      branches: genesisBranches,
      domes: foliageDomes,
      isCompact: showcaseMode || isCoarsePointer,
      pixelRatio: currentPixelRatio,
    });
    scene.add(orchardFX.group);

    // Controlador de Gênese + Nascimento dos Frutos
    const GENESIS_DURATION = 6.2;
    const FRUIT_STANDALONE_DURATION = 3.2;
    const genesisState = {
      started: !deferGenesisRef.current || reducedMotion,
      progress: reducedMotion ? 1 : 0,
      lockedSettled: reducedMotion,
    };
    let activeFruitBirth: { fx: FruitBirthFX; progress: number; duration: number } | null = null;
    const fruitBirthGroup = new THREE.Group();
    canopyGroup.add(fruitBirthGroup);

    const disposeActiveFruitBirth = () => {
      if (!activeFruitBirth) return;
      fruitBirthGroup.remove(activeFruitBirth.fx.group);
      activeFruitBirth.fx.dispose();
      activeFruitBirth = null;
    };

    const startFruitBirthFX = (targets?: GenesisFruitTarget[], duration = FRUIT_STANDALONE_DURATION) => {
      disposeActiveFruitBirth();
      const list =
        targets && targets.length > 0
          ? targets
          : fruitsRef.current.map((f) => ({
              index: f.fruitIndex,
              x: f.baseX,
              y: f.baseY,
              z: f.baseZ,
              originX: f.originX,
              originY: f.originY,
              originZ: f.originZ,
              tier: f.tier,
              isGuardian: f.isGuardian,
            }));
      if (list.length === 0 || reducedMotion) return;
      const fx = buildFruitBirthSystem({
        fruits: list,
        isCompact: showcaseMode || isCoarsePointer,
        pixelRatio: currentPixelRatio,
      });
      fruitBirthGroup.add(fx.group);
      activeFruitBirth = { fx, progress: 0, duration };
      // Esconde cada card até o momento em que suas partículas convergem
      fruitsRef.current.forEach((f) => {
        if (list.some((t) => t.index === f.fruitIndex)) {
          f.mesh.scale.setScalar(0.001);
          const mat = f.mesh.material as THREE.MeshBasicMaterial;
          mat.opacity = 0;
        }
      });
    };

    // Cores naturais para resfriamento do emissivo após o ápice dourado da gênese
    const barkEmissiveBase = new THREE.Color(0x221206);
    const barkEmissiveGold = new THREE.Color(0xb8741e);
    const sunlitEmissiveBase = new THREE.Color(0x1a280a);
    const deepEmissiveBase = new THREE.Color(0x0e1c0a);
    const oliveEmissiveBase = new THREE.Color(0x242609);
    const foliageEmissiveGold = new THREE.Color(0x4d7c1e);

    const applyTreeGenesisPose = (p: number) => {
      const rootGrow = orchardFX.getPartProgress(p, 0.02, 0.24);
      rootMeshes.forEach((rm) => {
        const s = Math.max(0.001, easeOutBack(rootGrow, 1.05));
        rm.scale.set(s, s, s);
      });
      const trunkGrow = orchardFX.getPartProgress(p, 0.04, 0.34);
      const tY = Math.max(0.001, 1 - Math.pow(1 - trunkGrow, 2.4));
      // Tronco já nasce encorpado na base (nunca parece um palito fino)
      const tXZ = Math.max(0.001, 1 - Math.pow(1 - Math.min(1, trunkGrow * 2.1), 3));
      trunkMesh.scale.set(tXZ, tY, tXZ);
      boughMeshes.forEach((bm) => {
        const bg = orchardFX.getPartProgress(p, bm.delay * 0.72, bm.delay * 0.72 + 0.26);
        const bs = Math.max(0.001, easeOutBack(bg, 1.0));
        bm.mesh.scale.set(bs, bs, bs);
      });

      // Sombra no gramado acende suave junto com as raízes
      groundShadowMat.opacity = 0.84 * orchardFX.getPartProgress(p, 0.06, 0.38);
      coreShadowMat.opacity = 0.9 * orchardFX.getPartProgress(p, 0.06, 0.38);

      // Copas florescem cluster por cluster logo atrás das partículas de folha (stagger compacto p/ nunca parecer solto)
      domeEntries.forEach((de) => {
        const compactDelay = 0.2 + (de.delay - 0.28) * 0.65;
        const dg = orchardFX.getPartProgress(p, compactDelay, compactDelay + 0.26);
        const ds = dg <= 0.001 ? 0.001 : easeOutBack(dg, 1.24);
        de.mesh.scale.set(de.baseScale.x * ds, de.baseScale.y * ds, de.baseScale.z * ds);
      });

      // Ramos folhosos recortados acompanham a onda da copa
      for (let i = 0; i < sprigEntries.length; i++) {
        const se = sprigEntries[i];
        const compactDelay = 0.24 + (se.delay - 0.34) * 0.65;
        const sg = orchardFX.getPartProgress(p, compactDelay, compactDelay + 0.22);
        const ss = sg <= 0.001 ? 0.001 : se.scale * easeOutBack(sg, 1.2);
        dummy.position.copy(se.pos);
        dummy.rotation.copy(se.rot);
        dummy.scale.set(ss, ss, 1);
        dummy.updateMatrix();
        sprigMesh.setMatrixAt(i, dummy.matrix);
      }
      sprigMesh.instanceMatrix.needsUpdate = true;

      // Bolotas douradas pipocam no topo da copa recém-florescida
      acornEntries.forEach((ae) => {
        const ag = orchardFX.getPartProgress(p, ae.delay * 0.8, ae.delay * 0.8 + 0.16);
        const as = ag <= 0.001 ? 0.001 : easeOutBack(ag, 1.65);
        ae.group.scale.setScalar(as);
      });

      // Brilho dourado suave esfria rápido até a casca e folhagem verde-esmeralda naturais
      const barkGlow = Math.sin(orchardFX.getPartProgress(p, 0.04, 0.56) * Math.PI);
      barkMat.emissive.copy(barkEmissiveBase).lerp(barkEmissiveGold, barkGlow * 0.72);
      barkMat.emissiveIntensity = 0.14 + barkGlow * 0.58;

      const folGlow = Math.sin(orchardFX.getPartProgress(p, 0.2, 0.78) * Math.PI);
      sunlitFoliageMat.emissive.copy(sunlitEmissiveBase).lerp(foliageEmissiveGold, folGlow * 0.55);
      sunlitFoliageMat.emissiveIntensity = 0.08 + folGlow * 0.22;
      deepFoliageMat.emissive.copy(deepEmissiveBase).lerp(foliageEmissiveGold, folGlow * 0.45);
      deepFoliageMat.emissiveIntensity = 0.07 + folGlow * 0.18;
      oliveFoliageMat.emissive.copy(oliveEmissiveBase).lerp(foliageEmissiveGold, folGlow * 0.6);
      oliveFoliageMat.emissiveIntensity = 0.09 + folGlow * 0.24;
      goldenAcornMat.emissiveIntensity = 0.5 + folGlow * 0.85;
    };

    let fruitBirthTriggeredForGenesis = reducedMotion;

    const resetGenesisAnimation = () => {
      if (reducedMotion) return;
      disposeActiveFruitBirth();
      genesisState.started = true;
      genesisState.progress = 0;
      genesisState.lockedSettled = false;
      fruitBirthTriggeredForGenesis = false;
      applyTreeGenesisPose(0);
      fruitsRef.current.forEach((f) => {
        f.mesh.scale.setScalar(0.001);
        (f.mesh.material as THREE.MeshBasicMaterial).opacity = 0;
      });
      if (soulWebLinesRef.current) {
        (soulWebLinesRef.current.material as THREE.LineBasicMaterial).opacity = 0;
      }
    };

    // Estado inicial da árvore (em gênese começa emergindo das partículas; com reduced-motion inicia completa)
    applyTreeGenesisPose(reducedMotion ? 1 : 0);

    // Soul network group (holds cards + filaments)
    const soulNetworkGroup = new THREE.Group();
    canopyGroup.add(soulNetworkGroup);
    soulNetworkGroupRef.current = soulNetworkGroup;

    // ---------------------------------------------------------------------------------------------
    // Camera rig constraints — single source of truth used by drag/pinch, wheel zoom, fly-to,
    // reset and resize, so every path respects exactly the same limits (no end-of-flight snaps,
    // no jitter fighting between controls and clamps).
    // ---------------------------------------------------------------------------------------------
    let homeTargetY = initialCamY;

    const constrainView = (cam: THREE.Vector3, target: THREE.Vector3): boolean => {
      let changed = false;

      // 1. Orbit pivot depth stays inside the tree volume
      const clampedTargetZ = THREE.MathUtils.clamp(target.z, TARGET_Z_MIN, TARGET_Z_MAX);
      if (clampedTargetZ !== target.z) {
        const dz = clampedTargetZ - target.z;
        target.z += dz;
        cam.z += dz;
        changed = true;
      }

      // 2. Camera never passes through the portrait cards, nor retreats past full backdrop coverage
      const maxCamZ =
        BACKDROP_Z +
        Math.min(
          backdropBounds.bgH / (2 * TAN_HALF_FOV),
          backdropBounds.bgW / (2 * TAN_HALF_FOV * Math.max(camera.aspect, 0.4))
        ) -
        0.25;
      const clampedCamZ = THREE.MathUtils.clamp(cam.z, CAMERA_Z_MIN, Math.max(CAMERA_Z_MIN, maxCamZ));
      if (clampedCamZ !== cam.z) {
        cam.z = clampedCamZ;
        changed = true;
      }

      // 3. "Home magnet": the further you zoom out, the tighter the pivot is held on the tree centre,
      //    so zooming all the way out always lands on the perfectly framed full oak (never off to a side).
      const dist = cam.distanceTo(target);
      const zoomOutFrac = dist / Math.max(controls.maxDistance, 1e-3);
      const magnet = THREE.MathUtils.smoothstep(zoomOutFrac, 0.58, 1.0);
      const xBound = TREE_PAN_HALF_X * (1 - magnet);
      const yLo = THREE.MathUtils.lerp(TREE_PAN_MIN_Y, homeTargetY, magnet);
      const yHi = THREE.MathUtils.lerp(TREE_PAN_MAX_Y, homeTargetY, magnet);
      const corrX = THREE.MathUtils.clamp(target.x, -xBound, xBound) - target.x;
      const corrY = THREE.MathUtils.clamp(target.y, yLo, yHi) - target.y;
      if (corrX !== 0 || corrY !== 0) {
        target.x += corrX;
        cam.x += corrX;
        target.y += corrY;
        cam.y += corrY;
        changed = true;
      }

      // 4. The frustum never reveals the edges of the painted park backdrop
      const viewDz = cam.z - target.z;
      if (viewDz > 0.5) {
        const distBg = Math.max(1, cam.z - BACKDROP_Z);
        const halfVisH = distBg * TAN_HALF_FOV;
        const halfVisW = halfVisH * camera.aspect;
        const tBg = distBg / viewDz;
        const hitX = cam.x + (target.x - cam.x) * tBg;
        const hitY = cam.y + (target.y - cam.y) * tBg;
        const maxHitX = Math.max(0, backdropBounds.bgW * 0.5 - halfVisW);
        const maxHitY = Math.max(0, backdropBounds.bgH * 0.5 - halfVisH);
        const bgCorrX = THREE.MathUtils.clamp(hitX, -maxHitX, maxHitX) - hitX;
        const bgCorrY =
          THREE.MathUtils.clamp(hitY, backdropBounds.centerY - maxHitY, backdropBounds.centerY + maxHitY) - hitY;
        if (Math.abs(bgCorrX) > 1e-5 || Math.abs(bgCorrY) > 1e-5) {
          cam.x += bgCorrX;
          target.x += bgCorrX;
          cam.y += bgCorrY;
          target.y += bgCorrY;
          changed = true;
        }
      }
      return changed;
    };

    const getHomeView = (): CameraView => {
      const target = new THREE.Vector3(0, homeTargetY, 0);
      const cam = new THREE.Vector3(0, homeTargetY, controls.maxDistance);
      constrainView(cam, target);
      return { cam, target };
    };

    /**
     * Frames a portrait so it is fully readable on any screen (fits height AND width), lifted above the
     * bottom inspector panel and — on wide screens — nudged right so the bottom-left inspector never covers it.
     */
    const getFruitView = (fruitIndex: number): CameraView | null => {
      const fruit = fruitsRef.current[fruitIndex];
      if (!fruit || !fruit.mesh.parent) return null;
      fruit.mesh.parent.updateWorldMatrix(true, false);
      const cardWorld = fruit.mesh.parent.localToWorld(new THREE.Vector3(fruit.baseX, fruit.baseY, fruit.baseZ));
      const viewAspect = camera.aspect || 1.6;
      const fitH = (CARD_H * 1.7) / (2 * TAN_HALF_FOV);
      const fitW = (CARD_W * 1.22) / (2 * TAN_HALF_FOV * viewAspect);
      const dist = THREE.MathUtils.clamp(
        Math.max(fitH, fitW),
        controls.minDistance + 0.4,
        Math.max(controls.minDistance + 0.4, controls.maxDistance)
      );
      const visH = 2 * dist * TAN_HALF_FOV;
      const visW = visH * viewAspect;
      const viewW = container.clientWidth || 1000;
      const isNarrow = viewW < 640;
      const liftFrac = isNarrow ? 0.15 : 0.06;
      let shiftX = 0;
      if (!isNarrow) {
        const cardPx = (CARD_W / visW) * viewW;
        const inspectorRight = 24 + Math.min(384, viewW - 48);
        const desiredCenter = Math.max(viewW / 2, inspectorRight + 16 + cardPx / 2);
        const maxCenter = Math.max(viewW / 2, viewW - 72 - cardPx / 2);
        const centerPx = Math.min(desiredCenter, maxCenter);
        shiftX = ((centerPx - viewW / 2) / viewW) * visW;
      }
      const target = new THREE.Vector3(cardWorld.x - shiftX, cardWorld.y - visH * liftFrac, cardWorld.z);
      const cam = new THREE.Vector3(target.x, target.y, target.z + dist);
      constrainView(cam, target);
      return { cam, target };
    };

    const zoomBy = (factor: number) => {
      flyAnimRef.current = null;
      const dist = camera.position.distanceTo(controls.target);
      const base = zoomState.goalDist ?? dist;
      zoomState.goalDist = THREE.MathUtils.clamp(base * factor, controls.minDistance, controls.maxDistance);
      zoomState.ndc.set(0, 0);
      zoomState.until = performance.now() + 1400;
      setShowGestureHint(false);
    };

    sceneApiRef.current = {
      getHomeView,
      getFruitView,
      zoomBy,
      replayGenesis: resetGenesisAnimation,
      triggerFruitBirth: (targets) => startFruitBirthFX(targets, FRUIT_STANDALONE_DURATION),
    };

    // ---------------------------------------------------------------------------------------------
    // Pointer interaction
    // ---------------------------------------------------------------------------------------------
    const raycaster = new THREE.Raycaster();
    const mouse = new THREE.Vector2();
    let hoveredFruit: FruitEntry | null = null;
    const pressInfo = { x: 0, y: 0, time: 0, pointerId: -1, active: false };

    const setNdcFromClient = (target: THREE.Vector2, clientX: number, clientY: number) => {
      const rect = container.getBoundingClientRect();
      target.x = ((clientX - rect.left) / Math.max(rect.width, 1)) * 2 - 1;
      target.y = -((clientY - rect.top) / Math.max(rect.height, 1)) * 2 + 1;
    };

    const getHitFruit = (clientX: number, clientY: number): FruitEntry | null => {
      if (fruitsRef.current.length === 0) return null;
      setNdcFromClient(mouse, clientX, clientY);
      camera.updateMatrixWorld();
      raycaster.setFromCamera(mouse, camera);
      const meshes = fruitsRef.current
        .filter((f) => (f.mesh.material as THREE.MeshBasicMaterial).opacity > 0.45)
        .map((f) => f.mesh);
      if (meshes.length === 0) return null;
      const hits = raycaster.intersectObjects(meshes, false);
      if (hits.length > 0) {
        const idx = hits[0].object.userData?.fruitIndex;
        if (idx !== undefined) return fruitsRef.current[idx] || null;
      }
      return null;
    };

    const setHovered = (next: FruitEntry | null) => {
      if (next === hoveredFruit) return;
      if (hoveredFruit) hoveredFruit.isHovered = false;
      hoveredFruit = next;
      if (hoveredFruit) hoveredFruit.isHovered = true;
    };

    const onPointerMove = (ev: PointerEvent) => {
      if (ev.pointerType === 'touch') return;
      if (ev.buttons !== 0) {
        // Dragging: no raycasts (cheaper) and the proper "grabbing" cursor
        container.style.cursor = 'grabbing';
        return;
      }
      const hit = getHitFruit(ev.clientX, ev.clientY);
      container.style.cursor = hit ? 'pointer' : 'grab';
      setHovered(hit);
    };

    const onPointerDown = (ev: PointerEvent) => {
      pressInfo.x = ev.clientX;
      pressInfo.y = ev.clientY;
      pressInfo.time = performance.now();
      pressInfo.pointerId = ev.pointerId;
      pressInfo.active = ev.isPrimary && (ev.pointerType !== 'mouse' || ev.button === 0);
      setShowGestureHint(false);
    };

    // A portrait opens only on a real tap/click — dragging across a card to explore no longer
    // hijacks the gesture into an unwanted fly-to.
    const onPointerUp = (ev: PointerEvent) => {
      if (ev.pointerType !== 'touch') {
        container.style.cursor = hoveredFruit ? 'pointer' : 'grab';
      }
      if (!pressInfo.active || ev.pointerId !== pressInfo.pointerId) return;
      pressInfo.active = false;
      const moved = Math.hypot(ev.clientX - pressInfo.x, ev.clientY - pressInfo.y);
      const tolerance = ev.pointerType === 'touch' ? 10 : 6;
      if (moved > tolerance || performance.now() - pressInfo.time > 650) return;
      const hit = getHitFruit(ev.clientX, ev.clientY);
      if (hit) flyToFruit(hit.fruitIndex);
    };

    const onPointerCancel = () => {
      pressInfo.active = false;
    };

    const onPointerLeave = () => {
      setHovered(null);
    };

    // Smooth, eased wheel / trackpad zoom toward the cursor (replaces OrbitControls' stepped wheel zoom).
    // Registered in the capture phase on the container so it runs before OrbitControls' own canvas listener.
    const onWheel = (ev: WheelEvent) => {
      ev.preventDefault();
      ev.stopPropagation();
      flyAnimRef.current = null;
      let dy = ev.deltaY;
      if (ev.deltaMode === 1) dy *= 16;
      else if (ev.deltaMode === 2) dy *= container.clientHeight || 600;
      dy = THREE.MathUtils.clamp(dy, -240, 240);
      // Trackpad pinch arrives as ctrl+wheel with small deltas
      const sensitivity = ev.ctrlKey ? 0.01 : 0.0018;
      const dist = camera.position.distanceTo(controls.target);
      const base = zoomState.goalDist ?? dist;
      zoomState.goalDist = THREE.MathUtils.clamp(
        base * Math.exp(dy * sensitivity),
        controls.minDistance,
        controls.maxDistance
      );
      setNdcFromClient(zoomState.ndc, ev.clientX, ev.clientY);
      zoomState.until = performance.now() + 1400;
      setShowGestureHint(false);
    };

    container.addEventListener('pointermove', onPointerMove);
    container.addEventListener('pointerdown', onPointerDown);
    container.addEventListener('pointerup', onPointerUp);
    container.addEventListener('pointercancel', onPointerCancel);
    container.addEventListener('pointerleave', onPointerLeave);
    container.addEventListener('wheel', onWheel, { passive: false, capture: true });

    // ---------------------------------------------------------------------------------------------
    // Resize: keep the user's view (zoomed / focused) instead of snapping back home
    // ---------------------------------------------------------------------------------------------
    let lastW = width;
    let lastH = height;
    const onResize = () => {
      const w = container.clientWidth;
      const h = container.clientHeight;
      if (!w || !h || (w === lastW && h === lastH)) return;
      lastW = w;
      lastH = h;

      const prevMaxDistance = controls.maxDistance;
      const wasAtHome =
        activeFruitIndexRef.current === null &&
        !flyAnimRef.current &&
        zoomState.goalDist === null &&
        camera.position.distanceTo(controls.target) >= prevMaxDistance * 0.97;

      renderer.setSize(w, h);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      const { targetY, camZ } = updateParkBackdrop(w, h);
      homeTargetY = targetY;
      controls.maxDistance = camZ;

      if (wasAtHome) {
        camera.position.set(0, targetY, camZ);
        controls.target.set(0, targetY, 0);
      } else if (activeFruitIndexRef.current !== null) {
        const view = getFruitView(activeFruitIndexRef.current);
        if (view) {
          flyAnimRef.current = createFlyAnim(camera.position, controls.target, view.cam, view.target, 320, 'out');
        }
      }
      constrainView(camera.position, controls.target);
      camera.lookAt(controls.target);
    };
    const resizeObserver =
      typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => onResize()) : null;
    if (resizeObserver) resizeObserver.observe(container);
    else window.addEventListener('resize', onResize);

    // Pause all work while the tree is scrolled out of view (e.g. reading O Fio da Vida) or the tab is hidden
    let isInView = true;
    const intersectionObserver =
      typeof IntersectionObserver !== 'undefined'
        ? new IntersectionObserver(
            (entries) => {
              const entry = entries[entries.length - 1];
              if (entry) {
                isInView = entry.isIntersecting;
                if (entry.isIntersecting && !genesisState.started && !reducedMotion) {
                  genesisState.started = true;
                }
              }
            },
            { threshold: 0.08 }
          )
        : null;
    intersectionObserver?.observe(container);

    // ---------------------------------------------------------------------------------------------
    // Animation loop
    // ---------------------------------------------------------------------------------------------
    const flyDir = new THREE.Vector3();
    const zoomPlane = new THREE.Plane();
    const zoomPivot = new THREE.Vector3();
    const camForward = new THREE.Vector3();
    let animId = 0;
    let lastFrameTime = performance.now();
    let elapsed = 0;
    let perfAccum = 0;
    let perfFrames = 0;

    const animate = () => {
      animId = requestAnimationFrame(animate);
      const now = performance.now();
      const rawDt = (now - lastFrameTime) / 1000;
      lastFrameTime = now;
      if (!isInView || document.hidden) return;
      const dt = Math.min(rawDt, 0.05);
      elapsed += dt;

      if (flyAnimRef.current) {
        const fa = flyAnimRef.current;
        const t = THREE.MathUtils.clamp((now - fa.startTime) / fa.duration, 0, 1);
        const e =
          fa.ease === 'out'
            ? 1 - Math.pow(1 - t, 3)
            : t < 0.5
              ? 4 * t * t * t
              : 1 - Math.pow(-2 * t + 2, 3) / 2;
        controls.target.lerpVectors(fa.startTarget, fa.endTarget, e);
        const d = fa.startDist * Math.pow(fa.endDist / fa.startDist, e);
        flyDir.lerpVectors(fa.startDir, fa.endDir, e).normalize();
        camera.position.copy(controls.target).addScaledVector(flyDir, d);
        if (t >= 1) flyAnimRef.current = null;
      } else if (zoomState.goalDist !== null) {
        // Eased dolly about the point under the cursor (homothety keeps that point fixed on screen)
        const dist = camera.position.distanceTo(controls.target);
        const goal = zoomState.goalDist;
        let nextDist = dist + (goal - dist) * (1 - Math.exp(-dt * ZOOM_SMOOTHING));
        const reached = Math.abs(goal - nextDist) <= goal * 0.0025;
        if (reached) nextDist = goal;
        camera.updateMatrixWorld();
        camera.getWorldDirection(camForward);
        zoomPlane.setFromNormalAndCoplanarPoint(camForward, controls.target);
        raycaster.setFromCamera(zoomState.ndc, camera);
        if (!raycaster.ray.intersectPlane(zoomPlane, zoomPivot)) zoomPivot.copy(controls.target);
        const s = nextDist / Math.max(dist, 1e-4);
        camera.position.sub(zoomPivot).multiplyScalar(s).add(zoomPivot);
        controls.target.sub(zoomPivot).multiplyScalar(s).add(zoomPivot);
        if (reached || now > zoomState.until) zoomState.goalDist = null;
      }

      // Gentle ping-pong parallax sweep (OrbitControls' autoRotate would just stick at the ±8° limit)
      if (controls.autoRotate) {
        const az = controls.getAzimuthalAngle();
        if (az <= controls.minAzimuthAngle + 0.004) controls.autoRotateSpeed = -AUTO_ROTATE_SPEED;
        else if (az >= controls.maxAzimuthAngle - 0.004) controls.autoRotateSpeed = AUTO_ROTATE_SPEED;
      }

      controls.update(dt);
      if (constrainView(camera.position, controls.target)) {
        camera.lookAt(controls.target);
      }

      // Atualiza a Gênese do Pomar & da Árvore da Vida (GPU shaders)
      const timelineDt = Math.min(rawDt, 0.12);
      if (genesisState.started && !genesisState.lockedSettled) {
        genesisState.progress = Math.min(1, genesisState.progress + timelineDt / GENESIS_DURATION);
        applyTreeGenesisPose(genesisState.progress);

        // Ato III: assim que a copa abre, as fitas de partículas convergem formando os frutos/retratos
        if (
          genesisState.progress >= 0.3 &&
          !fruitBirthTriggeredForGenesis &&
          fruitsRef.current.length > 0
        ) {
          fruitBirthTriggeredForGenesis = true;
          hasPlayedInitialBirthRef.current = true;
          startFruitBirthFX(undefined, 3.6);
        }

        if (genesisState.progress >= 1) {
          genesisState.lockedSettled = true;
          applyTreeGenesisPose(1);
        }
      }
      orchardFX.update(elapsed, genesisState.progress, reducedMotion);

      const time = elapsed * 1.4;
      goldenCanopyLight.intensity = 1.85 + Math.sin(time * 1.3) * 0.22;
      heartCoreLight.intensity = 1.65 + Math.sin(time * 1.6) * 0.22;

      livingTreeGroup.rotation.z = Math.sin(time * 0.75) * 0.012;
      livingTreeGroup.rotation.x = Math.cos(time * 0.58) * 0.008;
      livingTreeGroup.rotation.y = Math.sin(time * 0.42) * 0.01;

      canopyGroup.rotation.z = Math.sin(time * 0.95 + 0.4) * 0.006;
      canopyGroup.position.y = Math.sin(time * 1.25) * 0.025;

      // Atualiza nascimento dos frutos (partículas em dupla hélice + clarões estelares + anéis de choque)
      let birthStates: Map<number, { scale: number; opacity: number; glow: number }> | null = null;
      if (activeFruitBirth) {
        activeFruitBirth.progress += timelineDt / activeFruitBirth.duration;
        birthStates = activeFruitBirth.fx.update(elapsed, activeFruitBirth.progress);
        if (activeFruitBirth.fx.isDone(activeFruitBirth.progress)) {
          disposeActiveFruitBirth();
        }
      }

      if (soulWebLinesRef.current) {
        const mat = soulWebLinesRef.current.material as THREE.LineBasicMaterial;
        const baseOpacity = 0.28 + Math.sin(time * 2.2) * 0.09;
        const webFade = reducedMotion ? 1 : orchardFX.getPartProgress(genesisState.progress, 0.5, 0.92);
        mat.opacity = baseOpacity * webFade;
      }

      // Portrait cards: enquanto aguardam o Ato III ficam invisíveis; no nascimento usam escala elástica;
      // depois mantêm flutuação suave + hover elástico.
      const hoverLerp = 1 - Math.exp(-dt * 14);
      const awaitingBirth = !reducedMotion && genesisState.progress < 0.3 && !activeFruitBirth;
      fruitsRef.current.forEach((f) => {
        f.hoverMix += ((f.isHovered ? 1 : 0) - f.hoverMix) * hoverLerp;
        const ph = f.baseX * 0.28 + f.baseY * 0.18;
        const bob = Math.sin(time * 1.35 + ph) * 0.03 * (1 - f.hoverMix);
        const cardMat = f.mesh.material as THREE.MeshBasicMaterial;
        const birth = birthStates?.get(f.fruitIndex);
        if (birth) {
          f.mesh.position.set(f.baseX, f.baseY + bob, f.baseZ + 0.35 * f.hoverMix + birth.glow * 0.28);
          f.mesh.scale.setScalar(Math.max(0.001, birth.scale) * (1 + 0.09 * f.hoverMix));
          cardMat.opacity = birth.opacity;
        } else if (awaitingBirth) {
          f.mesh.scale.setScalar(0.001);
          cardMat.opacity = 0;
        } else {
          f.mesh.position.set(f.baseX, f.baseY + bob, f.baseZ + 0.35 * f.hoverMix);
          f.mesh.scale.setScalar(1 + 0.09 * f.hoverMix);
          cardMat.opacity = 1;
        }
      });

      renderer.render(scene, camera);

      // Adaptive resolution: if the device can't hold ~30 fps, step the pixel ratio down (never below 1)
      if (elapsed > 2.5) {
        perfAccum += Math.min(rawDt, 0.25);
        perfFrames++;
        if (perfFrames >= 90) {
          const avgFrame = perfAccum / perfFrames;
          if (avgFrame > 1 / 32 && currentPixelRatio > 1) {
            currentPixelRatio = Math.max(1, currentPixelRatio - 0.25);
            renderer.setPixelRatio(currentPixelRatio);
          }
          perfAccum = 0;
          perfFrames = 0;
        }
      }
    };
    animate();

    return () => {
      isDisposed = true;
      cancelAnimationFrame(animId);
      container.removeEventListener('pointermove', onPointerMove);
      container.removeEventListener('pointerdown', onPointerDown);
      container.removeEventListener('pointerup', onPointerUp);
      container.removeEventListener('pointercancel', onPointerCancel);
      container.removeEventListener('pointerleave', onPointerLeave);
      container.removeEventListener('wheel', onWheel, { capture: true });
      window.removeEventListener('resize', onResize);
      resizeObserver?.disconnect();
      intersectionObserver?.disconnect();
      controls.removeEventListener('start', onControlStart);
      controls.dispose();
      sceneApiRef.current = null;
      disposeActiveFruitBirth();
      orchardFX.dispose();

      // Free every GPU resource (geometries, materials, textures incl. portrait canvases) — the old
      // cleanup only released the renderer, leaking the whole oak on every visit to the page.
      const disposedMaterials = new Set<THREE.Material>();
      const disposedGeometries = new Set<THREE.BufferGeometry>();
      scene.traverse((obj) => {
        const renderable = obj as THREE.Mesh;
        if (renderable.geometry && !disposedGeometries.has(renderable.geometry)) {
          disposedGeometries.add(renderable.geometry);
          renderable.geometry.dispose();
        }
        const material = renderable.material as THREE.Material | THREE.Material[] | undefined;
        if (!material) return;
        (Array.isArray(material) ? material : [material]).forEach((m) => {
          if (disposedMaterials.has(m)) return;
          disposedMaterials.add(m);
          Object.values(m).forEach((value) => {
            if (value instanceof THREE.Texture) value.dispose();
          });
          m.dispose();
        });
      });
      Object.values(pbr).forEach((t) => t.dispose());
      loadedExternalTextures.forEach((t) => t.dispose());
      envRT.dispose();
      pmremGenerator.dispose();
      scene.clear();

      fruitsRef.current = [];
      soulWebLinesRef.current = null;
      soulNetworkGroupRef.current = null;
      canopyGroupRef.current = null;
      sceneRef.current = null;
      cameraRef.current = null;
      controlsRef.current = null;
      rendererRef.current = null;

      renderer.dispose();
      renderer.forceContextLoss();
      renderer.domElement.remove();
    };
  }, [flyToFruit, computeTreeCameraFrame]);

  // Rebuild fruit cards whenever family members or guardian change
  useEffect(() => {
    const group = soulNetworkGroupRef.current;
    if (!group) return;

    const prevIds = new Set(fruitsRef.current.map((f) => f.member.id));
    // Clean previous
    fruitsRef.current.forEach((f) => {
      group.remove(f.mesh);
      f.mesh.geometry.dispose();
      const mat = f.mesh.material as THREE.MeshBasicMaterial;
      mat.map?.dispose();
      mat.dispose();
    });
    fruitsRef.current = [];

    if (soulWebLinesRef.current) {
      group.remove(soulWebLinesRef.current);
      soulWebLinesRef.current.geometry.dispose();
      (soulWebLinesRef.current.material as THREE.Material).dispose();
      soulWebLinesRef.current = null;
    }

    const positions = computeGenealogicalCardPositions(activeFamily, guardianKeyId, 1.0);
    const twigPoints: number[] = [];
    const twigColors: number[] = [];
    const colWood = new THREE.Color(0xb48148);
    const colGold = new THREE.Color(0xd4af37);

    const addTwig = (v0: THREE.Vector3, v1: THREE.Vector3) => {
      twigPoints.push(v0.x, v0.y, v0.z, v1.x, v1.y, v1.z);
      twigColors.push(colWood.r, colWood.g, colWood.b, colGold.r, colGold.g, colGold.b);
    };

    const newTargets: GenesisFruitTarget[] = [];

    for (let idx = 0; idx < activeFamily.length; idx++) {
      const member = activeFamily[idx];
      const pos = positions[idx];
      if (!pos) continue;

      const isGuardian = guardianKeyId === member.id || Boolean(member.isGuardian);
      const { mesh } = createGenealogicalCardMesh(member, idx, isGuardian, pos);
      const cardMat = mesh.material as THREE.MeshBasicMaterial;
      if (!hasPlayedInitialBirthRef.current) {
        mesh.scale.setScalar(0.001);
        cardMat.opacity = 0;
      }
      group.add(mesh);

      const currentTier = pos.item?.tierInfo?.tier ?? 3;
      const cardHalfH = 1.12;
      let originX = pos.x * 0.4;
      let originY = 3.2;
      let originZ = pos.z - 0.25;

      if (currentTier === 0 || activeFamily.length === 1) {
        addTwig(new THREE.Vector3(originX, originY, originZ), new THREE.Vector3(pos.x, pos.y - cardHalfH, pos.z - 0.15));
      } else {
        const lowerTier = positions.filter((lp) => lp && lp.item?.tierInfo?.tier === currentTier - 1);
        if (lowerTier.length > 0) {
          let nearest = lowerTier[0];
          let minDist = Infinity;
          lowerTier.forEach((lp) => {
            const d = Math.hypot(lp.x - pos.x, lp.y - pos.y);
            if (d < minDist) {
              minDist = d;
              nearest = lp;
            }
          });
          originX = nearest.x;
          originY = nearest.y + cardHalfH;
          originZ = nearest.z - 0.15;
          addTwig(
            new THREE.Vector3(originX, originY, originZ),
            new THREE.Vector3(pos.x, pos.y - cardHalfH, pos.z - 0.15)
          );
        } else {
          addTwig(new THREE.Vector3(originX, originY, originZ), new THREE.Vector3(pos.x, pos.y - cardHalfH, pos.z - 0.15));
        }
      }

      fruitsRef.current.push({
        mesh,
        member,
        fruitIndex: idx,
        baseX: pos.x,
        baseY: pos.y,
        baseZ: pos.z,
        originX,
        originY,
        originZ,
        tier: currentTier,
        isHovered: false,
        hoverMix: 0,
        isGuardian,
      });

      if (!prevIds.has(member.id)) {
        newTargets.push({
          index: idx,
          x: pos.x,
          y: pos.y,
          z: pos.z,
          originX,
          originY,
          originZ,
          tier: currentTier,
          isGuardian,
        });
      }
    }

    if (twigPoints.length > 0) {
      const twigGeo = new THREE.BufferGeometry();
      twigGeo.setAttribute('position', new THREE.Float32BufferAttribute(twigPoints, 3));
      twigGeo.setAttribute('color', new THREE.Float32BufferAttribute(twigColors, 3));
      const twigMat = new THREE.LineBasicMaterial({
        vertexColors: true,
        transparent: true,
        opacity: hasPlayedInitialBirthRef.current ? 0.38 : 0,
        depthWrite: false,
      });
      const lines = new THREE.LineSegments(twigGeo, twigMat);
      group.add(lines);
      soulWebLinesRef.current = lines;
    }

    // Após a gênese inicial, adicionar um familiar ou alternar Simular 50 dispara o efeito de nascimento dos frutos
    if (hasPlayedInitialBirthRef.current && newTargets.length > 0) {
      sceneApiRef.current?.triggerFruitBirth(newTargets);
    }

    if (initialFocusMemberId) {
      const targetIdx = activeFamily.findIndex((m) => m.id === initialFocusMemberId);
      if (targetIdx !== -1) {
        const focusTimer = setTimeout(() => flyToFruit(targetIdx), 250);
        return () => clearTimeout(focusTimer);
      }
    }
    return undefined;
  }, [activeFamily, guardianKeyId, initialFocusMemberId, flyToFruit]);

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      const tag = el?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el?.isContentEditable) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === 'Escape' || e.key === '0' || e.key === 'Home') {
        resetCameraView();
      } else if (e.key === '+' || e.key === '=') {
        zoomCamera(true);
      } else if (e.key === '-' || e.key === '_') {
        zoomCamera(false);
      } else if (e.key === 'ArrowRight' && activeFruitIndexRef.current !== null) {
        e.preventDefault();
        navigateAdjacent(1);
      } else if (e.key === 'ArrowLeft' && activeFruitIndexRef.current !== null) {
        e.preventDefault();
        navigateAdjacent(-1);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [resetCameraView, navigateAdjacent, zoomCamera]);

  // Gesture hint fades out by itself after a few seconds (or on first interaction)
  useEffect(() => {
    if (!showGestureHint) return;
    const t = setTimeout(() => setShowGestureHint(false), 7000);
    return () => clearTimeout(t);
  }, [showGestureHint]);

  // Auto-hide scroll hint after 5.5s
  useEffect(() => {
    if (!showScrollHint) return;
    const t = setTimeout(() => setShowScrollHint(false), 5500);
    return () => clearTimeout(t);
  }, [showScrollHint]);

  const activeMember = activeFruitIndex !== null ? activeFamily[activeFruitIndex] || null : null;

  // Fio da Vida derived state
  const effectiveFocusIdx =
    !fioShowAllMode && orderedLineage.length > 0
      ? activeFruitIndex !== null
        ? activeFruitIndex
        : orderedLineage[0].index
      : null;

  const focusedPos =
    effectiveFocusIdx !== null
      ? orderedLineage.findIndex((item) => item.index === effectiveFocusIdx)
      : -1;

  const selectedLineageItem = focusedPos !== -1 ? orderedLineage[focusedPos] : null;
  const allBefore = focusedPos !== -1 ? orderedLineage.slice(0, focusedPos) : [];
  const allAfter = focusedPos !== -1 ? orderedLineage.slice(focusedPos + 1) : [];

  return (
    <div className="space-y-6 min-w-0">
      {/* 3D CANVAS SHELL */}
      <div
        className={`relative w-full ${
          canvasHeightClass || 'h-[calc(100vh-118px)] min-h-[540px] max-h-[760px]'
        } rounded-3xl overflow-hidden border border-amber-200/20 shadow-2xl bg-[#1a2416]`}
      >
        {/* Instant-load fallback while the 3D WebGL park backdrop texture loads (crop synced in JS with the 3D plane) */}
        <div
          ref={fallbackBgRef}
          className="pointer-events-none absolute inset-0 z-0 bg-cover bg-center bg-no-repeat transition-opacity duration-500"
          style={{ backgroundImage: "url('/img/tree-park-bg.jpg')" }}
        />
        {webglUnavailable && (
          <div className="absolute inset-0 z-30 flex flex-col items-center justify-center bg-slate-950/65 backdrop-blur-sm p-6 text-center text-white">
            <TreePine className="w-10 h-10 text-amber-300 mb-3" />
            <p className="text-base font-bold">Árvore Genealógica 3D</p>
            <p className="text-xs text-slate-200/85 max-w-sm mt-1">
              Seu navegador está com aceleração gráfica 3D (WebGL) desativada. Ative-a para explorar o carvalho interativo completo.
            </p>
          </div>
        )}
        {/* Subtle warm golden-hour sunlight cohesion glaze */}
        <div
          className="pointer-events-none absolute inset-0 z-[11]"
          style={{
            background:
              'radial-gradient(ellipse 70% 60% at 32% 28%, rgba(255, 224, 150, 0.14) 0%, rgba(255, 210, 130, 0.04) 48%, rgba(12, 20, 12, 0.16) 100%)',
          }}
        />

        {/* Clean Single-Row Responsive Header Bar (frosted glass pills over bright sunlit sky) */}
        <div className="pointer-events-none absolute inset-x-0 top-0 z-20 flex flex-wrap items-start justify-between gap-3 px-4 sm:px-6 pt-4">
          {/* Brand & Title Glass Pill */}
          <div className="min-w-0 max-w-md rounded-2xl bg-slate-950/50 border border-white/15 backdrop-blur-md px-3.5 py-2.5 shadow-lg">
            <div className="flex items-center gap-2 mb-0.5">
              <Badge className="bg-primary/25 text-sky-200 border border-sky-400/40 text-[10px] uppercase tracking-wider">
                {labels?.brandBadge || (showcaseMode ? 'Demonstração 3D' : 'Minha Herança Digital')}
              </Badge>
              <span className="text-[11px] text-amber-200 font-semibold">
                {activeFamily.length} membro{activeFamily.length === 1 ? '' : 's'}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <h2 className="text-base sm:text-xl font-black text-white tracking-tight leading-tight">
                {labels?.title || 'Árvore Genealógica 3D'}
              </h2>
              <BetaBadge
                size="xs"
                className="text-amber-200 border-amber-300/50"
              />
            </div>
            <p className="hidden lg:block text-[11px] text-slate-200/85 mt-0.5 leading-snug">
              {labels?.subtitle ||
                'Clique em qualquer retrato para aproximar e explorar quem veio antes e depois.'}
            </p>
          </div>

          {/* Sleek Frosted-Glass Controls */}
          <div className="pointer-events-auto flex flex-wrap items-center justify-end gap-1.5 sm:gap-2">
            {/* Search Input */}
            <div className="relative">
              <div className="flex items-center bg-slate-950/60 border border-white/20 focus-within:border-amber-300/80 rounded-xl px-2.5 py-1.5 backdrop-blur-md shadow-md">
                <Search className="w-3.5 h-3.5 text-amber-400 mr-1.5 shrink-0" />
                <input
                  type="text"
                  value={searchQuery}
                  onFocus={() => setShowSearchDropdown(true)}
                  onBlur={() => setTimeout(() => setShowSearchDropdown(false), 180)}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    setShowSearchDropdown(true);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && searchMatches.length > 0) {
                      flyToFruit(searchMatches[0].index);
                      setShowSearchDropdown(false);
                    }
                  }}
                  placeholder="Buscar familiar..."
                  className="bg-transparent text-xs text-white placeholder-slate-400 focus:outline-none w-24 sm:w-32 lg:w-36"
                />
              </div>
              {showSearchDropdown && searchQuery.trim() && (
                <div className="absolute right-0 left-0 mt-1.5 bg-[#0b1220]/95 border border-amber-400/40 rounded-xl shadow-2xl backdrop-blur-xl max-h-56 overflow-y-auto z-30 divide-y divide-white/5">
                  {searchMatches.length === 0 ? (
                    <div className="px-3 py-2.5 text-xs text-slate-400">Nenhum membro encontrado.</div>
                  ) : (
                    searchMatches.map((m) => (
                      <button
                        key={m.member.id}
                        type="button"
                        onMouseDown={() => {
                          flyToFruit(m.index);
                          setShowSearchDropdown(false);
                        }}
                        className="w-full text-left px-3 py-2 hover:bg-amber-500/15 transition-colors flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-white truncate">{m.member.name}</div>
                          <div className="text-[10px] text-amber-300/80 truncate">{m.member.relationship}</div>
                        </div>
                        <span className="text-[10px] px-2 py-0.5 rounded-full bg-white/10 text-amber-200 shrink-0">
                          Ir
                        </span>
                      </button>
                    ))
                  )}
                </div>
              )}
            </div>

            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => {
                setSimMode((v) => !v);
                setActiveFruitIndex(null);
                activeFruitIndexRef.current = null;
                setTimeout(() => resetCameraView(), 120);
              }}
              className="h-8 px-2.5 sm:px-3 rounded-xl bg-slate-950/65 hover:bg-slate-950/80 border-amber-400/55 text-amber-200 text-xs font-semibold shadow-md backdrop-blur-md"
            >
              <Sparkles className="w-3.5 h-3.5 mr-1.5 shrink-0" />
              <span>
                {simMode
                  ? labels?.myFamilyBtn || (showcaseMode ? 'Ver 16' : 'Minha Família')
                  : labels?.simulateBtn || 'Simular 50'}
              </span>
            </Button>

            <Button
              type="button"
              size="sm"
              onClick={onAddMember}
              className="h-8 px-2.5 sm:px-3 rounded-xl button-glow text-xs font-bold"
            >
              <PlusCircle className="w-3.5 h-3.5 mr-1.5 shrink-0" />
              <span>{labels?.addBtn || (showcaseMode ? 'Criar Minha' : 'Familiar')}</span>
            </Button>

            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={resetCameraView}
              title="Centralizar Árvore"
              className="h-8 px-2.5 rounded-xl bg-[#0d1522]/85 hover:bg-[#172338] border-white/15 text-slate-200 text-xs backdrop-blur-md"
            >
              <Eye className="w-3.5 h-3.5 xl:mr-1.5 shrink-0" />
              <span className="hidden xl:inline">Centralizar</span>
            </Button>
          </div>
        </div>

        {/* Reset View Pill when zoomed in */}
        {activeFruitIndex !== null && (
          <button
            type="button"
            onClick={resetCameraView}
            className="absolute top-4 sm:top-6 left-1/2 -translate-x-1/2 z-30 flex items-center gap-2 px-4 py-2 rounded-2xl bg-[#090e1a]/95 hover:bg-[#152038] border border-amber-400/60 shadow-lg text-amber-200 text-xs font-bold transition-all"
          >
            <Scan className="w-3.5 h-3.5 text-amber-300" />
            <span>Ver Árvore Completa (ESC)</span>
          </button>
        )}

        {/* Navigation Dock */}
        <div className="absolute right-3 bottom-4 sm:bottom-auto sm:top-1/2 sm:-translate-y-1/2 z-20 flex flex-col gap-1.5 bg-[#0d111a]/85 border border-white/15 backdrop-blur-md p-1.5 rounded-2xl shadow-xl">
          <button
            type="button"
            onClick={replayGenesis}
            title={labels?.replayGenesis || 'Rever nascimento do pomar (partículas)'}
            aria-label={labels?.replayGenesis || 'Rever nascimento do pomar'}
            className="w-8 h-8 rounded-xl bg-amber-500/15 hover:bg-amber-500/30 border border-amber-400/35 text-amber-300 hover:text-amber-100 flex items-center justify-center transition-colors"
          >
            <Wand2 className="w-4 h-4" />
          </button>
          <div className="h-px bg-white/10 mx-1" />
          <button
            type="button"
            onClick={() => zoomCamera(true)}
            title="Aproximar (+)"
            aria-label="Aproximar"
            className="w-8 h-8 rounded-xl hover:bg-white/10 text-slate-300 hover:text-white flex items-center justify-center"
          >
            <ZoomIn className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => zoomCamera(false)}
            title="Afastar (−)"
            aria-label="Afastar"
            className="w-8 h-8 rounded-xl hover:bg-white/10 text-slate-300 hover:text-white flex items-center justify-center"
          >
            <ZoomOut className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => {
              if (controlsRef.current) {
                const next = !controlsRef.current.autoRotate;
                controlsRef.current.autoRotate = next;
                setAutoRotateOn(next);
              }
            }}
            title="Giro Suave"
            aria-label="Giro suave"
            aria-pressed={autoRotateOn}
            className={`w-8 h-8 rounded-xl hover:bg-white/10 flex items-center justify-center ${
              autoRotateOn ? 'text-emerald-400 bg-emerald-500/15' : 'text-amber-400'
            }`}
          >
            <Orbit className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={resetCameraView}
            title="Restaurar Visão (0)"
            aria-label="Restaurar visão"
            className="w-8 h-8 rounded-xl hover:bg-white/10 text-amber-300 flex items-center justify-center"
          >
            <RefreshCw className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Floating Inspector Card */}
        {activeMember && activeFruitIndex !== null && (
          <div className="absolute bottom-3 sm:bottom-6 left-3 sm:left-6 right-3 sm:right-auto max-w-sm z-30 p-4 sm:p-5 rounded-2xl bg-[#0e111a]/95 border border-amber-500/40 backdrop-blur-2xl shadow-2xl">
            <div className="flex items-start justify-between gap-3 mb-3">
              <div className="flex items-center gap-3 min-w-0">
                {activeMember.avatarUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={activeMember.avatarUrl}
                    alt={activeMember.name}
                    className="w-12 h-12 rounded-full object-cover border-2 border-amber-400 shrink-0"
                  />
                ) : (
                  <div className="w-12 h-12 rounded-full bg-amber-500/20 border-2 border-amber-400 text-amber-200 font-bold flex items-center justify-center shrink-0">
                    {activeMember.name.slice(0, 2).toUpperCase()}
                  </div>
                )}
                <div className="min-w-0">
                  <span className="text-[10px] font-bold uppercase tracking-widest text-amber-400 block truncate">
                    {activeMember.relationship}
                  </span>
                  <h4 className="text-base sm:text-lg text-white font-bold leading-tight truncate">
                    {activeMember.name}
                  </h4>
                  <span className="text-xs text-slate-400">
                    {activeMember.age ? `${activeMember.age} anos` : activeMember.isDigitalRelative ? 'Avatar Digital' : 'Família'}
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setActiveFruitIndex(null);
                  activeFruitIndexRef.current = null;
                }}
                className="text-slate-400 hover:text-white p-1"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {activeMember.poeticSummary && (
              <p className="text-xs text-slate-300 italic line-clamp-3 mb-3.5 leading-relaxed">
                {activeMember.poeticSummary}
              </p>
            )}

            <div className="flex items-center gap-2">
              {showcaseMode ? (
                <Button
                  type="button"
                  size="sm"
                  onClick={onAddMember}
                  className="flex-1 button-glow text-xs font-bold"
                >
                  <PlusCircle className="w-3.5 h-3.5 mr-1.5" />
                  {labels?.addBtn || 'Criar Minha Árvore 3D'}
                </Button>
              ) : (
                <>
                  {!activeMember.isSimulated && (
                    <Button
                      type="button"
                      size="sm"
                      onClick={() => onOpenTimeline(activeMember)}
                      className="flex-1 button-glow text-xs font-bold"
                    >
                      <BookOpen className="w-3.5 h-3.5 mr-1.5" />
                      {labels?.timelineBtn || 'Linha do Tempo'}
                    </Button>
                  )}
                  {activeMember.isDigitalRelative && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => onOpenChat(activeMember)}
                      className="bg-emerald-500/15 hover:bg-emerald-500/25 border-emerald-500/40 text-emerald-300 text-xs"
                    >
                      <MessageCircle className="w-3.5 h-3.5 mr-1" />
                      {labels?.chatBtn || 'Conversar'}
                    </Button>
                  )}
                </>
              )}
            </div>

            <div className="flex items-center justify-between border-t border-white/10 pt-2.5 mt-3 text-[11px] text-amber-300">
              <button
                type="button"
                onClick={() => navigateAdjacent(-1)}
                className="px-2 py-1 rounded-lg hover:bg-white/10 text-slate-300 hover:text-amber-300"
              >
                ‹ Anterior
              </button>
              <span className="text-slate-400 text-[10px] font-mono">
                {activeFruitIndex + 1} de {activeFamily.length}
              </span>
              <button
                type="button"
                onClick={() => navigateAdjacent(1)}
                className="px-2 py-1 rounded-lg hover:bg-white/10 text-slate-300 hover:text-amber-300"
              >
                Próximo ›
              </button>
            </div>
          </div>
        )}

        {/* Scroll Hint to Fio da Vida */}
        {showScrollHint && !hideLineagePanel && (
          <button
            type="button"
            onClick={() => fioPanelRef.current?.scrollIntoView({ behavior: 'smooth' })}
            className="absolute bottom-5 left-1/2 -translate-x-1/2 z-30 flex items-center gap-3 px-5 py-2.5 rounded-2xl bg-[#090e1a]/92 hover:bg-[#0f172a] backdrop-blur-xl border border-amber-400/50 shadow-xl text-amber-200 max-w-[92vw]"
          >
            <div className="w-7 h-7 rounded-full bg-amber-400/20 border border-amber-300/60 flex items-center justify-center text-amber-300 shrink-0">
              <ArrowDown className="w-4 h-4 animate-bounce" />
            </div>
            <div className="text-left">
              <span className="text-xs font-bold text-white block">Role abaixo para ver O Fio da Vida</span>
              <span className="text-[10px] text-amber-300/80">Quem veio antes • Quem veio depois</span>
            </div>
          </button>
        )}

        {/* First-visit gesture hint */}
        <div
          aria-hidden={!showGestureHint || activeFruitIndex !== null}
          className={`pointer-events-none absolute bottom-4 left-4 sm:bottom-6 sm:left-6 z-20 flex items-center gap-2 rounded-full bg-slate-950/65 border border-white/15 backdrop-blur-md px-3.5 py-1.5 text-[11px] text-slate-100 shadow-lg whitespace-nowrap transition-all duration-700 ${
            showGestureHint && activeFruitIndex === null && (!showScrollHint || hideLineagePanel)
              ? 'opacity-100 translate-y-0'
              : 'opacity-0 translate-y-2'
          }`}
        >
          <Hand className="w-3.5 h-3.5 text-amber-300 shrink-0" />
          <span className="hidden lg:inline">
            {labels?.gestureDesktop || 'Arraste para explorar • Role para aproximar • Clique num retrato'}
          </span>
          <span className="lg:hidden">
            {labels?.gestureMobile || 'Arraste • Pinça/roda para zoom • Toque num retrato'}
          </span>
        </div>

        {/* Legend */}
        <div
          className={`absolute bottom-5 ${
            showcaseMode ? 'right-6 lg:right-24' : 'right-6'
          } z-20 hidden md:flex items-center gap-4 bg-[#090b12]/80 backdrop-blur-md px-4 py-2 rounded-xl border border-white/10 text-[11px] text-slate-300`}
        >
          <div className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-amber-400" />
            <span>Gerações & Membros</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-400" />
            <span>Guardião da Chave</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-sky-400" />
            <span>Ancestrais & Pilares</span>
          </div>
        </div>

        {/* Three.js WebGL Mount */}
        <div ref={containerRef} className="relative z-10 w-full h-full cursor-grab active:cursor-grabbing block" />
      </div>

      {/* =====================================================================
          O FIO DA VIDA — LINHA DE GERAÇÕES (QUEM VEIO ANTES & DEPOIS)
         ===================================================================== */}
      {!hideLineagePanel && (
      <div
        ref={fioPanelRef}
        key={fioSurgeKey}
        className="relative rounded-3xl bg-[#070a12] border border-sky-400/30 shadow-xl p-5 sm:p-7 overflow-hidden text-white"
      >
        <div className="pointer-events-none absolute -top-24 left-1/4 w-96 h-48 bg-sky-500/10 blur-3xl rounded-full" />
        <div className="pointer-events-none absolute -bottom-24 right-1/4 w-96 h-48 bg-amber-500/10 blur-3xl rounded-full" />

        <div className="relative z-10 flex flex-col xl:flex-row xl:items-center justify-between gap-4 mb-5 pb-4 border-b border-white/10">
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="px-3 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-widest bg-gradient-to-r from-sky-500/30 via-white/20 to-amber-500/30 border border-sky-300/50 text-white">
                O Fio da Vida
              </span>
              <span className="text-xs text-sky-300 font-semibold">
                {selectedLineageItem
                  ? `Visualizando quem veio ANTES e DEPOIS de ${selectedLineageItem.member.name}`
                  : 'Visão Completa de Gerações — Clique em qualquer pessoa para focar na Árvore 3D'}
              </span>
            </div>
            <h3 className="text-lg sm:text-2xl font-bold text-white mt-1.5">
              Linha de Gerações — <span className="text-sky-300">Quem Veio Antes</span> •{' '}
              <span className="text-white">Elo Selecionado</span> •{' '}
              <span className="text-amber-300">Quem Veio Depois</span>
            </h3>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => setFioSurgeKey((k) => k + 1)}
              className="rounded-xl bg-sky-500/15 hover:bg-sky-500/30 border-sky-400/40 text-sky-100 text-xs"
            >
              <Zap className="w-3.5 h-3.5 mr-1.5 text-sky-300" />
              Pulsar Energia
            </Button>
            {selectedLineageItem && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => setFioShowAllMode(true)}
                className="rounded-xl bg-white/5 hover:bg-white/10 border-white/15 text-slate-200 text-xs"
              >
                <Layers className="w-3.5 h-3.5 mr-1.5 text-amber-300" />
                Ver Todas as Gerações
              </Button>
            )}
            <Button
              type="button"
              size="sm"
              onClick={onAddMember}
              className="rounded-xl button-glow text-xs font-bold"
            >
              <PlusCircle className="w-3.5 h-3.5 mr-1.5" />
              + Adicionar Elo
            </Button>
          </div>
        </div>

        {/* Focus Banner */}
        {selectedLineageItem && (
          <div className="relative z-10 mb-4 p-3.5 rounded-2xl bg-gradient-to-r from-sky-950/75 via-[#0e1526]/95 to-amber-950/75 border border-sky-400/40 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 text-xs text-slate-200">
              <div className="w-2.5 h-2.5 rounded-full bg-white shadow-[0_0_12px_#38bdf8] animate-pulse" />
              <span>
                Linhagem em foco: <strong className="text-white">{selectedLineageItem.member.name}</strong>{' '}
                <span className="text-sky-300">({selectedLineageItem.genInfo.shortBadge})</span>
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold">
              <span className="px-2.5 py-1 rounded-lg bg-sky-500/20 border border-sky-400/40 text-sky-200">
                ⏪ {allBefore.length} {allBefore.length === 1 ? 'veio antes' : 'vieram antes'}
              </span>
              <span className="text-sky-300">→</span>
              <span className="px-3 py-1 rounded-lg bg-white/15 border border-white/50 text-white font-bold">
                {selectedLineageItem.eloOrder}º Elo: {selectedLineageItem.member.name}
              </span>
              <span className="text-amber-300">→</span>
              <span className="px-2.5 py-1 rounded-lg bg-amber-500/20 border border-amber-400/40 text-amber-200">
                ⏩ {allAfter.length} {allAfter.length === 1 ? 'veio depois' : 'vieram depois'}
              </span>
              <button
                type="button"
                onClick={() => containerRef.current?.scrollIntoView({ behavior: 'smooth' })}
                className="ml-1 px-3 py-1 rounded-xl bg-amber-500/20 hover:bg-amber-500/35 border border-amber-400/50 text-amber-200 text-xs font-bold inline-flex items-center gap-1"
              >
                <TreePine className="w-3.5 h-3.5" />
                Ver na Árvore 3D ↑
              </button>
            </div>
          </div>
        )}

        {/* Horizontal Sequencer Track */}
        <div className="relative z-10">
          <button
            type="button"
            onClick={() => fioViewportRef.current?.scrollBy({ left: -340, behavior: 'smooth' })}
            className="hidden sm:flex absolute left-0 top-1/2 -translate-y-1/2 z-20 w-9 h-9 rounded-full bg-[#0a0f1d]/90 hover:bg-[#152038] border border-sky-400/50 text-sky-200 items-center justify-center"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>

          <div ref={fioViewportRef} className="overflow-x-auto no-scrollbar px-2 sm:px-10 scroll-smooth">
            <div className="inline-flex items-center py-4">
              {/* Origin Node */}
              <button
                type="button"
                onClick={() => {
                  setFioShowAllMode(true);
                  setFioSurgeKey((k) => k + 1);
                }}
                className="fio-da-vida-node-active shrink-0 flex items-center gap-3 px-4 py-3 rounded-2xl bg-[#091022] hover:bg-[#0e1830] border-2 border-sky-300/80 text-left transition-transform hover:scale-[1.03]"
              >
                <div className="w-10 h-10 rounded-full bg-gradient-to-tr from-sky-400 via-white to-amber-400 p-[2px] shrink-0">
                  <div className="w-full h-full rounded-full bg-[#060913] flex items-center justify-center">
                    <TreePine className="w-5 h-5 text-amber-300" />
                  </div>
                </div>
                <div>
                  <span className="px-2 py-0.5 rounded-md text-[9px] font-extrabold uppercase tracking-wider bg-sky-400/20 text-sky-200 border border-sky-300/40">
                    Origem • Árvore da Vida
                  </span>
                  <div className="text-sm font-bold text-white mt-1">Início do Fio da Vida</div>
                  <div className="text-[10px] text-amber-300">Minha Herança Digital</div>
                </div>
              </button>

              {selectedLineageItem ? (
                <>
                  {/* Before */}
                  {allBefore.length === 0 ? (
                    <>
                      <div className="fio-conduit-bridge">
                        <div className="fio-conduit-core">
                          <div className="fio-conduit-spark" />
                        </div>
                      </div>
                      <div className="shrink-0 px-4 py-3 rounded-2xl bg-[#091224] border border-sky-400/45 text-left">
                        <div className="text-[9px] font-extrabold uppercase tracking-wider text-sky-300">
                          ⏪ Quem Veio Antes (0)
                        </div>
                        <div className="text-xs font-bold text-white mt-0.5">Raiz Primordial da Família</div>
                        <div className="text-[10px] text-sky-200/75">1º Elo conectado à Árvore</div>
                      </div>
                    </>
                  ) : (
                    allBefore.slice(-6).map((item, i) => (
                      <div key={item.member.id} className="inline-flex items-center">
                        <div className="fio-conduit-bridge">
                          <div className="fio-conduit-core">
                            <div className="fio-conduit-spark" style={{ animationDelay: `${i * 0.2}s` }} />
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => flyToFruit(item.index)}
                          className="shrink-0 flex items-center gap-3 px-4 py-3 rounded-2xl bg-[#091224] hover:bg-[#101e38] border border-sky-400/75 text-left transition-transform hover:scale-[1.03]"
                        >
                          <div className="w-10 h-10 rounded-full overflow-hidden border-2 border-sky-300/75 bg-sky-500/20 flex items-center justify-center shrink-0 text-xs font-bold">
                            {item.member.avatarUrl ? (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img src={item.member.avatarUrl} alt={item.member.name} className="w-full h-full object-cover" />
                            ) : (
                              item.member.name.slice(0, 2).toUpperCase()
                            )}
                          </div>
                          <div className="max-w-[165px]">
                            <div className="flex items-center gap-1.5">
                              <span className="px-1.5 py-0.5 rounded text-[9px] font-extrabold bg-sky-400 text-slate-950">
                                #{item.eloOrder}
                              </span>
                              <span className="text-[9px] font-extrabold uppercase text-sky-300">⏪ Veio Antes</span>
                            </div>
                            <div className="text-xs font-bold text-white truncate mt-0.5">{item.member.name}</div>
                            <div className="text-[10px] text-slate-300 truncate">{item.member.relationship}</div>
                          </div>
                        </button>
                      </div>
                    ))
                  )}

                  {/* Selected */}
                  <div className="fio-conduit-bridge">
                    <div className="fio-conduit-core">
                      <div className="fio-conduit-spark" />
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => flyToFruit(selectedLineageItem.index)}
                    className="fio-da-vida-node-active shrink-0 flex items-center gap-3.5 px-5 py-3.5 rounded-2xl bg-gradient-to-r from-[#0e1c36] via-[#15223d] to-[#261c0d] border-2 border-white text-left"
                  >
                    <div className="w-11 h-11 rounded-full overflow-hidden border-2 border-amber-300 bg-amber-500/20 flex items-center justify-center shrink-0 text-sm font-bold">
                      {selectedLineageItem.member.avatarUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={selectedLineageItem.member.avatarUrl}
                          alt={selectedLineageItem.member.name}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        selectedLineageItem.member.name.slice(0, 2).toUpperCase()
                      )}
                    </div>
                    <div className="max-w-[195px]">
                      <div className="flex items-center gap-1.5">
                        <span className="px-2 py-0.5 rounded-md text-[9px] font-extrabold bg-gradient-to-r from-sky-300 via-white to-amber-300 text-slate-950">
                          {selectedLineageItem.eloOrder}º Elo
                        </span>
                        <span className="text-[10px] font-extrabold uppercase text-amber-200">Em Destaque</span>
                      </div>
                      <div className="text-sm font-bold text-white truncate mt-0.5">
                        {selectedLineageItem.member.name}
                      </div>
                      <div className="text-[11px] text-sky-200 truncate">
                        {selectedLineageItem.member.relationship}
                      </div>
                    </div>
                  </button>

                  {/* After */}
                  {allAfter.length === 0 ? (
                    <>
                      <div className="fio-conduit-bridge">
                        <div className="fio-conduit-core">
                          <div className="fio-conduit-spark" />
                        </div>
                      </div>
                      <div className="shrink-0 px-4 py-3 rounded-2xl bg-[#16120a] border border-amber-400/45 text-left">
                        <div className="text-[9px] font-extrabold uppercase tracking-wider text-amber-300">
                          ⏩ Quem Veio Depois (0)
                        </div>
                        <div className="text-xs font-bold text-white mt-0.5">Elo Mais Recente da Linha</div>
                        <div className="text-[10px] text-amber-200/75">Adicione o próximo elo ao lado →</div>
                      </div>
                    </>
                  ) : (
                    allAfter.slice(0, 6).map((item, i) => (
                      <div key={item.member.id} className="inline-flex items-center">
                        <div className="fio-conduit-bridge">
                          <div className="fio-conduit-core">
                            <div className="fio-conduit-spark" style={{ animationDelay: `${i * 0.2}s` }} />
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => flyToFruit(item.index)}
                          className="shrink-0 flex items-center gap-3 px-4 py-3 rounded-2xl bg-[#171209] hover:bg-[#241b0d] border border-amber-400/75 text-left transition-transform hover:scale-[1.03]"
                        >
                          <div className="w-10 h-10 rounded-full overflow-hidden border-2 border-amber-300/75 bg-amber-500/20 flex items-center justify-center shrink-0 text-xs font-bold">
                            {item.member.avatarUrl ? (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img src={item.member.avatarUrl} alt={item.member.name} className="w-full h-full object-cover" />
                            ) : (
                              item.member.name.slice(0, 2).toUpperCase()
                            )}
                          </div>
                          <div className="max-w-[165px]">
                            <div className="flex items-center gap-1.5">
                              <span className="px-1.5 py-0.5 rounded text-[9px] font-extrabold bg-amber-400 text-slate-950">
                                #{item.eloOrder}
                              </span>
                              <span className="text-[9px] font-extrabold uppercase text-amber-300">⏩ Veio Depois</span>
                            </div>
                            <div className="text-xs font-bold text-white truncate mt-0.5">{item.member.name}</div>
                            <div className="text-[10px] text-slate-300 truncate">{item.member.relationship}</div>
                          </div>
                        </button>
                      </div>
                    ))
                  )}
                </>
              ) : (
                // Overview mode: show up to 16 generations
                orderedLineage.slice(0, 16).map((item, i) => (
                  <div key={item.member.id} className="inline-flex items-center">
                    <div className="fio-conduit-bridge">
                      <div className="fio-conduit-core">
                        <div className="fio-conduit-spark" style={{ animationDelay: `${i * 0.18}s` }} />
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => flyToFruit(item.index)}
                      className={`shrink-0 flex items-center gap-3 px-4 py-3 rounded-2xl bg-[#0b101d] hover:bg-[#121a2e] border text-left transition-transform hover:scale-[1.03] ${
                        item.isGuardian
                          ? 'border-emerald-400/80'
                          : item.genInfo.tier === 1
                            ? 'border-sky-400/75'
                            : 'border-amber-400/75'
                      }`}
                    >
                      <div className="w-10 h-10 rounded-full overflow-hidden border-2 border-white/40 bg-white/10 flex items-center justify-center shrink-0 text-xs font-bold">
                        {item.member.avatarUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={item.member.avatarUrl} alt={item.member.name} className="w-full h-full object-cover" />
                        ) : (
                          item.member.name.slice(0, 2).toUpperCase()
                        )}
                      </div>
                      <div className="max-w-[165px]">
                        <div className="flex items-center gap-1.5">
                          <span className="px-1.5 py-0.5 rounded text-[9px] font-extrabold bg-gradient-to-r from-sky-400 via-white to-amber-300 text-slate-950">
                            #{item.eloOrder}
                          </span>
                          <span className="text-[9px] font-bold uppercase text-sky-300 truncate">
                            {item.genInfo.shortBadge}
                          </span>
                        </div>
                        <div className="text-xs font-bold text-white truncate mt-0.5">{item.member.name}</div>
                        <div className="text-[10px] text-amber-300/90 truncate">{item.member.relationship}</div>
                      </div>
                    </button>
                  </div>
                ))
              )}

              {/* End Add Node */}
              <div className="fio-conduit-bridge">
                <div className="fio-conduit-core">
                  <div className="fio-conduit-spark" />
                </div>
              </div>
              <button
                type="button"
                onClick={onAddMember}
                className="shrink-0 flex items-center gap-3 px-4 py-3.5 rounded-2xl bg-[#0d1422] hover:bg-[#141f35] border border-dashed border-amber-400/75 text-amber-200 text-xs font-bold transition-transform hover:scale-[1.03]"
              >
                <span className="w-9 h-9 rounded-full bg-amber-400/20 border border-amber-300/60 flex items-center justify-center text-base text-amber-300 shrink-0">
                  +
                </span>
                <div className="text-left">
                  <div className="text-xs font-bold text-white">Adicionar Próximo Elo</div>
                  <div className="text-[10px] text-amber-300/85">Continuar o Fio da Vida</div>
                </div>
              </button>
            </div>
          </div>

          <button
            type="button"
            onClick={() => fioViewportRef.current?.scrollBy({ left: 340, behavior: 'smooth' })}
            className="hidden sm:flex absolute right-0 top-1/2 -translate-y-1/2 z-20 w-9 h-9 rounded-full bg-[#0a0f1d]/90 hover:bg-[#152038] border border-amber-400/50 text-amber-200 items-center justify-center"
          >
            <ChevronRight className="w-5 h-5" />
          </button>
        </div>
      </div>
      )}
    </div>
  );
}
