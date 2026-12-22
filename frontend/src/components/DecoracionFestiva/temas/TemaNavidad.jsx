import { memo, useId } from 'react';

const PERLAS_TUPIDAS_Y = Array.from({ length: 14 }, (_, i) => ({ id: `pt-${i}`, y: 64 + i * 11 }));
const PERLAS_CORTAS_Y = Array.from({ length: 8 }, (_, i) => ({ id: `pc-${i}`, y: 54 + i * 8.5 }));
const PERLAS_MEDIAS_Y = Array.from({ length: 7 }, (_, i) => ({ id: `pm-${i}`, y: 46 + i * 8.5 }));

const LUCES_ALA = [
  { id: 'lz-1', cx: 36,  cy: 22, r: 12, delay: '0s' },
  { id: 'lz-2', cx: 108, cy: 26, r: 13, delay: '0.5s' },
  { id: 'lz-3', cx: 176, cy: 18, r: 12, delay: '1.0s' },
  { id: 'lz-4', cx: 64,  cy: 62, r: 11, delay: '0.75s' },
  { id: 'lz-5', cx: 238, cy: 22, r: 12, delay: '0.3s' },
  { id: 'lz-6', cx: 304, cy: 24, r: 12, delay: '1.25s' },
  { id: 'lz-7', cx: 374, cy: 18, r: 11, delay: '0.6s' },
  { id: 'lz-8', cx: 458, cy: 20, r: 11, delay: '0.95s' },
];

const LUCES_CENTRALES = [
  { id: 'clz-1', cx: 298, cy: 14, r: 9, delay: '0.2s' },
  { id: 'clz-2', cx: 388, cy: 12, r: 9, delay: '0.9s' },
  { id: 'clz-3', cx: 808, cy: 12, r: 9, delay: '0.5s' },
  { id: 'clz-4', cx: 874, cy: 14, r: 9, delay: '1.2s' },
];

function sanitizeId(raw) {
  return raw.replace(/[^a-zA-Z0-9_-]/g, '');
}

function r1(n) {
  return Math.round(n * 10) / 10;
}

/**
 * Colapsa todas las agujas + punta de un brote de pino en un solo path SVG
 * precalculado al cargar el módulo (reduce ~73 nodos SVG por rama a solo 2).
 */
function generarPathAgujas(length = 110, scale = 1) {
  const numPares = Math.max(8, Math.round(length / 5.5));
  const segmentos = [];

  for (let i = 0; i < numPares; i++) {
    const t = i / (numPares - 1);
    const px = t * length;
    const perfil = Math.sin(t * Math.PI * 0.85 + 0.25);
    const lenAguja = (15 + perfil * 14) * scale;
    const spread = 24 + (1 - t) * 14;
    const ancho = (1.6 + (1 - t) * 0.6) * scale;

    const radUp = (-spread * Math.PI) / 180;
    const radDn = (spread * Math.PI) / 180;

    const tipUpX = px + Math.cos(radUp) * lenAguja;
    const tipUpY = Math.sin(radUp) * lenAguja;
    const midUpX = px + Math.cos(radUp - 0.12) * (lenAguja * 0.52);
    const midUpY = Math.sin(radUp - 0.12) * (lenAguja * 0.52);

    const tipDnX = px + Math.cos(radDn) * lenAguja;
    const tipDnY = Math.sin(radDn) * lenAguja;
    const midDnX = px + Math.cos(radDn + 0.12) * (lenAguja * 0.52);
    const midDnY = Math.sin(radDn + 0.12) * (lenAguja * 0.52);

    segmentos.push(
      `M${r1(px)} ${r1(-ancho * 0.4)}Q${r1(midUpX)} ${r1(midUpY - ancho * 0.7)} ${r1(tipUpX)} ${r1(tipUpY)}Q${r1(midUpX + ancho)} ${r1(midUpY + ancho * 0.6)} ${r1(px + ancho)} ${r1(ancho * 0.3)}Z`,
      `M${r1(px)} ${r1(ancho * 0.4)}Q${r1(midDnX)} ${r1(midDnY + ancho * 0.7)} ${r1(tipDnX)} ${r1(tipDnY)}Q${r1(midDnX + ancho)} ${r1(midDnY - ancho * 0.6)} ${r1(px + ancho)} ${r1(-ancho * 0.3)}Z`
    );
  }

  segmentos.push(
    `M${r1(length - 2)} -1.5Q${r1(length + 9 * scale)} -4 ${r1(length + 17 * scale)} -2.5Q${r1(length + 8 * scale)} 0 ${r1(length - 1)} 1Z`,
    `M${r1(length - 2)} 1.5Q${r1(length + 9 * scale)} 4 ${r1(length + 17 * scale)} 2.5Q${r1(length + 8 * scale)} 0 ${r1(length - 1)} -1Z`,
    `M${r1(length - 1)} -1Q${r1(length + 11 * scale)} 0 ${r1(length + 20 * scale)} 0Q${r1(length + 11 * scale)} 1.4 ${r1(length - 1)} 1Z`
  );

  return segmentos.join(' ');
}

const RAMAS_OSCURAS = [
  { id: 'ro-1',  x: -12, y: -6,  angle: 18, length: 168, scale: 1.08 },
  { id: 'ro-2',  x: -8,  y: 4,   angle: 52, length: 138, scale: 1.0 },
  { id: 'ro-3',  x: -6,  y: 18,  angle: 82, length: 120, scale: 0.95 },
  { id: 'ro-4',  x: 54,  y: -10, angle: 38, length: 130, scale: 0.96 },
  { id: 'ro-5',  x: 118, y: -10, angle: 26, length: 136, scale: 0.94 },
  { id: 'ro-6',  x: 188, y: -10, angle: 22, length: 140, scale: 0.94 },
  { id: 'ro-7',  x: 252, y: -10, angle: 34, length: 122, scale: 0.9 },
  { id: 'ro-8',  x: 306, y: -10, angle: 18, length: 132, scale: 0.9 },
  { id: 'ro-9',  x: 378, y: -10, angle: 26, length: 126, scale: 0.88 },
  { id: 'ro-10', x: 442, y: -10, angle: 16, length: 118, scale: 0.86 },
].map((b) => ({
  ...b,
  d: generarPathAgujas(b.length, b.scale),
  strokeWidth: r1(2.4 * b.scale),
}));

const RAMAS_VIVAS = [
  { id: 'rv-1',  x: -6,  y: -4, angle: 8,  length: 152, scale: 1.02 },
  { id: 'rv-2',  x: -6,  y: 10, angle: 36, length: 126, scale: 0.98 },
  { id: 'rv-3',  x: 2,   y: 26, angle: 72, length: 104, scale: 0.92 },
  { id: 'rv-4',  x: 68,  y: -6, angle: 58, length: 96,  scale: 0.9 },
  { id: 'rv-5',  x: 96,  y: -8, angle: 15, length: 142, scale: 0.96 },
  { id: 'rv-6',  x: 148, y: -6, angle: 48, length: 88,  scale: 0.88 },
  { id: 'rv-7',  x: 198, y: -8, angle: 28, length: 118, scale: 0.92 },
  { id: 'rv-8',  x: 244, y: -6, angle: 12, length: 134, scale: 0.92 },
  { id: 'rv-9',  x: 294, y: -6, angle: 44, length: 86,  scale: 0.86 },
  { id: 'rv-10', x: 336, y: -8, angle: 20, length: 118, scale: 0.88 },
  { id: 'rv-11', x: 404, y: -6, angle: 36, length: 92,  scale: 0.84 },
  { id: 'rv-12', x: 450, y: -8, angle: 14, length: 108, scale: 0.82 },
].map((b) => ({
  ...b,
  d: generarPathAgujas(b.length, b.scale),
  strokeWidth: r1(2.4 * b.scale),
}));

/**
 * Genera 2 paths ligeros de facetas estrictamente dentro del círculo de la esfera
 * (sin clipPath y sin decenas de <rect> por esfera).
 */
function generarFacetasEsfera(cx, cy, r) {
  const paso = r * 0.28;
  const size = Math.max(2, paso - 0.8);
  const mitad = size * 0.5;
  const maxDistCentro = r - 1.2;
  const claras = [];
  const medias = [];
  let idx = 0;

  for (let gx = -r; gx <= r; gx += paso) {
    for (let gy = -r; gy <= r; gy += paso) {
      const rx = gx + mitad;
      const ry = gy + mitad;
      const distCentro = Math.hypot(rx, ry) + mitad * 1.15;
      if (distCentro <= maxDistCentro) {
        const distLuz = Math.hypot(gx + r * 0.28, gy + r * 0.28) / (r * 1.6);
        if (distLuz < 0.72 && idx % 2 === 0) {
          const x = r1(cx + gx);
          const y = r1(cy + gy);
          const s = r1(size);
          const rectCmd = `M${x} ${y}h${s}v${s}h${-s}Z`;
          if (distLuz < 0.44) {
            claras.push(rectCmd);
          } else {
            medias.push(rectCmd);
          }
        }
      }
      idx++;
    }
  }

  return { claras: claras.join(' '), medias: medias.join(' ') };
}

const FACETAS_CACHE = new Map();
function obtenerFacetas(cx, cy, r) {
  const key = `${cx}:${cy}:${r}`;
  if (!FACETAS_CACHE.has(key)) {
    FACETAS_CACHE.set(key, generarFacetasEsfera(cx, cy, r));
  }
  return FACETAS_CACHE.get(key);
}

const RacimoBayas = memo(function RacimoBayas({ cx, cy, escala = 1, gradBaya }) {
  const r = 4.1 * escala;
  const d = 5.3 * escala;
  return (
    <g transform={`translate(${cx}, ${cy})`}>
      <circle cx={0} cy={-d} r={r} fill={`url(#${gradBaya})`} />
      <circle cx={d * 0.95} cy={-d * 0.25} r={r} fill={`url(#${gradBaya})`} />
      <circle cx={d * 0.6} cy={d * 0.82} r={r} fill={`url(#${gradBaya})`} />
      <circle cx={-d * 0.6} cy={d * 0.82} r={r} fill={`url(#${gradBaya})`} />
      <circle cx={-d * 0.95} cy={-d * 0.25} r={r} fill={`url(#${gradBaya})`} />
      <circle cx={0} cy={0} r={r * 1.05} fill={`url(#${gradBaya})`} />
    </g>
  );
});

const EsferaRojaFacetada = memo(function EsferaRojaFacetada({ cx, cy, r = 24, prefix }) {
  const facetas = obtenerFacetas(cx, cy, r);

  return (
    <g>
      <circle cx={cx} cy={cy - r - 4.2} r={2.3} fill="none" stroke="#d1d5db" strokeWidth="1.2" />
      <rect
        x={cx - r * 0.22}
        y={cy - r - 2.6}
        width={r * 0.44}
        height={4.8}
        rx={1.4}
        fill={`url(#${prefix}-plata)`}
      />

      <circle cx={cx} cy={cy} r={r} fill={`url(#${prefix}-rojo)`} />
      {facetas.medias && <path d={facetas.medias} fill="#ff4d4d" opacity="0.18" />}
      {facetas.claras && <path d={facetas.claras} fill="#ff9999" opacity="0.28" />}

      <ellipse
        cx={cx - r * 0.34}
        cy={cy - r * 0.34}
        rx={r * 0.28}
        ry={r * 0.16}
        transform={`rotate(-32 ${cx - r * 0.34} ${cy - r * 0.34})`}
        fill="#ffffff"
        opacity="0.52"
      />
      <circle cx={cx} cy={cy} r={r - 0.4} fill="none" stroke="#ffffff" strokeWidth="0.5" opacity="0.2" />
    </g>
  );
});

const GradientePerla = ({ id }) => (
  <radialGradient id={id} cx="34%" cy="30%" r="68%" fx="28%" fy="26%">
    <stop offset="0%" stopColor="#ffffff" />
    <stop offset="28%" stopColor="#ece6d8" />
    <stop offset="68%" stopColor="#aba28e" />
    <stop offset="100%" stopColor="#5e5749" />
  </radialGradient>
);

const GradienteBaya = ({ id }) => (
  <radialGradient id={id} cx="32%" cy="28%" r="68%">
    <stop offset="0%" stopColor="#ff9494" />
    <stop offset="35%" stopColor="#db1422" />
    <stop offset="80%" stopColor="#8a0610" />
    <stop offset="100%" stopColor="#4d0208" />
  </radialGradient>
);

const GradientesEsferaRoja = ({ prefix }) => (
  <>
    <radialGradient id={`${prefix}-rojo`} cx="35%" cy="30%" r="72%" fx="28%" fy="25%">
      <stop offset="0%" stopColor="#ff6b6b" />
      <stop offset="32%" stopColor="#dc1420" />
      <stop offset="72%" stopColor="#990810" />
      <stop offset="100%" stopColor="#4a0206" />
    </radialGradient>
    <linearGradient id={`${prefix}-plata`} x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stopColor="#9ca3af" />
      <stop offset="35%" stopColor="#f9fafb" />
      <stop offset="65%" stopColor="#cbd5e1" />
      <stop offset="100%" stopColor="#64748b" />
    </linearGradient>
  </>
);

const NavidadRamasDefs = memo(function NavidadRamasDefs({ prefix }) {
  return (
    <defs>
      <linearGradient id={`${prefix}-pino-osc`} x1="0%" y1="0%" x2="100%" y2="0%">
        <stop offset="0%" stopColor="#082e12" />
        <stop offset="55%" stopColor="#145a23" />
        <stop offset="100%" stopColor="#267d34" />
      </linearGradient>
      <linearGradient id={`${prefix}-pino-vivo`} x1="0%" y1="0%" x2="100%" y2="0%">
        <stop offset="0%" stopColor="#0f4c1c" />
        <stop offset="50%" stopColor="#257c2d" />
        <stop offset="100%" stopColor="#65c440" />
      </linearGradient>
      <GradientePerla id={`${prefix}-perla`} />
      <GradienteBaya id={`${prefix}-baya`} />
    </defs>
  );
});

/**
 * Ala lateral navideña optimizada en 4 capas independientes:
 * 1) Colgantes secundarios estáticos (rasterizados 1 vez)
 * 2) 4 colgantes focales en wrappers HTML acelerados por GPU (transform sin repaints SVG)
 * 3) Ramas de pino colapsadas + frutos frontales 100% estáticos (rasterizados 1 vez)
 * 4) Luces cálidas en CSS puro (opacity en compositor GPU)
 */
export const AlaNavidad = memo(function AlaNavidad({ lado = 'izq' }) {
  const reactId = useId();
  const prefix = `nav-ala-${lado}-${sanitizeId(reactId)}`;
  const esDer = lado === 'der';

  return (
    <div
      className={`deco-festiva__ala-escena ${esDer ? 'deco-festiva__ala-escena--flip' : ''}`}
      aria-hidden="true"
    >
      {/* Capa 1: Colgantes secundarios de fondo (100% estáticos, 0 repaints) */}
      <svg
        width="560"
        height="260"
        viewBox="0 0 560 260"
        className="deco-festiva__ala-capa deco-festiva__ala-capa--fondo"
        aria-hidden="true"
      >
        <defs>
          <GradientePerla id={`${prefix}-bg-perla`} />
          <GradienteBaya id={`${prefix}-bg-baya`} />
        </defs>

        <g>
          <line x1="16" y1="0" x2="16" y2="212" stroke="#9ca3af" strokeWidth="0.9" opacity="0.7" />
          {PERLAS_TUPIDAS_Y.map((p) => (
            <circle key={p.id} cx="16" cy={p.y} r="5.1" fill={`url(#${prefix}-bg-perla)`} />
          ))}
        </g>

        <g>
          <line x1="82" y1="0" x2="82" y2="202" stroke="#9ca3af" strokeWidth="0.95" opacity="0.85" />
          <circle cx="82" cy="104" r="3.6" fill={`url(#${prefix}-bg-baya)`} />
          <RacimoBayas cx={82} cy={162} escala={0.95} gradBaya={`${prefix}-bg-baya`} />
          <circle cx="82" cy="202" r="3.8" fill={`url(#${prefix}-bg-baya)`} />
        </g>

        <g>
          <line x1="112" y1="0" x2="112" y2="120" stroke="#9ca3af" strokeWidth="0.85" opacity="0.65" />
          {PERLAS_CORTAS_Y.map((p) => (
            <circle key={p.id} cx="112" cy={p.y} r="3.7" fill={`url(#${prefix}-bg-perla)`} />
          ))}
        </g>

        <g>
          <line x1="216" y1="0" x2="216" y2="126" stroke="#9ca3af" strokeWidth="0.9" opacity="0.8" />
          <circle cx="216" cy="64" r="3.6" fill={`url(#${prefix}-bg-perla)`} />
          <circle cx="216" cy="94" r="4.8" fill={`url(#${prefix}-bg-perla)`} />
          <circle cx="216" cy="126" r="8.2" fill={`url(#${prefix}-bg-perla)`} />
        </g>

        <g>
          <line x1="312" y1="0" x2="312" y2="104" stroke="#9ca3af" strokeWidth="0.85" opacity="0.65" />
          {PERLAS_MEDIAS_Y.map((p) => (
            <circle key={p.id} cx="312" cy={p.y} r="3.4" fill={`url(#${prefix}-bg-perla)`} />
          ))}
        </g>

        <g>
          <line x1="428" y1="0" x2="428" y2="116" stroke="#9ca3af" strokeWidth="0.9" opacity="0.8" />
          <circle cx="428" cy="56" r="3.6" fill={`url(#${prefix}-bg-perla)`} />
          <circle cx="428" cy="86" r="4.8" fill={`url(#${prefix}-bg-perla)`} />
          <circle cx="428" cy="116" r="8.5" fill={`url(#${prefix}-bg-perla)`} />
        </g>

        <g>
          <line x1="488" y1="0" x2="488" y2="132" stroke="#9ca3af" strokeWidth="0.9" opacity="0.8" />
          <RacimoBayas cx={488} cy={100} escala={0.88} gradBaya={`${prefix}-bg-baya`} />
          <circle cx="488" cy="132" r="3.4" fill={`url(#${prefix}-bg-baya)`} />
        </g>
      </svg>

      {/* Capa 2: Colgantes principales con balanceo acelerado por GPU */}
      <div className="deco-festiva__ala-colgantes">
        {/* Cascada de perlas grande (x=48) */}
        <div
          className="deco-festiva__colgante deco-festiva__colgante--2"
          style={{ left: '30px', top: '0px', width: '36px' }}
        >
          <svg viewBox="0 0 36 248" className="deco-festiva__colgante-svg" aria-hidden="true">
            <defs>
              <GradientePerla id={`${prefix}-a1-perla`} />
            </defs>
            <line x1="18" y1="0" x2="18" y2="228" stroke="#9ca3af" strokeWidth="1" opacity="0.85" />
            <circle cx="18" cy="48" r="8.8" fill={`url(#${prefix}-a1-perla)`} />
            <circle cx="18" cy="114" r="5" fill={`url(#${prefix}-a1-perla)`} />
            <circle cx="18" cy="154" r="4.2" fill={`url(#${prefix}-a1-perla)`} />
            <circle cx="18" cy="192" r="7.5" fill={`url(#${prefix}-a1-perla)`} />
            <circle cx="18" cy="228" r="13.5" fill={`url(#${prefix}-a1-perla)`} />
          </svg>
        </div>

        {/* Esfera roja grande (x=158, r=25) */}
        <div
          className="deco-festiva__colgante deco-festiva__colgante--esfera"
          style={{ left: '128px', top: '44px', width: '60px' }}
        >
          <svg viewBox="0 0 60 112" className="deco-festiva__colgante-svg" aria-hidden="true">
            <defs>
              <GradientesEsferaRoja prefix={`${prefix}-a2`} />
            </defs>
            <line x1="30" y1="0" x2="30" y2="52" stroke="#d1d5db" strokeWidth="1" opacity="0.9" />
            <EsferaRojaFacetada cx={30} cy={80} r={25} prefix={`${prefix}-a2`} />
          </svg>
        </div>

        {/* Racimo de bayas (x=268) */}
        <div
          className="deco-festiva__colgante deco-festiva__colgante--4"
          style={{ left: '254px', top: '0px', width: '28px' }}
        >
          <svg viewBox="0 0 28 156" className="deco-festiva__colgante-svg" aria-hidden="true">
            <defs>
              <GradienteBaya id={`${prefix}-a3-baya`} />
            </defs>
            <line x1="14" y1="0" x2="14" y2="146" stroke="#9ca3af" strokeWidth="0.9" opacity="0.8" />
            <RacimoBayas cx={14} cy={112} escala={0.88} gradBaya={`${prefix}-a3-baya`} />
            <circle cx="14" cy="146" r="3.5" fill={`url(#${prefix}-a3-baya)`} />
          </svg>
        </div>

        {/* Segunda esfera roja (x=362, r=20) */}
        <div
          className="deco-festiva__colgante deco-festiva__colgante--3"
          style={{ left: '337px', top: '32px', width: '50px' }}
        >
          <svg viewBox="0 0 50 102" className="deco-festiva__colgante-svg" aria-hidden="true">
            <defs>
              <GradientesEsferaRoja prefix={`${prefix}-a4`} />
            </defs>
            <line x1="25" y1="0" x2="25" y2="54" stroke="#d1d5db" strokeWidth="1" opacity="0.9" />
            <EsferaRojaFacetada cx={25} cy={76} r={20} prefix={`${prefix}-a4`} />
          </svg>
        </div>
      </div>

      {/* Capa 3: Ramas de abeto + detalles frontales (100% estáticos, rasterizados 1 sola vez) */}
      <svg
        width="560"
        height="260"
        viewBox="0 0 560 260"
        className="deco-festiva__ala-capa deco-festiva__ala-capa--ramas"
        aria-hidden="true"
      >
        <NavidadRamasDefs prefix={prefix} />

        {/* Ramas de abeto oscuras (fondo) */}
        <g>
          {RAMAS_OSCURAS.map((b) => (
            <g key={b.id} transform={`translate(${b.x}, ${b.y}) rotate(${b.angle})`}>
              <line
                x1="0"
                y1="0"
                x2={b.length}
                y2="0"
                stroke="#241a10"
                strokeWidth={b.strokeWidth}
                strokeLinecap="round"
              />
              <path d={b.d} fill={`url(#${prefix}-pino-osc)`} opacity="0.88" />
            </g>
          ))}
        </g>

        {/* Ramas de abeto verde brillante (primer plano) */}
        <g>
          {RAMAS_VIVAS.map((b) => (
            <g key={b.id} transform={`translate(${b.x}, ${b.y}) rotate(${b.angle})`}>
              <line
                x1="0"
                y1="0"
                x2={b.length}
                y2="0"
                stroke="#3a2918"
                strokeWidth={b.strokeWidth}
                strokeLinecap="round"
              />
              <path d={b.d} fill={`url(#${prefix}-pino-vivo)`} opacity="0.96" />
            </g>
          ))}
        </g>

        {/* Detalles frontales */}
        <RacimoBayas cx={82} cy={56} escala={1.0} gradBaya={`${prefix}-baya`} />
        <circle cx="136" cy="46" r="11.5" fill={`url(#${prefix}-perla)`} />
        <circle cx="62" cy="94" r="5.5" fill={`url(#${prefix}-perla)`} />
        <RacimoBayas cx={268} cy={46} escala={0.92} gradBaya={`${prefix}-baya`} />
        <circle cx="332" cy="36" r="9.5" fill={`url(#${prefix}-perla)`} />
        <RacimoBayas cx={434} cy={38} escala={0.88} gradBaya={`${prefix}-baya`} />
      </svg>

      {/* Capa 4: Luces cálidas en CSS puro (sin repaints SVG) */}
      <div className="deco-festiva__ala-luces">
        {LUCES_ALA.map((luz) => {
          const diam = luz.r * 2;
          return (
            <span
              key={luz.id}
              className="deco-festiva__luz-dot"
              style={{
                left: `${luz.cx - luz.r}px`,
                top: `${luz.cy - luz.r}px`,
                width: `${diam}px`,
                height: `${diam}px`,
                animationDelay: luz.delay,
              }}
            />
          );
        })}
      </div>
    </div>
  );
});

/**
 * Esferas y colgantes centrales en wrappers HTML acelerados por GPU
 * (misma geometría 1200x175 que esquiva logo izquierdo, logo ACOTMA y menú de avatar).
 */
export const ColgantesCentralesNavidad = memo(function ColgantesCentralesNavidad() {
  const reactId = useId();
  const prefix = `nav-cen-${sanitizeId(reactId)}`;

  return (
    <div className="deco-festiva__centro-escena" aria-hidden="true">
      {/* Tramo centro-izquierdo: Esfera roja (x=285) */}
      <div
        className="deco-festiva__colgante deco-festiva__colgante--esfera"
        style={{ left: '21.4167%', width: '4.6667%' }}
      >
        <svg viewBox="0 0 56 150" className="deco-festiva__colgante-svg" aria-hidden="true">
          <defs>
            <GradientePerla id={`${prefix}-c1-perla`} />
            <GradientesEsferaRoja prefix={`${prefix}-c1`} />
          </defs>
          <line x1="28" y1="0" x2="28" y2="96" stroke="#d1d5db" strokeWidth="1" opacity="0.85" />
          <circle cx="28" cy="34" r="4" fill={`url(#${prefix}-c1-perla)`} />
          <EsferaRojaFacetada cx={28} cy={122} r={22} prefix={`${prefix}-c1`} />
        </svg>
      </div>

      {/* Tramo centro-izquierdo: Perlas (x=365) */}
      <div
        className="deco-festiva__colgante deco-festiva__colgante--2"
        style={{ left: '29.0833%', width: '2.6667%' }}
      >
        <svg viewBox="0 0 32 160" className="deco-festiva__colgante-svg" aria-hidden="true">
          <defs>
            <GradientePerla id={`${prefix}-c2-perla`} />
          </defs>
          <line x1="16" y1="0" x2="16" y2="142" stroke="#d1d5db" strokeWidth="0.95" opacity="0.8" />
          <circle cx="16" cy="48" r="4" fill={`url(#${prefix}-c2-perla)`} />
          <circle cx="16" cy="86" r="5.5" fill={`url(#${prefix}-c2-perla)`} />
          <circle cx="16" cy="116" r="4.2" fill={`url(#${prefix}-c2-perla)`} />
          <circle cx="16" cy="142" r="12" fill={`url(#${prefix}-c2-perla)`} />
        </svg>
      </div>

      {/* Tramo centro-izquierdo: Bayas (x=430) */}
      <div
        className="deco-festiva__colgante deco-festiva__colgante--3"
        style={{ left: '34.6667%', width: '2.3333%' }}
      >
        <svg viewBox="0 0 28 132" className="deco-festiva__colgante-svg" aria-hidden="true">
          <defs>
            <GradienteBaya id={`${prefix}-c3-baya`} />
          </defs>
          <line x1="14" y1="0" x2="14" y2="122" stroke="#d1d5db" strokeWidth="0.9" opacity="0.8" />
          <circle cx="14" cy="42" r="3.2" fill={`url(#${prefix}-c3-baya)`} />
          <RacimoBayas cx={14} cy={96} escala={0.92} gradBaya={`${prefix}-c3-baya`} />
          <circle cx="14" cy="122" r="3.4" fill={`url(#${prefix}-c3-baya)`} />
        </svg>
      </div>

      {/* Tramo centro-derecho: Bayas (x=760) */}
      <div
        className="deco-festiva__colgante deco-festiva__colgante--4"
        style={{ left: '62.1667%', width: '2.3333%' }}
      >
        <svg viewBox="0 0 28 130" className="deco-festiva__colgante-svg" aria-hidden="true">
          <defs>
            <GradienteBaya id={`${prefix}-c4-baya`} />
          </defs>
          <line x1="14" y1="0" x2="14" y2="120" stroke="#d1d5db" strokeWidth="0.9" opacity="0.8" />
          <circle cx="14" cy="42" r="3.2" fill={`url(#${prefix}-c4-baya)`} />
          <RacimoBayas cx={14} cy={94} escala={0.92} gradBaya={`${prefix}-c4-baya`} />
          <circle cx="14" cy="120" r="3.4" fill={`url(#${prefix}-c4-baya)`} />
        </svg>
      </div>

      {/* Tramo centro-derecho: Esfera roja (x=835) */}
      <div
        className="deco-festiva__colgante deco-festiva__colgante--esfera-2"
        style={{ left: '67.25%', width: '4.6667%' }}
      >
        <svg viewBox="0 0 56 154" className="deco-festiva__colgante-svg" aria-hidden="true">
          <defs>
            <GradientePerla id={`${prefix}-c5-perla`} />
            <GradientesEsferaRoja prefix={`${prefix}-c5`} />
          </defs>
          <line x1="28" y1="0" x2="28" y2="100" stroke="#d1d5db" strokeWidth="1" opacity="0.85" />
          <circle cx="28" cy="38" r="4" fill={`url(#${prefix}-c5-perla)`} />
          <EsferaRojaFacetada cx={28} cy={126} r={22} prefix={`${prefix}-c5`} />
        </svg>
      </div>

      {/* Tramo centro-derecho: Perlas (x=900) */}
      <div
        className="deco-festiva__colgante deco-festiva__colgante--5"
        style={{ left: '73.6667%', width: '2.6667%' }}
      >
        <svg viewBox="0 0 32 156" className="deco-festiva__colgante-svg" aria-hidden="true">
          <defs>
            <GradientePerla id={`${prefix}-c6-perla`} />
          </defs>
          <line x1="16" y1="0" x2="16" y2="138" stroke="#d1d5db" strokeWidth="0.95" opacity="0.8" />
          <circle cx="16" cy="46" r="4" fill={`url(#${prefix}-c6-perla)`} />
          <circle cx="16" cy="84" r="5.5" fill={`url(#${prefix}-c6-perla)`} />
          <circle cx="16" cy="112" r="4.2" fill={`url(#${prefix}-c6-perla)`} />
          <circle cx="16" cy="138" r="12" fill={`url(#${prefix}-c6-perla)`} />
        </svg>
      </div>

      {/* Luces cálidas centrales en CSS puro */}
      {LUCES_CENTRALES.map((luz) => (
        <span
          key={luz.id}
          className="deco-festiva__luz-dot"
          style={{
            left: `${((luz.cx - luz.r) / 1200) * 100}%`,
            top: `${((luz.cy - luz.r) / 175) * 100}%`,
            width: `${((luz.r * 2) / 1200) * 100}%`,
            aspectRatio: '1 / 1',
            animationDelay: luz.delay,
          }}
        />
      ))}
    </div>
  );
});

export const GorroNavideno = memo(function GorroNavideno() {
  const reactId = useId();
  const uid = sanitizeId(reactId);

  return (
    <svg viewBox="0 0 88 54" className="deco-festiva__accesorio-svg" aria-hidden="true">
      <defs>
        <linearGradient id={`gorro-rojo-${uid}`} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#ef4444" />
          <stop offset="55%" stopColor="#c81e2b" />
          <stop offset="100%" stopColor="#881322" />
        </linearGradient>
        <linearGradient id={`gorro-blanco-${uid}`} x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#ffffff" />
          <stop offset="100%" stopColor="#e5e7eb" />
        </linearGradient>
      </defs>

      <path
        d="M 28 38 C 24 14, 48 4, 68 18 C 52 10, 26 12, 14 23 C 10 26, 8 24, 10 20 C 18 6, 48 1, 68 16 C 74 21, 77 29, 77 38 Z"
        fill={`url(#gorro-rojo-${uid})`}
      />
      <path d="M 32 37 C 34 21, 51 15, 72 26 C 75 29, 76 34, 76 37 Z" fill="#7f1d1d" opacity="0.22" />
      <path d="M 41 12 C 51 10, 61 14, 67 22" fill="none" stroke="#fecaca" strokeWidth="2.5" strokeLinecap="round" opacity="0.45" />

      <g>
        <circle cx="11" cy="24" r="7.2" fill={`url(#gorro-blanco-${uid})`} stroke="#d1d5db" strokeWidth="0.8" />
        <circle cx="9.2" cy="22" r="2.2" fill="#ffffff" opacity="0.85" />
      </g>

      <rect x="24" y="34" width="56" height="12" rx="6" fill={`url(#gorro-blanco-${uid})`} stroke="#d1d5db" strokeWidth="0.9" />
      <circle cx="32" cy="39" r="3.5" fill="#ffffff" opacity="0.85" />
      <circle cx="44" cy="38.5" r="3.8" fill="#ffffff" opacity="0.85" />
      <circle cx="57" cy="39" r="3.6" fill="#ffffff" opacity="0.85" />
      <circle cx="70" cy="38.8" r="3.5" fill="#ffffff" opacity="0.85" />
    </svg>
  );
});

export const EstrellaEstela = memo(function EstrellaEstela({ tipo = 'cuatro', size = 10, color = '#fde047' }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      {tipo === 'cuatro' ? (
        <path
          d="M12 1 L14.6 9.4 L23 12 L14.6 14.6 L12 23 L9.4 14.6 L1 12 L9.4 9.4 Z"
          fill={color}
        />
      ) : (
        <path
          d="M12 1.8 L14.9 8.7 L22.4 9.2 L16.6 14 L18.4 21.3 L12 17.3 L5.6 21.3 L7.4 14 L1.6 9.2 L9.1 8.7 Z"
          fill={color}
        />
      )}
    </svg>
  );
});
