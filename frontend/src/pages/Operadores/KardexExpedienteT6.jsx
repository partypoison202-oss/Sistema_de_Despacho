import React, { useState, useMemo, useEffect, useCallback, useRef, memo } from 'react';
import Swal from 'sweetalert2';
import API_BASE from '../../config/api';
import {
  acquireBodyScrollLock,
  buildExpedienteData,
  conductorDetailCache,
  formatearFecha,
  generarPDFExpedienteConductor,
  DEMO_REPORTES,
  DEMO_PROXIMA_CITA_MEDICA
} from '../../utils/generarPDFExpedienteConductor';
import './KardexExpedienteT6.css';

const mergeConductorWithDetail = (base, detail) => {
  if (!base && !detail) return null;
  if (!detail) return base;
  if (!base) return detail;
  const merged = { ...detail };
  Object.entries(base).forEach(([k, v]) => {
    if (v !== null && v !== undefined && k !== 'foto' && k !== 'qr_documento' && k !== 'siniestros_vinculados' && k !== 'horas_trabajadas_resumen' && k !== 'atencion_medica') {
      merged[k] = v;
    }
  });
  merged.foto = detail.foto ?? base.foto ?? null;
  merged.qr_documento = detail.qr_documento ?? base.qr_documento ?? null;
  merged.siniestros_vinculados = detail.siniestros_vinculados ?? base.siniestros_vinculados ?? [];
  merged.horas_trabajadas_resumen = detail.horas_trabajadas_resumen ?? base.horas_trabajadas_resumen ?? null;
  merged.atencion_medica = detail.atencion_medica ?? base.atencion_medica ?? null;
  return merged;
};

// ============================================================
// COMPONENTES SVG DE GRÁFICAS DE DONA PARA VISTA EN PANTALLA
// ============================================================
const polarToCartesian = (cx, cy, r, angleDeg) => {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return {
    x: cx + r * Math.cos(rad),
    y: cy + r * Math.sin(rad)
  };
};

const describeArc = (cx, cy, r, startAngle, endAngle) => {
  const start = polarToCartesian(cx, cy, r, endAngle);
  const end = polarToCartesian(cx, cy, r, startAngle);
  const largeArc = endAngle - startAngle <= 180 ? '0' : '1';
  return `M ${start.x} ${start.y} A ${r} ${r} 0 ${largeArc} 0 ${end.x} ${end.y}`;
};

const SegmentedDonutSVG = memo(({ segments, total, centerLabel, size = 114, strokeWidth = 22 }) => {
  const cx = size / 2;
  const cy = size / 2;
  const r = (size - strokeWidth) / 2 - 2;
  const validSegments = segments.filter((s) => s.value > 0);
  const sum = validSegments.reduce((acc, s) => acc + s.value, 0);

  let currentAngle = 0;

  return (
    <svg
      width={size}
      height={size}
      viewBox={`0 0 ${size} ${size}`}
      style={{ flexShrink: 0, overflow: 'visible' }}
      aria-label={`${total} ${centerLabel}`}
    >
      {sum === 0 ? (
        <circle
          cx={cx}
          cy={cy}
          r={r}
          fill="none"
          stroke="#e5e7eb"
          strokeWidth={strokeWidth}
        />
      ) : validSegments.length === 1 ? (
        <>
          <circle
            cx={cx}
            cy={cy}
            r={r}
            fill="none"
            stroke={validSegments[0].color}
            strokeWidth={strokeWidth}
          />
          <text
            x={cx}
            y={cy - r}
            textAnchor="middle"
            dominantBaseline="central"
            fill="#ffffff"
            fontSize="10"
            fontWeight="800"
          >
            {validSegments[0].value}
          </text>
        </>
      ) : (
        validSegments.map((seg, idx) => {
          const sweep = (seg.value / sum) * 360;
          const gap = 2.2;
          const startAngle = currentAngle + gap / 2;
          const endAngle = currentAngle + sweep - gap / 2;
          const midAngle = currentAngle + sweep / 2;
          currentAngle += sweep;

          const labelPos = polarToCartesian(cx, cy, r, midAngle);

          return (
            <g key={`${seg.label}-${idx}`}>
              <path
                d={describeArc(cx, cy, r, startAngle, Math.max(startAngle + 0.5, endAngle))}
                fill="none"
                stroke={seg.color}
                strokeWidth={strokeWidth}
                strokeLinecap="butt"
              />
              {sweep >= 22 && (
                <text
                  x={labelPos.x}
                  y={labelPos.y}
                  textAnchor="middle"
                  dominantBaseline="central"
                  fill="#ffffff"
                  fontSize="9.5"
                  fontWeight="800"
                >
                  {seg.value}
                </text>
              )}
            </g>
          );
        })
      )}

      <text
        x={cx}
        y={cy - 5}
        textAnchor="middle"
        dominantBaseline="central"
        fill="#111827"
        fontSize="19"
        fontWeight="900"
      >
        {total}
      </text>
      <text
        x={cx}
        y={cy + 13}
        textAnchor="middle"
        dominantBaseline="central"
        fill="#1e3a8a"
        fontSize="8.5"
        fontWeight="800"
        letterSpacing="0.4"
      >
        {centerLabel}
      </text>
    </svg>
  );
});

// Dona limpia de Horas Trabajadas según el periodo seleccionado (sin meta fija ni porcentaje castigador)
const HoursProgressDonutSVG = memo(({ trabajadas, subtituloPeriodo = 'en el mes', size = 114, strokeWidth = 14 }) => {
  const cx = size / 2;
  const cy = size / 2;
  const r = (size - strokeWidth) / 2 - 2;
  const tieneHoras = Number(trabajadas) > 0;

  return (
    <svg
      width={size}
      height={size}
      viewBox={`0 0 ${size} ${size}`}
      style={{ flexShrink: 0 }}
      aria-label={`${trabajadas} horas trabajadas ${subtituloPeriodo}`}
    >
      <circle
        cx={cx}
        cy={cy}
        r={r}
        fill="none"
        stroke={tieneHoras ? '#7b112c' : '#e5e7eb'}
        strokeWidth={strokeWidth}
      />
      <text
        x={cx}
        y={cy - 8}
        textAnchor="middle"
        dominantBaseline="central"
        fill="#111827"
        fontSize="19"
        fontWeight="900"
      >
        {trabajadas}
      </text>
      <text
        x={cx}
        y={cy + 9}
        textAnchor="middle"
        dominantBaseline="central"
        fill="#7b112c"
        fontSize="9.5"
        fontWeight="800"
        letterSpacing="0.4"
      >
        HORAS
      </text>
      <text
        x={cx}
        y={cy + 21}
        textAnchor="middle"
        dominantBaseline="central"
        fill="#6b7280"
        fontSize="7.2"
        fontWeight="600"
      >
        {subtituloPeriodo}
      </text>
    </svg>
  );
});

// ============================================================
// PLANTILLA VISUAL EN PANTALLA (SIN BARRA SUPERIOR NI FOOTER)
// ============================================================
const HardcodedBadge = ({ title }) => (
  <span className="kardex-badge-hardcoded" title={title || 'Dato demostrativo / hardcodeado pendiente de conectar a BD'}>
    Hardcodeado
  </span>
);

const PartialBadge = ({ title }) => (
  <span className="kardex-badge-partial" title={title || 'Total/lista real de BD; desglose inferido por texto'}>
    Parcial
  </span>
);

const ExpedienteDocumento = memo(({ data, onOpenModal, showDevMarkers = true, hoursPeriod = 'mes', onChangeHoursPeriod }) => {
  const {
    datosGenerales,
    totalSiniestrosReal,
    siniestrosSegments,
    siniestrosOrdenados,
    siniestrosEsParcial,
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
    atencionMedica,
    observaciones
  } = data;

  const ultimosSiniestros = siniestrosOrdenados.slice(0, 3);
  const ultimasFaltas = todosEventos.slice(0, 3);
  const ultimasCapacitaciones = capacitacionesList.slice(0, 3);

  return (
    <div className="kardex-doc kardex-fade-in">
      <div className="kardex-doc-body">
        {/* 1. DATOS GENERALES DEL CONDUCTOR */}
        <div className="kardex-banner-peach">DATOS GENERALES DEL CONDUCTOR</div>

        <div className="kardex-general-grid">
          <div className="kardex-photo-frame">
            <div className="kardex-photo-inner">
              {datosGenerales.fotoUrl ? (
                <img
                  src={datosGenerales.fotoUrl}
                  alt={datosGenerales.nombre}
                  crossOrigin="anonymous"
                  decoding="async"
                  className="kardex-photo-img"
                />
              ) : (
                <div className="kardex-photo-placeholder">
                  <svg width="44" height="44" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 6a3.75 3.75 0 11-7.5 0 3.75 3.75 0 017.5 0zM4.501 20.118a7.5 7.5 0 0114.998 0A17.933 17.933 0 0112 21.75c-2.676 0-5.216-.584-7.499-1.632z" />
                  </svg>
                  <span style={{ fontSize: '10px', fontWeight: 700, color: '#64748b' }}>SIN FOTO</span>
                </div>
              )}
            </div>
          </div>

          <div className="kardex-info-table-wrap">
            <table className="kardex-info-table kardex-info-table-left">
              <tbody>
                <tr>
                  <th>NOMBRE</th>
                  <td>{datosGenerales.nombre}</td>
                </tr>
                <tr>
                  <th>ID / NÚMERO</th>
                  <td>{datosGenerales.tarjeton}</td>
                </tr>
                <tr>
                  <th>TELÉFONO</th>
                  <td className={datosGenerales.telefono === 'Sin registrar' ? 'kardex-val-missing' : ''}>
                    {datosGenerales.telefono}
                  </td>
                </tr>
                <tr>
                  <th>REFERENCIAS</th>
                  <td>
                    <div className={datosGenerales.referencia1 === 'Sin registrar' ? 'kardex-val-missing' : ''}>
                      1. {datosGenerales.referencia1}
                    </div>
                    <div className={datosGenerales.referencia2 === 'Sin registrar' ? 'kardex-val-missing' : ''}>
                      2. {datosGenerales.referencia2}
                    </div>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          <div className="kardex-info-table-wrap">
            <table className="kardex-info-table kardex-info-table-right">
              <tbody>
                <tr>
                  <th>TIPO DE TARJETÓN</th>
                  <td className={datosGenerales.tipoTarjeton === 'Sin registrar' ? 'kardex-val-missing' : ''}>
                    {datosGenerales.tipoTarjeton}
                  </td>
                </tr>
                <tr>
                  <th>VENCIMIENTO TARJETÓN</th>
                  <td className={datosGenerales.vencimientoTarjeton === 'Sin registrar' ? 'kardex-val-missing' : ''}>
                    {datosGenerales.vencimientoTarjeton}
                  </td>
                </tr>
                <tr>
                  <th>EXPEDICIÓN DE TARJETÓN</th>
                  <td className={datosGenerales.expedicionTarjeton === 'Sin registrar' ? 'kardex-val-missing' : ''}>
                    {datosGenerales.expedicionTarjeton}
                  </td>
                </tr>
                <tr>
                  <th>VENCIMIENTO LICENCIA</th>
                  <td className={datosGenerales.vencimientoLicencia === 'Sin registrar' ? 'kardex-val-missing' : ''}>
                    {datosGenerales.vencimientoLicencia}
                  </td>
                </tr>
                <tr>
                  <th>NÚMERO DE LICENCIA</th>
                  <td className={datosGenerales.numeroLicencia === 'Sin registrar' ? 'kardex-val-missing' : ''}>
                    {datosGenerales.numeroLicencia}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        {/* 2. SINIESTROS | FALTAS | HORAS TRABAJADAS */}
        <div className="kardex-banner-guinda kardex-banner-guinda-3col">
          <div className="kardex-banner-col">
            <span>SINIESTROS</span>
            <button
              type="button"
              className="kardex-banner-link"
              onClick={() => onOpenModal('siniestros')}
            >
              Ver todos <span aria-hidden="true">›</span>
            </button>
          </div>
          <div className="kardex-banner-col">
            <span>FALTAS</span>
            <button
              type="button"
              className="kardex-banner-link"
              onClick={() => onOpenModal('faltas')}
            >
              Ver todas <span aria-hidden="true">›</span>
            </button>
          </div>
          <div className="kardex-banner-col">
            <span>HORAS TRABAJADAS</span>
            <button
              type="button"
              className="kardex-banner-link"
              onClick={() => onOpenModal('horas_trabajadas')}
            >
              Ver detalle <span aria-hidden="true">›</span>
            </button>
          </div>
        </div>

        <div className="kardex-charts-grid">
          <div className={`kardex-chart-card p-2 ${showDevMarkers && siniestrosEsParcial ? 'kardex-block-partial' : ''}`}>
            <SegmentedDonutSVG
              segments={siniestrosSegments}
              total={totalSiniestrosReal}
              centerLabel="SINIESTROS"
            />
            <div className="kardex-chart-legend">
              {showDevMarkers && siniestrosEsParcial && (
                <div className="mb-1">
                  <PartialBadge title="Algunos antecedentes históricos sin responsable estructurado se infieren del texto" />
                </div>
              )}
              {siniestrosSegments.map((seg) => (
                <div key={seg.label} className="kardex-legend-row">
                  <div className="kardex-legend-left">
                    <span className="kardex-legend-dot" style={{ backgroundColor: seg.color }} />
                    <div>
                      <div style={{ fontWeight: 600 }}>{seg.label}</div>
                      <div style={{ fontWeight: 700, color: '#111827' }}>
                        {seg.value} ({seg.pct}%)
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="kardex-chart-card p-2">
            <SegmentedDonutSVG
              segments={eventosSegments}
              total={totalEventos}
              centerLabel="EVENTOS"
            />
            <div className="kardex-chart-legend">
              {eventosSegments.map((seg) => (
                <div key={seg.label} className="kardex-legend-row">
                  <div className="kardex-legend-left">
                    <span className="kardex-legend-dot" style={{ backgroundColor: seg.color }} />
                    <span>{seg.label}</span>
                  </div>
                  <strong style={{ color: '#111827' }}>{seg.value}</strong>
                </div>
              ))}
            </div>
          </div>

          <div className="kardex-chart-card kardex-chart-card-hours p-2">
            {/* Selector de periodo solo en pantalla (no aparece en el PDF generado) */}
            <div className="kardex-hours-filter-group" role="group" aria-label="Filtrar horas trabajadas por periodo">
              {[
                { key: 'dia', label: 'Día' },
                { key: 'quincena', label: 'Quincena' },
                { key: 'mes', label: 'Mes' },
              ].map((opt) => (
                <button
                  key={opt.key}
                  type="button"
                  onClick={() => onChangeHoursPeriod?.(opt.key)}
                  className={`kardex-hours-filter-btn ${hoursPeriod === opt.key ? 'active' : ''}`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <div className="kardex-hours-body">
              <HoursProgressDonutSVG
                trabajadas={horasTrabajadas.trabajadas}
                subtituloPeriodo={horasTrabajadas.subtituloPeriodo}
              />
              <div className="kardex-hours-meta">
                <div>Última jornada: {horasTrabajadas.ultimaJornada}</div>
                <div>Semanal: {horasTrabajadas.semanal}</div>
                <div>Promedio por día: {horasTrabajadas.promedioDia}</div>
              </div>
            </div>
          </div>
        </div>

        {/* 3. SEGUIMIENTO ADMINISTRATIVO */}
        <div className="kardex-banner-guinda">SEGUIMIENTO ADMINISTRATIVO</div>

        <div className="kardex-admin-grid">
          <div className={`kardex-admin-card ${showDevMarkers ? 'kardex-block-hardcoded' : ''}`}>
            <div>
              <div className="flex items-center justify-between gap-1.5 flex-wrap">
                <div className="kardex-admin-label">REPORTES</div>
                {showDevMarkers && <HardcodedBadge title="No existe tabla de reportes ligada a conductor_id" />}
              </div>
              <div className="kardex-admin-value">{DEMO_REPORTES.length}</div>
            </div>
            <div className="kardex-admin-footer">
              <button type="button" className="kardex-btn-detail" onClick={() => onOpenModal('reportes')}>
                Ver detalle <span aria-hidden="true">›</span>
              </button>
            </div>
          </div>

          <div className="kardex-admin-card">
            <div>
              <div className="kardex-admin-label">AMONESTACIONES</div>
              <div className="kardex-admin-value">{amonestacionesCount}</div>
            </div>
            <div className="kardex-admin-footer">
              <button type="button" className="kardex-btn-detail" onClick={() => onOpenModal('amonestaciones')}>
                Ver detalle <span aria-hidden="true">›</span>
              </button>
            </div>
          </div>

          <div className="kardex-admin-card">
            <div>
              <div className="kardex-admin-label">CAPACITACIONES</div>
              <div className="kardex-admin-value">{capacitacionesCount}</div>
            </div>
            <div className="kardex-admin-footer">
              <button type="button" className="kardex-btn-detail" onClick={() => onOpenModal('capacitaciones')}>
                Ver detalle <span aria-hidden="true">›</span>
              </button>
            </div>
          </div>

          <div className="kardex-admin-card">
            <div>
              <div className="kardex-admin-label">ÚLTIMA CAPACITACIÓN</div>
              <div className="kardex-admin-value">{ultimaCapacitacion}</div>
            </div>
            <div className="kardex-admin-footer">
              <button type="button" className="kardex-btn-detail" onClick={() => onOpenModal('ultima_capacitacion')}>
                Ver detalle <span aria-hidden="true">›</span>
              </button>
            </div>
          </div>
        </div>

        {/* 4. ÚLTIMOS SINIESTROS | ÚLTIMAS FALTAS */}
        <div className="kardex-banner-guinda kardex-banner-guinda-2col">
          <span>ÚLTIMOS SINIESTROS</span>
          <span>ÚLTIMAS FALTAS</span>
        </div>

        <div className="kardex-two-col">
          <div className={`kardex-data-table-wrap ${showDevMarkers && siniestrosEsParcial ? 'kardex-block-partial' : ''}`}>
            {showDevMarkers && siniestrosEsParcial && (
              <div className="px-2.5 py-1 bg-sky-50 border-b border-sky-200 flex items-center justify-between gap-2">
                <span className="text-[10px] font-semibold text-sky-900">Antecedentes históricos inferidos; los del módulo de Siniestros son exactos</span>
                <PartialBadge />
              </div>
            )}
            <table className="kardex-data-table">
              <thead>
                <tr>
                  <th style={{ width: '24%' }}>Fecha</th>
                  <th style={{ width: '44%' }}>Tipo</th>
                  <th style={{ width: '32%' }}>Responsable</th>
                </tr>
              </thead>
              <tbody>
                {ultimosSiniestros.length === 0 ? (
                  <tr>
                    <td colSpan="3" style={{ color: '#6b7280', fontStyle: 'italic', padding: '14px 8px' }}>
                      Sin siniestros registrados.
                    </td>
                  </tr>
                ) : (
                  ultimosSiniestros.map((s) => (
                    <tr key={s.id}>
                      <td>{formatearFecha(s.fecha, true)}</td>
                      <td>{s.tipo}</td>
                      <td>{s.responsable}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          <div className="kardex-data-table-wrap">
            <table className="kardex-data-table">
              <thead>
                <tr>
                  <th style={{ width: '20%' }}>Fecha</th>
                  <th style={{ width: '20%' }}>Tipo</th>
                  <th style={{ width: '60%' }}>Observaciones</th>
                </tr>
              </thead>
              <tbody>
                {ultimasFaltas.length === 0 ? (
                  <tr>
                    <td colSpan="3" style={{ color: '#6b7280', fontStyle: 'italic', padding: '14px 8px' }}>
                      Sin faltas ni incidencias registradas.
                    </td>
                  </tr>
                ) : (
                  ultimasFaltas.map((ev) => (
                    <tr key={ev.id}>
                      <td>{formatearFecha(ev.fecha, true)}</td>
                      <td>{ev.tipo}</td>
                      <td>{ev.observaciones}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* 5. RESTRICCIONES MÉDICAS | CAPACITACIONES REALIZADAS */}
        <div className="kardex-banner-guinda kardex-banner-guinda-2col">
          <span>RESTRICCIONES MÉDICAS</span>
          <span>CAPACITACIONES REALIZADAS</span>
        </div>

        <div className="kardex-two-col">
          <div className="kardex-medical-box">
            <div className="kardex-medical-text">
              <div>{restriccionesMedicas}</div>
              <div>{historialMedicoTexto}</div>
              <div className="inline-flex items-center justify-center gap-1.5 flex-wrap px-2 py-0.5 rounded mt-1">
                <span>Próxima cita médica: {proximaCitaMedica}</span>
              </div>
            </div>
            <div className="kardex-admin-footer">
              <button type="button" className="kardex-btn-detail" onClick={() => onOpenModal('medicas')}>
                Ver detalle <span aria-hidden="true">›</span>
              </button>
            </div>
          </div>

          <div className="kardex-data-table-wrap">
            <table className="kardex-data-table">
              <thead>
                <tr>
                  <th style={{ width: '26%' }}>Fecha</th>
                  <th style={{ width: '52%' }}>Curso</th>
                  <th style={{ width: '22%' }}>Horas</th>
                </tr>
              </thead>
              <tbody>
                {ultimasCapacitaciones.length === 0 ? (
                  <tr>
                    <td colSpan="3" style={{ color: '#6b7280', fontStyle: 'italic', padding: '14px 8px' }}>
                      Sin capacitaciones registradas.
                    </td>
                  </tr>
                ) : (
                  ultimasCapacitaciones.map((cap) => (
                    <tr key={cap.id}>
                      <td>{formatearFecha(cap.fecha, true)}</td>
                      <td>{cap.curso}</td>
                      <td>{cap.horas > 0 ? cap.horas : '-'}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* 6. OBSERVACIONES GENERALES */}
        <div className="kardex-banner-guinda">OBSERVACIONES GENERALES</div>

        <div className="kardex-observations-box">
          {observaciones}
        </div>
      </div>
    </div>
  );
});

// ============================================================
// COMPONENTE PRINCIPAL: KARDEX EXPEDIENTE T6
// ============================================================
const KardexExpedienteT6 = memo(function KardexExpedienteT6({
  conductor,
  onClearSelection,
  onOpenManageDetails,
  onOpenCapacitaciones,
  onEditConductor,
  canEdit = false
}) {
  const [fullConductor, setFullConductor] = useState(() => {
    if (!conductor?.id) return null;
    const cached = conductorDetailCache.get(conductor.id);
    return cached ? mergeConductorWithDetail(conductor, cached) : conductor;
  });
  const [loadingDetalle, setLoadingDetalle] = useState(false);
  const [activeModal, setActiveModal] = useState(null);
  const [showDevMarkers, setShowDevMarkers] = useState(true);
  const [hoursPeriod, setHoursPeriod] = useState('mes'); // 'dia' | 'quincena' | 'mes'

  // Estado para previsualización del PDF oficial antes de imprimir/descargar
  const [generandoPdf, setGenerandoPdf] = useState(false);
  const [previewPdfUrl, setPreviewPdfUrl] = useState(null);
  const [previewFilename, setPreviewFilename] = useState('');
  const pdfIframeRef = useRef(null);

  // Sincronizar conductor seleccionado y usar caché para que el cambio sea instantáneo
  useEffect(() => {
    setActiveModal(null);

    if (!conductor?.id) {
      setFullConductor(null);
      setLoadingDetalle(false);
      return;
    }

    const cached = conductorDetailCache.get(conductor.id);
    if (cached) {
      setFullConductor(mergeConductorWithDetail(conductor, cached));
      setLoadingDetalle(false);
    } else {
      setFullConductor(conductor);
      setLoadingDetalle(true);
    }

    let cancelled = false;
    const token = localStorage.getItem('token') || sessionStorage.getItem('token');

    // Revalidar siempre en segundo plano para mostrar al instante cualquier dato recién guardado en BD
    fetch(`${API_BASE}/api/conductores/${conductor.id}`, {
      cache: 'no-store',
      headers: token ? { Authorization: `Bearer ${token}` } : {}
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((detail) => {
        if (!cancelled && detail) {
          conductorDetailCache.set(conductor.id, detail);
          setFullConductor((prev) =>
            prev?.id === conductor.id ? mergeConductorWithDetail(prev, detail) : detail
          );
        }
      })
      .catch(() => { })
      .finally(() => {
        if (!cancelled) setLoadingDetalle(false);
      });

    return () => {
      cancelled = true;
    };
  }, [conductor]);

  // Limpiar blob URL de vista previa al cambiar o desmontar
  useEffect(() => {
    return () => {
      if (previewPdfUrl) {
        URL.revokeObjectURL(previewPdfUrl);
      }
    };
  }, [previewPdfUrl]);

  // Bloquear scroll del fondo por conteo de referencia y cerrar modales con Escape
  useEffect(() => {
    if (!activeModal && !previewPdfUrl) return undefined;

    const releaseScroll = acquireBodyScrollLock();

    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        if (previewPdfUrl) {
          setPreviewPdfUrl(null);
          setPreviewFilename('');
        } else {
          setActiveModal(null);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      releaseScroll();
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [activeModal, previewPdfUrl]);

  const data = useMemo(() => {
    if (!fullConductor) return null;
    return buildExpedienteData(fullConductor, hoursPeriod);
  }, [fullConductor, hoursPeriod]);

  const handleOpenModal = useCallback((type) => {
    setActiveModal(type);
  }, []);

  const handlePreviewPDF = useCallback(async () => {
    if (!fullConductor || generandoPdf) return;
    try {
      setGenerandoPdf(true);
      const { blob, filename } = await generarPDFExpedienteConductor(fullConductor, { hoursPeriod });
      const url = URL.createObjectURL(blob);
      setPreviewPdfUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return url;
      });
      setPreviewFilename(filename);
    } catch (err) {
      console.error('Error al generar PDF del expediente:', err);
      Swal.fire('Error', 'No se pudo generar la vista previa del expediente en PDF.', 'error');
    } finally {
      setGenerandoPdf(false);
    }
  }, [fullConductor, generandoPdf, hoursPeriod]);

  const handleClosePreview = useCallback(() => {
    setPreviewPdfUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return null;
    });
    setPreviewFilename('');
  }, []);

  const handleDownloadPreview = useCallback(() => {
    if (!previewPdfUrl) return;
    const a = document.createElement('a');
    a.href = previewPdfUrl;
    a.download = previewFilename || 'Expediente_Conductor.pdf';
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  }, [previewPdfUrl, previewFilename]);

  const handlePrintFromPreview = useCallback(() => {
    if (!previewPdfUrl) return;
    try {
      const win = pdfIframeRef.current?.contentWindow;
      if (win) {
        win.focus();
        win.print();
        return;
      }
    } catch {
      // Fallback en caso de restricción del visor PDF del navegador
    }
    window.open(previewPdfUrl, '_blank');
  }, [previewPdfUrl]);

  if (!fullConductor || !data) {
    return (
      <div className="kardex-empty-prompt kardex-fade-in">
        <div className="kardex-empty-icon">
          <svg width="28" height="28" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 6a3.75 3.75 0 11-7.5 0 3.75 3.75 0 017.5 0zM4.501 20.118a7.5 7.5 0 0114.998 0A17.933 17.933 0 0112 21.75c-2.676 0-5.216-.584-7.499-1.632z" />
          </svg>
        </div>
        <h3 className="text-base font-bold text-slate-800 m-0">
          Consulta el Expediente del Conductor
        </h3>
        <p className="text-sm text-slate-500 max-w-md m-0">
          Escribe el <strong>nombre</strong> o el <strong>número de tarjetón</strong> en el buscador superior y selecciona al conductor para visualizar, previsualizar e imprimir su expediente.
        </p>
      </div>
    );
  }

  return (
    <div>
      {/* Barra de acciones en pantalla */}
      <div className="kardex-screen-actions">
        <div className="flex items-center gap-3 flex-wrap">
          <span className="tarjeton-badge">{data.datosGenerales.tarjeton}</span>
          <div>
            <div className="text-sm font-bold text-slate-800 leading-tight">
              {data.datosGenerales.nombre}
            </div>
            <div className="text-xs text-slate-500">
              {loadingDetalle ? 'Cargando fotografía y expediente...' : `Estatus: ${fullConductor.estatus === 'baja' ? 'Baja' : 'Activo'} · ${data.datosGenerales.tipoTarjeton}`}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {canEdit && onEditConductor && (
            <button
              type="button"
              className="kardex-btn-edit"
              onClick={() => onEditConductor(fullConductor)}
              title="Editar datos generales, licencias, tarjetón y referencias del conductor"
            >
              <svg width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" d="M16.862 4.487l1.687-1.688a1.875 1.875 0 112.652 2.652L10.582 16.07a4.5 4.5 0 01-1.897 1.13L6 18l.8-2.685a4.5 4.5 0 011.13-1.897l8.932-8.931zm0 0L19.5 7.125M18 14v4.75A2.25 2.25 0 0115.75 21H5.25A2.25 2.25 0 013 18.75V8.25A2.25 2.25 0 015.25 6H10" />
              </svg>
              Editar Datos
            </button>
          )}

          <button
            type="button"
            className="kardex-btn-clear"
            onClick={onClearSelection}
            title="Buscar otro conductor"
          >
            <svg width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2.2" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
            </svg>
            Limpiar
          </button>

          <button
            type="button"
            className="kardex-btn-print"
            onClick={handlePreviewPDF}
            disabled={generandoPdf}
            title="Previsualizar PDF oficial antes de imprimir o descargar"
          >
            <svg width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" d="M6.72 13.829c-.24.03-.48.062-.72.096m.72-.096a42.415 42.415 0 0110.56 0m-10.56 0L6.34 18m10.94-4.171c.24.03.48.062.72.096m-.72-.096L17.66 18m0 0l.229 2.523a1.125 1.125 0 01-1.12 1.227H7.231c-.662 0-1.18-.568-1.12-1.227L6.34 18m11.318 0h1.091A2.25 2.25 0 0021 15.75V9.456c0-1.081-.768-2.015-1.837-2.175a48.055 48.055 0 00-1.913-.247M6.34 18H5.25A2.25 2.25 0 013 15.75V9.456c0-1.081.768-2.015 1.837-2.175a48.041 48.041 0 011.913-.247m10.5 0a48.536 48.536 0 00-10.5 0m10.5 0V3.375c0-.621-.504-1.125-1.125-1.125h-8.25c-.621 0-1.125.504-1.125 1.125v3.659M18 10.5h.008v.008H18V10.5zm-3 0h.008v.008H15V10.5z" />
            </svg>
            {generandoPdf ? 'Generando PDF...' : 'Vista Previa / Imprimir'}
          </button>
        </div>
      </div>

      {/* Leyenda de datos pendientes por conectar (no aparece en el PDF) */}
      <div className="kardex-legend-bar">
        <div className="flex flex-wrap items-center gap-3">
          <span className="inline-flex items-center gap-1.5 font-semibold">
            <HardcodedBadge />
            <span>Dato demostrativo (por conectar a BD)</span>
          </span>
          <span className="inline-flex items-center gap-1.5 font-semibold">
            <PartialBadge />
            <span>Dato real en BD con desglose inferido</span>
          </span>
        </div>

        <label className="inline-flex items-center gap-2 cursor-pointer font-semibold select-none text-amber-950">
          <input
            type="checkbox"
            checked={showDevMarkers}
            onChange={(e) => setShowDevMarkers(e.target.checked)}
            className="w-4 h-4 rounded accent-[#6d0f2e]"
          />
          <span>Mostrar distintivos</span>
        </label>
      </div>

      {/* Vista principal en pantalla (SIN barra superior ni pie de página) */}
      <ExpedienteDocumento
        data={data}
        onOpenModal={handleOpenModal}
        showDevMarkers={showDevMarkers}
        hoursPeriod={hoursPeriod}
        onChangeHoursPeriod={setHoursPeriod}
      />

      {/* ============================================================
          MODAL DE PREVISUALIZACIÓN DEL PDF ANTES DE IMPRIMIR O DESCARGAR
          ============================================================ */}
      {previewPdfUrl && (
        <div
          className="fixed inset-0 z-[1100] bg-slate-900/75 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) handleClosePreview();
          }}
        >
          <div
            className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-5xl h-[90vh] flex flex-col overflow-hidden"
          >
            {/* Header del visor */}
            <div
              className="px-4 sm:px-5 py-3 flex flex-wrap items-center justify-between gap-3 text-white shrink-0"
              style={{ backgroundColor: '#6d0f2e' }}
            >
              <div className="min-w-0">
                <h3 className="text-sm sm:text-base font-extrabold uppercase tracking-wide m-0 truncate">
                  Vista Previa del Expediente (PDF)
                </h3>
                <p className="text-xs text-rose-100 m-0 mt-0.5 truncate">
                  {data.datosGenerales.nombre} · Tarjetón {data.datosGenerales.tarjeton}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handlePrintFromPreview}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-white text-[#6d0f2e] hover:bg-rose-50 text-xs font-bold shadow-xs cursor-pointer transition-colors"
                >
                  <svg width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2.1" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M6.72 13.829c-.24.03-.48.062-.72.096m.72-.096a42.415 42.415 0 0110.56 0m-10.56 0L6.34 18m10.94-4.171c.24.03.48.062.72.096m-.72-.096L17.66 18m0 0l.229 2.523a1.125 1.125 0 01-1.12 1.227H7.231c-.662 0-1.18-.568-1.12-1.227L6.34 18m11.318 0h1.091A2.25 2.25 0 0021 15.75V9.456c0-1.081-.768-2.015-1.837-2.175a48.055 48.055 0 00-1.913-.247M6.34 18H5.25A2.25 2.25 0 013 15.75V9.456c0-1.081.768-2.015 1.837-2.175a48.041 48.041 0 011.913-.247m10.5 0a48.536 48.536 0 00-10.5 0m10.5 0V3.375c0-.621-.504-1.125-1.125-1.125h-8.25c-.621 0-1.125.504-1.125 1.125v3.659" />
                  </svg>
                  Imprimir
                </button>

                <button
                  type="button"
                  onClick={handleDownloadPreview}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold shadow-xs cursor-pointer transition-colors"
                >
                  <svg width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2.2" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
                  </svg>
                  Descargar PDF
                </button>

                <button
                  type="button"
                  onClick={() => window.open(previewPdfUrl, '_blank')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-white text-xs font-semibold cursor-pointer transition-colors"
                  title="Abrir PDF en una pestaña nueva"
                >
                  <svg width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14" />
                  </svg>
                  Abrir
                </button>

                <button
                  type="button"
                  onClick={handleClosePreview}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-black/25 hover:bg-black/40 text-white text-xs font-semibold cursor-pointer transition-colors"
                >
                  Cerrar
                </button>
              </div>
            </div>

            {/* Iframe de previsualización del PDF real */}
            <div className="flex-1 bg-slate-200 p-2 sm:p-3 overflow-hidden">
              <iframe
                ref={pdfIframeRef}
                src={previewPdfUrl}
                title="Vista previa del Expediente del Conductor"
                className="w-full h-full rounded-lg border border-slate-300 bg-white"
              />
            </div>
          </div>
        </div>
      )}

      {/* ============================================================
          MODALES INTERACTIVOS DE "VER TODOS" / "VER DETALLE"
          ============================================================ */}
      {activeModal && (
        <div
          className="fixed inset-0 z-[1050] bg-slate-900/55 backdrop-blur-xs flex items-center justify-center p-4"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setActiveModal(null);
          }}
        >
          <div
            className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-2xl max-h-[85vh] flex flex-col overflow-hidden"
          >
            <div
              className="px-5 py-3.5 flex items-center justify-between text-white"
              style={{ backgroundColor: '#6d0f2e' }}
            >
              <div>
                <h3 className="text-sm font-extrabold uppercase tracking-wide m-0">
                  {activeModal === 'siniestros' && 'Detalle de Siniestros'}
                  {activeModal === 'faltas' && 'Historial Completo de Faltas y Eventos'}
                  {activeModal === 'horas_trabajadas' && 'Desglose de Horas Trabajadas'}
                  {activeModal === 'reportes' && 'Detalle de Reportes'}
                  {activeModal === 'amonestaciones' && 'Historial de Amonestaciones'}
                  {activeModal === 'capacitaciones' && 'Capacitaciones Realizadas'}
                  {activeModal === 'ultima_capacitacion' && 'Seguimiento de Capacitación'}
                  {activeModal === 'medicas' && 'Restricciones Médicas y Jurídicas'}
                </h3>
                <p className="text-xs text-rose-100 m-0 mt-0.5">
                  {data.datosGenerales.nombre} · Tarjetón {data.datosGenerales.tarjeton}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActiveModal(null)}
                className="text-white/80 hover:text-white p-1 rounded-lg hover:bg-white/15 transition-colors cursor-pointer"
                aria-label="Cerrar modal"
              >
                <svg width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2.2" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-3 text-sm text-slate-700" style={{ overscrollBehavior: 'contain' }}>
              {activeModal === 'siniestros' && (
                <>
                  {data.siniestrosOrdenados.length === 0 ? (
                    <p className="text-center text-slate-500 italic py-6">
                      No hay siniestros registrados para este conductor.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {data.siniestrosOrdenados.map((s) => (
                        <div key={s.id} className="p-3 rounded-xl border border-slate-200 bg-slate-50/70 flex justify-between gap-3">
                          <div>
                            <div className="flex items-center gap-2 flex-wrap mb-1">
                              <span className="inline-block px-2 py-0.5 text-[11px] font-bold rounded-full bg-rose-50 text-[#6d0f2e] border border-rose-200">
                                {s.tipo}
                              </span>
                              {s.folio && (
                                <span className="text-[11px] font-semibold text-slate-500">Folio: {s.folio}</span>
                              )}
                              {s.unidad && (
                                <span className="text-[11px] font-semibold text-slate-500">· Unidad {s.unidad}</span>
                              )}
                            </div>
                            <div className="font-bold text-slate-900">{s.motivo}</div>
                            <div className="text-xs text-slate-500 mt-0.5">Responsable: {s.responsable}</div>
                          </div>
                          <span className="text-xs font-bold text-[#6d0f2e] shrink-0">
                            {formatearFecha(s.fecha)}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                  {canEdit && onOpenManageDetails && (
                    <div className="pt-2 flex justify-end">
                      <button
                        type="button"
                        className="kardex-btn-print"
                        onClick={() => {
                          setActiveModal(null);
                          onOpenManageDetails(fullConductor, 'accidentes_siniestros');
                        }}
                      >
                        Agregar / Administrar Siniestros
                      </button>
                    </div>
                  )}
                </>
              )}

              {activeModal === 'faltas' && (
                <>
                  <div className="grid grid-cols-5 gap-2 text-center mb-3">
                    {data.eventosSegments.map((seg) => (
                      <div key={seg.label} className="rounded-xl border border-slate-200 p-2 bg-slate-50">
                        <div className="text-lg font-black text-slate-900">{seg.value}</div>
                        <div className="text-[11px] font-semibold text-slate-600">{seg.label}</div>
                      </div>
                    ))}
                  </div>
                  {data.todosEventos.length === 0 ? (
                    <p className="text-center text-slate-500 italic py-6">
                      Sin faltas, retardos, incapacidades, vacaciones ni permutas registradas.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {data.todosEventos.map((ev) => (
                        <div key={ev.id} className="p-3 rounded-xl border border-slate-200 bg-white flex items-start justify-between gap-3">
                          <div>
                            <span className="inline-block px-2 py-0.5 text-[11px] font-bold rounded-full bg-rose-50 text-[#6d0f2e] border border-rose-200 mb-1">
                              {ev.tipo}
                            </span>
                            <div className="text-xs text-slate-700">{ev.observaciones}</div>
                          </div>
                          <span className="text-xs font-bold text-slate-600 shrink-0">
                            {formatearFecha(ev.fecha)}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </>
              )}

              {activeModal === 'horas_trabajadas' && (
                <>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center mb-3">
                    <div className="rounded-xl border border-slate-200 p-2.5 bg-slate-50">
                      <div className="text-lg font-black text-[#6d0f2e]">{data.horasTrabajadas.trabajadas} h</div>
                      <div className="text-[11px] font-semibold text-slate-600">Mes actual</div>
                    </div>
                    <div className="rounded-xl border border-slate-200 p-2.5 bg-slate-50">
                      <div className="text-lg font-black text-slate-900">{data.horasTrabajadas.semanal}</div>
                      <div className="text-[11px] font-semibold text-slate-600">Semana actual</div>
                    </div>
                    <div className="rounded-xl border border-slate-200 p-2.5 bg-slate-50">
                      <div className="text-lg font-black text-slate-900">{data.horasTrabajadas.ultimaJornada}</div>
                      <div className="text-[11px] font-semibold text-slate-600">Última jornada</div>
                    </div>
                    <div className="rounded-xl border border-slate-200 p-2.5 bg-slate-50">
                      <div className="text-lg font-black text-slate-900">{data.horasTrabajadas.totalHistorico} h</div>
                      <div className="text-[11px] font-semibold text-slate-600">Acumulado ({data.horasTrabajadas.jornadasCerradasTotal})</div>
                    </div>
                  </div>
                  {data.horasTrabajadas.jornadasRecientes.length === 0 ? (
                    <div className="py-7 px-4 rounded-xl border border-dashed border-slate-200 bg-slate-50/60 text-center">
                      <p className="text-slate-500 italic text-sm m-0">
                        No hay jornadas registradas para este conductor.
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {data.horasTrabajadas.jornadasRecientes.map((j, idx) => (
                        <div key={`${j.fecha}-${j.unidad}-${idx}`} className="p-3 rounded-xl border border-slate-200 bg-white flex items-center justify-between gap-3">
                          <div>
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="inline-block px-2 py-0.5 text-[11px] font-bold rounded-full bg-rose-50 text-[#6d0f2e] border border-rose-200">
                                {j.rol}
                              </span>
                              <span className="text-xs font-bold text-slate-800">Unidad {j.unidad}</span>
                              <span className="text-xs text-slate-500">· {formatearFecha(j.fecha)}</span>
                            </div>
                            <div className="text-xs text-slate-600 mt-1">
                              {j.hora_inicio} → {j.hora_fin} ({j.tipo_cierre})
                            </div>
                          </div>
                          <span className="text-sm font-black text-[#6d0f2e] shrink-0">
                            {j.horas} h
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </>
              )}

              {activeModal === 'reportes' && (
                <>
                  <div className="text-xs bg-amber-50 border border-amber-200 text-amber-800 rounded-lg px-3 py-2">
                    Datos demostrativos: aún no existe una tabla de reportes vinculada por conductor en la base de datos.
                  </div>
                  <div className="space-y-2">
                    {DEMO_REPORTES.map((r) => (
                      <div key={r.id} className="p-3 rounded-xl border border-slate-200 bg-slate-50/70 flex justify-between gap-3">
                        <div>
                          <div className="font-bold text-slate-900">{r.tipo}</div>
                          <div className="text-xs text-slate-600 mt-0.5">{r.descripcion}</div>
                        </div>
                        <span className="text-xs font-bold text-[#6d0f2e] shrink-0">
                          {formatearFecha(r.fecha)}
                        </span>
                      </div>
                    ))}
                  </div>
                </>
              )}

              {activeModal === 'amonestaciones' && (
                <>
                  {data.amonestacionesList.length === 0 ? (
                    <p className="text-center text-slate-500 italic py-6">
                      No hay amonestaciones registradas para este conductor.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {data.amonestacionesList.map((a, idx) => (
                        <div key={a.id || idx} className="p-3 rounded-xl border border-slate-200 bg-slate-50/70 flex justify-between gap-3">
                          <div className="text-slate-800 font-medium">{a.motivo || a.descripcion || 'Amonestación registrada'}</div>
                          <span className="text-xs font-bold text-[#6d0f2e] shrink-0">
                            {formatearFecha(a.fecha)}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                  {canEdit && onOpenManageDetails && (
                    <div className="pt-2 flex justify-end">
                      <button
                        type="button"
                        className="kardex-btn-print"
                        onClick={() => {
                          setActiveModal(null);
                          onOpenManageDetails(fullConductor, 'amonestaciones');
                        }}
                      >
                        Agregar / Administrar Amonestaciones
                      </button>
                    </div>
                  )}
                </>
              )}

              {activeModal === 'capacitaciones' && (
                <>
                  {data.capacitacionesList.length === 0 ? (
                    <p className="text-center text-slate-500 italic py-6">
                      No hay capacitaciones registradas para este conductor.
                    </p>
                  ) : (
                    <>
                      <div className="flex items-center justify-between text-xs bg-rose-50/70 border border-rose-200/80 text-[#6d0f2e] rounded-lg px-3 py-2 font-semibold">
                        <span>Total de cursos: {data.capacitacionesCount}</span>
                        <span>Horas acumuladas: {data.totalHorasCapacitacion} h</span>
                      </div>
                      <div className="space-y-2">
                        {data.capacitacionesList.map((cap) => (
                          <div key={cap.id} className="p-3 rounded-xl border border-slate-200 bg-slate-50/70 flex items-center justify-between gap-3">
                            <div>
                              <div className={`font-bold ${cap.esLegacy ? 'italic text-amber-800' : 'text-slate-900'}`}>
                                {cap.curso}
                              </div>
                              <div className="text-xs text-slate-500">
                                {cap.horas > 0 ? `Duración: ${cap.horas} ${Number(cap.horas) === 1 ? 'hora' : 'horas'}` : 'Horas pendientes de especificar'}
                              </div>
                            </div>
                            <span className="text-xs font-bold text-[#6d0f2e] shrink-0">
                              {formatearFecha(cap.fecha)}
                            </span>
                          </div>
                        ))}
                      </div>
                    </>
                  )}
                  {canEdit && onOpenCapacitaciones && (
                    <div className="pt-2 flex justify-end">
                      <button
                        type="button"
                        className="kardex-btn-print"
                        onClick={() => {
                          setActiveModal(null);
                          onOpenCapacitaciones(fullConductor, '');
                        }}
                      >
                        + Registrar / Administrar Capacitaciones
                      </button>
                    </div>
                  )}
                </>
              )}

              {activeModal === 'ultima_capacitacion' && (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="p-4 rounded-xl border border-slate-200 bg-slate-50">
                      <div className="text-xs uppercase font-bold text-[#6d0f2e]">Última capacitación</div>
                      <div className="text-lg font-extrabold text-slate-900 mt-1">{data.ultimaCapacitacion}</div>
                      {data.capacitacionesList[0] && (
                        <div className="text-xs text-slate-600 mt-1">
                          {data.capacitacionesList[0].curso}
                          {data.capacitacionesList[0].horas > 0 ? ` (${data.capacitacionesList[0].horas} h)` : ''}
                        </div>
                      )}
                    </div>
                    <div className="p-4 rounded-xl border border-slate-200 bg-slate-50">
                      <div className="text-xs uppercase font-bold text-[#6d0f2e]">Próxima capacitación</div>
                      <div className="text-lg font-extrabold text-slate-900 mt-1">{data.proximaCapacitacion}</div>
                    </div>
                  </div>
                  {canEdit && onOpenCapacitaciones && (
                    <div className="pt-2 flex justify-end">
                      <button
                        type="button"
                        className="kardex-btn-print"
                        onClick={() => {
                          setActiveModal(null);
                          onOpenCapacitaciones(fullConductor, '');
                        }}
                      >
                        + Registrar / Administrar Capacitaciones
                      </button>
                    </div>
                  )}
                </>
              )}

              {activeModal === 'medicas' && (
                <div className="space-y-3">
                  <div className="p-3.5 rounded-xl border border-slate-200 bg-slate-50">
                    <div className="text-xs uppercase font-bold text-[#6d0f2e] mb-1">Restricciones Médicas</div>
                    <div className="text-sm text-slate-800">{data.restriccionesMedicas}</div>
                  </div>
                  <div className="p-3.5 rounded-xl border border-slate-200 bg-slate-50">
                    <div className="text-xs uppercase font-bold text-[#6d0f2e] mb-1">Seguimiento en Atención Médica</div>
                    <div className="text-sm text-slate-800">{data.historialMedicoTexto}</div>
                    <div className="text-xs text-slate-600 mt-1">
                      Próxima cita médica: <strong>{data.proximaCitaMedica}</strong>
                    </div>
                  </div>
                  {data.atencionMedica?.seguimientos?.length > 0 && (
                    <div className="p-3.5 rounded-xl border border-slate-200 bg-slate-50">
                      <div className="text-xs uppercase font-bold text-[#6d0f2e] mb-2">Últimos registros de monitoreo</div>
                      <div className="space-y-2">
                        {data.atencionMedica.seguimientos.slice(0, 5).map((sg) => (
                          <div key={sg.id} className="text-xs bg-white p-2.5 rounded-lg border border-slate-200">
                            <div className="flex items-center justify-between gap-2 mb-1">
                              <strong className="text-slate-800">{formatearFecha(sg.fecha_registro)}</strong>
                              <span className="font-bold text-[#0f766e]">
                                {sg.estatus_control === 'SIN_CONTROL' ? 'Sin control' : 'En control'}
                              </span>
                            </div>
                            <div className="text-slate-700">{sg.nota_evolucion}</div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                  <div className="p-3.5 rounded-xl border border-slate-200 bg-slate-50">
                    <div className="text-xs uppercase font-bold text-[#6d0f2e] mb-1">Condicionamientos Jurídicos</div>
                    <div className="text-sm text-slate-800">{data.condicionamientosJuridicos}</div>
                  </div>
                  <div className="p-3.5 rounded-xl border border-slate-200 bg-slate-50">
                    <div className="text-xs uppercase font-bold text-[#6d0f2e] mb-1">Evaluación General</div>
                    <div className="text-sm text-slate-800">{data.evaluacion}</div>
                  </div>
                </div>
              )}
            </div>

            <div className="px-5 py-3 border-t border-slate-200 bg-slate-50 flex justify-end">
              <button
                type="button"
                onClick={() => setActiveModal(null)}
                className="px-4 py-1.5 rounded-lg bg-slate-200 hover:bg-slate-300 text-slate-800 text-xs font-bold cursor-pointer transition-colors"
              >
                Cerrar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
});

export default KardexExpedienteT6;
