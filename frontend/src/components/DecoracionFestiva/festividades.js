/**
 * Configuración central de decoraciones festivas (ACOTMA / SITRAC-H).
 *
 * ── Cómo desactivar todas las decoraciones ───────────────────────────────
 * Cambia FESTIVIDAD_ACTIVA a `null` (o `false`).
 *
 * ── Cómo activar una festividad fija ─────────────────────────────────────
 * Usa el identificador del tema registrado, por ejemplo: 'navidad'
 *
 * ── Cómo usar activación automática por calendario ───────────────────────
 * Cambia FESTIVIDAD_ACTIVA a `'auto'`. El sistema encenderá y apagará cada
 * festividad automáticamente según su rango de fechas en CALENDARIO_FESTIVIDADES.
 */
export const FESTIVIDAD_ACTIVA = 'auto';

/**
 * Calendario de temporadas para el modo `'auto'` (formato MM-DD).
 * Soporta rangos que cruzan de diciembre a enero (ej. '12-01' a '01-06').
 *
 * Para agregar una nueva festividad:
 * 1. Crea su archivo de tema en `./temas/`.
 * 2. Regístralo en `./temas/index.js`.
 * 3. Agrega o habilita su entrada aquí con sus fechas.
 */
export const CALENDARIO_FESTIVIDADES = [
  {
    id: 'navidad',
    nombre: 'Temporada Navideña',
    inicio: '12-01',
    fin: '01-04', // Visible hasta el 4 de enero; se quita en automático el 5 de enero
    habilitada: true,
  },
  {
    id: 'san_valentin',
    nombre: 'Día del Amor y la Amistad',
    inicio: '02-10',
    fin: '02-16',
    habilitada: false, // Cambiar a true cuando se agregue el tema en temas/index.js
  },
  {
    id: 'dia_muertos',
    nombre: 'Día de Muertos',
    inicio: '10-28',
    fin: '11-04',
    habilitada: false, // Cambiar a true cuando se agregue el tema en temas/index.js
  },
];

/**
 * Verifica si una fecha (Date) cae dentro de un rango 'MM-DD' .. 'MM-DD',
 * incluyendo rangos que cruzan el cambio de año (ej. '12-01' a '01-06').
 */
export function estaEnRangoMMDD(fecha, inicioMMDD, finMMDD) {
  if (!(fecha instanceof Date) || Number.isNaN(fecha.getTime())) return false;
  if (!inicioMMDD || !finMMDD) return false;

  const mes = String(fecha.getMonth() + 1).padStart(2, '0');
  const dia = String(fecha.getDate()).padStart(2, '0');
  const actual = `${mes}-${dia}`;

  if (inicioMMDD <= finMMDD) {
    return actual >= inicioMMDD && actual <= finMMDD;
  }
  // Rango que cruza cambio de año (ej. diciembre -> enero)
  return actual >= inicioMMDD || actual <= finMMDD;
}

/**
 * Resuelve el ID de la festividad que debe mostrarse actualmente,
 * o `null` si las decoraciones están desactivadas.
 */
export function resolverFestividadActiva(override = undefined, fechaReferencia = new Date()) {
  const modo = override !== undefined ? override : FESTIVIDAD_ACTIVA;

  if (!modo) return null;

  if (modo === 'auto') {
    const activa = CALENDARIO_FESTIVIDADES.find(
      (f) => f.habilitada && estaEnRangoMMDD(fechaReferencia, f.inicio, f.fin)
    );
    return activa ? activa.id : null;
  }

  return typeof modo === 'string' ? modo.trim() || null : null;
}
