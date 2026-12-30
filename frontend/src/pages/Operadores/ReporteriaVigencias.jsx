import { useMemo, useState } from 'react';
import Swal from 'sweetalert2';
import { generarPDFVigenciasOperadores } from '../../utils/generarPDFVigenciasOperadores';
import { getFechaActualLocal } from '../../utils/itinerarioUtils';

const MS_POR_DIA = 86400000;
const ITEMS_POR_PAGINA = 25;

function obtenerHoyLocalMs() {
  const ahora = new Date();
  return new Date(ahora.getFullYear(), ahora.getMonth(), ahora.getDate()).getTime();
}

function parseFechaLocalMs(fechaStr) {
  if (!fechaStr) return null;
  const raw = String(fechaStr).substring(0, 10);
  const partes = raw.split('-');
  if (partes.length !== 3) return null;
  const anio = Number(partes[0]);
  const mes = Number(partes[1]);
  const dia = Number(partes[2]);
  if (!anio || !mes || !dia) return null;
  const dt = new Date(anio, mes - 1, dia);
  return Number.isNaN(dt.getTime()) ? null : dt.getTime();
}

function formatearFechaMX(fechaStr) {
  if (!fechaStr) return 'Sin fecha';
  const raw = String(fechaStr).substring(0, 10);
  const partes = raw.split('-');
  if (partes.length === 3 && partes[0].length === 4) {
    return `${partes[2].padStart(2, '0')}/${partes[1].padStart(2, '0')}/${partes[0]}`;
  }
  return raw;
}

function formatearNombreTitulo(texto) {
  if (!texto) return '';
  return String(texto)
    .trim()
    .toLowerCase()
    .replace(/\S+/g, (w) => w.charAt(0).toUpperCase() + w.slice(1));
}

function evaluarVigencia(fechaStr, umbralDias, hoyMs) {
  const fechaMs = parseFechaLocalMs(fechaStr);
  if (fechaMs === null) {
    return {
      codigo: 'sin_registro',
      diasRestantes: null,
      etiqueta: 'Sin fecha',
      textoCorto: 'Sin fecha',
      prioridad: 3,
    };
  }

  const dias = Math.round((fechaMs - hoyMs) / MS_POR_DIA);

  if (dias < 0) {
    const absDias = Math.abs(dias);
    return {
      codigo: 'vencido',
      diasRestantes: dias,
      etiqueta: absDias === 1 ? 'Vencido hace 1 día' : `Vencido hace ${absDias} días`,
      textoCorto: `VENCIDO (-${absDias}d)`,
      prioridad: 0,
    };
  }

  if (dias === 0) {
    return {
      codigo: 'por_vencer',
      diasRestantes: 0,
      etiqueta: 'Vence hoy',
      textoCorto: 'VENCE HOY',
      prioridad: 1,
    };
  }

  if (dias <= umbralDias) {
    return {
      codigo: 'por_vencer',
      diasRestantes: dias,
      etiqueta: dias === 1 ? 'Vence en 1 día' : `Vence en ${dias} días`,
      textoCorto: `POR VENCER (${dias}d)`,
      prioridad: 1,
    };
  }

  return {
    codigo: 'vigente',
    diasRestantes: dias,
    etiqueta: `Vigente (${dias} días)`,
    textoCorto: `VIGENTE (${dias}d)`,
    prioridad: 2,
  };
}

function resolverEstadoCombinado(estLic, estTarj, tipoDocumento) {
  if (tipoDocumento === 'licencia') return estLic;
  if (tipoDocumento === 'tarjeton') return estTarj;

  // Para "ambos": prioriza vencido > por_vencer > vigente > sin_registro
  const ambos = [estLic, estTarj];
  const vencidos = ambos.filter((e) => e.codigo === 'vencido');
  if (vencidos.length > 0) {
    return vencidos.sort((a, b) => (a.diasRestantes ?? 0) - (b.diasRestantes ?? 0))[0];
  }
  const porVencer = ambos.filter((e) => e.codigo === 'por_vencer');
  if (porVencer.length > 0) {
    return porVencer.sort((a, b) => (a.diasRestantes ?? 0) - (b.diasRestantes ?? 0))[0];
  }
  const vigentes = ambos.filter((e) => e.codigo === 'vigente');
  if (vigentes.length === 2) {
    return vigentes.sort((a, b) => (a.diasRestantes ?? 0) - (b.diasRestantes ?? 0))[0];
  }
  // Uno vigente y el otro sin fecha: reportar sin_registro solo si ninguno tiene fecha; si tiene uno vigente, sigue vigente
  if (vigentes.length === 1) {
    return vigentes[0];
  }
  return estLic;
}

const BADGE_CLASSES = {
  vencido: 'bg-rose-50 text-rose-800 border-rose-200',
  por_vencer: 'bg-amber-50 text-amber-800 border-amber-200',
  vigente: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  sin_registro: 'bg-slate-100 text-slate-600 border-slate-200',
};

const EXCEL_ESTADO_STYLES = {
  vencido: { fill: 'FEE2E2', font: '991B1B' },
  por_vencer: { fill: 'FEF3C7', font: '92400E' },
  vigente: { fill: 'DCFCE7', font: '166534' },
  sin_registro: { fill: 'F1F5F9', font: '475569' },
};

const ESTADO_LABELS = {
  todos: 'Todos los estados',
  atencion: 'Requieren atención (Vencidos + Por vencer)',
  vencido: 'Solo vencidos',
  por_vencer: 'Solo por vencer',
  vigente: 'Solo vigentes',
  sin_registro: 'Sin fecha registrada',
};

export default function ReporteriaVigencias({ conductores = [] }) {
  const [tipoDocumento, setTipoDocumento] = useState('ambos'); // 'ambos' | 'licencia' | 'tarjeton'
  const [filtroEstado, setFiltroEstado] = useState('todos'); // 'todos' | 'atencion' | 'vencido' | 'por_vencer' | 'vigente' | 'sin_registro'
  const [umbralDias, setUmbralDias] = useState(30);
  const [filtroTipoTarjeton, setFiltroTipoTarjeton] = useState('todos'); // 'todos' | 'B' | 'C'
  const [ordenarPor, setOrdenarPor] = useState('urgencia'); // 'urgencia' | 'tarjeton' | 'nombre'
  const [busqueda, setBusqueda] = useState('');
  const [incluirBajas, setIncluirBajas] = useState(false);
  const [pagina, setPagina] = useState(1);
  const [exportandoPdf, setExportandoPdf] = useState(false);
  const [exportandoExcel, setExportandoExcel] = useState(false);

  const hoyMs = useMemo(() => obtenerHoyLocalMs(), []);

  // 1. Base de operadores evaluados (filtrada por activos/bajas, tipo de tarjetón y búsqueda)
  const baseEvaluada = useMemo(() => {
    const term = busqueda.trim().toLowerCase();

    return conductores
      .filter((c) => {
        if (!incluirBajas && c.estatus === 'baja') return false;
        if (filtroTipoTarjeton !== 'todos') {
          const tipo = (c.tipo_tarjeton || '').toUpperCase().trim();
          if (tipo !== filtroTipoTarjeton) return false;
        }
        if (term) {
          const tarj = String(c.tarjeton || '').toLowerCase();
          const nom = String(c.nombre || `${c.apellidos || ''} ${c.nombres || ''}`).toLowerCase();
          const lic = String(c.numero_licencia || '').toLowerCase();
          if (!tarj.includes(term) && !nom.includes(term) && !lic.includes(term)) {
            return false;
          }
        }
        return true;
      })
      .map((c) => {
        const tarjetonLimpio = String(c.tarjeton || '').split('_BAJA_')[0] || '---';
        const nombreRaw = c.nombre || `${c.apellidos || ''} ${c.nombres || ''}`.trim();
        const nombreCompleto = formatearNombreTitulo(nombreRaw) || 'Sin nombre';
        const estadoLicencia = evaluarVigencia(c.vigencia_licencia, umbralDias, hoyMs);
        const estadoTarjeton = evaluarVigencia(c.vencimiento_tarjeton, umbralDias, hoyMs);
        const estadoGeneral = resolverEstadoCombinado(estadoLicencia, estadoTarjeton, tipoDocumento);

        const sinAlgunaFecha =
          tipoDocumento === 'licencia'
            ? estadoLicencia.codigo === 'sin_registro'
            : tipoDocumento === 'tarjeton'
              ? estadoTarjeton.codigo === 'sin_registro'
              : estadoLicencia.codigo === 'sin_registro' || estadoTarjeton.codigo === 'sin_registro';

        return {
          id: c.id,
          estatus: c.estatus || 'activo',
          tarjetonLimpio,
          tipoTarjeton: (c.tipo_tarjeton || 'B').toUpperCase(),
          nombreCompleto,
          numeroLicencia: c.numero_licencia ? String(c.numero_licencia).toUpperCase() : '',
          vigenciaLicenciaRaw: c.vigencia_licencia || null,
          vigenciaLicenciaFmt: formatearFechaMX(c.vigencia_licencia),
          expedicionTarjetonRaw: c.expedicion_tarjeton || null,
          expedicionTarjetonFmt: formatearFechaMX(c.expedicion_tarjeton),
          vencimientoTarjetonRaw: c.vencimiento_tarjeton || null,
          vencimientoTarjetonFmt: formatearFechaMX(c.vencimiento_tarjeton),
          estadoLicencia,
          estadoTarjeton,
          estadoGeneral,
          sinAlgunaFecha,
        };
      });
  }, [conductores, incluirBajas, filtroTipoTarjeton, busqueda, umbralDias, hoyMs, tipoDocumento]);

  // 2. KPIs sobre la base (antes de filtrar por estado para que el usuario vea el panorama completo)
  const kpisBase = useMemo(() => {
    let vencidos = 0;
    let porVencer = 0;
    let vigentes = 0;
    let sinRegistro = 0;

    for (const r of baseEvaluada) {
      if (r.estadoGeneral.codigo === 'vencido') vencidos++;
      else if (r.estadoGeneral.codigo === 'por_vencer') porVencer++;
      else if (r.estadoGeneral.codigo === 'vigente') vigentes++;
      else sinRegistro++;
    }

    return {
      total: baseEvaluada.length,
      vencidos,
      porVencer,
      vigentes,
      sinRegistro,
    };
  }, [baseEvaluada]);

  // 3. Lista final filtrada por estado y ordenada
  const registrosFiltrados = useMemo(() => {
    const filtrados = baseEvaluada.filter((r) => {
      if (filtroEstado === 'todos') return true;
      if (filtroEstado === 'atencion') {
        return r.estadoGeneral.codigo === 'vencido' || r.estadoGeneral.codigo === 'por_vencer';
      }
      if (filtroEstado === 'sin_registro') {
        return r.sinAlgunaFecha;
      }
      return r.estadoGeneral.codigo === filtroEstado;
    });

    const copia = [...filtrados];
    copia.sort((a, b) => {
      if (ordenarPor === 'tarjeton') {
        return a.tarjetonLimpio.localeCompare(b.tarjetonLimpio, 'es', { numeric: true });
      }
      if (ordenarPor === 'nombre') {
        return a.nombreCompleto.localeCompare(b.nombreCompleto, 'es');
      }
      // Urgencia: vencido -> por_vencer -> vigente -> sin_registro, y dentro por menos días restantes
      if (a.estadoGeneral.prioridad !== b.estadoGeneral.prioridad) {
        return a.estadoGeneral.prioridad - b.estadoGeneral.prioridad;
      }
      const dA = a.estadoGeneral.diasRestantes ?? Number.MAX_SAFE_INTEGER;
      const dB = b.estadoGeneral.diasRestantes ?? Number.MAX_SAFE_INTEGER;
      if (dA !== dB) return dA - dB;
      return a.tarjetonLimpio.localeCompare(b.tarjetonLimpio, 'es', { numeric: true });
    });

    return copia;
  }, [baseEvaluada, filtroEstado, ordenarPor]);

  // Resumen exacto de los registros que se exportarán
  const resumenExportacion = useMemo(() => {
    let vencidos = 0;
    let porVencer = 0;
    let vigentes = 0;
    let sinRegistro = 0;

    for (const r of registrosFiltrados) {
      if (r.estadoGeneral.codigo === 'vencido') vencidos++;
      else if (r.estadoGeneral.codigo === 'por_vencer') porVencer++;
      else if (r.estadoGeneral.codigo === 'vigente') vigentes++;
      else sinRegistro++;
    }

    return {
      total: registrosFiltrados.length,
      vencidos,
      porVencer,
      vigentes,
      sinRegistro,
    };
  }, [registrosFiltrados]);

  const totalPaginas = Math.max(1, Math.ceil(registrosFiltrados.length / ITEMS_POR_PAGINA));
  const paginaSegura = Math.min(pagina, totalPaginas);
  const registrosPaginados = useMemo(() => {
    const inicio = (paginaSegura - 1) * ITEMS_POR_PAGINA;
    return registrosFiltrados.slice(inicio, inicio + ITEMS_POR_PAGINA);
  }, [registrosFiltrados, paginaSegura]);

  const mostrarLic = tipoDocumento === 'ambos' || tipoDocumento === 'licencia';
  const mostrarTarj = tipoDocumento === 'ambos' || tipoDocumento === 'tarjeton';

  const handleExportPDF = async () => {
    if (registrosFiltrados.length === 0) {
      Swal.fire({
        icon: 'info',
        title: 'Sin registros para exportar',
        text: 'Ajusta los filtros para incluir al menos un operador en el reporte.',
        confirmButtonColor: '#601a2a',
      });
      return;
    }

    setExportandoPdf(true);
    try {
      const fechaEmision = new Date().toLocaleString('es-MX', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });

      await generarPDFVigenciasOperadores({
        registros: registrosFiltrados,
        resumen: resumenExportacion,
        fechaEmision,
        filtros: {
          tipoDocumento,
          estadoLabel: ESTADO_LABELS[filtroEstado] || 'Todos',
          umbralDias,
          tipoTarjetonLabel: filtroTipoTarjeton === 'todos' ? 'Todos (B y C)' : `Tipo ${filtroTipoTarjeton}`,
        },
      });
    } catch (error) {
      console.error('Error al generar PDF de vigencias:', error);
      Swal.fire({
        icon: 'error',
        title: 'Error al generar PDF',
        text: 'No se pudo generar el reporte PDF. Intenta nuevamente.',
        confirmButtonColor: '#601a2a',
      });
    } finally {
      setExportandoPdf(false);
    }
  };

  const handleExportExcel = async () => {
    if (registrosFiltrados.length === 0) {
      Swal.fire({
        icon: 'info',
        title: 'Sin registros para exportar',
        text: 'Ajusta los filtros para incluir al menos un operador en el reporte.',
        confirmButtonColor: '#601a2a',
      });
      return;
    }

    setExportandoExcel(true);
    try {
      const xlsxMod = await import('xlsx-js-style');
      const XLSX = xlsxMod.default || xlsxMod;

      const encabezados = ['#', 'Tarjetón', 'Tipo', 'Operador', 'Estatus'];
      if (mostrarLic) {
        encabezados.push('No. Licencia', 'Vencimiento Licencia', 'Estado Licencia', 'Días Licencia');
      }
      if (mostrarTarj) {
        encabezados.push('Expedición Tarjetón', 'Vencimiento Tarjetón', 'Estado Tarjetón', 'Días Tarjetón');
      }

      const tituloExcel =
        tipoDocumento === 'licencia'
          ? 'ACOTMA - REPORTE DE VIGENCIA DE LICENCIAS DE CONDUCIR'
          : tipoDocumento === 'tarjeton'
            ? 'ACOTMA - REPORTE DE VIGENCIA DE TARJETONES'
            : 'ACOTMA - REPORTE DE VIGENCIA DE LICENCIAS Y TARJETONES';

      const subtituloExcel = `Emitido: ${new Date().toLocaleDateString('es-MX')} | Filtro: ${ESTADO_LABELS[filtroEstado]} | Alerta por vencer: <= ${umbralDias} días | Total: ${registrosFiltrados.length}`;

      const filasDatos = registrosFiltrados.map((r, idx) => {
        const fila = [
          idx + 1,
          r.tarjetonLimpio,
          r.tipoTarjeton,
          r.nombreCompleto,
          r.estatus === 'baja' ? 'BAJA' : 'ACTIVO',
        ];
        if (mostrarLic) {
          fila.push(
            r.numeroLicencia || 'No registrado',
            r.vigenciaLicenciaFmt,
            r.estadoLicencia.textoCorto,
            r.estadoLicencia.diasRestantes !== null ? r.estadoLicencia.diasRestantes : 'N/A'
          );
        }
        if (mostrarTarj) {
          fila.push(
            r.expedicionTarjetonFmt,
            r.vencimientoTarjetonFmt,
            r.estadoTarjeton.textoCorto,
            r.estadoTarjeton.diasRestantes !== null ? r.estadoTarjeton.diasRestantes : 'N/A'
          );
        }
        return fila;
      });

      const sheetData = [[tituloExcel], [subtituloExcel], [], encabezados, ...filasDatos];
      const ws = XLSX.utils.aoa_to_sheet(sheetData);
      const totalCols = encabezados.length;

      ws['!merges'] = [
        { s: { r: 0, c: 0 }, e: { r: 0, c: totalCols - 1 } },
        { s: { r: 1, c: 0 }, e: { r: 1, c: totalCols - 1 } },
      ];

      // Estilo título y subtítulo
      ws['A1'].s = {
        font: { bold: true, sz: 13, color: { rgb: 'FFFFFF' } },
        fill: { fgColor: { rgb: '601A2A' } },
        alignment: { horizontal: 'center', vertical: 'center' },
      };
      ws['A2'].s = {
        font: { italic: true, sz: 9.5, color: { rgb: '334155' } },
        fill: { fgColor: { rgb: 'F8FAFC' } },
        alignment: { horizontal: 'center', vertical: 'center' },
      };

      const borderThin = {
        top: { style: 'thin', color: { rgb: 'CBD5E1' } },
        bottom: { style: 'thin', color: { rgb: 'CBD5E1' } },
        left: { style: 'thin', color: { rgb: 'CBD5E1' } },
        right: { style: 'thin', color: { rgb: 'CBD5E1' } },
      };

      // Encabezados de tabla (fila 4 -> índice 3)
      for (let c = 0; c < totalCols; c++) {
        const ref = XLSX.utils.encode_cell({ r: 3, c });
        if (ws[ref]) {
          ws[ref].s = {
            font: { bold: true, sz: 10, color: { rgb: 'FFFFFF' } },
            fill: { fgColor: { rgb: '601A2A' } },
            alignment: { horizontal: 'center', vertical: 'center' },
            border: borderThin,
          };
        }
      }

      // Filas de datos
      const idxEstadoLic = mostrarLic ? 7 : -1;
      const idxEstadoTarj = mostrarTarj ? (mostrarLic ? 11 : 7) : -1;

      registrosFiltrados.forEach((rec, i) => {
        const rIdx = 4 + i;
        const bgBase = i % 2 === 0 ? 'FFFFFF' : 'F8FAFC';

        for (let c = 0; c < totalCols; c++) {
          const ref = XLSX.utils.encode_cell({ r: rIdx, c });
          if (!ws[ref]) continue;

          let fillRgb = bgBase;
          let fontRgb = '1E293B';
          let bold = c === 1;

          if (c === idxEstadoLic) {
            const st = EXCEL_ESTADO_STYLES[rec.estadoLicencia.codigo] || EXCEL_ESTADO_STYLES.sin_registro;
            fillRgb = st.fill;
            fontRgb = st.font;
            bold = true;
          } else if (c === idxEstadoTarj) {
            const st = EXCEL_ESTADO_STYLES[rec.estadoTarjeton.codigo] || EXCEL_ESTADO_STYLES.sin_registro;
            fillRgb = st.fill;
            fontRgb = st.font;
            bold = true;
          }

          ws[ref].s = {
            font: { bold, sz: 9.5, color: { rgb: fontRgb } },
            fill: { fgColor: { rgb: fillRgb } },
            alignment: { horizontal: c === 3 ? 'left' : 'center', vertical: 'center' },
            border: borderThin,
          };
        }
      });

      const anchos = [{ wch: 6 }, { wch: 13 }, { wch: 8 }, { wch: 34 }, { wch: 11 }];
      if (mostrarLic) {
        anchos.push({ wch: 20 }, { wch: 18 }, { wch: 20 }, { wch: 13 });
      }
      if (mostrarTarj) {
        anchos.push({ wch: 18 }, { wch: 18 }, { wch: 20 }, { wch: 13 });
      }
      ws['!cols'] = anchos;
      ws['!rows'] = [{ hpt: 26 }, { hpt: 20 }, { hpt: 8 }, { hpt: 22 }];

      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, 'Vigencias');

      const fechaArchivo = getFechaActualLocal();
      const sufijoTipo =
        tipoDocumento === 'licencia'
          ? 'Licencias'
          : tipoDocumento === 'tarjeton'
            ? 'Tarjetones'
            : 'Licencias_y_Tarjetones';
      XLSX.writeFile(wb, `Reporte_Vigencias_${sufijoTipo}_${fechaArchivo}.xlsx`);
    } catch (error) {
      console.error('Error al exportar Excel de vigencias:', error);
      Swal.fire({
        icon: 'error',
        title: 'Error al exportar Excel',
        text: 'No se pudo generar el archivo de Excel. Intenta nuevamente.',
        confirmButtonColor: '#601a2a',
      });
    } finally {
      setExportandoExcel(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Encabezado y botones de exportación */}
      <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-[#601a2a] m-0">
            Reportería de Vigencia de Licencias y Tarjetones
          </h2>
          <p className="text-sm text-slate-500 mt-1 mb-0">
            Consulta en tiempo real el estado de vigencia documental de los operadores y exporta reportes filtrados en PDF o Excel.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={handleExportPDF}
            disabled={exportandoPdf || registrosFiltrados.length === 0}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#601a2a] hover:bg-[#4a1220] text-white text-sm font-semibold shadow-xs transition-all disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" d="M12 10v6m0 0l-3-3m3 3l3-3m2 8H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
            </svg>
            {exportandoPdf ? 'Generando PDF...' : 'Exportar PDF'}
          </button>

          <button
            type="button"
            onClick={handleExportExcel}
            disabled={exportandoExcel || registrosFiltrados.length === 0}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-semibold shadow-xs transition-all disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" d="M9 17v-2m3 2v-4m3 4v-6m2 10H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
            </svg>
            {exportandoExcel ? 'Generando Excel...' : 'Exportar Excel'}
          </button>
        </div>
      </div>

      {/* Tarjetas KPI clicables como filtro rápido */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        {[
          {
            id: 'todos',
            titulo: 'Total Operadores',
            valor: kpisBase.total,
            estilo: 'border-slate-200 bg-white text-slate-800',
            activoRing: 'ring-2 ring-[#601a2a] border-[#601a2a]',
          },
          {
            id: 'vencido',
            titulo: 'Vencidos',
            valor: kpisBase.vencidos,
            estilo: 'border-rose-200 bg-rose-50/70 text-rose-800',
            activoRing: 'ring-2 ring-rose-500 border-rose-500',
          },
          {
            id: 'por_vencer',
            titulo: `Por vencer (≤${umbralDias}d)`,
            valor: kpisBase.porVencer,
            estilo: 'border-amber-200 bg-amber-50/70 text-amber-800',
            activoRing: 'ring-2 ring-amber-500 border-amber-500',
          },
          {
            id: 'vigente',
            titulo: 'Vigentes',
            valor: kpisBase.vigentes,
            estilo: 'border-emerald-200 bg-emerald-50/70 text-emerald-800',
            activoRing: 'ring-2 ring-emerald-600 border-emerald-600',
          },
          {
            id: 'sin_registro',
            titulo: 'Sin fecha',
            valor: kpisBase.sinRegistro,
            estilo: 'border-slate-200 bg-slate-50 text-slate-600',
            activoRing: 'ring-2 ring-slate-500 border-slate-500',
          },
        ].map((card) => {
          const isSelected = filtroEstado === card.id;
          return (
            <button
              key={card.id}
              type="button"
              onClick={() => {
                setFiltroEstado(card.id);
                setPagina(1);
              }}
              className={`rounded-2xl border p-4 text-left transition-all cursor-pointer hover:shadow-sm ${card.estilo} ${isSelected ? card.activoRing : ''}`}
            >
              <span className="block text-xs font-bold uppercase tracking-wider opacity-80">
                {card.titulo}
              </span>
              <span className="block text-2xl font-extrabold mt-1">
                {card.valor}
              </span>
            </button>
          );
        })}
      </div>

      {/* Panel de filtros */}
      <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-4 space-y-3">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-3">
          {/* Tipo de documento */}
          <div>
            <label htmlFor="vigencias-tipo-doc" className="block text-xs font-semibold text-slate-600 mb-1">Documento a reportar</label>
            <select
              id="vigencias-tipo-doc"
              value={tipoDocumento}
              onChange={(e) => {
                setTipoDocumento(e.target.value);
                setPagina(1);
              }}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-sm text-slate-800 focus:bg-white focus:border-[#601a2a] outline-none"
            >
              <option value="ambos">Licencia y Tarjetón</option>
              <option value="licencia">Solo Licencias</option>
              <option value="tarjeton">Solo Tarjetones</option>
            </select>
          </div>

          {/* Estado de vigencia */}
          <div>
            <label htmlFor="vigencias-estado" className="block text-xs font-semibold text-slate-600 mb-1">Estado de vigencia</label>
            <select
              id="vigencias-estado"
              value={filtroEstado}
              onChange={(e) => {
                setFiltroEstado(e.target.value);
                setPagina(1);
              }}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-sm text-slate-800 focus:bg-white focus:border-[#601a2a] outline-none"
            >
              <option value="todos">Todos los estados</option>
              <option value="atencion">Requieren atención (Vencidos + Por vencer)</option>
              <option value="vencido">Vencidos</option>
              <option value="por_vencer">Por vencer</option>
              <option value="vigente">Vigentes</option>
              <option value="sin_registro">Sin fecha registrada</option>
            </select>
          </div>

          {/* Ventana por vencer */}
          <div>
            <label htmlFor="vigencias-umbral" className="block text-xs font-semibold text-slate-600 mb-1">Alerta &ldquo;Por vencer&rdquo;</label>
            <select
              id="vigencias-umbral"
              value={umbralDias}
              onChange={(e) => {
                setUmbralDias(Number(e.target.value));
                setPagina(1);
              }}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-sm text-slate-800 focus:bg-white focus:border-[#601a2a] outline-none"
            >
              <option value={15}>Próximos 15 días</option>
              <option value={30}>Próximos 30 días</option>
              <option value={60}>Próximos 60 días</option>
              <option value={90}>Próximos 90 días</option>
            </select>
          </div>

          {/* Tipo tarjetón */}
          <div>
            <label htmlFor="vigencias-tarjeton" className="block text-xs font-semibold text-slate-600 mb-1">Tipo de tarjetón</label>
            <select
              id="vigencias-tarjeton"
              value={filtroTipoTarjeton}
              onChange={(e) => {
                setFiltroTipoTarjeton(e.target.value);
                setPagina(1);
              }}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-sm text-slate-800 focus:bg-white focus:border-[#601a2a] outline-none"
            >
              <option value="todos">Todos (B y C)</option>
              <option value="B">Tipo B</option>
              <option value="C">Tipo C</option>
            </select>
          </div>

          {/* Ordenar por */}
          <div>
            <label htmlFor="vigencias-orden" className="block text-xs font-semibold text-slate-600 mb-1">Ordenar por</label>
            <select
              id="vigencias-orden"
              value={ordenarPor}
              onChange={(e) => {
                setOrdenarPor(e.target.value);
                setPagina(1);
              }}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-sm text-slate-800 focus:bg-white focus:border-[#601a2a] outline-none"
            >
              <option value="urgencia">Urgencia (Vencidos primero)</option>
              <option value="tarjeton">Número de tarjetón</option>
              <option value="nombre">Nombre (A - Z)</option>
            </select>
          </div>
        </div>

        {/* Buscador + incluir bajas */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
          <div className="relative flex-1">
            <input
              type="text"
              value={busqueda}
              onChange={(e) => {
                setBusqueda(e.target.value);
                setPagina(1);
              }}
              placeholder="Buscar por nombre, tarjetón o número de licencia (ej. HGO-1048-2024)..."
              className="w-full pl-9 pr-8 py-2 rounded-xl border border-slate-200 bg-slate-50 text-sm text-slate-800 focus:bg-white focus:border-[#601a2a] outline-none"
            />
            <svg className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-5.197-5.197m0 0A7.5 7.5 0 105.196 5.196a7.5 7.5 0 0010.607 10.607z" />
            </svg>
            {busqueda && (
              <button
                type="button"
                onClick={() => {
                  setBusqueda('');
                  setPagina(1);
                }}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                aria-label="Limpiar búsqueda"
              >
                ×
              </button>
            )}
          </div>

          <label className="inline-flex items-center gap-2 text-sm text-slate-600 cursor-pointer select-none shrink-0">
            <input
              type="checkbox"
              checked={incluirBajas}
              onChange={(e) => {
                setIncluirBajas(e.target.checked);
                setPagina(1);
              }}
              className="rounded border-slate-300 text-[#601a2a] focus:ring-[#601a2a]"
            />
            Incluir operadores dados de baja
          </label>
        </div>
      </div>

      {/* Tabla de resultados */}
      <div className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
        <div className="px-5 py-3 border-b border-slate-100 flex items-center justify-between text-xs text-slate-500">
          <span>
            Mostrando <strong className="text-slate-800">{registrosFiltrados.length}</strong> operador(es) en el reporte actual
          </span>
          {totalPaginas > 1 && (
            <span>
              Página <strong className="text-slate-800">{paginaSegura}</strong> de {totalPaginas}
            </span>
          )}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 text-slate-600 text-xs uppercase tracking-wider border-b border-slate-200">
                <th className="py-3 px-4 font-bold">Tarjetón</th>
                <th className="py-3 px-4 font-bold">Operador</th>
                {mostrarLic && (
                  <>
                    <th className="py-3 px-4 font-bold">No. Licencia</th>
                    <th className="py-3 px-4 font-bold text-center">Venc. Licencia</th>
                    <th className="py-3 px-4 font-bold text-center">Estado Licencia</th>
                  </>
                )}
                {mostrarTarj && (
                  <>
                    <th className="py-3 px-4 font-bold text-center">Exp. Tarjetón</th>
                    <th className="py-3 px-4 font-bold text-center">Venc. Tarjetón</th>
                    <th className="py-3 px-4 font-bold text-center">Estado Tarjetón</th>
                  </>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {registrosPaginados.length === 0 ? (
                <tr>
                  <td colSpan={2 + (mostrarLic ? 3 : 0) + (mostrarTarj ? 3 : 0)} className="py-10 text-center text-slate-400">
                    No se encontraron operadores con los filtros seleccionados.
                  </td>
                </tr>
              ) : (
                registrosPaginados.map((r) => (
                  <tr key={r.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="py-3 px-4 whitespace-nowrap">
                      <div className="flex items-center gap-1.5">
                        <span className="font-bold text-[#601a2a]">{r.tarjetonLimpio}</span>
                        <span className="text-[11px] font-semibold px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 border border-slate-200">
                          {r.tipoTarjeton}
                        </span>
                      </div>
                    </td>
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-2">
                        <span className="font-medium text-slate-800">{r.nombreCompleto}</span>
                        {r.estatus === 'baja' && (
                          <span className="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-rose-100 text-rose-700">
                            Baja
                          </span>
                        )}
                      </div>
                    </td>

                    {mostrarLic && (
                      <>
                        <td className="py-3 px-4 whitespace-nowrap font-mono text-xs text-slate-700">
                          {r.numeroLicencia || <span className="text-slate-400 font-sans">No registrado</span>}
                        </td>
                        <td className="py-3 px-4 text-center whitespace-nowrap text-slate-700">
                          {r.vigenciaLicenciaFmt}
                        </td>
                        <td className="py-3 px-4 text-center whitespace-nowrap">
                          <span className={`inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold border ${BADGE_CLASSES[r.estadoLicencia.codigo]}`}>
                            {r.estadoLicencia.etiqueta}
                          </span>
                        </td>
                      </>
                    )}

                    {mostrarTarj && (
                      <>
                        <td className="py-3 px-4 text-center whitespace-nowrap text-slate-700">
                          {r.expedicionTarjetonFmt}
                        </td>
                        <td className="py-3 px-4 text-center whitespace-nowrap text-slate-700">
                          {r.vencimientoTarjetonFmt}
                        </td>
                        <td className="py-3 px-4 text-center whitespace-nowrap">
                          <span className={`inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold border ${BADGE_CLASSES[r.estadoTarjeton.codigo]}`}>
                            {r.estadoTarjeton.etiqueta}
                          </span>
                        </td>
                      </>
                    )}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Paginación */}
        {totalPaginas > 1 && (
          <div className="px-5 py-3 border-t border-slate-100 flex items-center justify-between">
            <button
              type="button"
              onClick={() => setPagina((p) => Math.max(1, p - 1))}
              disabled={paginaSegura <= 1}
              className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
            >
              Anterior
            </button>
            <span className="text-xs text-slate-500">
              Página {paginaSegura} de {totalPaginas}
            </span>
            <button
              type="button"
              onClick={() => setPagina((p) => Math.min(totalPaginas, p + 1))}
              disabled={paginaSegura >= totalPaginas}
              className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
            >
              Siguiente
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
