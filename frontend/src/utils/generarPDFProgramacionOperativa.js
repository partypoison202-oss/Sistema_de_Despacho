import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';

// Helper: Caché en memoria para evitar recargas y conversiones de canvas repetidas
const logoCache = new Map();

const getLogoData = (url) => {
  if (logoCache.has(url)) {
    return logoCache.get(url);
  }
  const promise = new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = img.naturalWidth;
        canvas.height = img.naturalHeight;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0);
        resolve({
          base64: canvas.toDataURL('image/png'),
          width: img.naturalWidth,
          height: img.naturalHeight,
        });
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = url;
  });
  logoCache.set(url, promise);
  return promise;
};

// Precarga inmediata de logos en segundo plano
if (typeof window !== 'undefined') {
  getLogoData('/images/acotma_logo_connombre_contorno_v2.png').catch(() => {});
  getLogoData('/images/escudo_hidalgo.png').catch(() => {});
}

export const generarPDFProgramacionOperativa = async (previewData, action = 'base64', totales = null, options = {}) => {
  const doc = new jsPDF({ orientation: 'landscape' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();

  const fecha = new Date().toLocaleDateString('es-MX', {
    weekday: 'long', year: 'numeric', month: 'long', day: 'numeric'
  });
  const horaGeneracion = new Date().toLocaleTimeString('es-MX', {
    hour: '2-digit', minute: '2-digit'
  });

  // ── Colores corporativos ──
  const vino = [107, 29, 51];
  const vinoOscuro = [74, 16, 32];
  const dorado = [197, 160, 89];
  const grisTexto = [75, 85, 99];

  // ── ENCABEZADO ──
  const headerAlto = 26;
  doc.setFillColor(...vino);
  doc.rect(0, 0, pageWidth, headerAlto, 'F');
  // Franja dorada inferior del header
  doc.setFillColor(...dorado);
  doc.rect(0, headerAlto, pageWidth, 1.2, 'F');

  const logoAltoMM = 22;
  const logoY = (headerAlto - logoAltoMM) / 2;

  let textoX = 14;
  let textoRightLimit = pageWidth - 14;

  // ── LOGOS (Carga paralela y ultra-rápida en memoria) ──
  try {
    const [logoLeft, logoRight] = await Promise.all([
      getLogoData('/images/acotma_logo_connombre_contorno_v2.png'),
      getLogoData('/images/escudo_hidalgo.png'),
    ]);

    if (logoLeft?.base64 && logoLeft.height > 0) {
      const anchoMM = (logoLeft.width / logoLeft.height) * logoAltoMM;
      doc.addImage(logoLeft.base64, 'PNG', 14, logoY, anchoMM, logoAltoMM, undefined, 'FAST');
      textoX = 14 + anchoMM + 6;
    }

    if (logoRight?.base64 && logoRight.height > 0) {
      const anchoMM = (logoRight.width / logoRight.height) * logoAltoMM;
      const logoXDerecho = pageWidth - 14 - anchoMM;
      doc.addImage(logoRight.base64, 'PNG', logoXDerecho, logoY, anchoMM, logoAltoMM, undefined, 'FAST');
      textoRightLimit = logoXDerecho - 6;
    }
  } catch (e) {
    console.warn('Advertencia al cargar logos para el PDF:', e);
  }

  // ── TÍTULO (centrado entre ambos logos) ──
  const tituloAncho = textoRightLimit - textoX;
  const tituloCentro = textoX + tituloAncho / 2;

  doc.setTextColor(255, 255, 255);
  doc.setFontSize(15);
  doc.setFont('helvetica', 'bold');
  doc.text('Programación Operativa Diaria', tituloCentro, 11, { align: 'center' });

  doc.setFontSize(8.5);
  doc.setFont('helvetica', 'normal');
  doc.text('Reporte de unidades, conductores y rutas', tituloCentro, 17, { align: 'center' });

  const fechaCapitalizada = fecha.charAt(0).toUpperCase() + fecha.slice(1);
  doc.setFontSize(7.5);
  doc.text(`${fechaCapitalizada} · Generado a las ${horaGeneracion} hrs`, tituloCentro, 22.5, { align: 'center' });

  // ── RESUMEN POR ESTATUS ──
  const conteo = (Array.isArray(previewData) ? previewData : []).reduce((acc, fila) => {
    const motivoRaw = String(fila.MOTIVO || fila.motivo || fila.MOTIVO_ESTATUS || fila.motivo_estatus || fila.FALLA || fila.falla || '').trim();
    const esCorridaPerdida = Boolean(fila.ES_CORRIDA_PERDIDA || fila.es_corrida_perdida || /falta\s+de\s+t6|02\s+falta|o2\s+falta|corrida\s+perdida/i.test(motivoRaw));
    
    if (esCorridaPerdida) {
      acc.corridasPerdidas = (acc.corridasPerdidas || 0) + 1;
    }

    const est = String(fila.ESTATUS || 'sin_estatus').toLowerCase().trim();
    if (est.includes('operaci')) acc.operacion = (acc.operacion || 0) + 1;
    else if (est.includes('reserva')) acc.reserva = (acc.reserva || 0) + 1;
    else if (est.includes('mantenimiento')) acc.mantenimiento = (acc.mantenimiento || 0) + 1;
    else if (est.includes('percance')) acc.percance = (acc.percance || 0) + 1;
    return acc;
  }, { operacion: 0, reserva: 0, mantenimiento: 0, percance: 0, corridasPerdidas: 0 });

  const totalProgramadas = totales?.programadas ?? conteo.operacion;
  const enOperacion = totales?.operacion ?? conteo.operacion;
  const enReserva = totales?.reserva ?? conteo.reserva;
  const enMantenimiento = totales?.mantenimiento ?? conteo.mantenimiento;

  const resumenItems = [
    { label: 'Total programadas', valor: totalProgramadas, color: vinoOscuro },
    { label: 'En operación', valor: enOperacion, color: [46, 125, 50] },
    { label: 'En reserva', valor: enReserva, color: [30, 90, 168] },
    { label: 'Mantenimiento', valor: enMantenimiento, color: [184, 134, 11] },
  ];

  if (conteo.corridasPerdidas > 0) {
    resumenItems.push({ label: 'Corridas perdidas', valor: conteo.corridasPerdidas, color: [153, 27, 27] });
  }

  const resumenY = 34;
  const boxWidth = (pageWidth - 20 - (resumenItems.length - 1) * 4) / resumenItems.length;
  resumenItems.forEach((item, i) => {
    const x = 10 + i * (boxWidth + 4);
    doc.setFillColor(248, 248, 248);
    doc.setDrawColor(220, 220, 220);
    doc.roundedRect(x, resumenY, boxWidth, 14, 1.5, 1.5, 'FD');
    doc.setFillColor(...item.color);
    doc.roundedRect(x, resumenY, 2, 14, 1, 1, 'F');

    doc.setTextColor(...item.color);
    doc.setFontSize(13);
    doc.setFont('helvetica', 'bold');
    doc.text(String(item.valor), x + 6, resumenY + 7);

    doc.setTextColor(...grisTexto);
    doc.setFontSize(7.5);
    doc.setFont('helvetica', 'normal');
    doc.text(item.label, x + 6, resumenY + 11.5);
  });

  // ── TABLA ──
  const omitirRelevosYPatioNorte = Boolean(options?.omitirRelevosYPatioNorte || options?.esDespacho);

  const columnas = omitirRelevosYPatioNorte
    ? ['Económico', 'Tipo', 'Estatus', 'Ruta', 'Tarjetón', 'Conductor', 'Hora\nAcople', 'Hora\nSalida', 'Acople', 'Nueva H.\nAcople', 'Ciclos\nPerdidos', 'Corrida']
    : ['Económico', 'Tipo', 'Estatus', 'Ruta', 'Tarjetón', 'Conductor', 'Rel.\nTarjetón', 'Rel.\nConductor', 'Rel.\nHora', 'Hora\nAcople', 'Hora\nSalida', 'Patio\nNorte', 'Acople', 'Nueva H.\nAcople', 'Ciclos\nPerdidos', 'Corrida'];

  const filas = (Array.isArray(previewData) ? previewData : []).map(fila => {
    const isPatioNorte = fila.PATIO_NORTE === true || fila.PATIO_NORTE === 1 || fila.PATIO_NORTE === '1' || String(fila.PATIO_NORTE).toLowerCase() === 'true' || String(fila.PATIO_NORTE).toUpperCase() === 'SÍ' || String(fila.PATIO_NORTE).toUpperCase() === 'SI' || fila.TRANSPORTE_PATIO_NORTE === true || fila.TRANSPORTE_PATIO_NORTE === 1 || fila.TRANSPORTE_PATIO_NORTE === '1' || String(fila.TRANSPORTE_PATIO_NORTE).toLowerCase() === 'true' || String(fila.TRANSPORTE_PATIO_NORTE).toUpperCase() === 'SÍ' || String(fila.TRANSPORTE_PATIO_NORTE).toUpperCase() === 'SI' || fila['PATIO NORTE'] || fila['Patio Norte'];
    const nuevaHoraAcopleVal = (fila.NUEVA_HORA_ACOPLE || fila.nueva_hora_acople || fila.nuevaHoraAcople || '').toString().trim();
    const ciclosPerdidosVal = (fila.CICLO || fila.ciclo || fila.Ciclo || '').toString().trim();

    const motivoRaw = String(
      fila.MOTIVO || fila.motivo || fila.MOTIVO_ESTATUS || fila.motivo_estatus ||
      fila.FALLA || fila.falla || ''
    ).trim();

    const esCorridaPerdida = Boolean(
      fila.ES_CORRIDA_PERDIDA || fila.es_corrida_perdida ||
      /falta\s+de\s+t6|02\s+falta|o2\s+falta|corrida\s+perdida/i.test(motivoRaw)
    );

    const estatusCalculado = esCorridaPerdida 
      ? 'CORRIDA PERDIDA' 
      : (fila.ESTATUS ?? fila.estatus ?? '').toUpperCase();

    const rutaCalculada = fila.RUTA || (esCorridaPerdida ? (fila.MANTENIMIENTO_RUTA || fila.mantenimiento_ruta || '') : '') || fila.ruta || '';
    const corridaCalculada = fila.CORRIDAS ?? (esCorridaPerdida ? (fila.MANTENIMIENTO_CORRIDA ?? fila.mantenimiento_corrida ?? '') : '') ?? fila.corridas ?? '';
    const horaAcopleCalculada = fila.HORA_DE_ACOPLE || (esCorridaPerdida ? (fila.HORA_PROGRAMADA_ORIGINAL || fila.hora_salida_programada || '') : '') || fila.hora_salida_patio || '';
    const acopleCalculado = fila.ACOPLE || (esCorridaPerdida ? (fila.ACOPLE_ORIGINAL || '') : '') || fila.acople || '';

    if (omitirRelevosYPatioNorte) {
      return [
        fila.ECONOMICO ?? fila.numero_eco ?? '',
        fila.TIPO_DE_UNIDAD ?? fila.tipo ?? '',
        estatusCalculado,
        rutaCalculada,
        fila.TARJETON ? String(fila.TARJETON).padStart(4, '0') : (fila.tarjeton ? String(fila.tarjeton).padStart(4, '0') : ''),
        fila.NOMBRE_CONDUCTOR ?? fila.conductor ?? '',
        horaAcopleCalculada,
        fila.HORA_REAL_SALIDA_PATIO ?? fila.hora_real_salida_patio ?? '',
        acopleCalculado,
        nuevaHoraAcopleVal,
        ciclosPerdidosVal,
        corridaCalculada,
      ];
    }

    return [
      fila.ECONOMICO ?? fila.numero_eco ?? '',
      fila.TIPO_DE_UNIDAD ?? fila.tipo ?? '',
      estatusCalculado,
      rutaCalculada,
      fila.TARJETON ? String(fila.TARJETON).padStart(4, '0') : (fila.tarjeton ? String(fila.tarjeton).padStart(4, '0') : ''),
      fila.NOMBRE_CONDUCTOR ?? fila.conductor ?? '',
      fila.RELEVO_TARJETON ? String(fila.RELEVO_TARJETON).padStart(4, '0') : (fila.relevo_tarjeton ? String(fila.relevo_tarjeton).padStart(4, '0') : ''),
      fila.RELEVO_CONDUCTOR ?? fila.relevo_conductor ?? '',
      fila.RELEVO_HORA ?? fila.relevo_hora ?? '',
      horaAcopleCalculada,
      fila.HORA_REAL_SALIDA_PATIO ?? fila.hora_real_salida_patio ?? '',
      isPatioNorte ? 'SÍ' : '',
      acopleCalculado,
      nuevaHoraAcopleVal,
      ciclosPerdidosVal,
      corridaCalculada,
    ];
  });

  const leyenda = [
    { color: [198, 239, 206], label: 'Operación' },
    { color: [221, 235, 247], label: 'Reserva' },
    { color: [255, 242, 204], label: 'Mantenimiento' },
    { color: [252, 228, 228], label: 'Percance' },
    { color: [254, 226, 226], label: 'Corrida Perdida' },
  ];
  let legendX = 10;
  doc.setFontSize(7.5);
  leyenda.forEach(item => {
    doc.setFillColor(...item.color);
    doc.setDrawColor(200, 200, 200);
    doc.roundedRect(legendX, resumenY + 18, 4, 4, 0.5, 0.5, 'FD');
    doc.setTextColor(...grisTexto);
    doc.text(item.label, legendX + 6, resumenY + 21.2);
    legendX += doc.getTextWidth(item.label) + 14;
  });

  const columnStyles16 = {
    0: { cellWidth: 18, halign: 'center' }, // Económico (amplio para evitar saltos)
    1: { cellWidth: 19, halign: 'center' }, // Tipo (URBANUSS cabe completo en una sola línea)
    2: { cellWidth: 21, halign: 'center' }, // Estatus
    3: { cellWidth: 11, halign: 'center' }, // Ruta
    4: { cellWidth: 13, halign: 'center' }, // Tarjetón
    5: { cellWidth: 38, halign: 'left' },   // Conductor
    6: { cellWidth: 13, halign: 'center' }, // Rel. Tarjetón
    7: { cellWidth: 26, halign: 'left' },   // Rel. Conductor
    8: { cellWidth: 12, halign: 'center' }, // Rel. Hora
    9: { cellWidth: 15, halign: 'center' }, // Hora Acople
    10: { cellWidth: 15, halign: 'center' }, // Hora Salida
    11: { cellWidth: 13, halign: 'center' }, // Patio Norte
    12: { cellWidth: 13, halign: 'center' }, // Acople
    13: { cellWidth: 15, halign: 'center' }, // Nueva H. Acople
    14: { cellWidth: 15, halign: 'center' }, // Ciclos Perdidos
    15: { cellWidth: 10, halign: 'center' }, // Corrida
  };

  const columnStyles12 = {
    0: { cellWidth: 20, halign: 'center' }, // Económico
    1: { cellWidth: 24, halign: 'center' }, // Tipo (URBANUSS cabe completo)
    2: { cellWidth: 24, halign: 'center' }, // Estatus
    3: { cellWidth: 14, halign: 'center' }, // Ruta
    4: { cellWidth: 18, halign: 'center' }, // Tarjetón
    5: { cellWidth: 53, halign: 'left' },   // Conductor
    6: { cellWidth: 20, halign: 'center' }, // Hora Acople
    7: { cellWidth: 20, halign: 'center' }, // Hora Salida
    8: { cellWidth: 18, halign: 'center' }, // Acople
    9: { cellWidth: 24, halign: 'center' }, // Nueva H. Acople
    10: { cellWidth: 24, halign: 'center' }, // Ciclos Perdidos
    11: { cellWidth: 18, halign: 'center' }, // Corrida
  };

  const nuevaHoraColIndex = omitirRelevosYPatioNorte ? 9 : 13;
  const ciclosColIndex = omitirRelevosYPatioNorte ? 10 : 14;

  autoTable(doc, {
    head: [columnas],
    body: filas,
    startY: resumenY + 28,
    margin: { left: 10, right: 10 },
    styles: {
      fontSize: 7.5,
      cellPadding: { top: 2, bottom: 2, left: 1, right: 1 },
      valign: 'middle',
      lineColor: [225, 225, 225],
      lineWidth: 0.1,
      overflow: 'linebreak',
    },
    headStyles: {
      fillColor: vino,
      textColor: 255,
      fontStyle: 'bold',
      halign: 'center',
      valign: 'middle',
      fontSize: 7.5,
      cellPadding: { top: 2.5, bottom: 2.5, left: 1, right: 1 },
      overflow: 'linebreak',
    },
    bodyStyles: { halign: 'center', textColor: [40, 40, 40] },
    alternateRowStyles: { fillColor: [250, 248, 245] },
    columnStyles: omitirRelevosYPatioNorte ? columnStyles12 : columnStyles16,
    didParseCell: (data) => {
      if (data.section === 'body' && data.column.index === 2) {
        const estatus = String(filas[data.row.index]?.[2] ?? '').toLowerCase();
        if (estatus.includes('corrida') || estatus.includes('perdida')) {
          data.cell.styles.fillColor = [254, 226, 226];
          data.cell.styles.textColor = [153, 27, 27];
          data.cell.styles.fontStyle = 'bold';
        } else if (estatus === 'operacion') {
          data.cell.styles.fillColor = [198, 239, 206];
          data.cell.styles.textColor = [30, 90, 30];
          data.cell.styles.fontStyle = 'bold';
        } else if (estatus === 'reserva') {
          data.cell.styles.fillColor = [221, 235, 247];
          data.cell.styles.textColor = [20, 60, 110];
          data.cell.styles.fontStyle = 'bold';
        } else if (estatus === 'mantenimiento') {
          data.cell.styles.fillColor = [255, 242, 204];
          data.cell.styles.textColor = [130, 95, 10];
          data.cell.styles.fontStyle = 'bold';
        } else if (estatus === 'percance') {
          data.cell.styles.fillColor = [252, 228, 228];
          data.cell.styles.textColor = [150, 40, 40];
          data.cell.styles.fontStyle = 'bold';
        }
      }

      // Resaltar suavemente la nueva hora de acople y los ciclos perdidos si existen
      if (data.section === 'body' && (data.column.index === nuevaHoraColIndex || data.column.index === ciclosColIndex) && data.cell.raw) {
        data.cell.styles.fontStyle = 'bold';
        data.cell.styles.textColor = [160, 50, 50];
      }
    },
    didDrawPage: () => {
      const pageCount = doc.internal.getNumberOfPages();
      const currentPage = doc.internal.getCurrentPageInfo().pageNumber;

      doc.setDrawColor(...dorado);
      doc.setLineWidth(0.4);
      doc.line(10, pageHeight - 12, pageWidth - 10, pageHeight - 12);

      doc.setFontSize(7.5);
      doc.setTextColor(...grisTexto);
      doc.setFont('helvetica', 'normal');
      doc.text('ACOTMA — Aplicación de Control de Transporte Masivo — Documento generado automáticamente', 10, pageHeight - 7);
      doc.text(`Página ${currentPage} de ${pageCount}`, pageWidth - 10, pageHeight - 7, { align: 'right' });
    },
  });

  if (action === 'download') {
    const nombreArchivo = options?.nombreArchivo || (omitirRelevosYPatioNorte ? 'Programacion_Operativa_Despacho.pdf' : 'Programacion_Operativa.pdf');
    doc.save(nombreArchivo);
    return null;
  }
  return doc.output('datauristring').split(',')[1];
};
