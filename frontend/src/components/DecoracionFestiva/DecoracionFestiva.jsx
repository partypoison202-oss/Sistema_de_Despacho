import { memo, useMemo } from 'react';
import { resolverFestividadActiva } from './festividades';
import { TEMAS_FESTIVOS } from './temas';
import VehiculoFestivo from './VehiculoFestivo';
import './DecoracionFestiva.css';

/**
 * Contenedor genérico de decoraciones de temporada (overlay flotante 0px en flujo).
 * Autocontenido y reutilizable entre plataformas React (ACOTMA, SITRAC-H, etc.).
 *
 * Props opcionales de personalización:
 * - festividad: fuerza un tema ('navidad'), 'auto' o null/false (default: FESTIVIDAD_ACTIVA).
 * - anchoHeader: ancho máximo en px del contenido del banner/header (default: 1200).
 * - margenLogos: distancia en px desde el centro donde se detienen las ramas laterales
 *   (default: Math.round(anchoHeader / 2) - 35 -> 565px para 1200px).
 * - carrilTop: posición vertical en px del carril de la unidad sobre el banner (default: 22).
 * - zIndex: nivel de apilamiento sobre el banner (default: 1005).
 * - imagenVehiculo: URL o import para reemplazar la unidad Urbanuss incluida por defecto.
 * - duracionVehiculo: segundos por recorrido completo del vehículo (default: 15).
 * - mostrarAlas / mostrarColgantesCentrales / mostrarVehiculo: toggles booleanos por capa.
 */
const DecoracionFestiva = memo(function DecoracionFestiva({
  festividad,
  anchoHeader = 1200,
  margenLogos,
  carrilTop = 22,
  zIndex = 1005,
  imagenVehiculo,
  duracionVehiculo,
  mostrarAlas = true,
  mostrarColgantesCentrales = true,
  mostrarVehiculo = true,
  className = '',
  style,
} = {}) {
  const festividadId = resolverFestividadActiva(festividad);
  const tema = festividadId ? TEMAS_FESTIVOS[festividadId] : null;

  const estilosContenedor = useMemo(() => {
    const margenCalculado =
      typeof margenLogos === 'number'
        ? Math.max(0, margenLogos)
        : Math.max(0, Math.round(anchoHeader / 2) - 35);

    return {
      '--deco-header-ancho': `${anchoHeader}px`,
      '--deco-ala-margen': `${margenCalculado}px`,
      '--deco-carril-top': `${carrilTop}px`,
      '--deco-z-index': zIndex,
      ...style,
    };
  }, [anchoHeader, margenLogos, carrilTop, zIndex, style]);

  if (!tema) {
    return null;
  }

  const { AlaLateral, ColgantesCentrales, vehiculo } = tema;
  const vehiculoConfig = vehiculo
    ? {
        ...vehiculo,
        ...(imagenVehiculo ? { imagenSrc: imagenVehiculo } : null),
        ...(typeof duracionVehiculo === 'number' ? { duracionSegundos: duracionVehiculo } : null),
      }
    : null;

  const clases = `deco-festiva deco-festiva--${tema.id}${className ? ` ${className}` : ''}`;

  return (
    <div
      className={clases}
      style={estilosContenedor}
      aria-hidden="true"
      data-festividad={tema.id}
    >
      {mostrarAlas && AlaLateral && (
        <>
          <div className="deco-festiva__ala deco-festiva__ala--izq">
            <AlaLateral lado="izq" />
          </div>
          <div className="deco-festiva__ala deco-festiva__ala--der">
            <AlaLateral lado="der" />
          </div>
        </>
      )}

      {mostrarColgantesCentrales && ColgantesCentrales && (
        <div className="deco-festiva__centro">
          <ColgantesCentrales />
        </div>
      )}

      {mostrarVehiculo && vehiculoConfig && <VehiculoFestivo {...vehiculoConfig} />}
    </div>
  );
});

export default DecoracionFestiva;
