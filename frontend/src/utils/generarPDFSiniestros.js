import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import stmLogo from '../assets/logo-stm.webp';
import { getFechaActualLocal } from './itinerarioUtils';

const cargarLogoTransparente = (src) =>
  new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = img.width;
      canvas.height = img.height;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0);
      const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const data = imageData.data;
      for (let i = 0; i < data.length; i += 4) {
        if (data[i] > 230 && data[i + 1] > 230 && data[i + 2] > 230) {
          data[i + 3] = 0;
        }
      }
      ctx.putImageData(imageData, 0, 0);
      resolve(canvas.toDataURL('image/png'));
    };
    img.onerror = () => resolve(null);
    img.src = src;
  });

function formatearFechaMX(fechaStr) {
  if (!fechaStr) return 'N/D';
  const partes = String(fechaStr).substring(0, 10).split('-');
  return partes.length === 3 ? `${partes[2]}/${partes[1]}/${partes[0]}` : fechaStr;
}

/**
 * Genera reporte PDF ejecutivo de consulta de siniestros, accidentes y percances.
 */
export const generarPDFSiniestros = async ({ eventos, resumen, periodoLabel, filtroLabel }) => {
  const pdf = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'letter' });
  const pageW = pdf.internal.pageSize.getWidth();
  const pageH = pdf.internal.pageSize.getHeight();
  const HEADER_H = 26;
  const marginX = 10;

  const logoDataUrl = await cargarLogoTransparente(stmLogo);
  const logoProps = logoDataUrl ? pdf.getImageProperties(logoDataUrl) : null;
  const fechaEmision = new Date().toLocaleString('es-MX', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

  const dibujarEncabezado = () => {
    pdf.setFillColor(15, 23, 42); // Slate oscuro distintivo del módulo Siniestros
    pdf.rect(0, 0, pageW, HEADER_H, 'F');

    pdf.setFillColor(185, 28, 28); // Acento carmesí
    pdf.rect(0, HEADER_H - 1.4, pageW, 1.4, 'F');

    if (logoDataUrl && logoProps) {
      const logoH = 17;
      const logoW = logoH * (logoProps.width / logoProps.height);
      pdf.addImage(logoDataUrl, 'PNG', marginX, (HEADER_H - 1.4 - logoH) / 2, logoW, logoH);
    }

    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(7.5);
    pdf.setTextColor(197, 160, 89);
    pdf.text('APLICACIÓN DE CONTROL DE TRANSPORTE MASIVO (ACOTMA)', pageW / 2 + 6, 8, { align: 'center' });

    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(13);
    pdf.setTextColor(255, 255, 255);
    pdf.text('REPORTE EJECUTIVO DE SINIESTROS, ACCIDENTES Y PERCANCES', pageW / 2 + 6, 15, { align: 'center' });

    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(7.6);
    pdf.setTextColor(203, 213, 225);
    pdf.text(
      `Periodo: ${periodoLabel}   |   Filtro: ${filtroLabel}   |   Emitido: ${fechaEmision}`,
      pageW / 2 + 6,
      21.5,
      { align: 'center' }
    );
  };

  dibujarEncabezado();

  // KPIs ejecutivos
  const kpiY = HEADER_H + 5;
  const kpiH = 14;
  const gap = 3;
  const kpis = [
    { label: 'TOTAL EVENTOS', value: resumen.total, bg: [248, 250, 252], border: [203, 213, 225], text: [15, 23, 42] },
    { label: 'SINIESTROS VIALES', value: resumen.siniestros_viales, bg: [254, 226, 226], border: [252, 165, 165], text: [153, 27, 27] },
    { label: 'CÓDIGOS CRÍTICOS', value: resumen.codigos_criticos, bg: [255, 237, 213], border: [253, 186, 116], text: [154, 52, 18] },
    { label: 'PERCANCES OPER.', value: resumen.percances_operativos, bg: [224, 242, 254], border: [125, 211, 252], text: [7, 89, 133] },
    { label: 'LESIONADOS / FALL.', value: `${resumen.total_lesionados} / ${resumen.total_fallecidos}`, bg: [243, 232, 255], border: [216, 180, 254], text: [107, 33, 168] },
    { label: 'UNIDADES AFECT.', value: resumen.unidades_afectadas, bg: [241, 245, 249], border: [203, 213, 225], text: [51, 65, 85] },
  ];

  const cardW = (pageW - marginX * 2 - gap * (kpis.length - 1)) / kpis.length;
  kpis.forEach((k, idx) => {
    const x = marginX + idx * (cardW + gap);
    pdf.setFillColor(...k.bg);
    pdf.setDrawColor(...k.border);
    pdf.roundedRect(x, kpiY, cardW, kpiH, 1.8, 1.8, 'FD');

    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(6.2);
    pdf.setTextColor(...k.text);
    pdf.text(k.label, x + cardW / 2, kpiY + 5, { align: 'center' });

    pdf.setFontSize(11);
    pdf.text(String(k.value), x + cardW / 2, kpiY + 11.5, { align: 'center' });
  });

  const bodyRows = eventos.map((ev, idx) => [
    idx + 1,
    `${formatearFechaMX(ev.fecha)}${ev.hora ? `\n${ev.hora}` : ''}${ev.folio ? `\n${ev.folio}` : ''}`,
    ev.tipo_label,
    `${ev.numero_economico}\n(${ev.tipo_unidad})`,
    ev.conductor ? `${ev.conductor}${ev.conductor_tarjeton ? `\nT-${ev.conductor_tarjeton}` : ''}` : 'Sin vincular',
    ev.ruta,
    ev.ubicacion,
    ev.lesionados > 0 || ev.fallecidos > 0 ? `L:${ev.lesionados} / F:${ev.fallecidos}` : '0',
    ev.resumen.length > 130 ? `${ev.resumen.slice(0, 127)}...` : ev.resumen,
  ]);

  autoTable(pdf, {
    startY: kpiY + kpiH + 4,
    margin: { left: marginX, right: marginX, top: HEADER_H + 4, bottom: 14 },
    head: [['#', 'FECHA / FOLIO', 'TIPO EVENTO', 'UNIDAD', 'CONDUCTOR', 'RUTA', 'UBICACIÓN', 'AFECT.', 'DESCRIPCIÓN / HECHOS']],
    body: bodyRows,
    styles: {
      font: 'helvetica',
      fontSize: 7.2,
      cellPadding: 1.9,
      valign: 'middle',
      textColor: [30, 41, 59],
      lineColor: [226, 232, 240],
      lineWidth: 0.2,
    },
    headStyles: {
      fillColor: [15, 23, 42],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      halign: 'center',
    },
    alternateRowStyles: {
      fillColor: [248, 250, 252],
    },
    columnStyles: {
      0: { halign: 'center', cellWidth: 7 },
      1: { halign: 'center', cellWidth: 23 },
      2: { halign: 'center', fontStyle: 'bold', cellWidth: 26 },
      3: { halign: 'center', cellWidth: 22 },
      4: { halign: 'left', cellWidth: 34 },
      5: { halign: 'center', cellWidth: 16 },
      6: { halign: 'left', cellWidth: 38 },
      7: { halign: 'center', cellWidth: 15 },
      8: { halign: 'left' },
    },
    didDrawPage: (data) => {
      if (data.pageNumber > 1) {
        dibujarEncabezado();
      }
    },
  });

  const totalPages = pdf.internal.getNumberOfPages();
  for (let i = 1; i <= totalPages; i++) {
    pdf.setPage(i);
    pdf.setDrawColor(226, 232, 240);
    pdf.line(marginX, pageH - 10, pageW - marginX, pageH - 10);

    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(7.2);
    pdf.setTextColor(100, 116, 139);
    pdf.text('ACOTMA · Módulo de Siniestros · Reporte Ejecutivo', marginX, pageH - 6);
    pdf.text(`Página ${i} de ${totalPages}`, pageW - marginX, pageH - 6, { align: 'right' });
  }

  const fechaArchivo = getFechaActualLocal();
  pdf.save(`Reporte_Siniestros_${fechaArchivo}.pdf`);
};
