import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AreaChart,
  Area,
  BarChart,
  Bar,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from 'recharts';
import Header from '../../components/Header/Header';
import API_BASE from '../../config/api';
import './Siniestros.css';

const OPCIONES_RANGO = [
  { id: 'total', label: 'Total' },
  { id: 'ayer', label: 'Ayer' },
  { id: 'semana', label: 'Última semana' },
  { id: 'quincena', label: 'Últimos 15 días' },
  { id: 'mes', label: 'Último mes' },
  { id: 'otro', label: 'Otro' },
];

const TARJETAS_TIPO = [
  { key: 'ACCIDENTE', label: 'Accidentes', accent: '#2563eb' },
  { key: 'CHOQUE', label: 'Choques', accent: '#ea580c' },
  { key: 'ATROPELLADO', label: 'Atropellamientos', accent: '#b91c1c' },
];

const COLORES_DONA = {
  ACCIDENTE: '#2563eb',
  CHOQUE: '#ea580c',
  ATROPELLADO: '#b91c1c',
  PERCANCE: '#601a2a',
  CODIGO_ROJO: '#dc2626',
  CODIGO_NARANJA: '#f97316',
  CODIGO_AMBAR: '#ca8a04',
  OTRO: '#64748b',
};

const ETIQUETAS_DONA = {
  ACCIDENTE: 'Accidentes',
  CHOQUE: 'Choques',
  ATROPELLADO: 'Atropellamientos',
  PERCANCE: 'Siniestro (Operación)',
  CODIGO_ROJO: 'Código Rojo',
  CODIGO_NARANJA: 'Código Naranja',
  CODIGO_AMBAR: 'Código Ámbar',
  OTRO: 'Otros',
};

function formatearISOLocal(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function formatearFechaMX(fechaStr) {
  if (!fechaStr) return '';
  const partes = String(fechaStr).substring(0, 10).split('-');
  return partes.length === 3 ? `${partes[2]}/${partes[1]}/${partes[0]}` : fechaStr;
}

function formatearFechaCorta(fechaStr) {
  if (!fechaStr) return '';
  const partes = String(fechaStr).substring(0, 10).split('-');
  return partes.length === 3 ? `${partes[2]}/${partes[1]}` : fechaStr;
}

function acortarNombre(nombre, max = 22) {
  if (!nombre) return 'Sin nombre';
  return nombre.length > max ? `${nombre.slice(0, max - 1)}…` : nombre;
}

function calcularRangoPreset(preset) {
  if (preset === 'total') {
    return { desde: '', hasta: '' };
  }

  const hoy = new Date();
  hoy.setHours(0, 0, 0, 0);

  if (preset === 'ayer') {
    const ayer = new Date(hoy);
    ayer.setDate(hoy.getDate() - 1);
    const iso = formatearISOLocal(ayer);
    return { desde: iso, hasta: iso };
  }

  const hasta = formatearISOLocal(hoy);

  if (preset === 'semana') {
    const inicio = new Date(hoy);
    inicio.setDate(hoy.getDate() - 6);
    return { desde: formatearISOLocal(inicio), hasta };
  }

  if (preset === 'quincena') {
    const inicio = new Date(hoy);
    inicio.setDate(hoy.getDate() - 14);
    return { desde: formatearISOLocal(inicio), hasta };
  }

  if (preset === 'mes') {
    const inicio = new Date(hoy);
    inicio.setMonth(hoy.getMonth() - 1);
    return { desde: formatearISOLocal(inicio), hasta };
  }

  return { desde: '', hasta: '' };
}

const RESUMEN_INICIAL = {
  total: 0,
  siniestros_viales: 0,
  codigos_criticos: 0,
  percances_operativos: 0,
};

const SERIES_INICIALES = {
  por_tipo: [],
  tendencia: [],
  por_flota: [],
  por_franja_horaria: [],
  top_unidades: [],
  top_rutas: [],
  top_conductores: [],
};

export default function DashboardSiniestros() {
  const hoyISO = useMemo(() => formatearISOLocal(new Date()), []);

  const [rangoActivo, setRangoActivo] = useState('total');
  const [modoOtro, setModoOtro] = useState('rango'); // 'rango' | 'dia'
  const [otroDesde, setOtroDesde] = useState(() => calcularRangoPreset('semana').desde);
  const [otroHasta, setOtroHasta] = useState(hoyISO);
  const [otroDia, setOtroDia] = useState(hoyISO);

  const [resumen, setResumen] = useState(RESUMEN_INICIAL);
  const [series, setSeries] = useState(SERIES_INICIALES);
  const [conteosPorTipo, setConteosPorTipo] = useState({});
  const [vistaAnalisis, setVistaAnalisis] = useState('unidades'); // 'unidades' | 'rutas' | 'horarios'
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState('');

  const { fechaDesde, fechaHasta } = useMemo(() => {
    if (rangoActivo === 'otro') {
      if (modoOtro === 'dia') {
        return { fechaDesde: otroDia, fechaHasta: otroDia };
      }
      return { fechaDesde: otroDesde, fechaHasta: otroHasta };
    }
    const { desde, hasta } = calcularRangoPreset(rangoActivo);
    return { fechaDesde: desde, fechaHasta: hasta };
  }, [rangoActivo, modoOtro, otroDesde, otroHasta, otroDia]);

  const consultarDatos = useCallback(async (desde, hasta) => {
    if (desde && hasta && desde > hasta) {
      setError('La fecha inicial no puede ser mayor que la fecha final.');
      setResumen(RESUMEN_INICIAL);
      setSeries(SERIES_INICIALES);
      setConteosPorTipo({});
      setCargando(false);
      return;
    }

    setCargando(true);
    setError('');
    try {
      const token = localStorage.getItem('token') || sessionStorage.getItem('token');
      const params = new URLSearchParams();
      if (desde) params.append('fecha_desde', desde);
      if (hasta) params.append('fecha_hasta', hasta);

      const queryStr = params.toString();
      const url = `${API_BASE}/api/siniestros/dashboard${queryStr ? `?${queryStr}` : ''}`;

      const res = await fetch(url, {
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: 'application/json',
        },
      });

      if (!res.ok) {
        throw new Error('No se pudo consultar la información de siniestros.');
      }

      const json = await res.json();
      setResumen({ ...RESUMEN_INICIAL, ...(json?.resumen || {}) });
      setSeries({ ...SERIES_INICIALES, ...(json?.series || {}) });

      const mapaTipos = {};
      (json?.series?.por_tipo || []).forEach((item) => {
        if (item?.tipo) {
          mapaTipos[item.tipo] = Number(item.cantidad || 0);
        }
      });
      setConteosPorTipo(mapaTipos);
    } catch (err) {
      console.error('Error consultando siniestros:', err);
      setError(err.message || 'Error al consultar los datos.');
    } finally {
      setCargando(false);
    }
  }, []);

  useEffect(() => {
    consultarDatos(fechaDesde, fechaHasta);
  }, [consultarDatos, fechaDesde, fechaHasta]);

  const descripcionPeriodo = useMemo(() => {
    if (rangoActivo === 'total' || (!fechaDesde && !fechaHasta)) {
      return 'Todos los registros del sistema';
    }
    if (fechaDesde && fechaHasta && fechaDesde === fechaHasta) {
      return `Día ${formatearFechaMX(fechaDesde)}`;
    }
    if (fechaDesde && fechaHasta) {
      return `Del ${formatearFechaMX(fechaDesde)} al ${formatearFechaMX(fechaHasta)}`;
    }
    if (fechaDesde) return `Desde ${formatearFechaMX(fechaDesde)}`;
    return `Hasta ${formatearFechaMX(fechaHasta)}`;
  }, [rangoActivo, fechaDesde, fechaHasta]);

  const totalSiniestros = Number(resumen.total || 0);

  const pctDeTotal = (cantidad) => {
    if (!totalSiniestros) return '0%';
    return `${Math.round((cantidad / totalSiniestros) * 100)}%`;
  };

  // Datos para gráfica 1: Evolución cronológica
  const datosTendencia = useMemo(
    () =>
      (series.tendencia || []).map((t) => ({
        fecha: t.fecha,
        fechaCorta: formatearFechaCorta(t.fecha),
        total: Number(t.total || 0),
      })),
    [series.tendencia]
  );

  // Datos para gráfica 2: Distribución por tipo
  const datosDistribucion = useMemo(
    () =>
      (series.por_tipo || [])
        .filter((item) => Number(item.cantidad || 0) > 0)
        .map((item) => ({
          tipo: item.tipo,
          nombre: ETIQUETAS_DONA[item.tipo] || item.nombre || item.tipo,
          cantidad: Number(item.cantidad || 0),
          color: COLORES_DONA[item.tipo] || '#475569',
        })),
    [series.por_tipo]
  );

  // Datos para gráfica 3: Operadores con más siniestros
  const datosOperadores = useMemo(
    () =>
      (series.top_conductores || []).slice(0, 7).map((op) => ({
        nombre: op.nombre,
        etiqueta: acortarNombre(op.nombre, 20),
        tarjeton: op.tarjeton || null,
        cantidad: Number(op.cantidad || 0),
      })),
    [series.top_conductores]
  );

  // Datos para gráfica 4: Unidades / Rutas / Horarios
  const datosAnalisis = useMemo(() => {
    if (vistaAnalisis === 'rutas') {
      return (series.top_rutas || []).slice(0, 8).map((r) => ({
        etiqueta: `Ruta ${r.ruta}`,
        nombre: `Ruta ${r.ruta}`,
        cantidad: Number(r.cantidad || 0),
      }));
    }
    if (vistaAnalisis === 'horarios') {
      return (series.por_franja_horaria || []).map((f) => ({
        etiqueta: f.franja.replace(' - ', '-'),
        nombre: f.franja,
        cantidad: Number(f.cantidad || 0),
      }));
    }
    return (series.top_unidades || []).slice(0, 8).map((u) => ({
      etiqueta: u.unidad,
      nombre: `Unidad ${u.unidad}${u.flota ? ` (${u.flota})` : ''}`,
      cantidad: Number(u.cantidad || 0),
    }));
  }, [vistaAnalisis, series]);

  const tieneDatosAnalisis = useMemo(
    () => datosAnalisis.some((d) => d.cantidad > 0),
    [datosAnalisis]
  );

  return (
    <div className="siniestros-page">
      <Header />

      <main className="siniestros-main">
        {/* Barra superior de filtros de periodo */}
        <section className="siniestros-toolbar" aria-label="Filtro de periodo de siniestros">
          <div className="siniestros-toolbar__row">
            <div className="siniestros-toolbar__heading">
              <svg width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24" aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
              </svg>
              <span>Periodo</span>
            </div>

            <div className="siniestros-segmented" role="tablist" aria-label="Rango de tiempo">
              {OPCIONES_RANGO.map((op) => (
                <button
                  key={op.id}
                  type="button"
                  role="tab"
                  aria-selected={rangoActivo === op.id}
                  className={`siniestros-segmented__btn ${rangoActivo === op.id ? 'active' : ''}`}
                  onClick={() => setRangoActivo(op.id)}
                >
                  {op.label}
                </button>
              ))}
            </div>
          </div>

          {rangoActivo === 'otro' && (
            <div className="siniestros-custom-bar">
              <div className="siniestros-custom-switch" role="group" aria-label="Modo de fecha personalizada">
                <button
                  type="button"
                  className={`siniestros-custom-switch__btn ${modoOtro === 'rango' ? 'active' : ''}`}
                  onClick={() => setModoOtro('rango')}
                >
                  Rango de fechas
                </button>
                <button
                  type="button"
                  className={`siniestros-custom-switch__btn ${modoOtro === 'dia' ? 'active' : ''}`}
                  onClick={() => setModoOtro('dia')}
                >
                  Día específico
                </button>
              </div>

              {modoOtro === 'rango' ? (
                <div className="siniestros-date-group">
                  <label className="siniestros-date-input">
                    <span>Desde</span>
                    <input
                      type="date"
                      value={otroDesde}
                      max={hoyISO}
                      onChange={(e) => setOtroDesde(e.target.value)}
                    />
                  </label>
                  <span className="siniestros-date-sep" aria-hidden="true">—</span>
                  <label className="siniestros-date-input">
                    <span>Hasta</span>
                    <input
                      type="date"
                      value={otroHasta}
                      max={hoyISO}
                      onChange={(e) => setOtroHasta(e.target.value)}
                    />
                  </label>
                </div>
              ) : (
                <div className="siniestros-date-group">
                  <label className="siniestros-date-input">
                    <span>Fecha</span>
                    <input
                      type="date"
                      value={otroDia}
                      max={hoyISO}
                      onChange={(e) => setOtroDia(e.target.value)}
                    />
                  </label>
                </div>
              )}
            </div>
          )}
        </section>

        {error && (
          <div className="siniestros-error" role="alert">
            {error}
          </div>
        )}

        {/* Tarjeta principal de Siniestros Totales a todo lo ancho */}
        <section className="siniestros-total-banner">
          <div className="siniestros-total-banner__left">
            <div className="siniestros-total-banner__icon" aria-hidden="true">
              <svg width="26" height="26" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"
                />
              </svg>
            </div>

            <div className="siniestros-total-banner__info">
              <span className="siniestros-total-banner__eyebrow">Resumen de Siniestros</span>
              <h1 className="siniestros-total-banner__title">Siniestros Totales</h1>
              <span className="siniestros-total-banner__period">{descripcionPeriodo}</span>
            </div>
          </div>

          <div className="siniestros-total-banner__metric">
            <div className="siniestros-total-banner__value">
              {cargando ? (
                <span className="siniestros-skeleton" />
              ) : (
                totalSiniestros.toLocaleString('es-MX')
              )}
            </div>
            <span className="siniestros-total-banner__unit">
              {totalSiniestros === 1 ? 'registro' : 'registros'}
            </span>
          </div>
        </section>

        {/* Desglose por tipo de evento */}
        <section className="siniestros-section-group" aria-label="Desglose por tipo de siniestro">
          <h2 className="siniestros-section-label">Por tipo de siniestro</h2>
          <div className="siniestros-mini-grid siniestros-mini-grid--tipos">
            {TARJETAS_TIPO.map((item) => {
              const cantidad = Number(conteosPorTipo[item.key] || 0);
              return (
                <div
                  key={item.key}
                  className="siniestros-mini-card"
                  style={{ '--mini-accent': item.accent }}
                >
                  <div className="siniestros-mini-card__top">
                    <span className="siniestros-mini-card__dot" aria-hidden="true" />
                    <span className="siniestros-mini-card__label">{item.label}</span>
                  </div>
                  <div className="siniestros-mini-card__bottom">
                    <span className="siniestros-mini-card__value">
                      {cargando ? (
                        <span className="siniestros-skeleton siniestros-skeleton--sm" />
                      ) : (
                        cantidad.toLocaleString('es-MX')
                      )}
                    </span>
                    {!cargando && (
                      <span className="siniestros-mini-card__pct">{pctDeTotal(cantidad)}</span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Análisis Gráfico */}
        <section className="siniestros-charts-grid" aria-label="Gráficas de siniestros">
          {/* 1. Evolución de siniestros */}
          <article className="siniestros-chart-card">
            <div className="siniestros-chart-card__header">
              <div>
                <h2 className="siniestros-chart-card__title">Evolución de Siniestros</h2>
                <p className="siniestros-chart-card__sub">Comportamiento cronológico en el periodo</p>
              </div>
            </div>

            <div className="siniestros-chart-canvas">
              {cargando ? (
                <div className="siniestros-chart-empty">Cargando gráfica...</div>
              ) : datosTendencia.length === 0 ? (
                <div className="siniestros-chart-empty">Sin siniestros registrados en este periodo.</div>
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={datosTendencia} margin={{ top: 10, right: 16, left: -18, bottom: 0 }}>
                    <defs>
                      <linearGradient id="siniestrosAreaGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#601a2a" stopOpacity={0.28} />
                        <stop offset="95%" stopColor="#601a2a" stopOpacity={0.02} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                    <XAxis dataKey="fechaCorta" tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} />
                    <Tooltip
                      contentStyle={{ borderRadius: '10px', border: '1px solid #e2e8f0', fontSize: '0.82rem' }}
                      labelFormatter={(_, payload) => {
                        const rawFecha = payload?.[0]?.payload?.fecha;
                        return rawFecha ? `Fecha: ${formatearFechaMX(rawFecha)}` : '';
                      }}
                    />
                    <Area
                      type="monotone"
                      dataKey="total"
                      name="Siniestros"
                      stroke="#601a2a"
                      strokeWidth={2.4}
                      fill="url(#siniestrosAreaGrad)"
                      activeDot={{ r: 5, fill: '#601a2a' }}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              )}
            </div>
          </article>

          {/* 2. Distribución por tipo de siniestro */}
          <article className="siniestros-chart-card">
            <div className="siniestros-chart-card__header">
              <div>
                <h2 className="siniestros-chart-card__title">Distribución por Tipo</h2>
                <p className="siniestros-chart-card__sub">Proporción entre categorías de siniestros</p>
              </div>
            </div>

            {cargando ? (
              <div className="siniestros-chart-canvas">
                <div className="siniestros-chart-empty">Cargando distribución...</div>
              </div>
            ) : datosDistribucion.length === 0 ? (
              <div className="siniestros-chart-canvas">
                <div className="siniestros-chart-empty">Sin datos para graficar en este periodo.</div>
              </div>
            ) : (
              <div className="siniestros-donut-wrap">
                <div className="siniestros-donut-box">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={datosDistribucion}
                        dataKey="cantidad"
                        nameKey="nombre"
                        cx="50%"
                        cy="50%"
                        innerRadius={56}
                        outerRadius={90}
                        paddingAngle={3}
                      >
                        {datosDistribucion.map((entry) => (
                          <Cell key={entry.tipo} fill={entry.color} />
                        ))}
                      </Pie>
                      <Tooltip
                        contentStyle={{ borderRadius: '10px', border: '1px solid #e2e8f0', fontSize: '0.82rem' }}
                      />
                    </PieChart>
                  </ResponsiveContainer>
                </div>

                <ul className="siniestros-legend">
                  {datosDistribucion.map((item) => (
                    <li key={item.tipo} className="siniestros-legend__item">
                      <span className="siniestros-legend__left">
                        <span className="siniestros-legend__dot" style={{ backgroundColor: item.color }} />
                        <span className="siniestros-legend__name">{item.nombre}</span>
                      </span>
                      <span className="siniestros-legend__val">
                        {item.cantidad}
                        <small>{pctDeTotal(item.cantidad)}</small>
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </article>

          {/* 3. Operadores con más siniestros */}
          <article className="siniestros-chart-card">
            <div className="siniestros-chart-card__header">
              <div>
                <h2 className="siniestros-chart-card__title">Operadores con Más Siniestros</h2>
                <p className="siniestros-chart-card__sub">Top personas conductoras con mayor incidencia</p>
              </div>
            </div>

            <div className="siniestros-chart-canvas">
              {cargando ? (
                <div className="siniestros-chart-empty">Cargando operadores...</div>
              ) : datosOperadores.length === 0 ? (
                <div className="siniestros-chart-empty">
                  Sin operadores vinculados a siniestros en este periodo.
                </div>
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={datosOperadores}
                    layout="vertical"
                    margin={{ top: 6, right: 20, left: 10, bottom: 6 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#e2e8f0" />
                    <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} />
                    <YAxis
                      type="category"
                      dataKey="etiqueta"
                      width={145}
                      tick={{ fontSize: 11, fill: '#334155', fontWeight: 600 }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <Tooltip
                      cursor={{ fill: '#f8fafc' }}
                      contentStyle={{ borderRadius: '10px', border: '1px solid #e2e8f0', fontSize: '0.82rem' }}
                      labelFormatter={(_, payload) => {
                        const p = payload?.[0]?.payload;
                        if (!p) return '';
                        return p.tarjeton ? `${p.nombre} (T-${p.tarjeton})` : p.nombre;
                      }}
                    />
                    <Bar dataKey="cantidad" name="Siniestros" fill="#601a2a" radius={[0, 8, 8, 0]} barSize={20} />
                  </BarChart>
                </ResponsiveContainer>
              )}
            </div>
          </article>

          {/* 4. Incidencia por Unidades / Rutas / Horarios */}
          <article className="siniestros-chart-card">
            <div className="siniestros-chart-card__header">
              <div>
                <h2 className="siniestros-chart-card__title">Incidencia Operativa</h2>
                <p className="siniestros-chart-card__sub">Unidades, rutas y franjas horarias con más registros</p>
              </div>

              <div className="siniestros-mini-tabs" role="tablist" aria-label="Vista de incidencia operativa">
                {[
                  { id: 'unidades', label: 'Unidades' },
                  { id: 'rutas', label: 'Rutas' },
                  { id: 'horarios', label: 'Horarios' },
                ].map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={vistaAnalisis === tab.id}
                    className={`siniestros-mini-tabs__btn ${vistaAnalisis === tab.id ? 'active' : ''}`}
                    onClick={() => setVistaAnalisis(tab.id)}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="siniestros-chart-canvas">
              {cargando ? (
                <div className="siniestros-chart-empty">Cargando incidencia...</div>
              ) : !tieneDatosAnalisis ? (
                <div className="siniestros-chart-empty">Sin registros suficientes para esta vista.</div>
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={datosAnalisis} margin={{ top: 10, right: 16, left: -18, bottom: 4 }}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                    <XAxis dataKey="etiqueta" tick={{ fontSize: 10.5, fill: '#64748b' }} axisLine={false} tickLine={false} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} />
                    <Tooltip
                      cursor={{ fill: '#f8fafc' }}
                      contentStyle={{ borderRadius: '10px', border: '1px solid #e2e8f0', fontSize: '0.82rem' }}
                      labelFormatter={(_, payload) => payload?.[0]?.payload?.nombre || ''}
                    />
                    <Bar dataKey="cantidad" name="Siniestros" radius={[8, 8, 0, 0]} maxBarSize={38}>
                      {datosAnalisis.map((entry, idx) => (
                        <Cell
                          key={`${vistaAnalisis}-${entry.etiqueta}-${idx}`}
                          fill={idx === 0 ? '#601a2a' : idx === 1 ? '#8b263d' : '#c5a059'}
                        />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              )}
            </div>
          </article>
        </section>
      </main>
    </div>
  );
}
