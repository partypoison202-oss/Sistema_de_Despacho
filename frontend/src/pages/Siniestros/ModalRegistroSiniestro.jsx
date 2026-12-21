import { useEffect, useMemo, useState } from 'react';
import Swal from 'sweetalert2';
import API_BASE from '../../config/api';

const TIPOS_EVENTO = [
  { value: 'ACCIDENTE', label: 'Accidente Vial' },
  { value: 'CHOQUE', label: 'Choque / Alcance' },
  { value: 'ATROPELLADO', label: 'Atropellamiento' },
  { value: 'PERCANCE', label: 'Percance Operativo' },
  { value: 'CODIGO_ROJO', label: 'Código Rojo' },
  { value: 'CODIGO_NARANJA', label: 'Código Naranja' },
  { value: 'CODIGO_AMBAR', label: 'Código Ámbar' },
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
  { value: 'CONDUCTOR', label: 'Responsable (Conductor)' },
  { value: 'TERCERO', label: 'Particular (Tercero)' },
  { value: 'CADA_QUIEN', label: 'Cada quien su daño' },
  { value: 'COMPARTIDA', label: 'Responsabilidad compartida' },
  { value: 'NO_APLICA', label: 'No aplica / Caso fortuito' },
];

function buildInitialForm(eventoEditar) {
  const hoy = new Date().toISOString().slice(0, 10);
  const ahora = new Date().toTimeString().slice(0, 5);

  if (!eventoEditar) {
    return {
      tipo_evento: 'CHOQUE',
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
  return {
    tipo_evento: eventoEditar.tipo_evento || 'ACCIDENTE',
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
    observaciones: d.observaciones || '',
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
  const [fotosNuevas, setFotosNuevas] = useState([]);
  const [previews, setPreviews] = useState([]);
  const [guardando, setGuardando] = useState(false);
  const [antecedentesPrevios, setAntecedentesPrevios] = useState(null);
  const [cargandoAntecedentes, setCargandoAntecedentes] = useState(false);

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
  }, [abierto, eventoEditar]);

  // Limpiar URLs de preview al desmontar o cambiar
  useEffect(() => {
    return () => {
      previews.forEach((url) => URL.revokeObjectURL(url));
    };
  }, [previews]);

  // Consultar antecedentes rápidos del conductor seleccionado
  useEffect(() => {
    if (!abierto || !form.conductor_id) {
      setAntecedentesPrevios(null);
      return;
    }
    let cancelado = false;
    const cargar = async () => {
      setCargandoAntecedentes(true);
      try {
        const token = localStorage.getItem('token') || sessionStorage.getItem('token');
        const res = await fetch(`${API_BASE}/api/siniestros/conductor/${form.conductor_id}`, {
          headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
        });
        if (!res.ok) return;
        const json = await res.json();
        if (!cancelado) setAntecedentesPrevios(json);
      } catch {
        // Silencioso
      } finally {
        if (!cancelado) setCargandoAntecedentes(false);
      }
    };
    cargar();
    return () => {
      cancelado = true;
    };
  }, [abierto, form.conductor_id]);

  const unidadesFiltradas = useMemo(() => {
    const q = busqUnidad.trim().toLowerCase();
    const lista = catalogos?.unidades || [];
    if (!q) return lista.slice(0, 25);
    return lista
      .filter(
        (u) =>
          String(u.numero_eco || '').toLowerCase().includes(q) ||
          String(u.tipo || '').toLowerCase().includes(q) ||
          String(u.ruta_actual || '').toLowerCase().includes(q)
      )
      .slice(0, 25);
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
    setAntecedentesPrevios(null);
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
    if (!form.ubicacion.trim()) {
      Swal.fire('Campo requerido', 'Indica la ubicación donde ocurrió el siniestro.', 'warning');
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

      Object.entries(form).forEach(([key, val]) => {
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
                  onChange={(e) => setField('tipo_evento', e.target.value)}
                  required
                >
                  {TIPOS_EVENTO.map((t) => (
                    <option key={t.value} value={t.value}>
                      {t.label}
                    </option>
                  ))}
                </select>
              </label>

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
                  onFocus={() => setMostrarListaUnidad(true)}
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
                        onClick={() => handleSeleccionarUnidad(u)}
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
                <span>Corrida / Turno</span>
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
                <span>Persona Conductora (Vinculación automática al expediente T6)</span>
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
                onFocus={() => setMostrarListaConductor(true)}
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
                      onClick={() => handleSeleccionarConductor(c)}
                    >
                      <div>
                        <strong>T-{c.tarjeton}</strong>
                        <span className="ml-1.5">{c.nombre}</span>
                      </div>
                      <span
                        className={`text-[11px] font-semibold px-2 py-0.5 rounded-full ${
                          c.accidentes_siniestros > 0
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

              {form.conductor_id && (
                <div className="siniestros-conductor-banner">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div>
                      <span className="text-[11px] font-bold uppercase tracking-wider text-[#601a2a] block">
                        Vínculo automático al expediente individual
                      </span>
                      <strong className="text-sm text-slate-900">
                        T-{form.conductor_tarjeton} · {form.conductor_nombre}
                      </strong>
                    </div>
                    <div className="text-xs text-slate-700 font-semibold">
                      {cargandoAntecedentes ? (
                        'Consultando antecedentes...'
                      ) : antecedentesPrevios ? (
                        <>
                          Antecedentes previos:{' '}
                          <span className="px-2 py-0.5 rounded-full bg-rose-100 text-rose-800 font-bold">
                            {antecedentesPrevios.resumen?.total ?? 0}
                          </span>
                          {(antecedentesPrevios.resumen?.abiertos ?? 0) > 0 && (
                            <span className="ml-1.5 text-amber-700">
                              ({antecedentesPrevios.resumen.abiertos} en seguimiento)
                            </span>
                          )}
                        </>
                      ) : null}
                    </div>
                  </div>
                  {antecedentesPrevios?.siniestros?.length > 0 && (
                    <div className="mt-2 pt-2 border-t border-rose-200/70 space-y-1">
                      <span className="text-[11px] font-semibold text-slate-500">Últimos antecedentes registrados:</span>
                      {antecedentesPrevios.siniestros.slice(0, 3).map((ant) => (
                        <div key={ant.id} className="text-xs text-slate-700 flex items-center justify-between gap-2">
                          <span className="truncate">
                            <strong>{ant.fecha}</strong> · {ant.tipo_label} ({ant.numero_economico}) — {ant.resumen}
                          </span>
                          <span className="text-[10px] font-bold uppercase text-slate-500 shrink-0">
                            {ant.estatus_seguimiento || 'Registrado'}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* SECCIÓN 2: UBICACIÓN Y HECHOS */}
          <div className="siniestros-form-section">
            <h4 className="siniestros-form-section__title">2. Ubicación y Descripción Detallada</h4>

            <div className="siniestros-form-grid siniestros-form-grid--2">
              <label className="siniestros-field">
                <span>Ubicación exacta / Crucero / Dirección *</span>
                <input
                  type="text"
                  value={form.ubicacion}
                  onChange={(e) => setField('ubicacion', e.target.value)}
                  placeholder="Ej. Blvd. Felipe Ángeles altura Estación Zona Plateada"
                  required
                />
              </label>

              <label className="siniestros-field">
                <span>Estación o punto de referencia</span>
                <input
                  type="text"
                  value={form.estacion_hecho}
                  onChange={(e) => setField('estacion_hecho', e.target.value)}
                  placeholder="Ej. Estación Matilde / Terminal Téllez"
                />
              </label>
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
            <h4 className="siniestros-form-section__title">3. Personas Afectadas y Daños Materiales</h4>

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
          </div>

          {/* SECCIÓN 4: TERCERO, SEGURO Y SEGUIMIENTO LEGAL */}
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

          {/* SECCIÓN 5: EVIDENCIA FOTOGRÁFICA */}
          <div className="siniestros-form-section">
            <h4 className="siniestros-form-section__title">5. Evidencia Fotográfica</h4>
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
