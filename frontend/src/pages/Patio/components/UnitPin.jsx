// components/UnitPin.jsx
import React from 'react';

const UnitPin = ({ unit, coords, angle, details, isHovered, onMouseEnter, onMouseLeave }) => {
  if (!coords) return null;
  const { top, left } = coords;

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

  // Cuando la unidad se mueve mediante requestAnimationFrame (unit.phase activo),
  // transition DEBE ser 'none' para que la interpolación por frame sea 100% fluida
  // y no pelee con el motor de transiciones CSS del navegador.
  const transitionStyle = isAnimating
    ? 'none'
    : `top 0.8s cubic-bezier(0.25, 0.8, 0.25, 1),
       left 0.8s cubic-bezier(0.25, 0.8, 0.25, 1),
       opacity 0.4s ease`;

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
      <div className="vehicle-shape" />
      <span className="eco-label-bubble shadow-sm">{unit.numero_eco}</span>

      {isHovered && (
        <div className="unit-hover-tooltip shadow-lg">
          <div className="tooltip-header-row">
            <span className="tooltip-eco-title">Eco {unit.numero_eco}</span>
            <span className={`tooltip-status-pill badge-${unit.estatus}`}>
              {unit.estatus === 'reserva' ? 'En Base' :
               unit.estatus === 'mantenimiento' ? 'Mantenimiento' : 'En Operación'}
            </span>
          </div>
          <div className="tooltip-body-content">
            {details ? (
              <>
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
                {details.falla && (
                  <div className="tooltip-info-item warning-text">
                    <span className="lbl">Falla:</span>
                    <span className="val">{details.falla}</span>
                  </div>
                )}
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
