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

const COLORES_ESTADO = {
  vencido: { bg: [254, 226, 226], text: [153, 27, 27] },
  por_vencer: { bg: [254, 243, 199], text: [146, 64, 14] },
  vigente: { bg: [220, 252, 231], text: [22, 101, 52] },
  sin_registro: { bg: [241, 245, 249], text: [100, 116, 139] },
};

/**
 * Genera el reporte PDF institucional de vigencias de licencias y tarjetones de operadores.
 */
export const generarPDFVigenciasOperadores = async ({
  registros,
  resumen,
  filtros,
  fechaEmision,
}) => {
  const pdf = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'letter' });
  const pageW = pdf.internal.pageSize.getWidth();
  const pageH = pdf.internal.pageSize.getHeight();
  const HEADER_H = 26;

  const logoDataUrl = await cargarLogoTransparente(stmLogo);
  const logoProps = logoDataUrl ? pdf.getImageProperties(logoDataUrl) : null;

  const tituloReporte =
    filtros.tipoDocumento === 'licencia'
      ? 'REPORTE DE VIGENCIA DE LICENCIAS DE CONDUCIR'
      : filtros.tipoDocumento === 'tarjeton'
        ? 'REPORTE DE VIGENCIA DE TARJETONES DE OPERADORES'
        : 'REPORTE DE VIGENCIA DE LICENCIAS Y TARJETONES';

  const dibujarEncabezado = () => {
    pdf.setFillColor(96, 26, 42); // #601a2a vino institucional ACOTMA
    pdf.rect(0, 0, pageW, HEADER_H, 'F');

    pdf.setFillColor(197, 160, 89); // #c5a059 dorado institucional
    pdf.rect(0, HEADER_H - 1.4, pageW, 1.4, 'F');

    if (logoDataUrl && logoProps) {
      const logoH = 18;
      const logoW = logoH * (logoProps.width / logoProps.height);
      pdf.addImage(logoDataUrl, 'PNG', 10, (HEADER_H - 1.4 - logoH) / 2, logoW, logoH);
    }

    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(7.5);
    pdf.setTextColor(197, 160, 89);
    pdf.text('APLICACIÓN DE CONTROL DE TRANSPORTE MASIVO (ACOTMA)', pageW / 2 + 6, 8, { align: 'center' });

    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(13);
    pdf.setTextColor(255, 255, 255);
    pdf.text(tituloReporte, pageW / 2 + 6, 15, { align: 'center' });

    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(7.8);
    pdf.setTextColor(241, 245, 249);
    pdf.text(
      `Fecha de emisión: ${fechaEmision}   |   Filtro: ${filtros.estadoLabel}   |   Alerta por vencer: ≤ ${filtros.umbralDias} días   |   Tipo: ${filtros.tipoTarjetonLabel}`,
      pageW / 2 + 6,
      21.5,
      { align: 'center' }
    );
  };

  dibujarEncabezado();

  // Tarjetas KPI de resumen
  const kpiY = HEADER_H + 5;
  const kpiH = 14;
  const marginX = 10;
  const gap = 3;
  const kpis = [
    { label: 'TOTAL EN REPORTE', value: resumen.total, bg: [248, 250, 252], border: [203, 213, 225], text: [15, 23, 42] },
    { label: 'VENCIDOS', value: resumen.vencidos, bg: [254, 226, 226], border: [252, 165, 165], text: [153, 27, 27] },
    { label: `POR VENCER (≤${filtros.umbralDias}D)`, value: resumen.porVencer, bg: [254, 243, 199], border: [252, 211, 77], text: [146, 64, 14] },
    { label: 'VIGENTES', value: resumen.vigentes, bg: [220, 252, 231], border: [134, 239, 172], text: [22, 101, 52] },
    { label: 'SIN FECHA', value: resumen.sinRegistro, bg: [241, 245, 249], border: [203, 213, 225], text: [71, 85, 105] },
  ];

  const cardW = (pageW - marginX * 2 - gap * (kpis.length - 1)) / kpis.length;
  kpis.forEach((k, idx) => {
    const x = marginX + idx * (cardW + gap);
    pdf.setFillColor(...k.bg);
    pdf.setDrawColor(...k.border);
    pdf.roundedRect(x, kpiY, cardW, kpiH, 1.8, 1.8, 'FD');

    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(6.5);
    pdf.setTextColor(...k.text);
    pdf.text(k.label, x + cardW / 2, kpiY + 5, { align: 'center' });

    pdf.setFontSize(12);
    pdf.text(String(k.value), x + cardW / 2, kpiY + 11.5, { align: 'center' });
  });

  // Columnas dinámicas según tipo de reporte
  const mostrarLic = filtros.tipoDocumento === 'ambos' || filtros.tipoDocumento === 'licencia';
  const mostrarTarj = filtros.tipoDocumento === 'ambos' || filtros.tipoDocumento === 'tarjeton';

  const headRow = ['#', 'TARJETÓN', 'TIPO', 'OPERADOR'];
  const estadoCols = [];

  if (mostrarLic) {
    headRow.push('NO. LICENCIA', 'VENC. LICENCIA', 'ESTADO LICENCIA');
    estadoCols.push({ index: headRow.length - 1, key: 'estadoLicencia' });
  }
  if (mostrarTarj) {
    headRow.push('EXP. TARJETÓN', 'VENC. TARJETÓN', 'ESTADO TARJETÓN');
    estadoCols.push({ index: headRow.length - 1, key: 'estadoTarjeton' });
  }

  const bodyRows = registros.map((r, idx) => {
    const row = [idx + 1, r.tarjetonLimpio, r.tipoTarjeton, r.nombreCompleto];
    if (mostrarLic) {
      row.push(r.numeroLicencia || 'No registrado', r.vigenciaLicenciaFmt, r.estadoLicencia.textoCorto);
    }
    if (mostrarTarj) {
      row.push(r.expedicionTarjetonFmt, r.vencimientoTarjetonFmt, r.estadoTarjeton.textoCorto);
    }
    return row;
  });

  autoTable(pdf, {
    startY: kpiY + kpiH + 4,
    margin: { left: marginX, right: marginX, top: HEADER_H + 4, bottom: 14 },
    head: [headRow],
    body: bodyRows,
    styles: {
      font: 'helvetica',
      fontSize: filtros.tipoDocumento === 'ambos' ? 7.3 : 8.2,
      cellPadding: 2.2,
      valign: 'middle',
      textColor: [30, 41, 59],
      lineColor: [226, 232, 240],
      lineWidth: 0.2,
    },
    headStyles: {
      fillColor: [96, 26, 42],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      halign: 'center',
    },
    alternateRowStyles: {
      fillColor: [248, 250, 252],
    },
    columnStyles: {
      0: { halign: 'center', cellWidth: 9 },
      1: { halign: 'center', fontStyle: 'bold', cellWidth: 20 },
      2: { halign: 'center', cellWidth: 13 },
      3: { halign: 'left' },
    },
    didParseCell: (data) => {
      if (data.section !== 'body') return;
      const rec = registros[data.row.index];
      if (!rec) return;

      for (const colMeta of estadoCols) {
        if (data.column.index === colMeta.index) {
          const estadoObj = rec[colMeta.key];
          const paleta = COLORES_ESTADO[estadoObj?.codigo] || COLORES_ESTADO.sin_registro;
          data.cell.styles.fillColor = paleta.bg;
          data.cell.styles.textColor = paleta.text;
          data.cell.styles.fontStyle = 'bold';
          data.cell.styles.halign = 'center';
        }
      }
    },
    didDrawPage: (data) => {
      if (data.pageNumber > 1) {
        dibujarEncabezado();
      }
    },
  });

  // Pie de página con numeración total
  const totalPages = pdf.internal.getNumberOfPages();
  for (let i = 1; i <= totalPages; i++) {
    pdf.setPage(i);
    pdf.setDrawColor(226, 232, 240);
    pdf.line(marginX, pageH - 10, pageW - marginX, pageH - 10);

    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(7.2);
    pdf.setTextColor(100, 116, 139);
    pdf.text('ACOTMA · Control de Personas Conductoras · Reportería de Vigencias', marginX, pageH - 6);
    pdf.text(`Página ${i} de ${totalPages}`, pageW - marginX, pageH - 6, { align: 'right' });
  }

  const fechaArchivo = getFechaActualLocal();
  const sufijoTipo =
    filtros.tipoDocumento === 'licencia'
      ? 'Licencias'
      : filtros.tipoDocumento === 'tarjeton'
        ? 'Tarjetones'
        : 'Licencias_y_Tarjetones';
  pdf.save(`Reporte_Vigencias_${sufijoTipo}_${fechaArchivo}.pdf`);
};
