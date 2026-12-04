import { memo, useState } from 'react';

/**
 * Vehículo institucional animado sobre el banner superior.
 * Reutilizable por cualquier festividad: recibe su accesorio superior (ej. gorro navideño,
 * corazón, flores de cempasúchil) y sus partículas de estela desde el tema activo.
 */
const VehiculoFestivo = memo(function VehiculoFestivo({
  imagenSrc = '',
  duracionSegundos = 15,
  AccesorioComponente = null,
  ParticulaEstelaComponente = null,
  particulasEstela = [],
  faroColor = 'rgba(254, 240, 138, 0.88)',
  mostrarFaro = true,
}) {
  const [imagenCargada, setImagenCargada] = useState(true);

  if (!imagenCargada || !imagenSrc) {
    return null;
  }

  return (
    <div className="deco-festiva__carril">
      <div
        className="deco-festiva__unidad"
        style={{ '--deco-bus-duracion': `${duracionSegundos}s` }}
      >
        {ParticulaEstelaComponente && particulasEstela.length > 0 && (
          <div className="deco-festiva__estela">
            {particulasEstela.map((particula) => (
              <span
                key={particula.id}
                className="deco-festiva__particula"
                style={{
                  bottom: `${particula.bottom}px`,
                  right: `${particula.right}px`,
                  animationDuration: particula.dur,
                  animationDelay: particula.delay,
                  '--estela-dy': particula.dy,
                  '--estela-glow': particula.glow || 'rgba(254, 240, 138, 0.9)',
                }}
              >
                <ParticulaEstelaComponente {...particula} />
              </span>
            ))}
          </div>
        )}

        {AccesorioComponente && (
          <div className="deco-festiva__accesorio">
            <AccesorioComponente />
          </div>
        )}

        <img
          src={imagenSrc}
          alt=""
          className="deco-festiva__bus"
          draggable="false"
          onError={() => setImagenCargada(false)}
        />

        {mostrarFaro && (
          <span
            className="deco-festiva__faro"
            style={{ '--deco-faro-color': faroColor }}
          />
        )}
      </div>
    </div>
  );
});

export default VehiculoFestivo;
