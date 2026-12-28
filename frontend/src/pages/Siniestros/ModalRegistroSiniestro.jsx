import { useEffect, useMemo, useState } from 'react';
import Swal from 'sweetalert2';
import API_BASE from '../../config/api';
import { getFechaActualLocal } from '../../utils/itinerarioUtils';

const TIPOS_EVENTO = [
  { value: 'ACCIDENTE', label: 'Accidente Vial' },
  { value: 'CHOQUE', label: 'Percance' },
  { value: 'ATROPELLADO', label: 'Atropellamiento' },
  { value: 'OTRO', label: 'Otro Siniestro' },
];

const ASISTENCIAS_OPCIONES = [
  'Inspector / Titán',
  'Ajustador de Seguro',
  'Policía Municipal / Estatal',
  'Cruz Roja / Ambulancia',
  'Protección Civil',
  'Grúa / Auxilio Vial',
];

const ESTATUS_SEGUIMIENTO = [
  { value: 'ABIERTO', label: 'Abierto' },
  { value: 'EN_SEGUIMIENTO', label: 'En seguimiento' },
  { value: 'EN_PROCESO_LEGAL', label: 'En proceso legal' },
  { value: 'CERRADO', label: 'Cerrado' },
];

const RESPONSABILIDADES = [
  { value: 'PENDIENTE', label: 'Pendiente de dictamen' },
  { value: 'CONDUCTOR', label: 'Responsabilidad del conductor' },
  { value: 'TERCERO', label: 'Responsabilidad de tercero' },
  { value: 'COMPARTIDA', label: 'Responsabilidad compartida' },
  { value: 'NO_APLICA', label: 'No aplica / Caso fortuito' },
];

const ESTACIONES_TRONCAL = [
  'Estación Bicentenario',
  'Estación Bioparque',
  'Estación Central de Autobuses',
  'Estación Centro de Justicia',
  'Estación Centro Histórico',
  'Estación Centro Minero',
  'Estación Cuna del Fútbol',
  'Estación Efrén Rebolledo',
  'Estación Ejército Mexicano',
  'Estación Estadio Hidalgo',
  'Estación Felipe Ángeles',
  'Estación Gabriel Mancera',
  'Estación Hospitales',
  'Estación Juan C. Doria',
  'Estación Manuel Dublán',
  'Estación Matilde',
  'Estación Niños Héroes',
  'Estación Parque del Maestro',
  'Estación Plaza Juárez',
  'Estación Prepa 1',
  'Estación Presidente Alemán',
  'Estación Revolución',
  'Estación San Antonio',
  'Estación Santa Julia',
  'Estación SEPH',
  'Estación Tecnológico',
  'Estación Tecnológico de Monterrey',
  'Estación Tercera Edad',
  'Estación Vicente Segura',
  'Estación Zona Plateada',
  'Terminal Téllez',
];

function normalizarTexto(texto) {
  return String(texto || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function buildInitialForm(eventoEditar) {
  const hoy = getFechaActualLocal();
  const ahora = new Date().toTimeString().slice(0, 5);

  if (!eventoEditar) {
    return {
      tipo_evento: 'CHOQUE',
      tipo_evento_otro: '',
      fecha_evento: hoy,
      hora_evento: ahora,
      unidad_id: '',
      numero_economico: '',
      tipo_unidad: '',
      ruta: '',
      corrida: '',
      conductor_id: '',
      conductor_tarjeton: '',
      conductor_nombre: '',
      ubicacion: '',
      estacion_hecho: '',
      descripcion_hechos: '',
      lesionados_cantidad: 0,
      fallecidos_cantidad: 0,
      nombres_afectados: '',
      amerita_traslado: '',
      diagnostico_preliminar: '',
      danos_unidad: '',
      costo_estimado: '',
      tercero_nombre: '',
      tercero_vehiculo: '',
      tercero_placas: '',
      tercero_telefono: '',
      con_seguro: '',
      aseguradora: '',
      numero_siniestro_aseguradora: '',
      responsabilidad: 'PENDIENTE',
      autoridad_interviniente: '',
      puesto_disposicion: '',
      estatus_legal: '',
      asistencia_sitio: [],
      estatus_seguimiento: 'ABIERTO',
      observaciones: '',
    };
  }

  const d = eventoEditar.detalle || {};
  const obsRaw = String(d.observaciones || '');
  let tipoOtroExtraido = '';
  let obsLimpia = obsRaw;
  if ((eventoEditar.tipo_evento || '').toUpperCase() === 'OTRO') {
    const match = obsRaw.match(/^Tipo de siniestro:\s*(.+?)(?:\r?\n([\s\S]*))?$/i);
    if (match) {
      tipoOtroExtraido = match[1].trim();
      obsLimpia = (match[2] || '').trim();
    }
  }
  return {
    tipo_evento: eventoEditar.tipo_evento || 'ACCIDENTE',
    tipo_evento_otro: tipoOtroExtraido,
    fecha_evento: (eventoEditar.fecha || hoy).slice(0, 10),
    hora_evento: eventoEditar.hora || '',
    unidad_id: eventoEditar.unidad_id ? String(eventoEditar.unidad_id) : '',
    numero_economico: eventoEditar.numero_economico && eventoEditar.numero_economico !== 'S/N' ? eventoEditar.numero_economico : '',
    tipo_unidad: eventoEditar.tipo_unidad && eventoEditar.tipo_unidad !== 'SIN CLASIFICAR' ? eventoEditar.tipo_unidad : '',
    ruta: eventoEditar.ruta && eventoEditar.ruta !== 'Sin ruta' ? eventoEditar.ruta : '',
    corrida: d.corrida || '',
    conductor_id: eventoEditar.conductor_id ? String(eventoEditar.conductor_id) : '',
    conductor_tarjeton: eventoEditar.conductor_tarjeton || '',
    conductor_nombre: eventoEditar.conductor || '',
    ubicacion: eventoEditar.ubicacion && eventoEditar.ubicacion !== 'Sin ubicación registrada' ? eventoEditar.ubicacion : '',
    estacion_hecho: d.estacion_hecho || '',
    descripcion_hechos: eventoEditar.resumen && eventoEditar.resumen !== 'Sin descripción registrada' ? eventoEditar.resumen : '',
    lesionados_cantidad: Number(eventoEditar.lesionados || 0),
    fallecidos_cantidad: Number(eventoEditar.fallecidos || 0),
    nombres_afectados: d.nombres_afectados || '',
    amerita_traslado: eventoEditar.amerita_traslado === true ? 'true' : eventoEditar.amerita_traslado === false ? 'false' : '',
    diagnostico_preliminar: d.diagnostico_preliminar || '',
    danos_unidad: d.danos_unidad || '',
    costo_estimado: d.costo_estimado !== null && d.costo_estimado !== undefined ? String(d.costo_estimado) : '',
    tercero_nombre: d.accidente_dueno || '',
    tercero_vehiculo: d.accidente_vehiculo || '',
    tercero_placas: d.accidente_placas || '',
    tercero_telefono: d.tercero_telefono || '',
    con_seguro: eventoEditar.con_seguro === true ? 'true' : eventoEditar.con_seguro === false ? 'false' : '',
    aseguradora: d.aseguradora || '',
    numero_siniestro_aseguradora: d.numero_siniestro_aseguradora || '',
    responsabilidad: eventoEditar.responsabilidad || 'PENDIENTE',
    autoridad_interviniente: d.autoridad_interviniente || '',
    puesto_disposicion: eventoEditar.puesto_disposicion === true ? 'true' : eventoEditar.puesto_disposicion === false ? 'false' : '',
    estatus_legal: d.estatus_legal || '',
    asistencia_sitio: Array.isArray(d.asistencia_sitio) ? d.asistencia_sitio : [],
    estatus_seguimiento: eventoEditar.estatus_seguimiento || 'ABIERTO',
    observaciones: obsLimpia,
  };
}

export default function ModalRegistroSiniestro({
  abierto,
  eventoEditar,
  catalogos,
  onClose,
  onGuardado,
}) {
  const esEdicion = Boolean(eventoEditar && eventoEditar.registro_id);
  const [form, setForm] = useState(() => buildInitialForm(eventoEditar));
  const [busqUnidad, setBusqUnidad] = useState('');
  const [mostrarListaUnidad, setMostrarListaUnidad] = useState(false);
  const [busqConductor, setBusqConductor] = useState('');
  const [mostrarListaConductor, setMostrarListaConductor] = useState(false);
  const [mostrarListaEstacion, setMostrarListaEstacion] = useState(false);
  const [fotosNuevas, setFotosNuevas] = useState([]);
  const [previews, setPreviews] = useState([]);
  const [guardando, setGuardando] = useState(false);

  useEffect(() => {
    if (!abierto) return;
    const init = buildInitialForm(eventoEditar);
    setForm(init);
    setBusqUnidad(init.numero_economico || '');
    setBusqConductor(
      init.conductor_nombre
        ? `${init.conductor_tarjeton ? `T-${init.conductor_tarjeton} · ` : ''}${init.conductor_nombre}`
        : ''
    );
    setFotosNuevas([]);
    setPreviews([]);
    setMostrarListaUnidad(false);
    setMostrarListaConductor(false);
    setMostrarListaEstacion(false);
  }, [abierto, eventoEditar]);

  // Limpiar URLs de preview al desmontar o cambiar
  useEffect(() => {
    return () => {
      previews.forEach((url) => URL.revokeObjectURL(url));
    };
  }, [previews]);

  // Cerrar modal con Escape
  useEffect(() => {
    if (!abierto) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        onClose?.();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [abierto, onClose]);

  const unidadesFiltradas = useMemo(() => {
    const q = busqUnidad.trim().toLowerCase();
    const lista = catalogos?.unidades || [];
    if (!q) return lista.slice(0, 25);

    const qSinCeros = q.replace(/^0+/, '') || q;

    const conPuntaje = [];
    for (const u of lista) {
      const eco = String(u.numero_eco || '').toLowerCase();
      const ecoSinCeros = eco.replace(/^0+/, '') || eco;
      const tipo = String(u.tipo || '').toLowerCase();
      const ruta = String(u.ruta_actual || '').toLowerCase();

      let score = 0;
      if (eco === q || ecoSinCeros === qSinCeros) score = 4;
      else if (eco.startsWith(q) || ecoSinCeros.startsWith(qSinCeros)) score = 3;
      else if (eco.includes(q) || ecoSinCeros.includes(qSinCeros)) score = 2;
      else if (tipo.includes(q) || ruta.includes(q)) score = 1;

      if (score > 0) {
        conPuntaje.push({ u, score, eco });
      }
    }

    conPuntaje.sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      return a.eco.localeCompare(b.eco, 'es', { numeric: true });
    });

    return conPuntaje.slice(0, 25).map((item) => item.u);
  }, [catalogos?.unidades, busqUnidad]);

  const conductoresFiltrados = useMemo(() => {
    const q = busqConductor.trim().toLowerCase();
    const lista = catalogos?.conductores || [];
    if (!q) return lista.slice(0, 25);
    return lista
      .filter(
        (c) =>
          String(c.nombre || '').toLowerCase().includes(q) ||
          String(c.tarjeton || '').toLowerCase().includes(q)
      )
      .slice(0, 25);
  }, [catalogos?.conductores, busqConductor]);

  const estacionesFiltradas = useMemo(() => {
    const q = normalizarTexto(form.estacion_hecho);
    if (!q) return ESTACIONES_TRONCAL;
    return ESTACIONES_TRONCAL.filter((est) => normalizarTexto(est).includes(q));
  }, [form.estacion_hecho]);

  if (!abierto) return null;

  const setField = (campo, valor) => {
    setForm((prev) => ({ ...prev, [campo]: valor }));
  };

  const handleSeleccionarUnidad = (u) => {
    setBusqUnidad(`${u.numero_eco}${u.tipo ? ` (${u.tipo})` : ''}`);
    setMostrarListaUnidad(false);

    // Buscar si el tarjetón actualmente asignado a esta unidad existe en el catálogo de conductores
    let condMatch = null;
    if (u.tarjeton_actual && catalogos?.conductores?.length) {
      const tNorm = String(u.tarjeton_actual).replace(/^0+/, '');
      condMatch = catalogos.conductores.find(
        (c) => String(c.tarjeton || '').replace(/^0+/, '') === tNorm
      );
    }

    setForm((prev) => ({
      ...prev,
      unidad_id: String(u.id),
      numero_economico: u.numero_eco,
      tipo_unidad: u.tipo || prev.tipo_unidad,
      ruta: prev.ruta || u.ruta_actual || '',
      corrida: prev.corrida || u.corrida_actual || '',
      conductor_id: prev.conductor_id || (condMatch ? String(condMatch.id) : ''),
      conductor_tarjeton: prev.conductor_tarjeton || (condMatch?.tarjeton || u.tarjeton_actual || ''),
      conductor_nombre: prev.conductor_nombre || (condMatch?.nombre || u.conductor_actual || ''),
    }));

    if (!form.conductor_id && condMatch) {
      setBusqConductor(`T-${condMatch.tarjeton} · ${condMatch.nombre}`);
    }
  };

  const handleSeleccionarConductor = (c) => {
    setBusqConductor(`T-${c.tarjeton} · ${c.nombre}`);
    setMostrarListaConductor(false);
    setForm((prev) => ({
      ...prev,
      conductor_id: String(c.id),
      conductor_tarjeton: c.tarjeton || '',
      conductor_nombre: c.nombre || '',
    }));
  };

  const handleLimpiarConductor = () => {
    setBusqConductor('');
    setForm((prev) => ({
      ...prev,
      conductor_id: '',
      conductor_tarjeton: '',
      conductor_nombre: '',
    }));
  };

  const toggleAsistencia = (opcion) => {
    setForm((prev) => {
      const actual = Array.isArray(prev.asistencia_sitio) ? prev.asistencia_sitio : [];
      const existe = actual.includes(opcion);
      return {
        ...prev,
        asistencia_sitio: existe ? actual.filter((x) => x !== opcion) : [...actual, opcion],
      };
    });
  };

  const handleAgregarFotos = (e) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;
    const validos = files.filter((f) => f.type.startsWith('image/'));
    setFotosNuevas((prev) => [...prev, ...validos]);
    setPreviews((prev) => [...prev, ...validos.map((f) => URL.createObjectURL(f))]);
    e.target.value = '';
  };

  const handleQuitarFoto = (idx) => {
    setFotosNuevas((prev) => prev.filter((_, i) => i !== idx));
    setPreviews((prev) => {
      const url = prev[idx];
      if (url) URL.revokeObjectURL(url);
      return prev.filter((_, i) => i !== idx);
    });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (form.tipo_evento === 'OTRO' && !form.tipo_evento_otro.trim()) {
      Swal.fire('Campo requerido', 'Especifica el tipo de siniestro.', 'warning');
      return;
    }
    if (!form.descripcion_hechos.trim() || form.descripcion_hechos.trim().length < 5) {
      Swal.fire('Campo requerido', 'Describe detalladamente los hechos ocurridos.', 'warning');
      return;
    }

    setGuardando(true);
    try {
      const token = localStorage.getItem('token') || sessionStorage.getItem('token');
      const fd = new FormData();

      const payload = { ...form };
      if (payload.tipo_evento === 'OTRO' && payload.tipo_evento_otro.trim()) {
        const prefijo = `Tipo de siniestro: ${payload.tipo_evento_otro.trim()}`;
        payload.observaciones = payload.observaciones.trim()
          ? `${prefijo}\n${payload.observaciones.trim()}`
          : prefijo;
      }
      delete payload.tipo_evento_otro;

      Object.entries(payload).forEach(([key, val]) => {
        if (key === 'asistencia_sitio') {
          fd.append('asistencia_sitio', JSON.stringify(Array.isArray(val) ? val : []));
        } else if (val !== '' && val !== null && val !== undefined) {
          fd.append(key, String(val));
        }
      });

      fotosNuevas.forEach((file) => {
        fd.append('fotos[]', file);
      });

      const url = esEdicion
        ? `${API_BASE}/api/siniestros/${eventoEditar.registro_id}`
        : `${API_BASE}/api/siniestros`;

      const res = await fetch(url, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: 'application/json',
        },
        body: fd,
      });

      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        const primerError = json?.errors ? Object.values(json.errors).flat()[0] : null;
        throw new Error(primerError || json?.error || json?.message || 'No se pudo guardar el siniestro.');
      }

      await Swal.fire({
        icon: 'success',
        title: esEdicion ? 'Siniestro actualizado' : 'Siniestro registrado',
        text: json.message || 'Información guardada correctamente.',
        confirmButtonColor: '#601a2a',
      });

      onGuardado?.(json.evento || null);
      onClose?.();
    } catch (err) {
      console.error('Error guardando siniestro:', err);
      Swal.fire('Error', err.message || 'Ocurrió un problema al guardar el siniestro.', 'error');
    } finally {
      setGuardando(false);
    }
  };

  return (
    <div className="siniestros-modal-overlay" onClick={onClose}>
      <div
        className="siniestros-modal siniestros-modal--wide"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="siniestros-modal__header">
          <div>
            <h3 className="m-0 text-base font-bold text-white">
              {esEdicion
                ? `Editar Siniestro · ${eventoEditar.folio || ''}`
                : 'Registrar Nuevo Siniestro'}
            </h3>
            <p className="m-0 text-xs text-slate-300 mt-0.5">
              Captura detallada del evento con vinculación automática al expediente individual del conductor.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-white/80 hover:text-white text-2xl leading-none bg-transparent border-0 cursor-pointer"
            aria-label="Cerrar formulario"
          >
            ×
          </button>
        </div>

        <form onSubmit={handleSubmit} className="siniestros-form-body">
          {/* SECCIÓN 1: EVENTO, UNIDAD Y CONDUCTOR */}
          <div className="siniestros-form-section">
            <h4 className="siniestros-form-section__title">1. Evento, Unidad y Conductor Involucrado</h4>

            <div className="siniestros-form-grid siniestros-form-grid--3">
              <label className="siniestros-field">
                <span>Tipo de siniestro *</span>
                <select
                  value={form.tipo_evento}
                  onChange={(e) => {
                    const val = e.target.value;
                    setForm((prev) => ({
                      ...prev,
                      tipo_evento: val,
                      tipo_evento_otro: val === 'OTRO' ? prev.tipo_evento_otro : '',
                      ...(val !== 'ATROPELLADO'
                        ? {
                            lesionados_cantidad: 0,
                            fallecidos_cantidad: 0,
                            amerita_traslado: '',
                            nombres_afectados: '',
                          }
                        : {}),
                      ...(val !== 'CHOQUE'
                        ? {
                            tercero_nombre: '',
                            tercero_vehiculo: '',
                            tercero_placas: '',
                            tercero_telefono: '',
                            con_seguro: '',
                            aseguradora: '',
                            numero_siniestro_aseguradora: '',
                            responsabilidad: 'PENDIENTE',
                            autoridad_interviniente: '',
                            puesto_disposicion: '',
                            estatus_legal: '',
                            asistencia_sitio: [],
                            estatus_seguimiento: 'ABIERTO',
                            observaciones: '',
                          }
                        : {}),
                    }));
                  }}
                  required
                >
                  {TIPOS_EVENTO.map((t) => (
                    <option key={t.value} value={t.value}>
                      {t.label}
                    </option>
                  ))}
                </select>
              </label>

              {form.tipo_evento === 'OTRO' && (
                <label className="siniestros-field">
                  <span>Especificar otro siniestro *</span>
                  <input
                    type="text"
                    value={form.tipo_evento_otro}
                    onChange={(e) => setField('tipo_evento_otro', e.target.value)}
                    placeholder="Escribe el tipo de siniestro..."
                    maxLength={100}
                    required
                    autoFocus
                  />
                </label>
              )}

              <label className="siniestros-field">
                <span>Fecha del evento *</span>
                <input
                  type="date"
                  value={form.fecha_evento}
                  onChange={(e) => setField('fecha_evento', e.target.value)}
                  required
                />
              </label>

              <label className="siniestros-field">
                <span>Hora aproximada</span>
                <input
                  type="time"
                  value={form.hora_evento}
                  onChange={(e) => setField('hora_evento', e.target.value)}
                />
              </label>
            </div>

            <div className="siniestros-form-grid siniestros-form-grid--3">
              {/* Buscador de Unidad */}
              <div className="siniestros-field relative">
                <span>Unidad (Económico)</span>
                <input
                  type="text"
                  value={busqUnidad}
                  placeholder="Buscar unidad (ej. 102, ECO-05)..."
                  autoComplete="off"
                  onFocus={() => setMostrarListaUnidad(true)}
                  onBlur={() => setTimeout(() => setMostrarListaUnidad(false), 150)}
                  onChange={(e) => {
                    setBusqUnidad(e.target.value);
                    setField('numero_economico', e.target.value);
                    setField('unidad_id', '');
                    setMostrarListaUnidad(true);
                  }}
                />
                {mostrarListaUnidad && unidadesFiltradas.length > 0 && (
                  <div className="siniestros-autocomplete">
                    {unidadesFiltradas.map((u) => (
                      <button
                        key={u.id}
                        type="button"
                        className="siniestros-autocomplete__item"
                        onMouseDown={(e) => {
                          e.preventDefault();
                          handleSeleccionarUnidad(u);
                        }}
                      >
                        <div>
                          <strong>{u.numero_eco}</strong>
                          <span className="text-xs text-slate-500 ml-1.5">{u.tipo}</span>
                        </div>
                        {u.ruta_actual && (
                          <span className="text-[11px] text-slate-500">
                            Ruta {u.ruta_actual} {u.tarjeton_actual ? `· T-${u.tarjeton_actual}` : ''}
                          </span>
                        )}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <label className="siniestros-field">
                <span>Ruta</span>
                <input
                  type="text"
                  list="siniestros-rutas-list"
                  value={form.ruta}
                  onChange={(e) => setField('ruta', e.target.value)}
                  placeholder="Seleccionar o escribir ruta..."
                />
                <datalist id="siniestros-rutas-list">
                  {(catalogos?.rutas || []).map((r) => (
                    <option key={r} value={r} />
                  ))}
                </datalist>
              </label>

              <label className="siniestros-field">
                <span>Corrida</span>
                <input
                  type="text"
                  value={form.corrida}
                  onChange={(e) => setField('corrida', e.target.value)}
                  placeholder="Ej. Corrida 4"
                />
              </label>
            </div>

            {/* Conductor vinculado automáticamente */}
            <div className="siniestros-field relative">
              <div className="flex items-center justify-between gap-2">
                <span>Persona Conductora</span>
                {form.conductor_id && (
                  <button
                    type="button"
                    onClick={handleLimpiarConductor}
                    className="text-[11px] font-semibold text-rose-700 hover:underline bg-transparent border-0 cursor-pointer"
                  >
                    Quitar conductor
                  </button>
                )}
              </div>
              <input
                type="text"
                value={busqConductor}
                placeholder="Buscar conductor por nombre o número de tarjetón..."
                autoComplete="off"
                onFocus={() => setMostrarListaConductor(true)}
                onBlur={() => setTimeout(() => setMostrarListaConductor(false), 150)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') setMostrarListaConductor(false);
                }}
                onChange={(e) => {
                  setBusqConductor(e.target.value);
                  setField('conductor_id', '');
                  setField('conductor_nombre', e.target.value);
                  setMostrarListaConductor(true);
                }}
              />
              {mostrarListaConductor && conductoresFiltrados.length > 0 && (
                <div className="siniestros-autocomplete">
                  {conductoresFiltrados.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      className="siniestros-autocomplete__item"
                      onMouseDown={(e) => {
                        e.preventDefault();
                        handleSeleccionarConductor(c);
                      }}
                    >
                      <div>
                        <strong>T-{c.tarjeton}</strong>
                        <span className="ml-1.5">{c.nombre}</span>
                      </div>
                      <span
                        className={`text-[11px] font-semibold px-2 py-0.5 rounded-full ${c.accidentes_siniestros > 0
                            ? 'bg-amber-100 text-amber-800'
                            : 'bg-slate-100 text-slate-600'
                          }`}
                      >
                        {c.accidentes_siniestros} antecedente(s)
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* SECCIÓN 2: UBICACIÓN Y HECHOS */}
          <div className="siniestros-form-section">
            <h4 className="siniestros-form-section__title">2. Ubicación y Descripción Detallada</h4>

            <div className="siniestros-form-grid siniestros-form-grid--2">
              <label className="siniestros-field">
                <span>Ubicación exacta / Crucero / Dirección</span>
                <input
                  type="text"
                  value={form.ubicacion}
                  onChange={(e) => setField('ubicacion', e.target.value)}
                  placeholder="Ej. Blvd. Felipe Ángeles altura Estación Zona Plateada"
                />
              </label>

              <div className="siniestros-field relative">
                <span>Estación o punto de referencia</span>
                <input
                  type="text"
                  value={form.estacion_hecho}
                  placeholder="Ej. Estación Matilde / Terminal Téllez"
                  autoComplete="off"
                  onFocus={() => setMostrarListaEstacion(true)}
                  onBlur={() => setTimeout(() => setMostrarListaEstacion(false), 150)}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') setMostrarListaEstacion(false);
                  }}
                  onChange={(e) => {
                    setField('estacion_hecho', e.target.value);
                    setMostrarListaEstacion(true);
                  }}
                />
                {mostrarListaEstacion && estacionesFiltradas.length > 0 && (
                  <div className="siniestros-autocomplete">
                    {estacionesFiltradas.map((est) => (
                      <button
                        key={est}
                        type="button"
                        className="siniestros-autocomplete__item"
                        onMouseDown={(e) => {
                          e.preventDefault();
                          setField('estacion_hecho', est);
                          setMostrarListaEstacion(false);
                        }}
                      >
                        <strong>{est}</strong>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <label className="siniestros-field">
              <span>Narrativa detallada de los hechos *</span>
              <textarea
                rows={3}
                value={form.descripcion_hechos}
                onChange={(e) => setField('descripcion_hechos', e.target.value)}
                placeholder="Describe cómo ocurrió el evento, maniobras, condiciones viales y acciones tomadas en sitio..."
                required
              />
            </label>
          </div>

          {/* SECCIÓN 3: AFECTADOS Y DAÑOS */}
          <div className="siniestros-form-section">
            <h4 className="siniestros-form-section__title">
              {form.tipo_evento === 'ATROPELLADO'
                ? '3. Personas Afectadas y Daños Materiales'
                : '3. Daños Materiales'}
            </h4>

            {form.tipo_evento === 'ATROPELLADO' ? (
              <>
                <div className="siniestros-form-grid siniestros-form-grid--4">
                  <label className="siniestros-field">
                    <span>Lesionados</span>
                    <input
                      type="number"
                      min={0}
                      value={form.lesionados_cantidad}
                      onChange={(e) => setField('lesionados_cantidad', Math.max(0, Number(e.target.value) || 0))}
                    />
                  </label>

                  <label className="siniestros-field">
                    <span>Fallecidos</span>
                    <input
                      type="number"
                      min={0}
                      value={form.fallecidos_cantidad}
                      onChange={(e) => setField('fallecidos_cantidad', Math.max(0, Number(e.target.value) || 0))}
                    />
                  </label>

                  <label className="siniestros-field">
                    <span>¿Amerita traslado?</span>
                    <select
                      value={form.amerita_traslado}
                      onChange={(e) => setField('amerita_traslado', e.target.value)}
                    >
                      <option value="">No especificado</option>
                      <option value="true">Sí</option>
                      <option value="false">No</option>
                    </select>
                  </label>

                  <label className="siniestros-field">
                    <span>Costo estimado daños ($ MXN)</span>
                    <input
                      type="number"
                      min={0}
                      step="0.01"
                      value={form.costo_estimado}
                      onChange={(e) => setField('costo_estimado', e.target.value)}
                      placeholder="0.00"
                    />
                  </label>
                </div>

                <div className="siniestros-form-grid siniestros-form-grid--2">
                  <label className="siniestros-field">
                    <span>Nombres de afectados / Diagnóstico preliminar</span>
                    <input
                      type="text"
                      value={form.nombres_afectados}
                      onChange={(e) => setField('nombres_afectados', e.target.value)}
                      placeholder="Nombres de personas lesionadas o afectadas (si aplica)"
                    />
                  </label>

                  <label className="siniestros-field">
                    <span>Daños en la unidad</span>
                    <input
                      type="text"
                      value={form.danos_unidad}
                      onChange={(e) => setField('danos_unidad', e.target.value)}
                      placeholder="Ej. Fascia delantera izquierda, espejo lateral, parabrisas..."
                    />
                  </label>
                </div>
              </>
            ) : (
              <div className="siniestros-form-grid siniestros-form-grid--2">
                <label className="siniestros-field">
                  <span>Costo estimado daños ($ MXN)</span>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={form.costo_estimado}
                    onChange={(e) => setField('costo_estimado', e.target.value)}
                    placeholder="0.00"
                  />
                </label>

                <label className="siniestros-field">
                  <span>Daños en la unidad</span>
                  <input
                    type="text"
                    value={form.danos_unidad}
                    onChange={(e) => setField('danos_unidad', e.target.value)}
                    placeholder="Ej. Fascia delantera izquierda, espejo lateral, parabrisas..."
                  />
                </label>
              </div>
            )}
          </div>

          {/* SECCIÓN 4: TERCERO, SEGURO Y SEGUIMIENTO LEGAL (solo Percance) */}
          {form.tipo_evento === 'CHOQUE' && (
            <div className="siniestros-form-section">
              <h4 className="siniestros-form-section__title">4. Tercero Involucrado, Seguro y Seguimiento</h4>

            <div className="siniestros-form-grid siniestros-form-grid--4">
              <label className="siniestros-field">
                <span>Nombre del particular</span>
                <input
                  type="text"
                  value={form.tercero_nombre}
                  onChange={(e) => setField('tercero_nombre', e.target.value)}
                  placeholder="Nombre completo"
                />
              </label>

              <label className="siniestros-field">
                <span>Vehículo particular</span>
                <input
                  type="text"
                  value={form.tercero_vehiculo}
                  onChange={(e) => setField('tercero_vehiculo', e.target.value)}
                  placeholder="Marca, modelo y color"
                />
              </label>

              <label className="siniestros-field">
                <span>Placas</span>
                <input
                  type="text"
                  value={form.tercero_placas}
                  onChange={(e) => setField('tercero_placas', e.target.value.toUpperCase())}
                  placeholder="HGO-000-A"
                />
              </label>

              <label className="siniestros-field">
                <span>Teléfono particular</span>
                <input
                  type="text"
                  value={form.tercero_telefono}
                  onChange={(e) => setField('tercero_telefono', e.target.value)}
                  placeholder="10 dígitos"
                />
              </label>
            </div>

            <div className="siniestros-form-grid siniestros-form-grid--4">
              <label className="siniestros-field">
                <span>¿Cuenta con seguro?</span>
                <select
                  value={form.con_seguro}
                  onChange={(e) => setField('con_seguro', e.target.value)}
                >
                  <option value="">No especificado</option>
                  <option value="true">Sí cuenta con seguro</option>
                  <option value="false">No cuenta con seguro</option>
                </select>
              </label>

              <label className="siniestros-field">
                <span>Aseguradora</span>
                <input
                  type="text"
                  value={form.aseguradora}
                  onChange={(e) => setField('aseguradora', e.target.value)}
                  placeholder="Ej. Quálitas, GNP, AXA..."
                />
              </label>

              <label className="siniestros-field">
                <span>No. Siniestro / Póliza</span>
                <input
                  type="text"
                  value={form.numero_siniestro_aseguradora}
                  onChange={(e) => setField('numero_siniestro_aseguradora', e.target.value)}
                  placeholder="Folio del ajustador"
                />
              </label>

              <label className="siniestros-field">
                <span>Responsabilidad</span>
                <select
                  value={form.responsabilidad}
                  onChange={(e) => setField('responsabilidad', e.target.value)}
                >
                  {RESPONSABILIDADES.map((r) => (
                    <option key={r.value} value={r.value}>
                      {r.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div className="siniestros-form-grid siniestros-form-grid--4">
              <label className="siniestros-field">
                <span>Autoridad interviniente</span>
                <input
                  type="text"
                  value={form.autoridad_interviniente}
                  onChange={(e) => setField('autoridad_interviniente', e.target.value)}
                  placeholder="Policía Estatal, Tránsito, MP..."
                />
              </label>

              <label className="siniestros-field">
                <span>¿Puesto a disposición?</span>
                <select
                  value={form.puesto_disposicion}
                  onChange={(e) => setField('puesto_disposicion', e.target.value)}
                >
                  <option value="">No especificado</option>
                  <option value="true">Sí</option>
                  <option value="false">No</option>
                </select>
              </label>

              <label className="siniestros-field">
                <span>Estatus legal</span>
                <input
                  type="text"
                  value={form.estatus_legal}
                  onChange={(e) => setField('estatus_legal', e.target.value)}
                  placeholder="Acuerdo, Carpeta MP, Convenio..."
                />
              </label>

              <label className="siniestros-field">
                <span>Estatus de seguimiento</span>
                <select
                  value={form.estatus_seguimiento}
                  onChange={(e) => setField('estatus_seguimiento', e.target.value)}
                >
                  {ESTATUS_SEGUIMIENTO.map((st) => (
                    <option key={st.value} value={st.value}>
                      {st.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div className="siniestros-field">
              <span>Asistencia en sitio</span>
              <div className="flex flex-wrap gap-1.5 mt-1">
                {ASISTENCIAS_OPCIONES.map((op) => {
                  const activo = (form.asistencia_sitio || []).includes(op);
                  return (
                    <button
                      key={op}
                      type="button"
                      onClick={() => toggleAsistencia(op)}
                      className={`siniestros-chip ${activo ? 'active' : ''}`}
                    >
                      {activo ? '✓ ' : '+ '}
                      {op}
                    </button>
                  );
                })}
              </div>
            </div>

            <label className="siniestros-field">
              <span>Observaciones / Acuerdos adicionales</span>
              <textarea
                rows={2}
                value={form.observaciones}
                onChange={(e) => setField('observaciones', e.target.value)}
                placeholder="Notas internas, acuerdos reparatorios o indicaciones de seguimiento..."
              />
            </label>
            </div>
          )}

          {/* SECCIÓN 5: EVIDENCIA FOTOGRÁFICA */}
          <div className="siniestros-form-section">
            <h4 className="siniestros-form-section__title">
              {form.tipo_evento === 'CHOQUE' ? '5. Evidencia Fotográfica' : '4. Evidencia Fotográfica'}
            </h4>
            <div className="flex flex-wrap items-center gap-3">
              <label className="siniestros-btn siniestros-btn--ghost cursor-pointer">
                <svg width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
                </svg>
                Adjuntar fotografías
                <input
                  type="file"
                  accept="image/*"
                  multiple
                  onChange={handleAgregarFotos}
                  style={{ display: 'none' }}
                />
              </label>
              <span className="text-xs text-slate-500">
                {fotosNuevas.length > 0
                  ? `${fotosNuevas.length} imagen(es) lista(s) para subir`
                  : 'Opcional · JPG, PNG o WEBP (máx. 6 MB por foto)'}
              </span>
            </div>

            {previews.length > 0 && (
              <div className="siniestros-photos-grid mt-3">
                {previews.map((url, idx) => (
                  <div key={`prev-${idx}`} className="relative">
                    <img src={url} alt={`Vista previa ${idx + 1}`} className="siniestros-photo-thumb" />
                    <button
                      type="button"
                      onClick={() => handleQuitarFoto(idx)}
                      className="absolute top-1 right-1 bg-slate-900/80 text-white rounded-full w-6 h-6 flex items-center justify-center text-xs border-0 cursor-pointer"
                      title="Quitar imagen"
                    >
                      ×
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="siniestros-form-footer">
            <button
              type="button"
              className="siniestros-btn siniestros-btn--ghost"
              onClick={onClose}
              disabled={guardando}
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="siniestros-btn siniestros-btn--pdf"
              disabled={guardando}
            >
              {guardando
                ? 'Guardando...'
                : esEdicion
                  ? 'Guardar Cambios'
                  : 'Registrar Siniestro'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
