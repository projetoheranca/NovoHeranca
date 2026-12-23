/**
 * Minha Herança Digital — Engine de Gênese do Pomar & Materialização de Frutos (Nível AAA)
 *
 * Orquestra em GPU (shaders GLSL customizados):
 *  1. Partículas douradas e esmeraldas que convergem em espirais de turbulência formando:
 *     - As raízes, o tronco, os galhos e a copa do Carvalho central (Árvore da Vida)
 *     - 4 Árvores do Pomar companheiras ao redor da clareira (efeito "pomar da árvore da vida")
 *  2. Ondas de luz (shockwave rings) que se expandem pelo gramado ao despertar das raízes
 *  3. Raios crepusculares volumétricos (god-rays) alinhados ao sol poente no canto superior esquerdo
 *  4. Nascimento cinematográfico dos frutos/retratos: fitas em dupla hélice convergem até cada card,
 *     disparam um clarão estelar + anel de energia (esmeralda p/ Guardião, dourado p/ família) e
 *     materializam o retrato com elasticidade suave.
 */

import * as THREE from 'three';

export interface GenesisBranchSpec {
  curve: THREE.CatmullRomCurve3;
  r0: number;
  r1: number;
  isRoot?: boolean;
}

export interface GenesisDomeSpec {
  x: number;
  y: number;
  z: number;
  r: number;
}

export interface GenesisFruitTarget {
  index: number;
  x: number;
  y: number;
  z: number;
  originX: number;
  originY: number;
  originZ: number;
  tier: number;
  isGuardian: boolean;
}

export interface OrchardGenesisFX {
  group: THREE.Group;
  /** Atualiza o estado da gênese. genesisProgress: 0 -> 1 (duração típica ~6.4s). */
  update: (elapsed: number, genesisProgress: number, reducedMotion: boolean) => void;
  /** Retorna o fator 0..1 de crescimento de um elemento estrutural a partir do progresso global. */
  getPartProgress: (genesisProgress: number, start: number, end: number) => number;
  /** Easing elástico suave para brotar folhas, bolotas e retratos. */
  easeOutBack: (t: number, overshoot?: number) => number;
  dispose: () => void;
}

export interface FruitBirthFX {
  group: THREE.Group;
  /** Atualiza as partículas de convergência, clarões e retorna estado visual de cada card. */
  update: (elapsed: number, progress: number) => Map<number, { scale: number; opacity: number; glow: number }>;
  /** Indica se a animação de nascimento de todos os frutos já encerrou. */
  isDone: (progress: number) => boolean;
  dispose: () => void;
}

// Seeded PRNG (mulberry32) para distribuição determinística e orgânica
function createRng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s += 0x6d2b79f5;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function easeOutCubic(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return 1 - Math.pow(1 - c, 3);
}

export function easeOutBack(t: number, overshoot = 1.55): number {
  const c = Math.max(0, Math.min(1, t));
  const c1 = overshoot;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(c - 1, 3) + c1 * Math.pow(c - 1, 2);
}

function smoothRange(x: number, edge0: number, edge1: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / Math.max(edge1 - edge0, 1e-5)));
  return t * t * (3 - 2 * t);
}

// ---------------------------------------------------------------------------------------------
// GLSL SHADERS — Compatíveis com WebGL 1 e WebGL 2 (sem funções dependentes de extensão)
// ---------------------------------------------------------------------------------------------

const ORCHARD_PARTICLE_VERT = /* glsl */ `
  attribute vec3 aStart;
  attribute vec3 aCtrl;
  attribute float aDelay;
  attribute float aDuration;
  attribute float aSize;
  attribute vec3 aColor;
  attribute float aKind;
  attribute float aSeed;

  uniform float uTime;
  uniform float uProgress;
  uniform float uPixelRatio;
  uniform float uSettleFade;

  varying vec3 vColor;
  varying float vAlpha;
  varying float vSpark;
  varying float vKind;

  void main() {
    float localT = clamp((uProgress - aDelay) / max(aDuration, 0.001), 0.0, 1.0);
    // Ease-in-out quintic com leve aceleração de chegada (sensação magnética ao encaixar na árvore)
    float k = -2.0 * localT + 2.0;
    float easeT = localT < 0.5
      ? 4.0 * localT * localT * localT
      : 1.0 - (k * k * k) * 0.5;

    float invT = 1.0 - easeT;
    vec3 pos = invT * invT * aStart + 2.0 * invT * easeT * aCtrl + easeT * easeT * position;

    // Turbulência espiral tipo curl que decai exatamente para zero ao pousar na forma da árvore
    float swirlEnv = sin(localT * 3.14159265);
    float swirlAmp = aKind < 0.5 ? 2.4 : (aKind < 1.5 ? 3.2 : (aKind < 2.5 ? 2.9 : 1.6));
    float ph = aSeed * 6.2831853 + uTime * (1.5 + aSeed * 1.1);
    pos.x += cos(ph) * swirlEnv * swirlAmp;
    pos.y += sin(ph * 0.8 + aSeed * 4.0) * swirlEnv * (swirlAmp * 0.55);
    pos.z += sin(ph * 1.15) * swirlEnv * (swirlAmp * 0.7);

    // Respiração viva depois de pousar (suave como pólen iluminado no vento do parque)
    float settled = smoothstep(0.85, 1.0, localT);
    float sway = aKind > 1.5 && aKind < 2.5 ? 0.22 : 0.14;
    pos.x += sin(uTime * 0.9 + aSeed * 19.0 + pos.y * 0.08) * sway * settled;
    pos.y += cos(uTime * 1.15 + aSeed * 13.0 + pos.x * 0.06) * (sway * 0.8) * settled;

    // Flash luminoso no exato momento do encaixe (0.88..1.0)
    float arrivalBurst = sin(smoothstep(0.72, 1.0, localT) * 3.14159265);

    vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
    float dist = max(-mvPosition.z, 1.0);

    // Fade de entrada enquanto nasce do prado/céu
    float fadeIn = smoothstep(0.0, 0.14, localT);

    // Após a gênese:
    // - Árvore central (kind 0, 1) dissolve suas partículas estruturais para deixar o carvalho PBR brilhar limpo
    // - Árvores do pomar (kind 2) permanecem como silhuetas etéreas de luz no gramado
    // - Pólen mágico ambiente (kind 3) continua flutuando suavemente
    float postAlpha = aKind < 0.5
      ? mix(1.0, 0.05, uSettleFade)
      : (aKind < 1.5
          ? mix(1.0, 0.16, uSettleFade)
          : (aKind < 2.5
              ? mix(0.95, 0.52, uSettleFade)
              : 0.72));

    float twinkle = 0.78 + 0.22 * sin(uTime * (2.6 + aSeed * 3.4) + aSeed * 31.4);
    float sparkFlash = 1.0 + arrivalBurst * 0.9;

    // Luz dourada pura e esmeralda luminosa (sem anéis escuros contra o céu)
    vec3 warmCore = vec3(1.0, 0.97, 0.82);
    vColor = mix(aColor, warmCore, arrivalBurst * 0.52);
    vAlpha = fadeIn * postAlpha * twinkle;
    vSpark = arrivalBurst;
    vKind = aKind;

    float basePx = aSize * uPixelRatio * (165.0 / dist) * sparkFlash;
    gl_PointSize = clamp(basePx * (mix(0.8, 1.0, localT) + (1.0 - settled) * 0.2), 2.2, 26.0);
    gl_Position = projectionMatrix * mvPosition;
  }
`;

const ORCHARD_PARTICLE_FRAG = /* glsl */ `
  varying vec3 vColor;
  varying float vAlpha;
  varying float vSpark;
  varying float vKind;

  void main() {
    vec2 uv = gl_PointCoord - vec2(0.5);
    float d = length(uv) * 2.0;
    if (d > 1.0) discard;

    // Queda gaussiana sedosa (zero borda dura ou "bolha"): parece pó de ouro real sob o sol poente
    float softGlow = exp(-d * d * 4.2);
    float brightCore = exp(-d * d * 12.0);
    float starX = exp(-abs(uv.y) * 26.0) * exp(-abs(uv.x) * 6.0);
    float starY = exp(-abs(uv.x) * 26.0) * exp(-abs(uv.y) * 6.0);
    float star = (starX + starY) * (0.22 + vSpark * 0.78);

    vec3 finalCol = mix(vColor, vec3(1.0, 0.98, 0.88), clamp(brightCore * 0.5 + star * 0.45, 0.0, 1.0));
    float alpha = clamp(softGlow * 0.82 + brightCore * 0.55 + star * 0.42, 0.0, 1.0) * vAlpha;
    if (alpha < 0.015) discard;

    gl_FragColor = vec4(finalCol, alpha);
  }
`;

const GROUND_RING_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const GROUND_RING_FRAG = /* glsl */ `
  uniform float uRingRadius;
  uniform float uRingWidth;
  uniform float uAlpha;
  uniform vec3 uColorInner;
  uniform vec3 uColorOuter;
  varying vec2 vUv;

  void main() {
    vec2 p = (vUv - vec2(0.5)) * 2.0;
    float d = length(p);
    float rd = (d - uRingRadius) / max(uRingWidth, 0.005);
    float ring = exp(-(rd * rd));
    float innerGlow = exp(-d * d * 5.0) * 0.35;
    float fadeEdge = 1.0 - smoothstep(0.86, 1.0, d);
    float a = (ring + innerGlow) * uAlpha * fadeEdge;
    if (a < 0.008) discard;
    vec3 col = mix(uColorInner, uColorOuter, smoothstep(0.0, 0.9, d));
    gl_FragColor = vec4(col, a);
  }
`;

const GOD_RAY_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const GOD_RAY_FRAG = /* glsl */ `
  uniform float uTime;
  uniform float uAlpha;
  uniform float uSeed;
  varying vec2 vUv;

  void main() {
    // Suave transversalmente (gaussiana) e longitudinalmente (mais forte vindo do sol no topo)
    float side = sin(vUv.x * 3.14159265);
    side = pow(max(1e-5, side), 2.6);
    float vertical = smoothstep(0.0, 0.38, vUv.y) * smoothstep(1.0, 0.55, vUv.y);
    float shimmer = 0.82 + 0.18 * sin(uTime * 0.45 + uSeed * 6.28 + vUv.y * 2.5);
    float a = side * vertical * uAlpha * shimmer;
    if (a < 0.004) discard;
    vec3 col = mix(vec3(1.0, 0.82, 0.42), vec3(1.0, 0.96, 0.80), vUv.y);
    gl_FragColor = vec4(col, a);
  }
`;

const FRUIT_PARTICLE_VERT = /* glsl */ `
  attribute vec3 aStart;
  attribute float aOrbitAngle;
  attribute float aOrbitRadius;
  attribute float aDelay;
  attribute float aDuration;
  attribute float aSize;
  attribute vec3 aColor;
  attribute float aSeed;

  uniform float uProgress;
  uniform float uTime;
  uniform float uPixelRatio;

  varying vec3 vColor;
  varying float vAlpha;
  varying float vFlare;

  void main() {
    float t = clamp((uProgress - aDelay) / max(aDuration, 0.001), 0.0, 1.0);
    // Ease-in-out suave com sucção acelerada no final
    float e = t < 0.5 ? 2.0 * t * t : 1.0 - pow(max(1e-5, -2.0 * t + 2.0), 2.4) * 0.5;

    // Trajetória em dupla hélice que afunila para o ponto exato do retrato
    vec3 pos = mix(aStart, position, e);
    float radius = aOrbitRadius * pow(max(1e-5, 1.0 - e), 1.35);
    float spin = aOrbitAngle + t * 5.8 + aSeed * 6.28318;
    pos.x += cos(spin) * radius;
    pos.y += sin(spin) * radius * 0.72;
    pos.z += sin(spin * 0.7 + aSeed * 3.14) * (radius * 0.55);

    // Após a explosão no nascimento do fruto, partícula abre levemente em centelha e dissolve
    float postBurst = smoothstep(0.76, 1.0, t);
    float outR = postBurst * (1.2 + aSeed * 2.4);
    pos.x += cos(aOrbitAngle) * outR;
    pos.y += sin(aOrbitAngle) * outR * 0.78;
    pos.z += (aSeed - 0.5) * outR * 0.6;

    float fadeIn = smoothstep(0.0, 0.16, t);
    float fadeOut = 1.0 - smoothstep(0.78, 1.0, t);
    float impact = sin(smoothstep(0.62, 0.92, t) * 3.14159265);

    vec4 mvPos = modelViewMatrix * vec4(pos, 1.0);
    float dist = max(-mvPos.z, 1.0);

    vec3 flashCol = vec3(1.0, 0.97, 0.84);
    vColor = mix(aColor, flashCol, impact * 0.55);
    vAlpha = fadeIn * fadeOut;
    vFlare = impact;
    gl_PointSize = clamp(aSize * uPixelRatio * (175.0 / dist) * (0.85 + impact * 0.8), 2.5, 28.0);
    gl_Position = projectionMatrix * mvPos;
  }
`;

const FRUIT_PARTICLE_FRAG = /* glsl */ `
  varying vec3 vColor;
  varying float vAlpha;
  varying float vFlare;

  void main() {
    vec2 uv = gl_PointCoord - vec2(0.5);
    float d = length(uv) * 2.0;
    if (d > 1.0) discard;

    float softGlow = exp(-d * d * 4.0);
    float core = exp(-d * d * 11.5);
    float star = (exp(-abs(uv.y) * 24.0) * exp(-abs(uv.x) * 5.8) +
                  exp(-abs(uv.x) * 24.0) * exp(-abs(uv.y) * 5.8)) * (0.3 + vFlare * 0.7);
    vec3 col = mix(vColor, vec3(1.0, 0.98, 0.88), clamp(core * 0.55 + star * 0.45, 0.0, 1.0));
    float a = clamp(softGlow * 0.84 + core * 0.6 + star * 0.45, 0.0, 1.0) * vAlpha;
    if (a < 0.015) discard;
    gl_FragColor = vec4(col, a);
  }
`;

const FRUIT_FLARE_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const FRUIT_FLARE_FRAG = /* glsl */ `
  uniform float uIntensity;
  uniform float uRingProgress;
  uniform vec3 uColor;
  varying vec2 vUv;

  void main() {
    vec2 p = (vUv - vec2(0.5)) * 2.0;
    float d = length(p);
    if (d > 1.0) discard;

    // Núcleo estelar dourado/esmeralda + 4 raios elegantes + anel de choque fino em expansão
    float burst = exp(-d * d * 9.0) * uIntensity;
    float rayX = exp(-abs(p.y) * 20.0) * exp(-abs(p.x) * 3.0);
    float rayY = exp(-abs(p.x) * 20.0) * exp(-abs(p.y) * 3.0);
    float rays = (rayX + rayY) * 0.55 * uIntensity;

    float ringR = mix(0.1, 0.92, uRingProgress);
    float ringFade = sin(clamp(uRingProgress, 0.0, 1.0) * 3.14159265);
    float rd = (d - ringR) / 0.065;
    float ring = exp(-(rd * rd)) * ringFade * 0.95;

    float alpha = clamp(burst + rays + ring, 0.0, 1.0);
    if (alpha < 0.01) discard;

    vec3 col = mix(uColor, vec3(1.0, 0.98, 0.88), clamp(burst * 0.85 + rays * 0.65, 0.0, 1.0));
    gl_FragColor = vec4(col, alpha);
  }
`;

// ---------------------------------------------------------------------------------------------
// 1. ORCHARD GENESIS FX — Árvore da Vida + 4 Árvores do Pomar + Ondas + Raios de Sol
// ---------------------------------------------------------------------------------------------

export function buildOrchardGenesisSystem(params: {
  trunkCurve: THREE.CatmullRomCurve3;
  branches: GenesisBranchSpec[];
  domes: GenesisDomeSpec[];
  isCompact: boolean;
  pixelRatio: number;
}): OrchardGenesisFX {
  const { trunkCurve, branches, domes, isCompact, pixelRatio } = params;
  const rng = createRng(20261223);
  const group = new THREE.Group();
  group.name = 'orchard-genesis-fx';

  const positions: number[] = [];
  const starts: number[] = [];
  const ctrls: number[] = [];
  const delays: number[] = [];
  const durations: number[] = [];
  const sizes: number[] = [];
  const colors: number[] = [];
  const kinds: number[] = [];
  const seeds: number[] = [];

  const palGold = [
    new THREE.Color('#ffd166'),
    new THREE.Color('#ffb732'),
    new THREE.Color('#fff0a8'),
    new THREE.Color('#f59e0b'),
    new THREE.Color('#ffe58f'),
  ];
  const palLeaf = [
    new THREE.Color('#86efac'),
    new THREE.Color('#4ade80'),
    new THREE.Color('#fde047'),
    new THREE.Color('#bef264'),
    new THREE.Color('#ffd166'),
    new THREE.Color('#6ee7b7'),
  ];
  const palOrchard = [
    new THREE.Color('#ffd166'),
    new THREE.Color('#fbbf24'),
    new THREE.Color('#86efac'),
    new THREE.Color('#fde68a'),
    new THREE.Color('#6ee7b7'),
  ];

  const pushParticle = (
    tx: number,
    ty: number,
    tz: number,
    sx: number,
    sy: number,
    sz: number,
    cx: number,
    cy: number,
    cz: number,
    delay: number,
    duration: number,
    size: number,
    color: THREE.Color,
    kind: number
  ) => {
    positions.push(tx, ty, tz);
    starts.push(sx, sy, sz);
    ctrls.push(cx, cy, cz);
    delays.push(delay);
    durations.push(duration);
    sizes.push(size);
    colors.push(color.r, color.g, color.b);
    kinds.push(kind);
    seeds.push(rng());
  };

  const scaleFactor = isCompact ? 0.56 : 1.0;

  // A. Raízes & Tronco principal da Árvore da Vida (nascem do gramado iluminado -> sobem em espiral)
  const trunkCount = Math.round(950 * scaleFactor);
  for (let i = 0; i < trunkCount; i++) {
    const u = Math.pow(rng(), 0.92);
    const p = trunkCurve.getPointAt(u);
    const r = (1.85 * Math.pow(1 - u, 0.78) + 0.3) * (0.65 + rng() * 0.55);
    const ang = rng() * Math.PI * 2;
    const tx = p.x + Math.cos(ang) * r;
    const ty = p.y;
    const tz = p.z + Math.sin(ang) * r;

    const startAng = ang + (rng() - 0.5) * 2.2;
    const startDist = 10 + rng() * 24;
    const sx = Math.cos(startAng) * startDist;
    const sy = -0.5 + rng() * 6.5;
    const sz = Math.sin(startAng) * (startDist * 0.35) + 1.5;

    const ctrlAng = (startAng + ang) * 0.5 + (rng() < 0.5 ? 0.9 : -0.9);
    const cx = Math.cos(ctrlAng) * (startDist * 0.55);
    const cy = Math.max(0.5, ty * 0.65 + (rng() - 0.3) * 8);
    const cz = Math.sin(ctrlAng) * 5.0 + 1.5;

    const col = rng() < 0.78 ? palGold[i % palGold.length] : palLeaf[0];
    pushParticle(
      tx, ty, tz,
      sx, sy, sz,
      cx, cy, cz,
      u * 0.18 + rng() * 0.06,
      0.22 + rng() * 0.12,
      2.1 + rng() * 2.3,
      col,
      0
    );
  }

  // B. Galhos & Raízes secundárias (energia dourada correndo ao longo das curvas)
  branches.forEach((b, bIdx) => {
    const perBranch = Math.round((b.isRoot ? 55 : 95) * scaleFactor);
    for (let i = 0; i < perBranch; i++) {
      const u = rng();
      const p = b.curve.getPointAt(u);
      const r = (b.r0 * (1 - u) + b.r1 * u) * (0.5 + rng() * 0.9);
      const a = rng() * Math.PI * 2;
      const tx = p.x + Math.cos(a) * r;
      const ty = p.y + (rng() - 0.5) * r * 1.2;
      const tz = p.z + Math.sin(a) * r;

      const originDist = 8 + rng() * 18;
      const sx = b.isRoot ? tx + (rng() - 0.5) * 14 : (rng() - 0.5) * 12;
      const sy = b.isRoot ? -0.8 + rng() * 3.0 : Math.max(0, p.y - 10 - rng() * 8);
      const sz = tz + (rng() - 0.5) * originDist * 0.35;

      const cx = (sx + tx) * 0.5 + (rng() - 0.5) * 10;
      const cy = Math.max(sy, ty) + 2 + rng() * 7;
      const cz = sz + 1.8 + rng() * 2.5;

      const delayBase = b.isRoot ? 0.02 : 0.12 + u * 0.22 + (bIdx % 4) * 0.015;
      pushParticle(
        tx, ty, tz,
        sx, sy, sz,
        cx, cy, cz,
        delayBase + rng() * 0.05,
        0.22 + rng() * 0.12,
        1.8 + rng() * 2.1,
        rng() < 0.72 ? palGold[i % palGold.length] : palLeaf[i % palLeaf.length],
        0
      );
    }
  });

  // C. Copa exuberante do Carvalho central (nuvem dourado-esmeralda que floresce em ondas)
  const canopyCount = Math.round(3100 * scaleFactor);
  for (let i = 0; i < canopyCount; i++) {
    const d = domes[i % domes.length];
    const theta = rng() * Math.PI * 2;
    const phi = Math.acos(2 * rng() - 1);
    const rad = d.r * (0.42 + Math.pow(rng(), 0.55) * 0.76);
    const tx = d.x + Math.sin(phi) * Math.cos(theta) * rad * 1.06;
    const ty = d.y + Math.cos(phi) * rad * 0.86;
    const tz = d.z - 0.35 + Math.sin(phi) * Math.sin(theta) * rad * 0.55;

    // Converge em grande vórtice vindo do céu dourado e do gramado
    const swirlSide = tx >= 0 ? 1 : -1;
    const fromSky = rng() < 0.52;
    const sx = tx * 1.55 + swirlSide * (8 + rng() * 22);
    const sy = fromSky ? 42 + rng() * 22 : -1 + rng() * 14;
    const sz = tz + (rng() - 0.3) * 14;

    const cx = tx * 0.65 - swirlSide * (4 + rng() * 9);
    const cy = (sy + ty) * 0.5 + (fromSky ? 5 : 10) * rng();
    const cz = Math.max(sz, tz) + 2.5 + rng() * 4;

    // Onda de baixo para cima e do centro para as pontas da copa
    const hNorm = Math.max(0, Math.min(1, (ty - 8) / 36));
    const rNorm = Math.max(0, Math.min(1, Math.abs(tx) / 26));
    const delay = 0.2 + hNorm * 0.16 + rNorm * 0.1 + rng() * 0.08;

    // Lado esquerdo banhado pelo sol dourado; direito em esmeralda viva luminosa
    const sunMix = Math.max(0, Math.min(1, (-tx / 28 + (ty - 14) / 34) * 0.5 + 0.5));
    const col = rng() < sunMix * 0.68
      ? palGold[Math.floor(rng() * palGold.length)]
      : palLeaf[Math.floor(rng() * palLeaf.length)];

    pushParticle(
      tx, ty, tz,
      sx, sy, sz,
      cx, cy, cz,
      delay,
      0.28 + rng() * 0.15,
      1.9 + rng() * 2.8,
      col,
      1
    );
  }

  // D. AS 4 ÁRVORES DO POMAR ("formando as árvores do pomar da árvore da vida")
  // Flanqueiam o carvalho central em profundidade e desenham o pomar sagrado em constelações de luz.
  const orchardTrees = [
    { x: -34.0, y: 0.4, z: -6.8, s: 0.56, delay: 0.12 },
    { x: -23.5, y: 0.8, z: -9.2, s: 0.44, delay: 0.22 },
    { x: 23.5, y: 0.8, z: -9.2, s: 0.44, delay: 0.22 },
    { x: 34.0, y: 0.4, z: -6.8, s: 0.56, delay: 0.12 },
  ];
  const orchardPerTree = Math.round(620 * scaleFactor);
  orchardTrees.forEach((ot, treeIdx) => {
    const side = Math.sign(ot.x);
    for (let i = 0; i < orchardPerTree; i++) {
      const part = rng();
      let tx = ot.x;
      let ty = ot.y;
      let tz = ot.z;
      let isCrown = false;

      if (part < 0.26) {
        // Tronco da árvore do pomar
        const u = rng();
        const trunkH = 26 * ot.s;
        const trunkR = (1.9 * (1 - u * 0.72)) * ot.s;
        const ang = rng() * Math.PI * 2;
        tx += Math.cos(ang) * trunkR + Math.sin(u * 4 + treeIdx) * 0.5 * ot.s;
        ty += u * trunkH;
        tz += Math.sin(ang) * trunkR;
      } else if (part < 0.42) {
        // Galhos laterais
        const limbIdx = i % 5;
        const limbAng = -0.9 + limbIdx * 0.45;
        const u = rng();
        const len = (11 + (limbIdx % 2) * 4) * ot.s;
        tx += Math.sin(limbAng) * u * len;
        ty += (12 + Math.cos(limbAng) * 10 * u) * ot.s;
        tz += (rng() - 0.5) * 2.2 * ot.s;
      } else {
        // Copa em camadas redondas + pequenos frutos dourados nas pontas
        isCrown = true;
        const crownCluster = i % 4;
        const cxOff = crownCluster === 0 ? 0 : crownCluster === 1 ? -7.2 : crownCluster === 2 ? 7.2 : (rng() - 0.5) * 6;
        const cyOff = crownCluster === 0 ? 28 : crownCluster === 3 ? 21 : 24;
        const cr = (crownCluster === 0 ? 9.5 : 7.0) * ot.s;
        const th = rng() * Math.PI * 2;
        const ph = Math.acos(2 * rng() - 1);
        const rr = cr * (0.45 + rng() * 0.62);
        tx += cxOff * ot.s + Math.sin(ph) * Math.cos(th) * rr * 1.1;
        ty += cyOff * ot.s + Math.cos(ph) * rr * 0.85;
        tz += Math.sin(ph) * Math.sin(th) * rr * 0.5;
      }

      // As partículas do pomar nascem de uma brisa luminosa que se espalha da Árvore da Vida para fora!
      const sx = side * (2 + rng() * 14) + (rng() - 0.5) * 8;
      const sy = rng() < 0.65 ? 0.5 + rng() * 18 : 26 + rng() * 18;
      const sz = -2 + (rng() - 0.5) * 8;

      const cx = (sx + tx) * 0.5 + side * (3 + rng() * 6);
      const cy = Math.max(sy, ty) + 2 + rng() * 9;
      const cz = Math.max(sz, tz) + 2.5;

      const isFruitDot = isCrown && rng() < 0.14;
      const col = isFruitDot
        ? new THREE.Color('#fff5b8')
        : isCrown
          ? palOrchard[i % palOrchard.length]
          : palGold[i % palGold.length];

      pushParticle(
        tx, ty, tz,
        sx, sy, sz,
        cx, cy, cz,
        ot.delay + (isCrown ? 0.14 : 0.0) + rng() * 0.1,
        0.24 + rng() * 0.15,
        isFruitDot ? 3.8 + rng() * 2.2 : 2.3 + rng() * 2.4,
        col,
        2
      );
    }
  });

  // E. Pólen solar ambiente flutuando sobre o pomar inteiro (atrás dos retratos, z ≤ 1.5)
  const ambientCount = Math.round(320 * scaleFactor);
  for (let i = 0; i < ambientCount; i++) {
    const tx = (rng() - 0.5) * 76;
    const ty = 0.8 + rng() * 44;
    const tz = -5.0 + rng() * 6.5;
    pushParticle(
      tx, ty, tz,
      tx + (rng() - 0.5) * 14, Math.max(0.2, ty - 8 - rng() * 6), tz,
      tx + (rng() - 0.5) * 8, ty - 2, tz + 1.5,
      rng() * 0.35,
      0.3 + rng() * 0.2,
      1.6 + rng() * 2.0,
      i % 2 === 0 ? palGold[2] : palLeaf[2],
      3
    );
  }

  const particleGeo = new THREE.BufferGeometry();
  particleGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  particleGeo.setAttribute('aStart', new THREE.Float32BufferAttribute(starts, 3));
  particleGeo.setAttribute('aCtrl', new THREE.Float32BufferAttribute(ctrls, 3));
  particleGeo.setAttribute('aDelay', new THREE.Float32BufferAttribute(delays, 1));
  particleGeo.setAttribute('aDuration', new THREE.Float32BufferAttribute(durations, 1));
  particleGeo.setAttribute('aSize', new THREE.Float32BufferAttribute(sizes, 1));
  particleGeo.setAttribute('aColor', new THREE.Float32BufferAttribute(colors, 3));
  particleGeo.setAttribute('aKind', new THREE.Float32BufferAttribute(kinds, 1));
  particleGeo.setAttribute('aSeed', new THREE.Float32BufferAttribute(seeds, 1));

  const particleMat = new THREE.ShaderMaterial({
    vertexShader: ORCHARD_PARTICLE_VERT,
    fragmentShader: ORCHARD_PARTICLE_FRAG,
    uniforms: {
      uTime: { value: 0 },
      uProgress: { value: 0 },
      uPixelRatio: { value: pixelRatio },
      uSettleFade: { value: 0 },
    },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });

  const particlePoints = new THREE.Points(particleGeo, particleMat);
  particlePoints.frustumCulled = false;
  particlePoints.renderOrder = 15;
  group.add(particlePoints);

  // Ondas de luz dourada no gramado (2 anéis concêntricos no despertar das raízes)
  const makeRing = (size: number, innerHex: string, outerHex: string) => {
    const geo = new THREE.PlaneGeometry(size, size * 0.42);
    const mat = new THREE.ShaderMaterial({
      vertexShader: GROUND_RING_VERT,
      fragmentShader: GROUND_RING_FRAG,
      uniforms: {
        uRingRadius: { value: 0 },
        uRingWidth: { value: 0.08 },
        uAlpha: { value: 0 },
        uColorInner: { value: new THREE.Color(innerHex) },
        uColorOuter: { value: new THREE.Color(outerHex) },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.rotation.x = -Math.PI / 2 + 0.22;
    mesh.position.set(0, -0.32, -0.55);
    mesh.renderOrder = 4;
    return { mesh, mat };
  };

  const ringPrimary = makeRing(56, '#fde68a', '#f59e0b');
  const ringSecondary = makeRing(78, '#86efac', '#fbbf24');
  group.add(ringPrimary.mesh);
  group.add(ringSecondary.mesh);

  // Raios crepusculares volumétricos vindos do sol poente (superior esquerdo)
  const rays: Array<{ mesh: THREE.Mesh; mat: THREE.ShaderMaterial; baseAlpha: number }> = [];
  const rayConfigs = [
    { x: -19, y: 26, z: -8.5, w: 13, h: 66, rz: -0.44, alpha: 0.085, seed: 0.1 },
    { x: -4, y: 25, z: -9.5, w: 16, h: 68, rz: -0.36, alpha: 0.075, seed: 0.47 },
    { x: 14, y: 23, z: -10.5, w: 12, h: 62, rz: -0.29, alpha: 0.06, seed: 0.82 },
  ];
  const rayGeo = new THREE.PlaneGeometry(1, 1);
  rayConfigs.forEach((rc) => {
    const mat = new THREE.ShaderMaterial({
      vertexShader: GOD_RAY_VERT,
      fragmentShader: GOD_RAY_FRAG,
      uniforms: {
        uTime: { value: 0 },
        uAlpha: { value: 0 },
        uSeed: { value: rc.seed },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const mesh = new THREE.Mesh(rayGeo, mat);
    mesh.scale.set(rc.w, rc.h, 1);
    mesh.position.set(rc.x, rc.y, rc.z);
    mesh.rotation.z = rc.rz;
    mesh.renderOrder = -2;
    group.add(mesh);
    rays.push({ mesh, mat, baseAlpha: rc.alpha });
  });

  return {
    group,
    update(elapsed, genesisProgress, reducedMotion) {
      const p = reducedMotion ? 1 : Math.max(0, Math.min(1, genesisProgress));
      const settle = reducedMotion ? 1 : smoothRange(p, 0.72, 1.0);

      particleMat.uniforms.uTime.value = elapsed;
      particleMat.uniforms.uProgress.value = p;
      particleMat.uniforms.uSettleFade.value = settle;

      // Onda primária: nasce com as raízes (0.04..0.52)
      const r1 = smoothRange(p, 0.03, 0.56);
      ringPrimary.mat.uniforms.uRingRadius.value = 0.04 + easeOutCubic(r1) * 0.88;
      ringPrimary.mat.uniforms.uAlpha.value = reducedMotion ? 0 : Math.sin(r1 * Math.PI) * 0.78;
      ringPrimary.mesh.visible = !reducedMotion && r1 > 0.001 && r1 < 0.999;

      // Onda secundária esmeralda-dourada: ecoa quando o pomar desperta (0.20..0.76)
      const r2 = smoothRange(p, 0.18, 0.76);
      ringSecondary.mat.uniforms.uRingRadius.value = 0.06 + easeOutCubic(r2) * 0.9;
      ringSecondary.mat.uniforms.uAlpha.value = reducedMotion ? 0 : Math.sin(r2 * Math.PI) * 0.55;
      ringSecondary.mesh.visible = !reducedMotion && r2 > 0.001 && r2 < 0.999;

      // Raios crepusculares ficam um pouco mais intensos no clímax e suavizam para o ambiente
      const rayBurst = reducedMotion ? 1 : smoothRange(p, 0.05, 0.45);
      const raySettle = reducedMotion ? 0.68 : 1.0 - settle * 0.32;
      rays.forEach((r) => {
        r.mat.uniforms.uTime.value = elapsed;
        r.mat.uniforms.uAlpha.value = r.baseAlpha * rayBurst * raySettle;
      });
    },
    getPartProgress(genesisProgress, start, end) {
      return smoothRange(genesisProgress, start, end);
    },
    easeOutBack,
    dispose() {
      particleGeo.dispose();
      particleMat.dispose();
      ringPrimary.mesh.geometry.dispose();
      ringPrimary.mat.dispose();
      ringSecondary.mesh.geometry.dispose();
      ringSecondary.mat.dispose();
      rayGeo.dispose();
      rays.forEach((r) => r.mat.dispose());
    },
  };
}

// ---------------------------------------------------------------------------------------------
// 2. FRUIT BIRTH FX — Partículas Convergindo para Formar Cada Fruto/Retrato na Árvore
// ---------------------------------------------------------------------------------------------

export function buildFruitBirthSystem(params: {
  fruits: GenesisFruitTarget[];
  isCompact: boolean;
  pixelRatio: number;
}): FruitBirthFX {
  const { fruits, isCompact, pixelRatio } = params;
  const rng = createRng(774129 + fruits.length * 97);
  const group = new THREE.Group();
  group.name = 'fruit-birth-fx';

  if (fruits.length === 0) {
    return {
      group,
      update: () => new Map(),
      isDone: () => true,
      dispose: () => {},
    };
  }

  // Escala inteligente: até 16 membros recebe espetáculo máximo; em "Simular 50" mantém 60fps liso
  const particlesPerFruit =
    fruits.length > 30 ? (isCompact ? 18 : 26) : fruits.length > 16 ? 38 : isCompact ? 42 : 62;

  const totalFruits = fruits.length;
  const maxTier = Math.max(1, ...fruits.map((f) => f.tier));

  const positions: number[] = [];
  const starts: number[] = [];
  const orbitAngles: number[] = [];
  const orbitRadii: number[] = [];
  const delays: number[] = [];
  const durations: number[] = [];
  const sizes: number[] = [];
  const colors: number[] = [];
  const seeds: number[] = [];

  const timings = new Map<number, { delay: number; dur: number; isGuardian: boolean }>();

  const goldPalette = [
    new THREE.Color('#ffd166'),
    new THREE.Color('#f59e0b'),
    new THREE.Color('#fff5b8'),
    new THREE.Color('#fbbf24'),
  ];
  const guardianPalette = [
    new THREE.Color('#34d399'),
    new THREE.Color('#10b981'),
    new THREE.Color('#a7f3d0'),
    new THREE.Color('#fde68a'),
  ];

  // Ordena por geração (das raízes até os brotos no topo!) para narrar visualmente a linhagem
  const sorted = [...fruits].sort((a, b) => a.tier - b.tier || Math.abs(a.x) - Math.abs(b.x));
  sorted.forEach((f, orderIdx) => {
    const tierFrac = f.tier / maxTier;
    const orderFrac = totalFruits > 1 ? orderIdx / (totalFruits - 1) : 0;
    const delay = 0.04 + tierFrac * 0.36 + orderFrac * 0.24;
    const dur = 0.32;
    timings.set(f.index, { delay, dur, isGuardian: f.isGuardian });

    const pal = f.isGuardian ? guardianPalette : goldPalette;
    for (let i = 0; i < particlesPerFruit; i++) {
      // Alvo: espalhado suavemente na moldura retangular do fruto
      const ox = (rng() - 0.5) * 4.2;
      const oy = (rng() - 0.5) * 2.5;
      positions.push(f.x + ox * 0.28, f.y + oy * 0.28, f.z + 0.1);

      // Origem: metade sobe do nó ancestral/tronco; metade converge das folhas ao redor
      const fromAncestor = rng() < 0.58;
      if (fromAncestor) {
        starts.push(
          f.originX + (rng() - 0.5) * 2.2,
          f.originY + (rng() - 0.5) * 1.4,
          f.originZ + (rng() - 0.5) * 1.2
        );
      } else {
        const ang = rng() * Math.PI * 2;
        const rad = 5.5 + rng() * 6.5;
        starts.push(
          f.x + Math.cos(ang) * rad,
          f.y + Math.sin(ang) * (rad * 0.72),
          f.z - 0.8 + (rng() - 0.5) * 3.0
        );
      }

      orbitAngles.push(rng() * Math.PI * 2);
      orbitRadii.push(1.4 + rng() * 3.1);
      delays.push(delay + rng() * 0.065);
      durations.push(dur * (0.85 + rng() * 0.3));
      sizes.push(f.isGuardian ? 2.6 + rng() * 2.4 : 2.1 + rng() * 2.1);

      const c = pal[i % pal.length];
      colors.push(c.r, c.g, c.b);
      seeds.push(rng());
    }
  });

  const pGeo = new THREE.BufferGeometry();
  pGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  pGeo.setAttribute('aStart', new THREE.Float32BufferAttribute(starts, 3));
  pGeo.setAttribute('aOrbitAngle', new THREE.Float32BufferAttribute(orbitAngles, 1));
  pGeo.setAttribute('aOrbitRadius', new THREE.Float32BufferAttribute(orbitRadii, 1));
  pGeo.setAttribute('aDelay', new THREE.Float32BufferAttribute(delays, 1));
  pGeo.setAttribute('aDuration', new THREE.Float32BufferAttribute(durations, 1));
  pGeo.setAttribute('aSize', new THREE.Float32BufferAttribute(sizes, 1));
  pGeo.setAttribute('aColor', new THREE.Float32BufferAttribute(colors, 3));
  pGeo.setAttribute('aSeed', new THREE.Float32BufferAttribute(seeds, 1));

  const pMat = new THREE.ShaderMaterial({
    vertexShader: FRUIT_PARTICLE_VERT,
    fragmentShader: FRUIT_PARTICLE_FRAG,
    uniforms: {
      uProgress: { value: 0 },
      uTime: { value: 0 },
      uPixelRatio: { value: pixelRatio },
    },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });

  const points = new THREE.Points(pGeo, pMat);
  points.frustumCulled = false;
  points.renderOrder = 1005;
  group.add(points);

  // Clarões estelares + anéis de choque individuais (1 por retrato, compartilhando a mesma geometria)
  const flareGeo = new THREE.PlaneGeometry(10.5, 10.5);
  const flares: Array<{
    index: number;
    mesh: THREE.Mesh;
    mat: THREE.ShaderMaterial;
    delay: number;
    dur: number;
  }> = [];

  fruits.forEach((f) => {
    const info = timings.get(f.index);
    if (!info) return;
    const mat = new THREE.ShaderMaterial({
      vertexShader: FRUIT_FLARE_VERT,
      fragmentShader: FRUIT_FLARE_FRAG,
      uniforms: {
        uIntensity: { value: 0 },
        uRingProgress: { value: 0 },
        uColor: { value: new THREE.Color(f.isGuardian ? '#34d399' : '#fbbf24') },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const mesh = new THREE.Mesh(flareGeo, mat);
    mesh.position.set(f.x, f.y, f.z + 0.08);
    mesh.renderOrder = 1002;
    mesh.visible = false;
    group.add(mesh);
    flares.push({ index: f.index, mesh, mat, delay: info.delay, dur: info.dur });
  });

  return {
    group,
    update(elapsed, progress) {
      const p = Math.max(0, Math.min(1.2, progress));
      pMat.uniforms.uTime.value = elapsed;
      pMat.uniforms.uProgress.value = p;

      const cardStates = new Map<number, { scale: number; opacity: number; glow: number }>();

      flares.forEach((fl) => {
        const localT = (p - fl.delay) / fl.dur;
        // O clarão estelar explode quando as partículas convergem (~0.62..1.35 do ciclo individual)
        const impactT = Math.max(0, Math.min(1, (localT - 0.56) / 0.55));
        const flashIntensity = Math.sin(impactT * Math.PI);
        const visible = impactT > 0.005 && impactT < 0.995;
        fl.mesh.visible = visible;
        if (visible) {
          fl.mat.uniforms.uIntensity.value = flashIntensity * 0.92;
          fl.mat.uniforms.uRingProgress.value = impactT;
        }

        // Estado de nascimento do retrato (escala elástica + opacidade suave)
        const cardT = Math.max(0, Math.min(1, (localT - 0.58) / 0.48));
        const scale = cardT <= 0 ? 0.001 : cardT >= 1 ? 1 : easeOutBack(cardT, 1.45);
        const opacity = cardT <= 0 ? 0 : Math.min(1, easeOutCubic(cardT * 1.35));
        const glow = flashIntensity;
        cardStates.set(fl.index, { scale, opacity, glow });
      });

      return cardStates;
    },
    isDone(progress) {
      return progress >= 1.15;
    },
    dispose() {
      pGeo.dispose();
      pMat.dispose();
      flareGeo.dispose();
      flares.forEach((fl) => fl.mat.dispose());
    },
  };
}
