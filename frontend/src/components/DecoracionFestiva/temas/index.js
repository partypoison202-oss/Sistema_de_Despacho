import defaultBusAsset from '../assets/urbanu-lateral.webp';
import {
  AlaNavidad,
  ColgantesCentralesNavidad,
  GorroNavideno,
  EstrellaEstela,
} from './TemaNavidad';

const DEFAULT_BUS_SRC =
  typeof defaultBusAsset === 'string' ? defaultBusAsset : defaultBusAsset?.src || '';

const ESTRELLAS_ESTELA_NAVIDAD = [
  { id: 'est-1', tipo: 'cuatro', size: 12, bottom: 10, right: 0,  color: '#fde047', dur: '1.35s', delay: '0s',     dy: '-10px' },
  { id: 'est-2', tipo: 'cinco',  size: 10, bottom: 20, right: 6,  color: '#ffffff', dur: '1.55s', delay: '-0.25s', dy: '-14px' },
  { id: 'est-3', tipo: 'cuatro', size: 9,  bottom: 5,  right: 10, color: '#f5d67b', dur: '1.25s', delay: '-0.5s',  dy: '-4px' },
  { id: 'est-4', tipo: 'cinco',  size: 11, bottom: 15, right: 16, color: '#fef08a', dur: '1.65s', delay: '-0.75s', dy: '-12px' },
  { id: 'est-5', tipo: 'cuatro', size: 8,  bottom: 24, right: 12, color: '#ffffff', dur: '1.45s', delay: '-1.0s',  dy: '-8px' },
  { id: 'est-6', tipo: 'cinco',  size: 7,  bottom: 8,  right: 22, color: '#fde047', dur: '1.30s', delay: '-1.2s',  dy: '-6px' },
  { id: 'est-7', tipo: 'cuatro', size: 10, bottom: 18, right: 4,  color: '#fef3c7', dur: '1.50s', delay: '-0.4s',  dy: '-16px' },
];

/**
 * Registro de temas festivos disponibles.
 *
 * Para agregar una nueva festividad (ej. 14 de febrero, Día de Muertos, Fiestas Patrias):
 * 1. Crea `TemaSanValentin.jsx` o `TemaDiaMuertos.jsx` exportando sus componentes SVG
 *    (`AlaLateral`, `ColgantesCentrales`, `Accesorio`, `ParticulaEstela`).
 * 2. Registra el tema aquí con la misma estructura que `navidad`.
 * 3. Actívalo en `../festividades.js` (cambiando `FESTIVIDAD_ACTIVA` o habilitándolo en modo `'auto'`).
 */
export const TEMAS_FESTIVOS = {
  navidad: {
    id: 'navidad',
    nombre: 'Temporada Navideña',
    AlaLateral: AlaNavidad,
    ColgantesCentrales: ColgantesCentralesNavidad,
    vehiculo: {
      imagenSrc: DEFAULT_BUS_SRC,
      duracionSegundos: 15,
      AccesorioComponente: GorroNavideno,
      ParticulaEstelaComponente: EstrellaEstela,
      particulasEstela: ESTRELLAS_ESTELA_NAVIDAD,
      faroColor: 'rgba(254, 240, 138, 0.88)',
      mostrarFaro: true,
    },
  },
};
