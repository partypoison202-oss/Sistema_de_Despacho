import React, { useState, useEffect, useMemo, useRef } from 'react';
import { createPortal } from 'react-dom';
import Swal from 'sweetalert2';
import API_BASE from '../../config/api';
import AppleDatePicker from '../Mantenimiento/components/AppleDatePicker';
import {
  formatearFecha,
  invalidateConductorKardexCache,
  obtenerCapacitacionesConductor,
  toTitleCase,
} from '../../utils/generarPDFExpedienteConductor';
import { getFechaActualLocal } from '../../utils/itinerarioUtils';

const OPCIONES_HORAS_RAPIDAS = [1, 2, 3, 4, 6, 8];

export default function ModalCapacitacionesConductor({
  isOpen,
  onClose,
  conductor,
  initialFecha = '',
  getAuthHeaders,
  onSaved,
  canEdit = true,
}) {
  const hoyIso = () => getFechaActualLocal();

  const [items, setItems] = useState([]);
  const [fecha, setFecha] = useState(initialFecha || hoyIso());
  const [cursoNombre, setCursoNombre] = useState('');
  const [horas, setHoras] = useState('4');
  const [editingId, setEditingId] = useState(null);
  const [saving, setSaving] = useState(false);

  const overlayRef = useRef(null);
  const scrollBodyRef = useRef(null);
  const courseInputRef = useRef(null);

  // Inicializar datos al abrir el modal sin desplazar el fondo
  useEffect(() => {
    if (!isOpen || !conductor) return;
    const actuales = obtenerCapacitacionesConductor(conductor);
    setItems(actuales);

    const legacyUnica = actuales.length === 1 && actuales[0].esLegacy ? actuales[0] : null;
    if (legacyUnica && (!initialFecha || initialFecha === legacyUnica.fecha)) {
      setEditingId(legacyUnica.id);
      setFecha(legacyUnica.fecha);
      setCursoNombre('');
      setHoras('4');
    } else {
      setEditingId(null);
      setFecha(initialFecha || hoyIso());
      setCursoNombre('');
      setHoras('4');
    }

    const timer = setTimeout(() => {
      courseInputRef.current?.focus({ preventScroll: true });
    }, 60);

    return () => clearTimeout(timer);
  }, [isOpen, conductor, initialFecha]);

  // Aislar el scroll dentro del modal sin tocar ni bloquear permanentemente html/body (Operadores gestiona el overflow global)
  useEffect(() => {
    if (!isOpen) return;

    const blockBackgroundScroll = (e) => {
      if (scrollBodyRef.current && scrollBodyRef.current.contains(e.target)) {
        const el = scrollBodyRef.current;
        const canScroll = el.scrollHeight > el.clientHeight;
        if (!canScroll) {
          e.preventDefault();
          return;
        }
        if (e.type === 'wheel') {
          const atTop = el.scrollTop <= 0 && e.deltaY < 0;
          const atBottom = el.scrollTop + el.clientHeight >= el.scrollHeight - 1 && e.deltaY > 0;
          if (atTop || atBottom || Math.abs(e.deltaX) > Math.abs(e.deltaY)) {
            e.preventDefault();
          }
        }
        return;
      }
      e.preventDefault();
    };

    const overlayEl = overlayRef.current;
    if (overlayEl) {
      overlayEl.addEventListener('wheel', blockBackgroundScroll, { passive: false });
      overlayEl.addEventListener('touchmove', blockBackgroundScroll, { passive: false });
    }

    return () => {
      if (overlayEl) {
        overlayEl.removeEventListener('wheel', blockBackgroundScroll);
        overlayEl.removeEventListener('touchmove', blockBackgroundScroll);
      }
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e) => {
      if (e.key === 'Escape' && !saving) onClose?.();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, saving, onClose]);

  const resumen = useMemo(() => {
    const reales = items.filter((it) => !it.esLegacy);
    const totalCursos = items.length;
    const totalHoras = reales.reduce((acc, it) => acc + (Number(it.horas) || 0), 0);
    return { totalCursos, totalHoras };
  }, [items]);

  if (!isOpen || !conductor) return null;

  const tarjetonLimpio = conductor.tarjeton
    ? String(conductor.tarjeton).split('_BAJA_')[0].padStart(4, '0')
    : '---';
  const nombreConductor = toTitleCase(conductor.nombre || `${conductor.nombres || ''} ${conductor.apellidos || ''}`);

  const resetForm = () => {
    setEditingId(null);
    setFecha(hoyIso());
    setCursoNombre('');
    setHoras('4');
    courseInputRef.current?.focus({ preventScroll: true });
  };

  const handleStartEdit = (item) => {
    setEditingId(item.id);
    setFecha(item.fecha || hoyIso());
    setCursoNombre(item.esLegacy ? '' : String(item.curso || '').toUpperCase());
    setHoras(item.horas > 0 ? String(item.horas) : '4');
    courseInputRef.current?.focus({ preventScroll: true });
  };

  const handleCursoInputChange = (e) => {
    setCursoNombre(e.target.value.toUpperCase());
  };

  const persistirLista = async (nuevaListaLimpia) => {
    const ordenada = [...nuevaListaLimpia].sort((a, b) => String(b.fecha).localeCompare(String(a.fecha)));
    const ultimaFecha = ordenada.length > 0 ? ordenada[0].fecha : null;

    const headers = getAuthHeaders
      ? getAuthHeaders()
      : {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${localStorage.getItem('token') || sessionStorage.getItem('token')}`,
        };

    const res = await fetch(`${API_BASE}/api/conductores/${conductor.id}`, {
      method: 'PUT',
      headers,
      body: JSON.stringify({
        capacitaciones_detalle: ordenada,
        ultima_capacitacion: ultimaFecha,
      }),
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.message || 'No se pudo guardar la capacitación.');
    }

    invalidateConductorKardexCache(conductor.id);
    setItems(ordenada);
    onSaved?.({
      conductorId: conductor.id,
      capacitaciones_detalle: ordenada,
      ultima_capacitacion: ultimaFecha,
      conductorActualizado: data.conductor || null,
    });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!canEdit || saving) return;

    if (!fecha) {
      Swal.fire('Fecha requerida', 'Selecciona la fecha en que se impartió la capacitación.', 'warning');
      return;
    }

    const nombreCursoFinal = cursoNombre.trim().toUpperCase();
    if (!nombreCursoFinal) {
      Swal.fire('Curso requerido', 'Escribe el nombre del curso.', 'warning');
      courseInputRef.current?.focus({ preventScroll: true });
      return;
    }

    const horasNum = Number(horas);
    if (!horas || Number.isNaN(horasNum) || horasNum <= 0 || horasNum > 300) {
      Swal.fire('Horas inválidas', 'Ingresa una cantidad válida de horas (por ejemplo: 2, 4 u 8).', 'warning');
      return;
    }

    setSaving(true);
    try {
      const baseSinLegacyEditada = items
        .filter((it) => (editingId ? it.id !== editingId : !it.esLegacy))
        .map(({ id, fecha: f, curso: c, horas: h }) => ({
          id,
          fecha: f,
          curso: String(c || '').trim().toUpperCase(),
          horas: Number(h) || 0,
        }));

      const nuevoRegistro = {
        id: editingId && !String(editingId).startsWith('legacy-cap-') ? editingId : `cap_${Date.now()}`,
        fecha: String(fecha).substring(0, 10),
        curso: nombreCursoFinal,
        horas: Number(horasNum),
      };

      const legacyRestantes = items
        .filter((it) => it.esLegacy && it.id !== editingId)
        .map((it) => ({
          id: `cap_leg_${it.fecha}`,
          fecha: it.fecha,
          curso: 'CAPACITACIÓN REGISTRADA',
          horas: 0,
        }));

      await persistirLista([...baseSinLegacyEditada, ...legacyRestantes, nuevoRegistro]);
      resetForm();
    } catch (err) {
      Swal.fire('Error', err.message || 'Error al guardar la capacitación.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (item) => {
    if (!canEdit || saving) return;
    setSaving(true);
    try {
      const restantes = items
        .filter((it) => it.id !== item.id && !it.esLegacy)
        .map(({ id, fecha: f, curso: c, horas: h }) => ({
          id,
          fecha: f,
          curso: String(c || '').trim().toUpperCase(),
          horas: Number(h) || 0,
        }));

      await persistirLista(restantes);
      if (editingId === item.id) {
        resetForm();
      }
    } catch (err) {
      Swal.fire('Error', err.message || 'No se pudo eliminar el registro.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const modalContent = (
    <div
      ref={overlayRef}
      className="fixed inset-0 z-[1200] bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4"
      style={{ overscrollBehavior: 'none' }}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !saving) onClose?.();
      }}
    >
      <div
        className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-2xl max-h-[88vh] flex flex-col overflow-hidden"
      >
        {/* Encabezado institucional */}
        <div
          className="px-6 py-4 flex items-center justify-between gap-4 text-white shrink-0"
          style={{ background: 'linear-gradient(135deg, #6d0f2e 0%, #4e0a21 100%)' }}
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-white/15 border border-white/20 flex items-center justify-center shrink-0">
              <svg width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" d="M4.26 10.147a60.438 60.438 0 0 0-.491 6.347A48.62 48.62 0 0 1 12 20.904a48.62 48.62 0 0 1 8.232-4.41 60.46 60.46 0 0 0-.491-6.347m-15.482 0a50.636 50.636 0 0 0-2.658-.813A59.906 59.906 0 0 1 12 3.493a59.903 59.903 0 0 1 10.399 5.84c-.896.248-1.783.52-2.658.814m-15.482 0A50.717 50.717 0 0 1 12 13.489a50.702 50.702 0 0 1 7.74-3.342" />
              </svg>
            </div>
            <div className="min-w-0">
              <h3 className="text-base font-extrabold uppercase tracking-wide m-0 leading-tight">
                Control de Capacitaciones
              </h3>
              <div className="flex items-center gap-2 mt-1 flex-wrap">
                <span className="px-2 py-0.5 rounded bg-white/20 text-white text-[11px] font-extrabold tracking-wider">
                  T-{tarjetonLimpio}
                </span>
                <span className="text-xs text-rose-100 font-medium truncate">
                  {nombreConductor}
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <div className="hidden sm:flex items-center gap-2">
              <div className="px-3 py-1 rounded-xl bg-white/12 border border-white/15 text-center">
                <div className="text-[10px] uppercase tracking-wider text-rose-100 font-bold leading-none">Cursos</div>
                <div className="text-sm font-black text-white leading-tight mt-0.5">{resumen.totalCursos}</div>
              </div>
              <div className="px-3 py-1 rounded-xl bg-white/12 border border-white/15 text-center">
                <div className="text-[10px] uppercase tracking-wider text-rose-100 font-bold leading-none">Horas</div>
                <div className="text-sm font-black text-white leading-tight mt-0.5">{resumen.totalHoras} h</div>
              </div>
            </div>

            <button
              type="button"
              onClick={() => !saving && onClose?.()}
              className="text-white/80 hover:text-white p-1.5 rounded-lg hover:bg-white/15 transition-colors cursor-pointer"
              aria-label="Cerrar ventana"
            >
              <svg width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2.2" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          </div>
        </div>

        {/* Cuerpo desplazable aislado (sin mover el fondo) */}
        <div
          ref={scrollBodyRef}
          className="p-5 sm:p-6 overflow-y-auto space-y-5"
          style={{ overscrollBehavior: 'contain' }}
        >
          {/* Tarjeta de captura: 1. Fecha -> 2. Nombre del Curso (MAYÚSCULAS) -> 3. Horas */}
          {canEdit && (
            <form
              onSubmit={handleSubmit}
              className="p-4 sm:p-5 rounded-2xl border border-slate-200 bg-slate-50/75 shadow-2xs space-y-4"
            >
              <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-slate-200/80">
                <div className="flex items-center gap-2">
                  <span
                    className="w-2 h-2 rounded-full"
                    style={{ backgroundColor: '#6d0f2e' }}
                  />
                  <span className="text-xs font-extrabold uppercase tracking-wider text-[#6d0f2e]">
                    {editingId ? 'Editar / Completar Capacitación' : 'Capturar Nueva Capacitación'}
                  </span>
                </div>
                {editingId && (
                  <button
                    type="button"
                    onClick={resetForm}
                    className="text-xs font-bold text-slate-500 hover:text-slate-800 px-2.5 py-1 rounded-lg bg-white border border-slate-200 cursor-pointer transition-colors"
                  >
                    Cancelar edición
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3.5 items-start">
                {/* Paso 1: Fecha */}
                <div className="sm:col-span-5">
                  <span className="block text-[11px] font-extrabold uppercase tracking-wide text-slate-600 mb-1.5">
                    1. Fecha de capacitación
                  </span>
                  <AppleDatePicker
                    value={fecha}
                    onChange={(val) => setFecha(val || '')}
                    disableFuture={true}
                    placeholder="Seleccionar fecha"
                  />
                </div>

                {/* Paso 2: Nombre del curso escrito manualmente en MAYÚSCULAS */}
                <div className="sm:col-span-7">
                  <label
                    htmlFor="input-nombre-curso-kardex"
                    className="block text-[11px] font-extrabold uppercase tracking-wide text-slate-600 mb-1.5"
                  >
                    2. Nombre del curso
                  </label>
                  <input
                    ref={courseInputRef}
                    id="input-nombre-curso-kardex"
                    type="text"
                    value={cursoNombre}
                    onChange={handleCursoInputChange}
                    placeholder="ESCRIBE EL NOMBRE DEL CURSO..."
                    maxLength={120}
                    autoComplete="off"
                    style={{ textTransform: 'uppercase' }}
                    className="w-full h-[42px] px-3.5 rounded-2xl border border-slate-200 bg-white text-sm font-bold text-slate-800 uppercase tracking-wide shadow-2xs placeholder:text-slate-400 placeholder:font-medium focus:outline-none focus:ring-2 focus:ring-[#6d0f2e]/20 focus:border-[#6d0f2e] transition-all"
                  />
                </div>
              </div>

              {/* Paso 3: Horas + Botón Guardar */}
              <div className="pt-0.5">
                <label className="block text-[11px] font-extrabold uppercase tracking-wide text-slate-600 mb-1.5">
                  3. Duración del curso (horas)
                </label>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {OPCIONES_HORAS_RAPIDAS.map((h) => {
                      const active = Number(horas) === h;
                      return (
                        <button
                          key={h}
                          type="button"
                          onClick={() => setHoras(String(h))}
                          className={`px-3 py-1.5 rounded-xl text-xs font-extrabold border transition-all cursor-pointer ${
                            active
                              ? 'bg-[#6d0f2e] text-white border-[#6d0f2e] shadow-xs'
                              : 'bg-white text-slate-700 border-slate-200 hover:border-[#6d0f2e]/50 hover:bg-rose-50/40'
                          }`}
                        >
                          {h} H
                        </button>
                      );
                    })}

                    <div className="inline-flex items-center gap-1.5 ml-1 bg-white border border-slate-200 rounded-xl px-2.5 h-[34px]">
                      <input
                        type="number"
                        min="0.5"
                        max="300"
                        step="0.5"
                        value={horas}
                        onChange={(e) => setHoras(e.target.value)}
                        className="w-14 text-xs font-extrabold text-center text-slate-800 bg-transparent focus:outline-none"
                        aria-label="Horas personalizadas"
                      />
                      <span className="text-[11px] font-bold text-slate-500 uppercase">hrs</span>
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={saving}
                    className="w-full sm:w-auto px-5 py-2.5 rounded-xl text-white text-xs font-extrabold uppercase tracking-wide shadow-sm transition-all cursor-pointer disabled:opacity-60"
                    style={{ background: 'linear-gradient(135deg, #6d0f2e 0%, #8a163d 100%)' }}
                  >
                    {saving
                      ? 'Guardando...'
                      : editingId
                        ? 'Actualizar Curso'
                        : '+ Guardar Capacitación'}
                  </button>
                </div>
              </div>
            </form>
          )}

          {/* Tabla limpia de Historial Acumulativo */}
          <div>
            <div className="flex items-center justify-between mb-2.5">
              <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-700 m-0">
                Historial Acumulativo de Capacitaciones ({items.length})
              </h4>
              {items.length > 0 && (
                <span className="text-xs text-slate-500">
                  Última registrada:{' '}
                  <strong className="text-[#6d0f2e]">{formatearFecha(items[0].fecha)}</strong>
                </span>
              )}
            </div>

            {items.length === 0 ? (
              <div className="py-8 px-4 rounded-2xl border border-dashed border-slate-200 bg-slate-50/50 text-center">
                <p className="text-xs font-semibold text-slate-500 m-0">
                  Aún no hay capacitaciones registradas para este conductor.
                </p>
              </div>
            ) : (
              <div className="rounded-xl border border-slate-200 overflow-hidden bg-white shadow-2xs">
                <table className="w-full border-collapse text-left">
                  <thead>
                    <tr className="bg-slate-100 border-b border-slate-200 text-[11px] font-extrabold uppercase tracking-wider text-slate-600">
                      <th className="py-2.5 px-3.5 w-[120px]">Fecha</th>
                      <th className="py-2.5 px-3.5">Nombre del Curso</th>
                      <th className="py-2.5 px-3 text-center w-[90px]">Horas</th>
                      {canEdit && <th className="py-2.5 px-3 text-right w-[135px]">Acciones</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-xs">
                    {items.map((item, idx) => (
                      <tr
                        key={item.id}
                        className={
                          item.esLegacy
                            ? 'bg-amber-50/60'
                            : editingId === item.id
                              ? 'bg-rose-50/60'
                              : 'hover:bg-slate-50/80 transition-colors'
                        }
                      >
                        <td className="py-3 px-3.5 font-extrabold text-[#6d0f2e] whitespace-nowrap">
                          <div>{formatearFecha(item.fecha)}</div>
                          {idx === 0 && (
                            <span className="inline-block mt-0.5 px-1.5 py-0.2 text-[9.5px] font-extrabold uppercase rounded bg-rose-100 text-[#6d0f2e]">
                              Última
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-3.5">
                          <span
                            className={
                              item.esLegacy
                                ? 'italic font-semibold text-amber-800'
                                : 'font-bold text-slate-800 uppercase tracking-wide'
                            }
                          >
                            {item.curso}
                          </span>
                        </td>
                        <td className="py-3 px-3 text-center whitespace-nowrap">
                          {item.horas > 0 ? (
                            <span className="inline-block px-2.5 py-0.5 rounded-full bg-slate-100 border border-slate-200 font-extrabold text-slate-700">
                              {item.horas} H
                            </span>
                          ) : (
                            <span className="text-slate-400 font-semibold">—</span>
                          )}
                        </td>
                        {canEdit && (
                          <td className="py-3 px-3 text-right whitespace-nowrap">
                            <div className="inline-flex items-center justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => handleStartEdit(item)}
                                disabled={saving}
                                className="px-2.5 py-1 rounded-lg text-[11px] font-bold text-[#6d0f2e] bg-rose-50 hover:bg-rose-100 border border-rose-200 transition-colors cursor-pointer"
                                title="Editar fecha, nombre del curso u horas"
                              >
                                {item.esLegacy ? 'Completar' : 'Editar'}
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDelete(item)}
                                disabled={saving}
                                className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 transition-colors cursor-pointer"
                                title="Eliminar registro"
                                aria-label="Eliminar registro"
                              >
                                <svg width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2.2" viewBox="0 0 24 24">
                                  <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                                </svg>
                              </button>
                            </div>
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modalContent, document.body) : modalContent;
}
