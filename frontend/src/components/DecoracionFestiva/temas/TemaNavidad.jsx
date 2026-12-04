import { memo, useId, useMemo } from 'react';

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

const BrotePino = memo(function BrotePino({
  x,
  y,
  angle = 0,
  length = 110,
  scale = 1,
  oscuro = false,
  gradId,
}) {
  const paresAgujas = useMemo(() => {
    const numPares = Math.max(8, Math.round(length / 5.5));
    const items = [];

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

      items.push({
        id: `ag-${i}`,
        up: `M ${px} ${-ancho * 0.4} Q ${midUpX} ${midUpY - ancho * 0.7} ${tipUpX} ${tipUpY} Q ${midUpX + ancho} ${midUpY + ancho * 0.6} ${px + ancho} ${ancho * 0.3} Z`,
        dn: `M ${px} ${ancho * 0.4} Q ${midDnX} ${midDnY + ancho * 0.7} ${tipDnX} ${tipDnY} Q ${midDnX + ancho} ${midDnY - ancho * 0.6} ${px + ancho} ${-ancho * 0.3} Z`,
      });
    }

    return items;
  }, [length, scale]);

  const opacidad = oscuro ? 0.88 : 0.96;

  return (
    <g transform={`translate(${x}, ${y}) rotate(${angle})`}>
      <line
        x1="0"
        y1="0"
        x2={length}
        y2="0"
        stroke={oscuro ? '#241a10' : '#3a2918'}
        strokeWidth={2.4 * scale}
        strokeLinecap="round"
      />
      {paresAgujas.map((par) => (
        <g key={par.id}>
          <path d={par.up} fill={`url(#${gradId})`} opacity={opacidad} />
          <path d={par.dn} fill={`url(#${gradId})`} opacity={opacidad} />
        </g>
      ))}
      <g>
        <path
          d={`M ${length - 2} -1.5 Q ${length + 9 * scale} -4 ${length + 17 * scale} -2.5 Q ${length + 8 * scale} 0 ${length - 1} 1 Z`}
          fill={`url(#${gradId})`}
        />
        <path
          d={`M ${length - 2} 1.5 Q ${length + 9 * scale} 4 ${length + 17 * scale} 2.5 Q ${length + 8 * scale} 0 ${length - 1} -1 Z`}
          fill={`url(#${gradId})`}
        />
        <path
          d={`M ${length - 1} -1 Q ${length + 11 * scale} 0 ${length + 20 * scale} 0 Q ${length + 11 * scale} 1.4 ${length - 1} 1 Z`}
          fill={`url(#${gradId})`}
        />
      </g>
    </g>
  );
});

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

const EsferaRojaFacetada = memo(function EsferaRojaFacetada({ cx, cy, r = 24, prefix, uid }) {
  const clipId = `${prefix}-rf-clip-${uid}`;

  const celdas = useMemo(() => {
    const lista = [];
    const paso = r * 0.28;
    let idx = 0;
    for (let gx = -r; gx <= r; gx += paso) {
      for (let gy = -r; gy <= r; gy += paso) {
        const dist = Math.hypot(gx + r * 0.28, gy + r * 0.28) / (r * 1.6);
        const factor = idx % 3 === 0 ? 1.25 : idx % 2 === 0 ? 0.75 : 0.45;
        const op = Math.max(0, 0.28 - dist * 0.24) * factor;
        if (op > 0.03) {
          lista.push({
            id: `cel-${idx}`,
            x: cx + gx,
            y: cy + gy,
            size: paso - 0.6,
            fill: dist < 0.48 ? '#ff9999' : '#ff4d4d',
            opacity: op.toFixed(2),
          });
        }
        idx++;
      }
    }
    return lista;
  }, [cx, cy, r]);

  return (
    <g>
      <defs>
        <clipPath id={clipId}>
          <circle cx={cx} cy={cy} r={r} />
        </clipPath>
      </defs>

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
      <g clipPath={`url(#${clipId})`}>
        {celdas.map((c) => (
          <rect
            key={c.id}
            x={c.x}
            y={c.y}
            width={c.size}
            height={c.size}
            fill={c.fill}
            opacity={c.opacity}
          />
        ))}
      </g>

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

const NavidadDefs = memo(function NavidadDefs({ prefix }) {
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
      <radialGradient id={`${prefix}-perla`} cx="34%" cy="30%" r="68%" fx="28%" fy="26%">
        <stop offset="0%" stopColor="#ffffff" />
        <stop offset="28%" stopColor="#ece6d8" />
        <stop offset="68%" stopColor="#aba28e" />
        <stop offset="100%" stopColor="#5e5749" />
      </radialGradient>
      <radialGradient id={`${prefix}-rojo`} cx="35%" cy="30%" r="72%" fx="28%" fy="25%">
        <stop offset="0%" stopColor="#ff6b6b" />
        <stop offset="32%" stopColor="#dc1420" />
        <stop offset="72%" stopColor="#990810" />
        <stop offset="100%" stopColor="#4a0206" />
      </radialGradient>
      <radialGradient id={`${prefix}-baya`} cx="32%" cy="28%" r="68%">
        <stop offset="0%" stopColor="#ff9494" />
        <stop offset="35%" stopColor="#db1422" />
        <stop offset="80%" stopColor="#8a0610" />
        <stop offset="100%" stopColor="#4d0208" />
      </radialGradient>
      <linearGradient id={`${prefix}-plata`} x1="0%" y1="0%" x2="100%" y2="0%">
        <stop offset="0%" stopColor="#9ca3af" />
        <stop offset="35%" stopColor="#f9fafb" />
        <stop offset="65%" stopColor="#cbd5e1" />
        <stop offset="100%" stopColor="#64748b" />
      </linearGradient>
      <radialGradient id={`${prefix}-luz`} cx="50%" cy="50%" r="50%">
        <stop offset="0%" stopColor="#ffffff" stopOpacity="1" />
        <stop offset="32%" stopColor="#fef08a" stopOpacity="0.88" />
        <stop offset="100%" stopColor="#fde047" stopOpacity="0" />
      </radialGradient>
    </defs>
  );
});

export const AlaNavidad = memo(function AlaNavidad({ lado = 'izq' }) {
  const reactId = useId();
  const prefix = `nav-ala-${lado}-${sanitizeId(reactId)}`;
  const esDer = lado === 'der';

  return (
    <svg
      width="560"
      height="260"
      viewBox="0 0 560 260"
      className={`deco-festiva__ala-svg ${esDer ? 'deco-festiva__ala-svg--flip' : ''}`}
      aria-hidden="true"
    >
      <NavidadDefs prefix={prefix} />

      {/* Colgantes de perlas champagne, bayas rojas y esferas rojas facetadas */}
      <g className="deco-festiva__colgante deco-festiva__colgante--1">
        <line x1="16" y1="0" x2="16" y2="212" stroke="#9ca3af" strokeWidth="0.9" opacity="0.7" />
        {PERLAS_TUPIDAS_Y.map((p) => (
          <circle key={p.id} cx="16" cy={p.y} r="5.1" fill={`url(#${prefix}-perla)`} />
        ))}
      </g>

      <g className="deco-festiva__colgante deco-festiva__colgante--2">
        <line x1="48" y1="0" x2="48" y2="228" stroke="#9ca3af" strokeWidth="1" opacity="0.85" />
        <circle cx="48" cy="48" r="8.8" fill={`url(#${prefix}-perla)`} />
        <circle cx="48" cy="114" r="5" fill={`url(#${prefix}-perla)`} />
        <circle cx="48" cy="154" r="4.2" fill={`url(#${prefix}-perla)`} />
        <circle cx="48" cy="192" r="7.5" fill={`url(#${prefix}-perla)`} />
        <circle cx="48" cy="228" r="13.5" fill={`url(#${prefix}-perla)`} />
      </g>

      <g className="deco-festiva__colgante deco-festiva__colgante--3">
        <line x1="82" y1="0" x2="82" y2="202" stroke="#9ca3af" strokeWidth="0.95" opacity="0.85" />
        <circle cx="82" cy="104" r="3.6" fill={`url(#${prefix}-baya)`} />
        <RacimoBayas cx={82} cy={162} escala={0.95} gradBaya={`${prefix}-baya`} />
        <circle cx="82" cy="202" r="3.8" fill={`url(#${prefix}-baya)`} />
      </g>

      <g className="deco-festiva__colgante deco-festiva__colgante--4">
        <line x1="112" y1="0" x2="112" y2="120" stroke="#9ca3af" strokeWidth="0.85" opacity="0.65" />
        {PERLAS_CORTAS_Y.map((p) => (
          <circle key={p.id} cx="112" cy={p.y} r="3.7" fill={`url(#${prefix}-perla)`} />
        ))}
      </g>

      <g className="deco-festiva__colgante deco-festiva__colgante--esfera">
        <line x1="158" y1="48" x2="158" y2="96" stroke="#d1d5db" strokeWidth="1" opacity="0.9" />
        <EsferaRojaFacetada cx={158} cy={124} r={25} prefix={prefix} uid="1" />
      </g>

      <g className="deco-festiva__colgante deco-festiva__colgante--5">
        <line x1="216" y1="0" x2="216" y2="126" stroke="#9ca3af" strokeWidth="0.9" opacity="0.8" />
        <circle cx="216" cy="64" r="3.6" fill={`url(#${prefix}-perla)`} />
        <circle cx="216" cy="94" r="4.8" fill={`url(#${prefix}-perla)`} />
        <circle cx="216" cy="126" r="8.2" fill={`url(#${prefix}-perla)`} />
      </g>

      <g className="deco-festiva__colgante deco-festiva__colgante--2">
        <line x1="268" y1="0" x2="268" y2="146" stroke="#9ca3af" strokeWidth="0.9" opacity="0.8" />
        <RacimoBayas cx={268} cy={112} escala={0.88} gradBaya={`${prefix}-baya`} />
        <circle cx="268" cy="146" r="3.5" fill={`url(#${prefix}-baya)`} />
      </g>

      <g className="deco-festiva__colgante deco-festiva__colgante--4">
        <line x1="312" y1="0" x2="312" y2="104" stroke="#9ca3af" strokeWidth="0.85" opacity="0.65" />
        {PERLAS_MEDIAS_Y.map((p) => (
          <circle key={p.id} cx="312" cy={p.y} r="3.4" fill={`url(#${prefix}-perla)`} />
        ))}
      </g>

      <g className="deco-festiva__colgante deco-festiva__colgante--3">
        <line x1="362" y1="36" x2="362" y2="86" stroke="#d1d5db" strokeWidth="1" opacity="0.9" />
        <EsferaRojaFacetada cx={362} cy={108} r={20} prefix={prefix} uid="2" />
      </g>

      <g className="deco-festiva__colgante deco-festiva__colgante--5">
        <line x1="428" y1="0" x2="428" y2="116" stroke="#9ca3af" strokeWidth="0.9" opacity="0.8" />
        <circle cx="428" cy="56" r="3.6" fill={`url(#${prefix}-perla)`} />
        <circle cx="428" cy="86" r="4.8" fill={`url(#${prefix}-perla)`} />
        <circle cx="428" cy="116" r="8.5" fill={`url(#${prefix}-perla)`} />
      </g>

      <g className="deco-festiva__colgante deco-festiva__colgante--2">
        <line x1="488" y1="0" x2="488" y2="132" stroke="#9ca3af" strokeWidth="0.9" opacity="0.8" />
        <RacimoBayas cx={488} cy={100} escala={0.88} gradBaya={`${prefix}-baya`} />
        <circle cx="488" cy="132" r="3.4" fill={`url(#${prefix}-baya)`} />
      </g>

      {/* Ramas de abeto oscuras (fondo) */}
      <g>
        <BrotePino x={-12} y={-6}  angle={18} length={168} scale={1.08} oscuro gradId={`${prefix}-pino-osc`} />
        <BrotePino x={-8}  y={4}   angle={52} length={138} scale={1.0}  oscuro gradId={`${prefix}-pino-osc`} />
        <BrotePino x={-6}  y={18}  angle={82} length={120} scale={0.95} oscuro gradId={`${prefix}-pino-osc`} />
        <BrotePino x={54}  y={-10} angle={38} length={130} scale={0.96} oscuro gradId={`${prefix}-pino-osc`} />
        <BrotePino x={118} y={-10} angle={26} length={136} scale={0.94} oscuro gradId={`${prefix}-pino-osc`} />
        <BrotePino x={188} y={-10} angle={22} length={140} scale={0.94} oscuro gradId={`${prefix}-pino-osc`} />
        <BrotePino x={252} y={-10} angle={34} length={122} scale={0.9}  oscuro gradId={`${prefix}-pino-osc`} />
        <BrotePino x={306} y={-10} angle={18} length={132} scale={0.9}  oscuro gradId={`${prefix}-pino-osc`} />
        <BrotePino x={378} y={-10} angle={26} length={126} scale={0.88} oscuro gradId={`${prefix}-pino-osc`} />
        <BrotePino x={442} y={-10} angle={16} length={118} scale={0.86} oscuro gradId={`${prefix}-pino-osc`} />
      </g>

      {/* Ramas de abeto verde brillante (primer plano) */}
      <g>
        <BrotePino x={-6}  y={-4} angle={8}  length={152} scale={1.02} gradId={`${prefix}-pino-vivo`} />
        <BrotePino x={-6}  y={10} angle={36} length={126} scale={0.98} gradId={`${prefix}-pino-vivo`} />
        <BrotePino x={2}   y={26} angle={72} length={104} scale={0.92} gradId={`${prefix}-pino-vivo`} />
        <BrotePino x={68}  y={-6} angle={58} length={96}  scale={0.9}  gradId={`${prefix}-pino-vivo`} />
        <BrotePino x={96}  y={-8} angle={15} length={142} scale={0.96} gradId={`${prefix}-pino-vivo`} />
        <BrotePino x={148} y={-6} angle={48} length={88}  scale={0.88} gradId={`${prefix}-pino-vivo`} />
        <BrotePino x={198} y={-8} angle={28} length={118} scale={0.92} gradId={`${prefix}-pino-vivo`} />
        <BrotePino x={244} y={-6} angle={12} length={134} scale={0.92} gradId={`${prefix}-pino-vivo`} />
        <BrotePino x={294} y={-6} angle={44} length={86}  scale={0.86} gradId={`${prefix}-pino-vivo`} />
        <BrotePino x={336} y={-8} angle={20} length={118} scale={0.88} gradId={`${prefix}-pino-vivo`} />
        <BrotePino x={404} y={-6} angle={36} length={92}  scale={0.84} gradId={`${prefix}-pino-vivo`} />
        <BrotePino x={450} y={-8} angle={14} length={108} scale={0.82} gradId={`${prefix}-pino-vivo`} />
      </g>

      {/* Detalles frontales y luces cálidas */}
      <RacimoBayas cx={82} cy={56} escala={1.0} gradBaya={`${prefix}-baya`} />
      <circle cx="136" cy="46" r="11.5" fill={`url(#${prefix}-perla)`} />
      <circle cx="62" cy="94" r="5.5" fill={`url(#${prefix}-perla)`} />
      <RacimoBayas cx={268} cy={46} escala={0.92} gradBaya={`${prefix}-baya`} />
      <circle cx="332" cy="36" r="9.5" fill={`url(#${prefix}-perla)`} />
      <RacimoBayas cx={434} cy={38} escala={0.88} gradBaya={`${prefix}-baya`} />

      {LUCES_ALA.map((luz) => (
        <g key={luz.id} className="deco-festiva__destello" style={{ animationDelay: luz.delay }}>
          <circle cx={luz.cx} cy={luz.cy} r={luz.r} fill={`url(#${prefix}-luz)`} />
          <circle cx={luz.cx} cy={luz.cy} r={2.5} fill="#ffffff" />
        </g>
      ))}
    </svg>
  );
});

/**
 * Esferas y colgantes centrales sin ramas (esquivan logo izquierdo, logo ACOTMA, avatar
 * y toda la zona del menú desplegable de perfil x >= 918 en el contenedor de 1200px).
 */
export const ColgantesCentralesNavidad = memo(function ColgantesCentralesNavidad() {
  const reactId = useId();
  const prefix = `nav-cen-${sanitizeId(reactId)}`;

  return (
    <svg
      viewBox="0 0 1200 175"
      className="deco-festiva__centro-svg"
      preserveAspectRatio="xMidYMin meet"
      aria-hidden="true"
    >
      <NavidadDefs prefix={prefix} />

      {/* Tramo centro-izquierdo (entre botón regresar + logo STM y logo ACOTMA) */}
      <g className="deco-festiva__colgante deco-festiva__colgante--esfera">
        <line x1="285" y1="0" x2="285" y2="96" stroke="#d1d5db" strokeWidth="1" opacity="0.85" />
        <circle cx="285" cy="34" r="4" fill={`url(#${prefix}-perla)`} />
        <EsferaRojaFacetada cx={285} cy={122} r={22} prefix={prefix} uid="c1" />
      </g>

      <g className="deco-festiva__colgante deco-festiva__colgante--2">
        <line x1="365" y1="0" x2="365" y2="142" stroke="#d1d5db" strokeWidth="0.95" opacity="0.8" />
        <circle cx="365" cy="48" r="4" fill={`url(#${prefix}-perla)`} />
        <circle cx="365" cy="86" r="5.5" fill={`url(#${prefix}-perla)`} />
        <circle cx="365" cy="116" r="4.2" fill={`url(#${prefix}-perla)`} />
        <circle cx="365" cy="142" r="12" fill={`url(#${prefix}-perla)`} />
      </g>

      <g className="deco-festiva__colgante deco-festiva__colgante--3">
        <line x1="430" y1="0" x2="430" y2="122" stroke="#d1d5db" strokeWidth="0.9" opacity="0.8" />
        <circle cx="430" cy="42" r="3.2" fill={`url(#${prefix}-baya)`} />
        <RacimoBayas cx={430} cy={96} escala={0.92} gradBaya={`${prefix}-baya`} />
        <circle cx="430" cy="122" r="3.4" fill={`url(#${prefix}-baya)`} />
      </g>

      {/* Tramo centro-derecho (entre logo ACOTMA y el menú desplegable del avatar) */}
      <g className="deco-festiva__colgante deco-festiva__colgante--4">
        <line x1="760" y1="0" x2="760" y2="120" stroke="#d1d5db" strokeWidth="0.9" opacity="0.8" />
        <circle cx="760" cy="42" r="3.2" fill={`url(#${prefix}-baya)`} />
        <RacimoBayas cx={760} cy={94} escala={0.92} gradBaya={`${prefix}-baya`} />
        <circle cx="760" cy="120" r="3.4" fill={`url(#${prefix}-baya)`} />
      </g>

      <g className="deco-festiva__colgante deco-festiva__colgante--esfera">
        <line x1="835" y1="0" x2="835" y2="100" stroke="#d1d5db" strokeWidth="1" opacity="0.85" />
        <circle cx="835" cy="38" r="4" fill={`url(#${prefix}-perla)`} />
        <EsferaRojaFacetada cx={835} cy={126} r={22} prefix={prefix} uid="c2" />
      </g>

      <g className="deco-festiva__colgante deco-festiva__colgante--5">
        <line x1="900" y1="0" x2="900" y2="138" stroke="#d1d5db" strokeWidth="0.95" opacity="0.8" />
        <circle cx="900" cy="46" r="4" fill={`url(#${prefix}-perla)`} />
        <circle cx="900" cy="84" r="5.5" fill={`url(#${prefix}-perla)`} />
        <circle cx="900" cy="112" r="4.2" fill={`url(#${prefix}-perla)`} />
        <circle cx="900" cy="138" r="12" fill={`url(#${prefix}-perla)`} />
      </g>

      {LUCES_CENTRALES.map((luz) => (
        <g key={luz.id} className="deco-festiva__destello" style={{ animationDelay: luz.delay }}>
          <circle cx={luz.cx} cy={luz.cy} r={luz.r} fill={`url(#${prefix}-luz)`} />
          <circle cx={luz.cx} cy={luz.cy} r={2.2} fill="#ffffff" />
        </g>
      ))}
    </svg>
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

      <g className="deco-festiva__pompon">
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
