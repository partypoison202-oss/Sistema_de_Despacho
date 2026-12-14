import { jsPDF } from 'jspdf';
import API_BASE from '../config/api';

// ============================================================
// HELPERS DE FORMATO Y EXTRACCIÓN DE DATOS REALES
// ============================================================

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
    if (!isNaN(dt.getTime())) {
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
  return isNaN(dt.getTime()) ? 0 : dt.getTime();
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

export const DEMO_CAPACITACIONES = [
  { id: 'cap-1', fecha: '2026-02-10', curso: 'Manejo defensivo', horas: 4 },
  { id: 'cap-2', fecha: '2026-05-22', curso: 'Operación Zafiro', horas: 3 },
  { id: 'cap-3', fecha: '2026-09-18', curso: 'Atención al usuario', horas: 2 }
];

export const DEMO_PROXIMA_CITA_MEDICA = '07/11/2026';
export const DEMO_VENCIMIENTO_TARJETON = '15/08/2027';
export const DEMO_EXPEDICION_TARJETON = '04/11/2026';

// ============================================================
// CONSTRUCTOR DE DATOS DEL EXPEDIENTE
// ============================================================
export const buildExpedienteData = (conductor) => {
  const tarjetonLimpio = conductor?.tarjeton
    ? String(conductor.tarjeton).split('_BAJA_')[0]
    : '---';

  const nombreFormateado = toTitleCase(conductor?.nombre || `${conductor?.nombres || ''} ${conductor?.apellidos || ''}`);

  // 1. Siniestros reales
  const siniestrosRaw = parseDetalle(conductor?.accidentes_siniestros_detalle);
  const totalSiniestrosReal = Math.max(Number(conductor?.accidentes_siniestros) || 0, siniestrosRaw.length);

  let respConductor = 0;
  let respParticular = 0;
  let respCadaQuien = 0;

  const siniestrosNormalizados = siniestrosRaw.map((item, idx) => {
    const motivo = String(item?.motivo || item?.descripcion || 'Siniestro registrado').trim();
    const lower = `${item?.responsable || ''} ${motivo}`.toLowerCase();
    let responsable = item?.responsable || 'Por definir';
    if (lower.includes('particular') || lower.includes('tercero')) {
      respParticular += 1;
      if (!item?.responsable) responsable = 'Particular';
    } else if (lower.includes('responsable') || lower.includes('conductor') || lower.includes('operador')) {
      respConductor += 1;
      if (!item?.responsable) responsable = 'Conductor';
    } else {
      respCadaQuien += 1;
    }

    return {
      id: item?.id || `sin-${idx}`,
      fecha: item?.fecha || null,
      tipo: item?.tipo || motivo,
      responsable,
      motivo
    };
  });

  if (totalSiniestrosReal > siniestrosNormalizados.length) {
    respCadaQuien += totalSiniestrosReal - siniestrosNormalizados.length;
  }

  const siniestrosOrdenados = [...siniestrosNormalizados].sort((a, b) => getTimestamp(b.fecha) - getTimestamp(a.fecha));
  const pct = (val, total) => (total > 0 ? Math.round((val / total) * 100) : 0);

  const siniestrosSegments = [
    { label: 'Responsable', value: respConductor, pct: pct(respConductor, totalSiniestrosReal), color: '#ef5350' },
    { label: 'Particular', value: respParticular, pct: pct(respParticular, totalSiniestrosReal), color: '#1d9bf0' },
    { label: 'Cada quien su daño', value: respCadaQuien, pct: pct(respCadaQuien, totalSiniestrosReal), color: '#facc15' }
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

  // 4. Datos generales (reales + hardcodeados los que no existen en BD)
  const datosGenerales = {
    fotoUrl: getFotoUrl(conductor?.foto),
    nombre: nombreFormateado || 'Sin nombre registrado',
    tarjeton: tarjetonLimpio,
    telefono: conductor?.telefono || 'Sin registrar',
    referencia1: conductor?.referencia_1 || 'Sin registrar',
    referencia2: conductor?.referencia_2 || 'Sin registrar',
    tipoTarjeton: conductor?.tipo_tarjeton ? `Tipo ${conductor.tipo_tarjeton}` : 'Sin registrar',
    vencimientoTarjeton: conductor?.vencimiento_tarjeton
      ? formatearFecha(conductor.vencimiento_tarjeton)
      : DEMO_VENCIMIENTO_TARJETON,
    expedicionTarjeton: conductor?.expedicion_tarjeton
      ? formatearFecha(conductor.expedicion_tarjeton)
      : DEMO_EXPEDICION_TARJETON,
    vencimientoLicencia: conductor?.vigencia_licencia
      ? formatearFecha(conductor.vigencia_licencia)
      : 'Sin registrar',
    numeroLicencia: conductor?.numero_licencia || `HGO-${tarjetonLimpio !== '---' ? tarjetonLimpio : '1048'}-2024`
  };

  // 5. Restricciones médicas (real + campo cita hardcodeado)
  const restriccionesMedicas = conductor?.condicionamientos_medicos?.trim() || 'Sin restricciones médicas registradas.';
  const detalleMedicoExtra = [
    conductor?.enfermedades ? `Enfermedades: ${conductor.enfermedades}` : null,
    conductor?.alergias ? `Alergias: ${conductor.alergias}` : null,
    conductor?.tipo_sangre ? `Tipo de sangre: ${conductor.tipo_sangre}` : null
  ].filter(Boolean);

  const historialMedicoTexto = detalleMedicoExtra.length > 0
    ? detalleMedicoExtra.join(' · ')
    : 'Historial médico: sin observaciones relevantes para la operación.';

  return {
    datosGenerales,
    totalSiniestrosReal,
    siniestrosSegments,
    siniestrosOrdenados,
    totalEventos,
    eventosSegments,
    todosEventos,
    amonestacionesCount,
    amonestacionesList,
    ultimaCapacitacion: conductor?.ultima_capacitacion
      ? formatearFecha(conductor.ultima_capacitacion)
      : 'Sin registrar',
    proximaCapacitacion: conductor?.proxima_capacitacion
      ? formatearFecha(conductor.proxima_capacitacion)
      : 'Sin registrar',
    restriccionesMedicas,
    historialMedicoTexto,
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
 * Dibuja la dona de progreso de Horas Trabajadas en alta resolución.
 */
const renderHoursDonutPng = ({ trabajadas, programadas, porcentaje }) => {
  const size = 440;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  const cx = size / 2;
  const cy = size / 2;
  const lineWidth = 48;
  const radius = size / 2 - lineWidth / 2 - 12;

  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.strokeStyle = '#e5e7eb';
  ctx.lineWidth = lineWidth;
  ctx.stroke();

  const clamped = Math.max(0, Math.min(100, porcentaje));
  const start = -Math.PI / 2;
  const end = start + (clamped / 100) * Math.PI * 2;
  ctx.beginPath();
  ctx.arc(cx, cy, radius, start, end);
  ctx.strokeStyle = '#7b112c';
  ctx.lineWidth = lineWidth;
  ctx.lineCap = 'butt';
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  ctx.fillStyle = '#111827';
  ctx.font = '900 72px Helvetica, Arial, sans-serif';
  ctx.fillText(String(trabajadas), cx, cy - 66);

  ctx.font = '800 36px Helvetica, Arial, sans-serif';
  ctx.fillText('HORAS', cx, cy - 16);

  ctx.fillStyle = '#4b5563';
  ctx.font = '600 26px Helvetica, Arial, sans-serif';
  ctx.fillText(`de ${programadas} programadas`, cx, cy + 24);

  ctx.fillStyle = '#7b112c';
  ctx.font = '900 58px Helvetica, Arial, sans-serif';
  ctx.fillText(`${clamped}%`, cx, cy + 80);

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

export const generarPDFExpedienteConductor = async (conductor) => {
  const data = buildExpedienteData(conductor);
  const {
    datosGenerales,
    totalSiniestrosReal,
    siniestrosSegments,
    siniestrosOrdenados,
    totalEventos,
    eventosSegments,
    todosEventos,
    amonestacionesCount,
    ultimaCapacitacion,
    restriccionesMedicas,
    historialMedicoTexto,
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

    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(8.4);
    pdf.setTextColor(...TEXT_DARK);
    pdf.text(String(value || ''), rightTableX + rightLabelW + rightValW / 2, curRowY + rightRowH / 2 + 1.1, { align: 'center' });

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

  let legY = y + 6.2;
  const leg1X = margin + donutSize + 4;
  siniestrosSegments.forEach((seg) => {
    const rgb = seg.color === '#ef5350' ? [239, 83, 80] : seg.color === '#1d9bf0' ? [29, 155, 240] : [250, 204, 21];
    pdf.setFillColor(...rgb);
    pdf.circle(leg1X, legY - 1.0, 1.3, 'F');
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(7.3);
    pdf.setTextColor(...TEXT_DARK);
    pdf.text(seg.label, leg1X + 3, legY - 0.5);
    pdf.setFont('helvetica', 'bold');
    pdf.text(`${seg.value} (${seg.pct}%)`, leg1X + 3, legY + 3.0);
    legY += 8.6;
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

  // Dona 3: HORAS TRABAJADAS
  const col3Start = margin + col3W * 2;
  const donut3Png = renderHoursDonutPng(DEMO_HORAS_TRABAJADAS);
  pdf.addImage(donut3Png, 'PNG', col3Start + 1.5, y + 0.5, 30, 30);

  const metaX = col3Start + 34;
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(7.4);
  pdf.setTextColor(...TEXT_DARK);
  pdf.text(`Última jornada: ${DEMO_HORAS_TRABAJADAS.ultimaJornada}`, metaX, y + 10.5);
  pdf.text(`Semanal: ${DEMO_HORAS_TRABAJADAS.semanal}`, metaX, y + 16.0);
  const promLines = pdf.splitTextToSize(`Promedio por día: ${DEMO_HORAS_TRABAJADAS.promedioDia}`, col3Start + col3W - metaX - 1);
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
    { label: 'CAPACITACIONES', value: String(DEMO_CAPACITACIONES.length) },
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
    `Próxima cita médica: ${DEMO_PROXIMA_CITA_MEDICA}`
  ];
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(7.6);
  pdf.setTextColor(...TEXT_DARK);
  const medStartY = y + Math.max(4, (26 - medLines.length * 4.2) / 2) + 2;
  medLines.slice(0, 6).forEach((ln, idx) => {
    pdf.text(ln, margin + tblW / 2, medStartY + idx * 4.2, { align: 'center' });
  });

  // Bloque derecho: Capacitaciones Realizadas
  const capRows = DEMO_CAPACITACIONES.map((cap) => [
    formatearFecha(cap.fecha, true),
    cap.curso,
    String(cap.horas)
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
