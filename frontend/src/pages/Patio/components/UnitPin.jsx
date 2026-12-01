// components/UnitPin.jsx
import React from 'react';

const FLEET_COLORS = {
  urbanuss: '#dc2626',
  zafiro: '#16a34a',
  vagoneta: '#4b7a3e',
  orion: '#14532d',
};

const toNum = (v) => (typeof v === 'number' ? v : Number.parseFloat(v) || 0);

const UnitPin = ({ unit, coords, angle, details, isHovered, onMouseEnter, onMouseLeave }) => {
  if (!coords) return null;
  const { top, left } = coords;
  const showTooltipBelow = coords && toNum(coords.top) < 18;
  const isDispatched = Boolean(unit?.hora_real_salida_patio && String(unit.hora_real_salida_patio).trim() !== '');

  const isAnimating = Boolean(unit.phase);
  const rotation = angle || 0;

  let scale = 1;
  let opacity = unit.opacity ?? 1;

  if (unit.transitionState === 'exiting' && !unit.phase) {
    scale = 0.3;
    opacity = 0;
  } else if (unit.transitionState === 'entering' && !unit.phase) {
    scale = 0.3;
    opacity = 0;
  }

  const transformStyle = `translate(-50%, -50%) scale(${scale}) rotate(${rotation}deg)`;

  const transitionStyle = isAnimating
    ? 'none'
    : `top 0.8s cubic-bezier(0.25, 0.8, 0.25, 1),
       left 0.8s cubic-bezier(0.25, 0.8, 0.25, 1),
       opacity 0.4s ease`;

  const isManto = unit.estatus === 'mantenimiento';
  const fleetColor = FLEET_COLORS[unit.fleetId] || '#dc2626';
  const eco = String(unit.numero_eco || '');
  const fontSize = eco.length >= 4 ? '5.8px' : eco.length === 3 ? '6.8px' : '7.4px';

  return (
    <div
      className={`unit-badge status-${unit.estatus} state-${unit.transitionState} ${isHovered ? 'hover-active' : ''}`}
      style={{
        top: top,
        left: left,
        transform: transformStyle,
        transformOrigin: 'center center',
        opacity: opacity,
        transition: transitionStyle,
        willChange: isAnimating ? 'transform, top, left' : 'auto',
      }}
      onMouseEnter={() => onMouseEnter(unit.numero_eco, unit.estatus)}
      onMouseLeave={onMouseLeave}
    >
      <div className="bus-vehicle-container">
        <svg
          className="bus-svg"
          width="17"
          height="34"
          viewBox="0 0 17 34"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
        >
          {/* Espejos retrovisores alargados en ángulo frontal (como en la foto de referencia) */}
          <path d="M 0.5 4.5 C 0.2 2.8 1 2.2 2.2 2.6 L 2.8 4.8 Z" fill="#1e293b" />
          <path d="M 16.5 4.5 C 16.8 2.8 16 2.2 14.8 2.6 L 14.2 4.8 Z" fill="#1e293b" />

          {/* Arcos de rueda / llantas laterales */}
          <rect x="0.8" y="7" width="1.1" height="4.2" rx="0.5" fill="#0f172a" />
          <rect x="15.1" y="7" width="1.1" height="4.2" rx="0.5" fill="#0f172a" />
          <rect x="0.8" y="23" width="1.1" height="4.2" rx="0.5" fill="#0f172a" />
          <rect x="15.1" y="23" width="1.1" height="4.2" rx="0.5" fill="#0f172a" />

          {/* Carrocería principal (color de flota) */}
          <rect
            x="1.5"
            y="1"
            width="14"
            height="31.5"
            rx="3.5"
            fill={fleetColor}
            stroke="#ffffff"
            strokeWidth="0.8"
          />

          {/* Parabrisas frontal aerodinámico curvado oscuro con reflejo */}
          <path d="M 2.4 5.2 C 4.5 2.4 12.5 2.4 14.6 5.2 L 14 7.6 C 12 5.8 5 5.8 3 7.6 Z" fill="#0f172a" />
          <path d="M 4 4.8 C 6.5 3.5 10.5 3.5 13 4.8" stroke="rgba(255,255,255,0.45)" strokeWidth="0.5" strokeLinecap="round" />

          {/* Franja de ventanillas laterales continuas */}
          <rect x="2" y="7.5" width="0.7" height="22.5" rx="0.35" fill="#0f172a" opacity="0.9" />
          <rect x="14.3" y="7.5" width="0.7" height="22.5" rx="0.35" fill="#0f172a" opacity="0.9" />

          {/* Ranuras longitudinales de canalización del toldo (como en la foto de referencia) */}
          <line x1="4.5" y1="8" x2="4.5" y2="28" stroke="rgba(0,0,0,0.22)" strokeWidth="0.5" />
          <line x1="6.5" y1="8" x2="6.5" y2="28" stroke="rgba(255,255,255,0.25)" strokeWidth="0.5" />
          <line x1="10.5" y1="8" x2="10.5" y2="28" stroke="rgba(255,255,255,0.25)" strokeWidth="0.5" />
          <line x1="12.5" y1="8" x2="12.5" y2="28" stroke="rgba(0,0,0,0.22)" strokeWidth="0.5" />

          {/* Escotilla de techo delantera (como en la foto) */}
          <rect x="5" y="7.8" width="7" height="2.2" rx="0.6" fill="rgba(0,0,0,0.18)" stroke="rgba(255,255,255,0.3)" strokeWidth="0.4" />

          {/* Escotilla de techo trasera (como en la foto) */}
          <rect x="5" y="27" width="7" height="2.2" rx="0.6" fill="rgba(0,0,0,0.18)" stroke="rgba(255,255,255,0.3)" strokeWidth="0.4" />

          {/* Ventana trasera / medallón */}
          <rect x="3.5" y="30.2" width="10" height="0.9" rx="0.4" fill="#0f172a" />

          {/* Calaveras traseras en esquinas (curvadas como en la foto de referencia) */}
          <path d="M 2 30.6 C 2 31.6 3 32 4.2 32 L 4.2 30.4 Z" fill="#ef4444" />
          <path d="M 15 30.6 C 15 31.6 14 32 12.8 32 L 12.8 30.4 Z" fill="#ef4444" />
        </svg>

        {/* Cuadro de alto contraste ampliado con número económico ultra legible */}
        <div
          className={`bus-eco-box ${isManto ? 'manto-box' : ''}`}
          style={{ fontSize }}
        >
          {eco}
        </div>
      </div>

      {isHovered && (
        <div className={`unit-hover-tooltip shadow-lg ${showTooltipBelow ? 'tooltip-below' : ''}`}>
          <div className="tooltip-header-row">
            <span className="tooltip-eco-title">Eco {unit.numero_eco}</span>
            <span className={`tooltip-status-pill badge-${unit.estatus}`}>
              {unit.estatus === 'reserva'
                ? 'En Base'
                : unit.estatus === 'mantenimiento'
                  ? 'Mantenimiento'
                  : !isDispatched
                    ? 'Por Despachar'
                    : 'En Operación'}
            </span>
          </div>
          <div className="tooltip-body-content">
            {details ? (
              <>
                {(details.falla || details.falla_reportada || details.motivo) && (
                  <div className="tooltip-info-item warning-text">
                    <span className="lbl">Falla:</span>
                    <span className="val">{details.falla || details.falla_reportada || details.motivo}</span>
                  </div>
                )}
                <div className="tooltip-info-item">
                  <span className="lbl">Conductor:</span>
                  <span className="val">{details.nombre_conductor || 'No asignado'}</span>
                </div>
                <div className="tooltip-info-item">
                  <span className="lbl">Ruta:</span>
                  <span className="val">{details.ruta || 'Sin ruta'}</span>
                </div>
                <div className="tooltip-info-item">
                  <span className="lbl">Tarjetón:</span>
                  <span className="val">{details.numero_tarjeton || 'S/T'}</span>
                </div>
              </>
            ) : (
              <div className="tooltip-loading-text">Cargando detalles...</div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default React.memo(UnitPin);
