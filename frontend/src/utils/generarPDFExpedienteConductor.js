import { jsPDF } from 'jspdf';
import API_BASE from '../config/api';

// ============================================================
// HELPERS DE FORMATO Y EXTRACCIÓN DE DATOS REALES
// ============================================================

// Control centralizado por conteo de referencias para bloquear scroll en modales sin quedarse trabado jamás
let activeScrollLocks = 0;

if (typeof document !== 'undefined') {
  document.documentElement.style.overflow = '';
  document.body.style.overflow = '';
  document.body.style.paddingRight = '';
}

export const acquireBodyScrollLock = () => {
  if (typeof document === 'undefined') return () => {};
  if (activeScrollLocks === 0) {
    const htmlEl = document.documentElement;
    const bodyEl = document.body;
    const scrollbarWidth = window.innerWidth - htmlEl.clientWidth;
    htmlEl.style.overflow = 'hidden';
    bodyEl.style.overflow = 'hidden';
    if (scrollbarWidth > 0) {
      bodyEl.style.paddingRight = `${scrollbarWidth}px`;
    }
  }
  activeScrollLocks += 1;

  let released = false;
  return () => {
    if (released || typeof document === 'undefined') return;
    released = true;
    activeScrollLocks = Math.max(0, activeScrollLocks - 1);
    if (activeScrollLocks === 0) {
      document.documentElement.style.overflow = '';
      document.body.style.overflow = '';
      document.body.style.paddingRight = '';
    }
  };
};

// Caché en memoria para respuestas completas de /api/conductores/{id} (evita parpadeos de foto base64)
export const conductorDetailCache = new Map();

export const invalidateConductorKardexCache = (conductorId) => {
  if (conductorId !== undefined && conductorId !== null) {
    conductorDetailCache.delete(conductorId);
    conductorDetailCache.delete(Number(conductorId));
  } else {
    conductorDetailCache.clear();
  }
};

export const toTitleCase = (str) => {
  if (!str) return '';
  return String(str)
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .map((word) => (word ? word.charAt(0).toUpperCase() + word.slice(1) : ''))
    .join(' ');
};

export const getFotoUrl = (foto) => {
  if (!foto || foto === 'null' || foto === 'undefined') return null;
  if (foto.startsWith('http') || foto.startsWith('data:') || foto.startsWith('blob:')) return foto;
  if (foto.startsWith('/storage')) return `${API_BASE}${foto}`;
  return `${API_BASE}/storage/${foto}`;
};

export const parseDetalle = (raw) => {
  if (!raw) return [];
  if (Array.isArray(raw)) return raw;
  try {
    const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
};

export const formatearTelefono = (raw) => {
  if (!raw || raw === 'null' || raw === 'undefined') return 'Sin registrar';
  const str = String(raw).trim();
  if (!str) return 'Sin registrar';
  const digits = str.replace(/\D/g, '');
  if (digits.length === 10) {
    return `${digits.slice(0, 3)} ${digits.slice(3, 6)} ${digits.slice(6, 8)} ${digits.slice(8, 10)}`;
  }
  return str;
};

export const formatearReferencia = (raw) => {
  if (!raw || raw === 'null' || raw === 'undefined') return 'Sin registrar';
  const str = String(raw).trim();
  if (!str) return 'Sin registrar';

  // Si viene en formato histórico "NOMBRE - 1234567890" o directamente los 10 dígitos, extraer y formatear el teléfono como en el PDF oficial
  const parts = str.split(/\s+-\s+/);
  const candidate = parts.length >= 2 ? parts[parts.length - 1] : str;
  const digits = candidate.replace(/\D/g, '');
  if (digits.length === 10) {
    return `${digits.slice(0, 3)} ${digits.slice(3, 6)} ${digits.slice(6, 8)} ${digits.slice(8, 10)}`;
  }

  return toTitleCase(str);
};

export const formatearFecha = (fechaStr, shortYear = false) => {
  if (!fechaStr || fechaStr === 'Fecha sin registrar') return 'Sin registrar';
  try {
    const raw = String(fechaStr).substring(0, 10);
    const partes = raw.split('-');
    if (partes.length === 3 && partes[0].length === 4) {
      const [y, m, d] = partes;
      const yr = shortYear ? y.slice(-2) : y;
      return `${d.padStart(2, '0')}/${m.padStart(2, '0')}/${yr}`;
    }
    const iso = String(fechaStr).includes('T') ? fechaStr : `${fechaStr}T00:00:00`;
    const dt = new Date(iso);
    if (!Number.isNaN(dt.getTime())) {
      const d = String(dt.getDate()).padStart(2, '0');
      const m = String(dt.getMonth() + 1).padStart(2, '0');
      const y = shortYear ? String(dt.getFullYear()).slice(-2) : String(dt.getFullYear());
      return `${d}/${m}/${y}`;
    }
    return String(fechaStr);
  } catch {
    return String(fechaStr);
  }
};

const getTimestamp = (fechaStr) => {
  if (!fechaStr || fechaStr === 'Fecha sin registrar') return 0;
  const raw = String(fechaStr).substring(0, 10);
  const dt = new Date(`${raw}T00:00:00`);
  return Number.isNaN(dt.getTime()) ? 0 : dt.getTime();
};

const limpiarDescripcion = (motivo, tipo = '') => {
  if (!motivo) {
    const t = String(tipo).toLowerCase();
    if (t.includes('falta')) return 'Inasistencia sin justificante registrado.';
    if (t.includes('retardo')) return 'Ingreso posterior a la hora programada.';
    if (t.includes('permuta')) return 'Autorizada.';
    if (t.includes('incapacidad')) return 'Incapacidad médica registrada.';
    if (t.includes('vacaciones')) return 'Periodo vacacional autorizado.';
    return 'Sin observaciones registradas.';
  }
  let m = String(motivo).trim();
  const regex = new RegExp(`^(${tipo}|Falta|Retardo|Permuta|Vacaciones|Descanso|Incapacidad)(\\s*\\(.*?\\))?(\\s*[-:–—]\\s*)+`, 'i');
  m = m.replace(regex, '').trim();
  return m || String(motivo).trim();
};

const obtenerFaltasReales = (conductor) => {
  if (!conductor) return [];
  return parseDetalle(conductor.faltas_detalle).filter((f) => f && f.estado !== 'retardo');
};

const obtenerRetardosConsolidados = (conductor) => {
  if (!conductor) return [];
  const rawRet = parseDetalle(conductor.retardos_detalle);
  const rawFaltas = parseDetalle(conductor.faltas_detalle);
  const retardosEnFaltas = rawFaltas.filter((f) => f && f.estado === 'retardo');
  const items = [...rawRet];
  retardosEnFaltas.forEach((rf) => {
    if (!items.some((it) => (it.id && it.id === rf.id) || (it.fecha && it.fecha === rf.fecha))) {
      items.push(rf);
    }
  });
  const retNum = Number(conductor.retardos) || 0;
  if (retNum > items.length) {
    const diff = retNum - items.length;
    for (let i = 0; i < diff; i += 1) {
      items.push({
        id: `virtual_retardo_${conductor.id}_${i}`,
        fecha: conductor.updated_at ? String(conductor.updated_at).substring(0, 10) : 'Fecha sin registrar',
        motivo: 'Ingreso posterior a la hora programada.',
        estado: 'retardo'
      });
    }
  }
  return items;
};

// ============================================================
// DATOS HARDCODEADOS (SOLO LO QUE AÚN NO EXISTE EN BASE DE DATOS)
// ============================================================
export const DEMO_HORAS_TRABAJADAS = {
  trabajadas: 192,
  programadas: 240,
  porcentaje: 80,
  ultimaJornada: '8 h',
  semanal: '48 h',
  promedioDia: '8 h'
};

export const DEMO_REPORTES = [
  {
    id: 'rep-1',
    fecha: '2026-08-14',
    tipo: 'Operativo',
    descripcion: 'Reporte de seguimiento en ruta (dato demostrativo pendiente de integración en BD).'
  },
  {
    id: 'rep-2',
    fecha: '2026-09-20',
    tipo: 'Atención al usuario',
    descripcion: 'Seguimiento de servicio al pasajero (dato demostrativo pendiente de integración en BD).'
  }
];

export const obtenerCapacitacionesConductor = (conductor) => {
  if (!conductor) return [];
  const lista = parseDetalle(conductor.capacitaciones_detalle)
    .filter((item) => item && typeof item === 'object' && item.fecha)
    .map((item, idx) => ({
      id: item.id || `cap-${idx}-${item.fecha}`,
      fecha: String(item.fecha).substring(0, 10),
      curso: String(item.curso || 'CAPACITACIÓN REGISTRADA').trim().toUpperCase(),
      horas: item.horas !== undefined && item.horas !== null && item.horas !== '' ? Number(item.horas) || 0 : 0,
      esLegacy: false,
    }));

  const ultimaRaw = conductor.ultima_capacitacion ? String(conductor.ultima_capacitacion).substring(0, 10) : '';
  if (ultimaRaw && lista.length === 0) {
    lista.push({
      id: `legacy-cap-${conductor.id || '0'}-${ultimaRaw}`,
      fecha: ultimaRaw,
      curso: 'CURSO PENDIENTE DE ESPECIFICAR',
      horas: 0,
      esLegacy: true,
    });
  }

  return lista.sort((a, b) => String(b.fecha).localeCompare(String(a.fecha)));
};

export const DEMO_PROXIMA_CITA_MEDICA = '07/11/2026';

const ETIQUETAS_TIPO_SINIESTRO = {
  ACCIDENTE: 'Accidente Vial',
  CHOQUE: 'Percance',
  ATROPELLADO: 'Atropellamiento',
  PERCANCE: 'Percance',
  OTRO: 'Otro Siniestro',
};

// ============================================================
// CONSTRUCTOR DE DATOS DEL EXPEDIENTE
// ============================================================
export const buildExpedienteData = (conductor, hoursPeriod = 'mes') => {
  const tarjetonRaw = conductor?.tarjeton
    ? String(conductor.tarjeton).split('_BAJA_')[0].trim()
    : '';
  const tarjetonLimpio = tarjetonRaw
    ? (/^\d+$/.test(tarjetonRaw) ? tarjetonRaw.padStart(4, '0') : tarjetonRaw)
    : '---';

  const nombreFormateado = toTitleCase(conductor?.nombre || `${conductor?.nombres || ''} ${conductor?.apellidos || ''}`);

  // 1. Siniestros reales (Módulo formal de Siniestros + histórico JSON sin duplicar)
  const vinculados = Array.isArray(conductor?.siniestros_vinculados) ? conductor.siniestros_vinculados : [];
  const legacyRaw = parseDetalle(conductor?.accidentes_siniestros_detalle);
  const vistos = new Set();

  let respConductor = 0;
  let respParticular = 0;
  let respCadaQuien = 0;
  let tieneLegacyInferido = false;

  const clasificarResponsabilidad = (respRaw, textoFallback = '', esExplicito = false) => {
    const r = String(respRaw || '').trim().toUpperCase();
    if (r === 'CONDUCTOR' || r === 'RESPONSABLE' || r === 'OPERADOR') {
      respConductor += 1;
      return 'Conductor';
    }
    if (r === 'TERCERO' || r === 'PARTICULAR') {
      respParticular += 1;
      return 'Particular';
    }
    if (r === 'CADA_QUIEN' || r === 'COMPARTIDA' || r === 'CADA QUIEN SU DAÑO' || r === 'CADA QUIEN SU DANO') {
      respCadaQuien += 1;
      return 'Cada quien su daño';
    }
    if (esExplicito && r !== 'PENDIENTE' && r !== 'POR DEFINIR') {
      return r === 'NO_APLICA' ? 'No aplica' : 'Sin especificar';
    }
    if (!esExplicito) {
      tieneLegacyInferido = true;
    }
    const lower = `${respRaw || ''} ${textoFallback}`.toLowerCase();
    if (lower.includes('particular') || lower.includes('tercero')) {
      respParticular += 1;
      return 'Particular';
    }
    if (lower.includes('responsable') || lower.includes('conductor') || lower.includes('operador')) {
      respConductor += 1;
      return 'Conductor';
    }
    if (lower.includes('cada quien') || lower.includes('compartida')) {
      respCadaQuien += 1;
      return 'Cada quien su daño';
    }
    return 'Sin especificar';
  };

  const siniestrosNormalizados = [];

  vinculados.forEach((s) => {
    if (!s) return;
    vistos.add(String(s.id));
    const responsable = clasificarResponsabilidad(s.responsabilidad, s.descripcion_hechos, true);
    siniestrosNormalizados.push({
      id: `sin-formal-${s.id}`,
      fecha: s.fecha || null,
      tipo: ETIQUETAS_TIPO_SINIESTRO[s.tipo_evento] || s.tipo_evento || 'Siniestro',
      responsable,
      motivo: String(s.descripcion_hechos || s.observaciones || 'Siniestro registrado').trim(),
      folio: s.folio || `SIN-${s.id}`,
      unidad: s.unidad || null,
    });
  });

  legacyRaw.forEach((item, idx) => {
    if (!item || typeof item !== 'object') return;
    if (item.siniestro_id && vistos.has(String(item.siniestro_id))) return;
    const motivo = String(item?.motivo || item?.descripcion || 'Siniestro registrado').trim();
    const tieneCampoResp = Boolean(item?.responsable || item?.responsabilidad);
    const responsable = clasificarResponsabilidad(item?.responsable || item?.responsabilidad, motivo, tieneCampoResp);
    siniestrosNormalizados.push({
      id: item?.id || `sin-leg-${idx}`,
      fecha: item?.fecha || null,
      tipo: item?.tipo_label || item?.tipo || ETIQUETAS_TIPO_SINIESTRO[item?.tipo_evento] || motivo,
      responsable,
      motivo,
      folio: item?.folio || null,
      unidad: item?.unidad || null,
    });
  });

  const totalSiniestrosReal = Math.max(Number(conductor?.accidentes_siniestros) || 0, siniestrosNormalizados.length);

  if (totalSiniestrosReal > siniestrosNormalizados.length) {
    tieneLegacyInferido = true;
  }

  const siniestrosOrdenados = [...siniestrosNormalizados].sort((a, b) => getTimestamp(b.fecha) - getTimestamp(a.fecha));
  const totalClasificados = respConductor + respParticular + respCadaQuien;
  const pct = (val, total) => (total > 0 ? Math.round((val / total) * 100) : 0);

  const siniestrosSegments = [
    { label: 'Responsable', value: respConductor, pct: pct(respConductor, totalClasificados), color: '#ef5350' },
    { label: 'Particular', value: respParticular, pct: pct(respParticular, totalClasificados), color: '#1d9bf0' },
    { label: 'Cada quien su daño', value: respCadaQuien, pct: pct(respCadaQuien, totalClasificados), color: '#facc15' },
  ];

  // 2. Faltas / Eventos 100% REALES
  const faltasList = obtenerFaltasReales(conductor);
  const incapacidadesList = parseDetalle(conductor?.incapacidades_detalle);
  const retardosList = obtenerRetardosConsolidados(conductor);
  const vacacionesList = parseDetalle(conductor?.vacaciones_detalle);
  const permutasList = parseDetalle(conductor?.permutas_detalle);

  const faltasCount = Math.max(Number(conductor?.faltas) || 0, faltasList.length);
  const incapacidadesCount = incapacidadesList.length;
  const retardosCount = Math.max(Number(conductor?.retardos) || 0, retardosList.length);
  const vacacionesCount = vacacionesList.length;
  const permutasCount = Math.max(Number(conductor?.permutas) || 0, permutasList.length);

  const totalEventos = faltasCount + incapacidadesCount + retardosCount + vacacionesCount + permutasCount;

  const eventosSegments = [
    { label: 'Faltas', value: faltasCount, color: '#ff5722' },
    { label: 'Incapacidades', value: incapacidadesCount, color: '#0ea5e9' },
    { label: 'Retardos', value: retardosCount, color: '#facc15' },
    { label: 'Vacaciones', value: vacacionesCount, color: '#22c55e' },
    { label: 'Permutas', value: permutasCount, color: '#8b5cf6' }
  ];

  const todosEventos = [
    ...faltasList.map((f, i) => ({
      id: `falta-${f.id || i}`,
      fecha: f.fecha,
      tipo: f.estado === 'justificada' || f.justificada ? 'Falta (Just.)' : 'Falta',
      observaciones: limpiarDescripcion(f.motivo || f.descripcion, 'Falta')
    })),
    ...incapacidadesList.map((inc, i) => ({
      id: `inc-${inc.id || i}`,
      fecha: inc.fecha,
      tipo: 'Incapacidad',
      observaciones: limpiarDescripcion(inc.motivo || inc.descripcion, 'Incapacidad')
    })),
    ...retardosList.map((r, i) => ({
      id: `ret-${r.id || i}`,
      fecha: r.fecha,
      tipo: 'Retardo',
      observaciones: limpiarDescripcion(r.motivo || r.descripcion, 'Retardo')
    })),
    ...vacacionesList.map((v, i) => ({
      id: `vac-${v.id || i}`,
      fecha: v.fecha,
      tipo: 'Vacaciones',
      observaciones: limpiarDescripcion(v.motivo || v.descripcion, 'Vacaciones')
    })),
    ...permutasList.map((p, i) => ({
      id: `perm-${p.id || i}`,
      fecha: p.fecha,
      tipo: 'Permuta',
      observaciones: limpiarDescripcion(p.motivo || p.descripcion, 'Permuta')
    }))
  ].sort((a, b) => getTimestamp(b.fecha) - getTimestamp(a.fecha));

  // 3. Amonestaciones reales
  const amonestacionesList = parseDetalle(conductor?.amonestaciones_detalle);
  const amonestacionesCount = Math.max(Number(conductor?.amonestaciones) || 0, amonestacionesList.length);

  // 3B. Capacitaciones reales acumulativas (sincronizadas con ultima_capacitacion)
  const rawCaps = parseDetalle(conductor?.capacitaciones_detalle)
    .filter((item) => item && typeof item === 'object' && item.fecha)
    .map((item, idx) => ({
      id: item.id || `cap-${idx}-${item.fecha}`,
      fecha: String(item.fecha).substring(0, 10),
      curso: String(item.curso || 'CAPACITACIÓN REGISTRADA').trim().toUpperCase(),
      horas: item.horas !== undefined && item.horas !== null && item.horas !== '' ? Number(item.horas) || 0 : 0,
      esLegacy: false,
    }));

  const ultimaCapRaw = conductor?.ultima_capacitacion ? String(conductor.ultima_capacitacion).substring(0, 10) : '';
  if (ultimaCapRaw && rawCaps.length === 0) {
    rawCaps.push({
      id: `cap-legacy-${ultimaCapRaw}`,
      fecha: ultimaCapRaw,
      curso: 'PENDIENTE DE ESPECIFICAR',
      horas: 0,
      esLegacy: true,
    });
  }

  const capacitacionesList = rawCaps.sort((a, b) => getTimestamp(b.fecha) - getTimestamp(a.fecha));
  const capacitacionesCount = capacitacionesList.length;
  const totalHorasCapacitacion = capacitacionesList.reduce((acc, c) => acc + (Number(c.horas) || 0), 0);
  const ultimaCapacitacionIso = capacitacionesList[0]?.fecha || ultimaCapRaw || null;

  // 4. Datos generales 100% reales de BD
  const tipoTarjetonRaw = conductor?.tipo_tarjeton || conductor?.categoria || '';
  const tipoTarjetonLimpio = String(tipoTarjetonRaw).replace(/^tipo\s+/i, '').trim().toUpperCase();
  const vencLicRaw = conductor?.vigencia_licencia || conductor?.licencia_vencimiento || null;
  const numLicRaw = conductor?.numero_licencia ? String(conductor.numero_licencia).trim().toUpperCase() : '';

  const datosGenerales = {
    fotoUrl: getFotoUrl(conductor?.foto),
    nombre: nombreFormateado || 'Sin nombre registrado',
    tarjeton: tarjetonLimpio,
    telefono: formatearTelefono(conductor?.telefono || conductor?.contacto_emergencia),
    referencia1: formatearReferencia(conductor?.referencia_1),
    referencia2: formatearReferencia(conductor?.referencia_2),
    tipoTarjeton: tipoTarjetonLimpio ? `Tipo ${tipoTarjetonLimpio}` : 'Sin registrar',
    vencimientoTarjeton: conductor?.vencimiento_tarjeton
      ? formatearFecha(conductor.vencimiento_tarjeton)
      : 'Sin registrar',
    expedicionTarjeton: conductor?.expedicion_tarjeton
      ? formatearFecha(conductor.expedicion_tarjeton)
      : 'Sin registrar',
    vencimientoLicencia: vencLicRaw
      ? formatearFecha(vencLicRaw)
      : 'Sin registrar',
    numeroLicencia: numLicRaw || 'Sin registrar'
  };

  // 5. Restricciones médicas (conectado con el módulo de Atención Médica + respaldo de BD)
  const atencionMedica = conductor?.atencion_medica || null;
  const restAtencion = String(atencionMedica?.restricciones_medicas || '').trim();
  const restCond = String(conductor?.condicionamientos_medicos || '').trim();

  let restriccionesMedicas = 'Sin restricciones médicas registradas.';
  if (restAtencion && restCond && restAtencion.toLowerCase() !== restCond.toLowerCase()) {
    restriccionesMedicas = `${restAtencion} · ${restCond}`;
  } else if (restAtencion || restCond) {
    restriccionesMedicas = restAtencion || restCond;
  }

  const detalleMedicoExtra = [
    conductor?.enfermedades ? `Enfermedades: ${conductor.enfermedades}` : null,
    conductor?.alergias ? `Alergias: ${conductor.alergias}` : null,
    conductor?.tipo_sangre ? `Tipo de sangre: ${conductor.tipo_sangre}` : null
  ].filter(Boolean);

  let historialMedicoTexto = 'Historial médico: sin observaciones relevantes para la operación.';
  if (atencionMedica?.ultimo_seguimiento) {
    const seg = atencionMedica.ultimo_seguimiento;
    historialMedicoTexto = `Monitoreo (${formatearFecha(seg.fecha_registro)} · ${atencionMedica.estatus_control_label}): ${seg.nota_evolucion}`;
  } else if (atencionMedica) {
    historialMedicoTexto = `Atención Médica: ${atencionMedica.estatus_control_label}`;
  } else if (detalleMedicoExtra.length > 0) {
    historialMedicoTexto = detalleMedicoExtra.join(' · ');
  }

  const proximaCitaMedica = atencionMedica?.proxima_cita
    ? `${formatearFecha(atencionMedica.proxima_cita.fecha_cita)}${
        atencionMedica.proxima_cita.hora_cita ? ` ${atencionMedica.proxima_cita.hora_cita} hrs` : ''
      }`
    : 'Sin cita médica programada';

  // 6. Horas trabajadas reales según el filtro activo ('dia' | 'quincena' | 'mes')
  const resumenHoras = conductor?.horas_trabajadas_resumen || null;
  const periodo = hoursPeriod === 'dia' || hoursPeriod === 'quincena' ? hoursPeriod : 'mes';
  const mapaPeriodo = {
    dia: {
      trabajadas: Number(resumenHoras?.trabajadas_dia ?? 0),
      promedio: Number(resumenHoras?.promedio_dia_en_dia ?? 0),
      subtitulo: 'en el día',
      etiqueta: 'Día',
    },
    quincena: {
      trabajadas: Number(resumenHoras?.trabajadas_quincena ?? 0),
      promedio: Number(resumenHoras?.promedio_dia_quincena ?? 0),
      subtitulo: 'en la quincena',
      etiqueta: 'Quincena',
    },
    mes: {
      trabajadas: Number(resumenHoras?.trabajadas_mes ?? 0),
      promedio: Number(resumenHoras?.promedio_dia_horas ?? 0),
      subtitulo: 'en el mes',
      etiqueta: 'Mes',
    },
  };
  const selPeriodo = mapaPeriodo[periodo];

  const horasTrabajadas = {
    periodo,
    etiquetaPeriodo: selPeriodo.etiqueta,
    subtituloPeriodo: selPeriodo.subtitulo,
    trabajadas: selPeriodo.trabajadas,
    trabajadasDia: Number(resumenHoras?.trabajadas_dia ?? 0),
    trabajadasQuincena: Number(resumenHoras?.trabajadas_quincena ?? 0),
    trabajadasMes: Number(resumenHoras?.trabajadas_mes ?? 0),
    programadas: Number(resumenHoras?.programadas_mes ?? 240),
    porcentaje: Number(resumenHoras?.porcentaje_mes ?? 0),
    ultimaJornada: `${resumenHoras?.ultima_jornada_horas ?? 0} h`,
    ultimaJornadaFecha: resumenHoras?.ultima_jornada_fecha || null,
    semanal: `${resumenHoras?.semanal_horas ?? 0} h`,
    promedioDia: `${selPeriodo.promedio} h`,
    totalHistorico: Number(resumenHoras?.total_historico_horas ?? 0),
    jornadasCerradasTotal: Number(resumenHoras?.jornadas_cerradas_total ?? 0),
    jornadasRecientes: Array.isArray(resumenHoras?.jornadas_recientes) ? resumenHoras.jornadas_recientes : [],
  };

  return {
    datosGenerales,
    totalSiniestrosReal,
    siniestrosSegments,
    siniestrosOrdenados,
    siniestrosEsParcial: tieneLegacyInferido,
    totalEventos,
    eventosSegments,
    todosEventos,
    horasTrabajadas,
    amonestacionesCount,
    amonestacionesList,
    capacitacionesCount,
    capacitacionesList,
    totalHorasCapacitacion,
    ultimaCapacitacion: ultimaCapacitacionIso
      ? formatearFecha(ultimaCapacitacionIso)
      : 'Sin registrar',
    proximaCapacitacion: conductor?.proxima_capacitacion
      ? formatearFecha(conductor.proxima_capacitacion)
      : 'Sin registrar',
    restriccionesMedicas,
    historialMedicoTexto,
    proximaCitaMedica,
    atencionMedica,
    condicionamientosJuridicos: conductor?.condicionamientos_juridicos?.trim() || 'Sin condicionamientos jurídicos registrados.',
    evaluacion: conductor?.evaluacion?.trim() || 'Sin evaluación registrada.',
    observaciones: conductor?.observaciones?.trim() || 'Sin observaciones generales registradas.'
  };
};

// ============================================================
// UTILIDADES CANVAS PARA IMÁGENES Y GRÁFICAS NÍTIDAS EN PDF
// ============================================================

const loadImage = (src) =>
  new Promise((resolve) => {
    if (!src) return resolve(null);
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });

const imageToWhitePng = (img) => {
  if (!img) return null;
  try {
    const w = img.naturalWidth || img.width;
    const h = img.naturalHeight || img.height;
    if (!w || !h) return null;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(img, 0, 0);
    return { dataUrl: canvas.toDataURL('image/png'), width: w, height: h };
  } catch {
    return null;
  }
};

/**
 * Recorta la foto del conductor con aspect-ratio cover centrado arriba y esquinas redondeadas.
 */
const cropDriverPhotoToPng = (img, targetPxW = 340, targetPxH = 430) => {
  if (!img) return null;
  try {
    const sw = img.naturalWidth || img.width;
    const sh = img.naturalHeight || img.height;
    if (!sw || !sh) return null;

    const canvas = document.createElement('canvas');
    canvas.width = targetPxW;
    canvas.height = targetPxH;
    const ctx = canvas.getContext('2d');

    const radius = 22;
    ctx.beginPath();
    ctx.moveTo(radius, 0);
    ctx.lineTo(targetPxW - radius, 0);
    ctx.quadraticCurveTo(targetPxW, 0, targetPxW, radius);
    ctx.lineTo(targetPxW, targetPxH - radius);
    ctx.quadraticCurveTo(targetPxW, targetPxH, targetPxW - radius, targetPxH);
    ctx.lineTo(radius, targetPxH);
    ctx.quadraticCurveTo(0, targetPxH, 0, targetPxH - radius);
    ctx.lineTo(0, radius);
    ctx.quadraticCurveTo(0, 0, radius, 0);
    ctx.closePath();
    ctx.clip();

    const scale = Math.max(targetPxW / sw, targetPxH / sh);
    const drawW = sw * scale;
    const drawH = sh * scale;
    const offsetX = (targetPxW - drawW) / 2;
    const offsetY = Math.min(0, (targetPxH - drawH) * 0.15);

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, targetPxW, targetPxH);
    ctx.drawImage(img, offsetX, offsetY, drawW, drawH);

    return canvas.toDataURL('image/jpeg', 0.92);
  } catch {
    return null;
  }
};

/**
 * Dibuja una gráfica de dona segmentada en alta resolución para incrustar en jsPDF.
 */
const renderSegmentedDonutPng = (segments, total, centerLabel) => {
  const size = 440;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  const cx = size / 2;
  const cy = size / 2;
  const lineWidth = 82;
  const radius = size / 2 - lineWidth / 2 - 12;

  const valid = segments.filter((s) => s.value > 0);
  const sum = valid.reduce((acc, s) => acc + s.value, 0);

  if (sum === 0) {
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.strokeStyle = '#e5e7eb';
    ctx.lineWidth = lineWidth;
    ctx.stroke();
  } else if (valid.length === 1) {
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.strokeStyle = valid[0].color;
    ctx.lineWidth = lineWidth;
    ctx.stroke();

    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 34px Helvetica, Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(valid[0].value), cx, cy - radius);
  } else {
    let startAngle = -Math.PI / 2;
    const gapRad = (2.4 * Math.PI) / 180;

    valid.forEach((seg) => {
      const sweep = (seg.value / sum) * Math.PI * 2;
      const a0 = startAngle + gapRad / 2;
      const a1 = startAngle + sweep - gapRad / 2;
      const mid = startAngle + sweep / 2;
      startAngle += sweep;

      ctx.beginPath();
      ctx.arc(cx, cy, radius, a0, Math.max(a0 + 0.02, a1));
      ctx.strokeStyle = seg.color;
      ctx.lineWidth = lineWidth;
      ctx.lineCap = 'butt';
      ctx.stroke();

      if (sweep >= (20 * Math.PI) / 180) {
        const lx = cx + Math.cos(mid) * radius;
        const ly = cy + Math.sin(mid) * radius;
        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 34px Helvetica, Arial, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(String(seg.value), lx, ly);
      }
    });
  }

  // Texto central
  ctx.fillStyle = '#111827';
  ctx.font = '900 74px Helvetica, Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(total), cx, cy - 18);

  ctx.fillStyle = '#1e3a8a';
  ctx.font = '800 30px Helvetica, Arial, sans-serif';
  ctx.fillText(centerLabel, cx, cy + 44);

  return canvas.toDataURL('image/png');
};

/**
 * Dibuja la dona de Horas Trabajadas en alta resolución (sin meta fija ni porcentaje).
 */
const renderHoursDonutPng = ({ trabajadas, subtituloPeriodo = 'en el mes' }) => {
  const size = 440;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  const cx = size / 2;
  const cy = size / 2;
  const lineWidth = 54;
  const radius = size / 2 - lineWidth / 2 - 12;
  const tieneHoras = Number(trabajadas) > 0;

  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.strokeStyle = tieneHoras ? '#7b112c' : '#e5e7eb';
  ctx.lineWidth = lineWidth;
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  ctx.fillStyle = '#111827';
  ctx.font = '900 74px Helvetica, Arial, sans-serif';
  ctx.fillText(String(trabajadas), cx, cy - 30);

  ctx.fillStyle = '#7b112c';
  ctx.font = '800 34px Helvetica, Arial, sans-serif';
  ctx.fillText('HORAS', cx, cy + 32);

  ctx.fillStyle = '#6b7280';
  ctx.font = '600 25px Helvetica, Arial, sans-serif';
  ctx.fillText(subtituloPeriodo, cx, cy + 74);

  return canvas.toDataURL('image/png');
};

// ============================================================
// GENERADOR PRINCIPAL DEL PDF (IDÉNTICO AL PDF OFICIAL)
// ============================================================

const GUINDA = [109, 15, 46];       // #6d0f2e
const PEACH = [247, 212, 191];      // #f7d4bf
const BORDER_GRAY = [203, 213, 225];
const SHADOW_GRAY = [226, 232, 240];
const HEADER_GRAY = [229, 231, 235];
const TEXT_DARK = [17, 24, 39];
const TEXT_MUTED = [75, 85, 99];

export const generarPDFExpedienteConductor = async (conductor, options = {}) => {
  const hoursPeriod = options?.hoursPeriod || 'mes';
  const data = buildExpedienteData(conductor, hoursPeriod);
  const {
    datosGenerales,
    totalSiniestrosReal,
    siniestrosSegments,
    siniestrosOrdenados,
    totalEventos,
    eventosSegments,
    todosEventos,
    horasTrabajadas,
    amonestacionesCount,
    capacitacionesCount,
    capacitacionesList,
    ultimaCapacitacion,
    restriccionesMedicas,
    historialMedicoTexto,
    proximaCitaMedica,
    observaciones
  } = data;

  const pdf = new jsPDF('p', 'mm', 'letter');
  const pw = pdf.internal.pageSize.getWidth();  // 215.9 mm
  const ph = pdf.internal.pageSize.getHeight(); // 279.4 mm
  const margin = 7;
  const contentW = pw - margin * 2; // 201.9 mm

  // Cargar imágenes en paralelo
  const [stmImgRaw, acotmaImgRaw, fotoImgRaw] = await Promise.all([
    loadImage('/images/sistema_de_tm.webp'),
    loadImage('/images/acotma_logo_connombre_contorno_v2.png'),
    loadImage(datosGenerales.fotoUrl)
  ]);

  const stmLogo = imageToWhitePng(stmImgRaw);
  const acotmaLogo = imageToWhitePng(acotmaImgRaw);
  const driverPhotoUrl = cropDriverPhotoToPng(fotoImgRaw);

  // ==========================================================
  // 1. BARRA SUPERIOR INSTITUCIONAL (SOLO EN EL PDF)
  // ==========================================================
  const headerH = 20;
  pdf.setFillColor(...GUINDA);
  pdf.rect(0, 0, pw, headerH, 'F');

  if (stmLogo) {
    const maxH = 13.5;
    const maxW = 40;
    const r = Math.min(maxW / stmLogo.width, maxH / stmLogo.height);
    const dw = stmLogo.width * r;
    const dh = stmLogo.height * r;
    pdf.addImage(stmLogo.dataUrl, 'PNG', 9, (headerH - dh) / 2, dw, dh);
  }

  if (acotmaLogo) {
    const maxH = 14.5;
    const maxW = 34;
    const r = Math.min(maxW / acotmaLogo.width, maxH / acotmaLogo.height);
    const dw = acotmaLogo.width * r;
    const dh = acotmaLogo.height * r;
    pdf.addImage(acotmaLogo.dataUrl, 'PNG', pw - 9 - dw, (headerH - dh) / 2, dw, dh);
  }

  pdf.setTextColor(255, 255, 255);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(17);
  pdf.text('EXPEDIENTE DEL CONDUCTOR', pw / 2, 9.5, { align: 'center' });

  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(8.5);
  pdf.setTextColor(243, 229, 234);
  pdf.text('CONTROL Y SEGUIMIENTO OPERATIVO', pw / 2, 15.2, { align: 'center' });

  // ==========================================================
  // 2. BANNER DURAZNO: DATOS GENERALES DEL CONDUCTOR
  // ==========================================================
  let y = 22.5;
  pdf.setFillColor(...PEACH);
  pdf.setDrawColor(...GUINDA);
  pdf.setLineWidth(0.35);
  pdf.roundedRect(margin, y, contentW, 6.8, 2.2, 2.2, 'FD');

  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(9.5);
  pdf.setTextColor(...TEXT_DARK);
  pdf.text('DATOS GENERALES DEL CONDUCTOR', pw / 2, y + 4.5, { align: 'center' });

  // ==========================================================
  // 3. FOTO + TABLA IZQUIERDA + TABLA DERECHA
  // ==========================================================
  y = 31.3;
  const blockH = 43;

  // 3A. Foto del conductor con marco redondeado
  const photoX = margin;
  const photoW = 34;
  pdf.setFillColor(243, 244, 246);
  pdf.setDrawColor(209, 213, 219);
  pdf.setLineWidth(0.4);
  pdf.roundedRect(photoX, y, photoW, blockH, 2.8, 2.8, 'FD');

  if (driverPhotoUrl) {
    pdf.addImage(driverPhotoUrl, 'JPEG', photoX + 1.5, y + 1.5, photoW - 3, blockH - 3);
  } else {
    pdf.setFillColor(255, 255, 255);
    pdf.roundedRect(photoX + 1.5, y + 1.5, photoW - 3, blockH - 3, 2, 2, 'F');
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(8);
    pdf.setTextColor(100, 116, 139);
    pdf.text('SIN FOTO', photoX + photoW / 2, y + blockH / 2, { align: 'center' });
  }

  // 3B. Tabla Izquierda (4 filas)
  const leftTableX = photoX + photoW + 2.5; // 43.5
  const leftTableW = 82;
  const leftLabelW = 27;
  const leftValW = leftTableW - leftLabelW;
  const leftRowHeights = [10, 9.5, 9.5, 14];
  const leftRows = [
    ['NOMBRE', datosGenerales.nombre],
    ['ID / NÚMERO', datosGenerales.tarjeton],
    ['TELÉFONO', datosGenerales.telefono],
    ['REFERENCIAS', `1. ${datosGenerales.referencia1}\n2. ${datosGenerales.referencia2}`]
  ];

  // Sombra sutil detrás de la tabla izquierda
  pdf.setFillColor(...SHADOW_GRAY);
  pdf.rect(leftTableX + 0.8, y + 0.8, leftTableW, blockH, 'F');

  let curRowY = y;
  leftRows.forEach(([label, value], idx) => {
    const rh = leftRowHeights[idx];
    pdf.setFillColor(...GUINDA);
    pdf.setDrawColor(...BORDER_GRAY);
    pdf.setLineWidth(0.25);
    pdf.rect(leftTableX, curRowY, leftLabelW, rh, 'FD');

    pdf.setFillColor(255, 255, 255);
    pdf.rect(leftTableX + leftLabelW, curRowY, leftValW, rh, 'FD');

    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(7.2);
    pdf.setTextColor(255, 255, 255);
    pdf.text(label, leftTableX + 2.5, curRowY + rh / 2 + 1.1);

    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(8.5);
    pdf.setTextColor(...TEXT_DARK);
    const lines = pdf.splitTextToSize(String(value || ''), leftValW - 4);
    const lineHeight = 3.6;
    const startTextY = curRowY + (rh - lines.length * lineHeight) / 2 + 2.7;
    lines.slice(0, 3).forEach((ln, li) => {
      pdf.text(ln, leftTableX + leftLabelW + 2.5, startTextY + li * lineHeight);
    });

    curRowY += rh;
  });

  // 3C. Tabla Derecha (5 filas)
  const rightTableX = leftTableX + leftTableW + 2.5; // 128
  const rightTableW = pw - margin - rightTableX;      // 80.9
  const rightLabelW = 44;
  const rightValW = rightTableW - rightLabelW;
  const rightRowH = blockH / 5; // 8.6
  const rightRows = [
    ['TIPO DE TARJETÓN', datosGenerales.tipoTarjeton],
    ['VENCIMIENTO TARJETÓN', datosGenerales.vencimientoTarjeton],
    ['EXPEDICIÓN DE TARJETÓN', datosGenerales.expedicionTarjeton],
    ['VENCIMIENTO LICENCIA', datosGenerales.vencimientoLicencia],
    ['NÚMERO DE LICENCIA', datosGenerales.numeroLicencia]
  ];

  pdf.setFillColor(...SHADOW_GRAY);
  pdf.rect(rightTableX + 0.8, y + 0.8, rightTableW, blockH, 'F');

  curRowY = y;
  rightRows.forEach(([label, value]) => {
    pdf.setFillColor(...GUINDA);
    pdf.setDrawColor(...BORDER_GRAY);
    pdf.setLineWidth(0.25);
    pdf.rect(rightTableX, curRowY, rightLabelW, rightRowH, 'FD');

    pdf.setFillColor(255, 255, 255);
    pdf.rect(rightTableX + rightLabelW, curRowY, rightValW, rightRowH, 'FD');

    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(6.9);
    pdf.setTextColor(255, 255, 255);
    pdf.text(label, rightTableX + 2.5, curRowY + rightRowH / 2 + 1.0);

    const strVal = String(value || '');
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(strVal.length > 16 ? 7.3 : 8.4);
    pdf.setTextColor(...TEXT_DARK);
    const valLines = pdf.splitTextToSize(strVal, rightValW - 3);
    if (valLines.length > 1) {
      const lh = 3.1;
      const startY = curRowY + (rightRowH - Math.min(valLines.length, 2) * lh) / 2 + 2.3;
      valLines.slice(0, 2).forEach((ln, li) => {
        pdf.text(ln, rightTableX + rightLabelW + rightValW / 2, startY + li * lh, { align: 'center' });
      });
    } else {
      pdf.text(strVal, rightTableX + rightLabelW + rightValW / 2, curRowY + rightRowH / 2 + 1.1, { align: 'center' });
    }

    curRowY += rightRowH;
  });

  // ==========================================================
  // 4. BANNER GUINDA: SINIESTROS | FALTAS | HORAS TRABAJADAS
  // (SIN BOTONES DE "VER TODOS" EN IMPRESIÓN)
  // ==========================================================
  y = 76.8;
  pdf.setFillColor(...GUINDA);
  pdf.roundedRect(margin, y, contentW, 6.8, 2.2, 2.2, 'F');

  const col3W = contentW / 3;
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(10);
  pdf.setTextColor(255, 255, 255);
  pdf.text('SINIESTROS', margin + col3W * 0.5, y + 4.7, { align: 'center' });
  pdf.text('FALTAS', margin + col3W * 1.5, y + 4.7, { align: 'center' });
  pdf.text('HORAS TRABAJADAS', margin + col3W * 2.5, y + 4.7, { align: 'center' });

  // ==========================================================
  // 5. GRÁFICAS DE DONA (3 COLUMNAS)
  // ==========================================================
  y = 85.2;
  const donutSize = 29;

  // Dona 1: SINIESTROS
  const donut1Png = renderSegmentedDonutPng(siniestrosSegments, totalSiniestrosReal, 'SINIESTROS');
  pdf.addImage(donut1Png, 'PNG', margin + 1.5, y + 1, donutSize, donutSize);

  let legY = siniestrosSegments.length > 3 ? y + 4.4 : y + 6.2;
  const legStep1 = siniestrosSegments.length > 3 ? 6.8 : 8.6;
  const leg1X = margin + donutSize + 4;
  const sinColorMap = {
    '#ef5350': [239, 83, 80],
    '#1d9bf0': [29, 155, 240],
    '#facc15': [250, 204, 21],
    '#94a3b8': [148, 163, 184],
  };
  siniestrosSegments.forEach((seg) => {
    const rgb = sinColorMap[seg.color] || [148, 163, 184];
    pdf.setFillColor(...rgb);
    pdf.circle(leg1X, legY - 1.0, 1.3, 'F');
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(7.1);
    pdf.setTextColor(...TEXT_DARK);
    pdf.text(seg.label, leg1X + 3, legY - 0.5);
    pdf.setFont('helvetica', 'bold');
    pdf.text(`${seg.value} (${seg.pct}%)`, leg1X + 3, legY + 2.8);
    legY += legStep1;
  });

  // Dona 2: FALTAS (EVENTOS)
  const col2Start = margin + col3W;
  const donut2Png = renderSegmentedDonutPng(eventosSegments, totalEventos, 'EVENTOS');
  pdf.addImage(donut2Png, 'PNG', col2Start + 1.5, y + 1, donutSize, donutSize);

  legY = y + 6.0;
  const leg2X = col2Start + donutSize + 4;
  const colorMap = {
    '#ff5722': [255, 87, 34],
    '#0ea5e9': [14, 165, 233],
    '#facc15': [250, 204, 21],
    '#22c55e': [34, 197, 94],
    '#8b5cf6': [139, 92, 246]
  };
  eventosSegments.forEach((seg) => {
    const rgb = colorMap[seg.color] || [100, 116, 139];
    pdf.setFillColor(...rgb);
    pdf.circle(leg2X, legY - 1.0, 1.3, 'F');
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(7.5);
    pdf.setTextColor(...TEXT_DARK);
    pdf.text(seg.label, leg2X + 3, legY);
    pdf.setFont('helvetica', 'bold');
    pdf.text(String(seg.value), col2Start + col3W - 3.5, legY, { align: 'right' });
    legY += 5.4;
  });

  // Dona 3: HORAS TRABAJADAS (datos reales calculados en solo lectura desde Despacho/Relevos/Encierro)
  const col3Start = margin + col3W * 2;
  const donut3Png = renderHoursDonutPng(horasTrabajadas);
  pdf.addImage(donut3Png, 'PNG', col3Start + 1.5, y + 0.5, 30, 30);

  const metaX = col3Start + 34;
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(7.4);
  pdf.setTextColor(...TEXT_DARK);
  pdf.text(`Última jornada: ${horasTrabajadas.ultimaJornada}`, metaX, y + 10.5);
  pdf.text(`Semanal: ${horasTrabajadas.semanal}`, metaX, y + 16.0);
  const promLines = pdf.splitTextToSize(`Promedio por día: ${horasTrabajadas.promedioDia}`, col3Start + col3W - metaX - 1);
  promLines.forEach((ln, idx) => {
    pdf.text(ln, metaX, y + 21.5 + idx * 3.6);
  });

  // ==========================================================
  // 6. SEGUIMIENTO ADMINISTRATIVO (SIN BOTONES DE VER DETALLE)
  // ==========================================================
  y = 119.5;
  pdf.setFillColor(...GUINDA);
  pdf.roundedRect(margin, y, contentW, 6.8, 2.2, 2.2, 'F');
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(10);
  pdf.setTextColor(255, 255, 255);
  pdf.text('SEGUIMIENTO ADMINISTRATIVO', pw / 2, y + 4.7, { align: 'center' });

  y = 128.5;
  const adminGap = 3.5;
  const adminCardW = (contentW - adminGap * 3) / 4;
  const adminCardH = 17.5;
  const adminCards = [
    { label: 'REPORTES', value: String(DEMO_REPORTES.length) },
    { label: 'AMONESTACIONES', value: String(amonestacionesCount) },
    { label: 'CAPACITACIONES', value: String(capacitacionesCount) },
    { label: 'ÚLTIMA CAPACITACIÓN', value: ultimaCapacitacion }
  ];

  adminCards.forEach((card, idx) => {
    const cx = margin + idx * (adminCardW + adminGap);
    pdf.setFillColor(...SHADOW_GRAY);
    pdf.roundedRect(cx + 0.7, y + 0.7, adminCardW, adminCardH, 2.2, 2.2, 'F');

    pdf.setFillColor(255, 255, 255);
    pdf.setDrawColor(...BORDER_GRAY);
    pdf.setLineWidth(0.25);
    pdf.roundedRect(cx, y, adminCardW, adminCardH, 2.2, 2.2, 'FD');

    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(7.2);
    pdf.setTextColor(...GUINDA);
    pdf.text(card.label, cx + 3.2, y + 5.2);

    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(10.5);
    pdf.setTextColor(...TEXT_DARK);
    pdf.text(card.value, cx + 3.2, y + 12.8);
  });

  // ==========================================================
  // 7. ÚLTIMOS SINIESTROS | ÚLTIMAS FALTAS
  // ==========================================================
  y = 149.0;
  pdf.setFillColor(...GUINDA);
  pdf.roundedRect(margin, y, contentW, 6.8, 2.2, 2.2, 'F');
  const halfW = contentW / 2;
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(10);
  pdf.setTextColor(255, 255, 255);
  pdf.text('ÚLTIMOS SINIESTROS', margin + halfW * 0.5, y + 4.7, { align: 'center' });
  pdf.text('ÚLTIMAS FALTAS', margin + halfW * 1.5, y + 4.7, { align: 'center' });

  const drawMiniTable = ({ x, startY, width, headers, colRatios, rows, emptyText }) => {
    const headerH = 6.2;
    const rowH = 6.8;
    const totalRows = Math.max(rows.length, 1);
    const boxH = headerH + totalRows * rowH;

    pdf.setFillColor(...SHADOW_GRAY);
    pdf.rect(x + 0.8, startY + 0.8, width, boxH, 'F');

    // Encabezado gris
    let colX = x;
    headers.forEach((hText, i) => {
      const cw = width * colRatios[i];
      pdf.setFillColor(...HEADER_GRAY);
      pdf.setDrawColor(...BORDER_GRAY);
      pdf.setLineWidth(0.25);
      pdf.rect(colX, startY, cw, headerH, 'FD');

      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(7.4);
      pdf.setTextColor(...TEXT_DARK);
      pdf.text(hText, colX + cw / 2, startY + 4.2, { align: 'center' });
      colX += cw;
    });

    if (rows.length === 0) {
      pdf.setFillColor(255, 255, 255);
      pdf.setDrawColor(...BORDER_GRAY);
      pdf.rect(x, startY + headerH, width, rowH, 'FD');
      pdf.setFont('helvetica', 'italic');
      pdf.setFontSize(7.4);
      pdf.setTextColor(...TEXT_MUTED);
      pdf.text(emptyText, x + width / 2, startY + headerH + 4.5, { align: 'center' });
      return;
    }

    rows.forEach((row, rIdx) => {
      const ry = startY + headerH + rIdx * rowH;
      let cx = x;
      row.forEach((cellVal, cIdx) => {
        const cw = width * colRatios[cIdx];
        pdf.setFillColor(255, 255, 255);
        pdf.setDrawColor(...BORDER_GRAY);
        pdf.rect(cx, ry, cw, rowH, 'FD');

        pdf.setFont('helvetica', 'normal');
        pdf.setFontSize(7.1);
        pdf.setTextColor(...TEXT_DARK);

        const maxChars = Math.max(8, Math.floor((cw - 3) / 1.55));
        let txt = String(cellVal ?? '');
        if (txt.length > maxChars) {
          txt = `${txt.slice(0, maxChars - 1)}…`;
        }
        pdf.text(txt, cx + cw / 2, ry + 4.4, { align: 'center' });
        cx += cw;
      });
    });
  };

  y = 157.8;
  const tblGap = 6;
  const tblW = (contentW - tblGap) / 2;

  const ultimosSiniestrosRows = siniestrosOrdenados.slice(0, 3).map((s) => [
    formatearFecha(s.fecha, true),
    s.tipo,
    s.responsable
  ]);

  const ultimasFaltasRows = todosEventos.slice(0, 3).map((ev) => [
    formatearFecha(ev.fecha, true),
    ev.tipo,
    ev.observaciones
  ]);

  drawMiniTable({
    x: margin,
    startY: y,
    width: tblW,
    headers: ['Fecha', 'Tipo', 'Responsable'],
    colRatios: [0.24, 0.44, 0.32],
    rows: ultimosSiniestrosRows,
    emptyText: 'Sin siniestros registrados.'
  });

  drawMiniTable({
    x: margin + tblW + tblGap,
    startY: y,
    width: tblW,
    headers: ['Fecha', 'Tipo', 'Observaciones'],
    colRatios: [0.21, 0.21, 0.58],
    rows: ultimasFaltasRows,
    emptyText: 'Sin faltas ni incidencias registradas.'
  });

  // ==========================================================
  // 8. RESTRICCIONES MÉDICAS | CAPACITACIONES REALIZADAS
  // (SIN BOTÓN DE "VER DETALLE" EN IMPRESIÓN)
  // ==========================================================
  y = 187.0;
  pdf.setFillColor(...GUINDA);
  pdf.roundedRect(margin, y, contentW, 6.8, 2.2, 2.2, 'F');
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(10);
  pdf.setTextColor(255, 255, 255);
  pdf.text('RESTRICCIONES MÉDICAS', margin + halfW * 0.5, y + 4.7, { align: 'center' });
  pdf.text('CAPACITACIONES REALIZADAS', margin + halfW * 1.5, y + 4.7, { align: 'center' });

  y = 196.0;
  // Bloque izquierdo: Restricciones Médicas
  const medLines = [
    ...pdf.splitTextToSize(restriccionesMedicas, tblW - 6),
    ...pdf.splitTextToSize(historialMedicoTexto, tblW - 6),
    `Próxima cita médica: ${proximaCitaMedica}`
  ];
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(7.6);
  pdf.setTextColor(...TEXT_DARK);
  const medStartY = y + Math.max(4, (26 - medLines.length * 4.2) / 2) + 2;
  medLines.slice(0, 6).forEach((ln, idx) => {
    pdf.text(ln, margin + tblW / 2, medStartY + idx * 4.2, { align: 'center' });
  });

  // Bloque derecho: Capacitaciones Realizadas (100% reales de BD, últimas 3)
  const capRows = capacitacionesList.slice(0, 3).map((cap) => [
    formatearFecha(cap.fecha, true),
    cap.curso,
    cap.horas > 0 ? String(cap.horas) : '-'
  ]);

  drawMiniTable({
    x: margin + tblW + tblGap,
    startY: y,
    width: tblW,
    headers: ['Fecha', 'Curso', 'Horas'],
    colRatios: [0.26, 0.52, 0.22],
    rows: capRows,
    emptyText: 'Sin capacitaciones registradas.'
  });

  // ==========================================================
  // 9. OBSERVACIONES GENERALES
  // ==========================================================
  y = 225.5;
  pdf.setFillColor(...GUINDA);
  pdf.roundedRect(margin, y, contentW, 6.8, 2.2, 2.2, 'F');
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(10);
  pdf.setTextColor(255, 255, 255);
  pdf.text('OBSERVACIONES GENERALES', pw / 2, y + 4.7, { align: 'center' });

  y = 234.8;
  const obsH = 31;
  pdf.setFillColor(229, 231, 235);
  pdf.roundedRect(margin + 0.8, y + 0.8, contentW, obsH, 5.5, 5.5, 'F');

  pdf.setFillColor(243, 244, 246);
  pdf.setDrawColor(209, 213, 219);
  pdf.setLineWidth(0.35);
  pdf.roundedRect(margin, y, contentW, obsH, 5.5, 5.5, 'FD');

  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(8.2);
  pdf.setTextColor(...TEXT_DARK);
  const obsLines = pdf.splitTextToSize(observaciones, contentW - 20);
  const obsStartY = y + Math.max(6, (obsH - Math.min(obsLines.length, 6) * 4.2) / 2) + 2.5;
  obsLines.slice(0, 6).forEach((ln, idx) => {
    pdf.text(ln, pw / 2, obsStartY + idx * 4.2, { align: 'center' });
  });

  // ==========================================================
  // 10. BARRA INFERIOR INSTITUCIONAL (SOLO EN EL PDF)
  // ==========================================================
  const footerH = 7.8;
  pdf.setFillColor(...GUINDA);
  pdf.rect(0, ph - footerH, pw, footerH, 'F');
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(7.5);
  pdf.setTextColor(255, 255, 255);
  pdf.text('SISTEMA DE TRANSPORTE METROPOLITANO  |  ACOTMA', pw / 2, ph - footerH + 5.1, { align: 'center' });

  const blob = pdf.output('blob');
  const filename = `Expediente_Conductor_T${datosGenerales.tarjeton}.pdf`;
  return { blob, filename };
};

