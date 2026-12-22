import { useCallback, useEffect, useMemo, useState } from 'react';
import Swal from 'sweetalert2';
import Header from '../../components/Header/Header';
import API_BASE from '../../config/api';
import './AtencionMedica.css';

const ESTATUS_OPCIONES = [
  { value: 'EN_CONTROL', label: 'En control' },
  { value: 'SIN_CONTROL', label: 'Sin control' },
];

const ESTATUS_CITA_OPCIONES = [
  { value: 'PROGRAMADA', label: 'Programada' },
  { value: 'ASISTIO', label: 'Asistió' },
  { value: 'NO_ASISTIO', label: 'No asistió' },
  { value: 'CANCELADA', label: 'Cancelada' },
];

function obtenerFechaHoyISO() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function formatearFechaMX(iso) {
  if (!iso) return '';
  const partes = String(iso).slice(0, 10).split('-');
  if (partes.length !== 3) return iso;
  return `${partes[2]}/${partes[1]}/${partes[0]}`;
}

function obtenerIniciales(nombre) {
  const partes = String(nombre || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (partes.length === 0) return 'OP';
  if (partes.length === 1) return partes[0].slice(0, 2).toUpperCase();
  return `${partes[0][0]}${partes[1][0]}`.toUpperCase();
}

export default function AtencionMedica() {
  const [pacientes, setPacientes] = useState([]);
  const [resumen, setResumen] = useState({ total: 0, en_control: 0, sin_control: 0 });
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState('');

  const [tabPaciente, setTabPaciente] = useState('expediente'); // 'expediente' | 'citas'
  const [filtroEstatus, setFiltroEstatus] = useState('TODOS');
  const [busqueda, setBusqueda] = useState('');

  // Citas médicas del paciente seleccionado
  const [citas, setCitas] = useState([]);
  const [cargandoCitas, setCargandoCitas] = useState(false);
  const [modalCitaAbierto, setModalCitaAbierto] = useState(false);
  const [citaFecha, setCitaFecha] = useState(() => obtenerFechaHoyISO());
  const [citaHora, setCitaHora] = useState('09:00');
  const [citaMotivo, setCitaMotivo] = useState('');
  const [citaNotas, setCitaNotas] = useState('');
  const [guardandoCita, setGuardandoCita] = useState(false);

  // Paciente seleccionado en el panel clínico derecho
  const [pacienteActivoId, setPacienteActivoId] = useState(null);
  const [estatusEdit, setEstatusEdit] = useState('EN_CONTROL');
  const [restriccionesEdit, setRestriccionesEdit] = useState('');
  const [guardandoDetalle, setGuardandoDetalle] = useState(false);

  // Monitoreo evolutivo del paciente seleccionado
  const [seguimientos, setSeguimientos] = useState([]);
  const [cargandoSeguimientos, setCargandoSeguimientos] = useState(false);
  const [nuevoAvanceFecha, setNuevoAvanceFecha] = useState(() => obtenerFechaHoyISO());
  const [nuevoAvanceEstatus, setNuevoAvanceEstatus] = useState('EN_CONTROL');
  const [nuevoAvanceNota, setNuevoAvanceNota] = useState('');
  const [guardandoAvance, setGuardandoAvance] = useState(false);

  // Modal para agregar nuevo paciente
  const [modalAgregarAbierto, setModalAgregarAbierto] = useState(false);
  const [catalogoConductores, setCatalogoConductores] = useState([]);
  const [cargandoCatalogo, setCargandoCatalogo] = useState(false);
  const [busqConductor, setBusqConductor] = useState('');
  const [conductorSeleccionado, setConductorSeleccionado] = useState(null);
  const [nuevoEstatus, setNuevoEstatus] = useState('EN_CONTROL');
  const [nuevasRestricciones, setNuevasRestricciones] = useState('');
  const [guardandoNuevo, setGuardandoNuevo] = useState(false);

  const getAuthHeaders = () => {
    const token = localStorage.getItem('token') || sessionStorage.getItem('token');
    return {
      Authorization: `Bearer ${token}`,
      Accept: 'application/json',
    };
  };

  const cargarPacientes = useCallback(async () => {
    setCargando(true);
    setError('');
    try {
      const res = await fetch(`${API_BASE}/api/atencion-medica`, {
        headers: getAuthHeaders(),
      });
      if (!res.ok) {
        throw new Error('No se pudo consultar la lista de pacientes.');
      }
      const json = await res.json();
      const lista = Array.isArray(json?.pacientes) ? json.pacientes : [];
      setPacientes(lista);
      setResumen({
        total: Number(json?.resumen?.total || 0),
        en_control: Number(json?.resumen?.en_control || 0),
        sin_control: Number(json?.resumen?.sin_control || 0),
      });
    } catch (err) {
      console.error('Error cargando pacientes:', err);
      setError(err.message || 'Error al consultar la información.');
    } finally {
      setCargando(false);
    }
  }, []);

  const cargarCatalogoConductores = useCallback(async () => {
    setCargandoCatalogo(true);
    try {
      const headers = getAuthHeaders();
      const res = await fetch(`${API_BASE}/api/atencion-medica/catalogos`, { headers });
      if (res.ok) {
        const json = await res.json();
        const lista = Array.isArray(json?.conductores) ? json.conductores : [];
        if (lista.length > 0) {
          setCatalogoConductores(lista);
          return;
        }
      }

      // Fallback al catálogo general de conductores si /api/atencion-medica/catalogos falla o viene vacío
      const resCond = await fetch(`${API_BASE}/api/conductores`, { headers });
      if (resCond.ok) {
        const dataC = await resCond.json().catch(() => []);
        const arrC = Array.isArray(dataC) ? dataC : dataC?.conductores || dataC?.data || [];
        const yaIds = new Set(pacientes.map((p) => Number(p.conductor_id)));
        const mapeados = arrC.map((c) => ({
          id: Number(c.id),
          tarjeton: String(c.tarjeton || '').split('_BAJA_')[0],
          nombre:
            c.nombre ||
            `${c.apellidos || ''} ${c.nombres || ''}`.trim() ||
            'Sin nombre',
          estatus: c.estatus || 'activo',
          tipo_tarjeton: c.tipo_tarjeton || null,
          es_paciente: yaIds.has(Number(c.id)),
        }));
        setCatalogoConductores(mapeados);
      }
    } catch (err) {
      console.error('Error cargando catálogo de conductores:', err);
    } finally {
      setCargandoCatalogo(false);
    }
  }, [pacientes]);

  const cargarCitas = useCallback(async (pacienteId) => {
    if (!pacienteId) {
      setCitas([]);
      return;
    }
    setCargandoCitas(true);
    try {
      const res = await fetch(`${API_BASE}/api/atencion-medica/citas?paciente_id=${pacienteId}`, {
        headers: getAuthHeaders(),
      });
      if (!res.ok) {
        setCitas([]);
        return;
      }
      const json = await res.json();
      setCitas(Array.isArray(json?.citas) ? json.citas : []);
    } catch (err) {
      console.error('Error cargando citas médicas:', err);
      setCitas([]);
    } finally {
      setCargandoCitas(false);
    }
  }, []);

  useEffect(() => {
    cargarPacientes();
  }, [cargarPacientes]);

  const pacienteActivo = useMemo(
    () => pacientes.find((p) => p.id === pacienteActivoId) || null,
    [pacientes, pacienteActivoId]
  );

  const cargarSeguimientos = useCallback(async (pacienteId) => {
    if (!pacienteId) {
      setSeguimientos([]);
      return;
    }
    setCargandoSeguimientos(true);
    try {
      const res = await fetch(`${API_BASE}/api/atencion-medica/pacientes/${pacienteId}/seguimientos`, {
        headers: getAuthHeaders(),
      });
      if (!res.ok) {
        setSeguimientos([]);
        return;
      }
      const json = await res.json();
      setSeguimientos(Array.isArray(json?.seguimientos) ? json.seguimientos : []);
    } catch (err) {
      console.error('Error cargando seguimientos:', err);
      setSeguimientos([]);
    } finally {
      setCargandoSeguimientos(false);
    }
  }, []);

  useEffect(() => {
    if (!pacienteActivo) {
      setSeguimientos([]);
      setCitas([]);
      return;
    }
    setEstatusEdit(pacienteActivo.estatus_control || 'EN_CONTROL');
    setRestriccionesEdit(pacienteActivo.restricciones_medicas || '');
    setNuevoAvanceEstatus(pacienteActivo.estatus_control || 'EN_CONTROL');
    setNuevoAvanceFecha(obtenerFechaHoyISO());
    setNuevoAvanceNota('');
    cargarSeguimientos(pacienteActivo.id);
    cargarCitas(pacienteActivo.id);
  }, [pacienteActivo, cargarSeguimientos, cargarCitas]);

  const pacientesFiltrados = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    return pacientes.filter((p) => {
      if (filtroEstatus !== 'TODOS' && p.estatus_control !== filtroEstatus) {
        return false;
      }
      if (!q) return true;
      return (
        String(p.nombre || '').toLowerCase().includes(q) ||
        String(p.tarjeton || '').toLowerCase().includes(q) ||
        String(p.restricciones_medicas || '').toLowerCase().includes(q)
      );
    });
  }, [pacientes, filtroEstatus, busqueda]);

  const conductoresDisponibles = useMemo(() => {
    const normalizar = (s) =>
      String(s || '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .trim();

    const q = normalizar(busqConductor);
    const yaIds = new Set(pacientes.map((p) => Number(p.conductor_id)));
    const disponibles = catalogoConductores.filter(
      (c) => !c.es_paciente && !yaIds.has(Number(c.id))
    );
    if (!q) return disponibles.slice(0, 30);

    const qSinCeros = q.replace(/^0+/, '') || q;
    const conPuntaje = [];
    for (const c of disponibles) {
      const tarjeton = normalizar(c.tarjeton);
      const tarjetonSinCeros = tarjeton.replace(/^0+/, '') || tarjeton;
      const nombre = normalizar(c.nombre);

      let score = 0;
      if (tarjeton === q || tarjetonSinCeros === qSinCeros) score = 4;
      else if (tarjeton.startsWith(q) || tarjetonSinCeros.startsWith(qSinCeros)) score = 3;
      else if (nombre.startsWith(q)) score = 2;
      else if (tarjeton.includes(q) || nombre.includes(q)) score = 1;

      if (score > 0) {
        conPuntaje.push({ c, score, tarjeton });
      }
    }

    conPuntaje.sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      return a.tarjeton.localeCompare(b.tarjeton, 'es', { numeric: true });
    });

    return conPuntaje.slice(0, 30).map((item) => item.c);
  }, [catalogoConductores, pacientes, busqConductor]);

  const { citasFuturas, citasPasadas } = useMemo(() => {
    const hoy = obtenerFechaHoyISO();
    const futuras = [];
    const pasadas = [];
    for (const c of citas) {
      if ((c.fecha_cita || '') >= hoy) {
        futuras.push(c);
      } else {
        pasadas.push(c);
      }
    }

    futuras.sort((a, b) =>
      `${a.fecha_cita} ${a.hora_cita || '99:99'}`.localeCompare(
        `${b.fecha_cita} ${b.hora_cita || '99:99'}`
      )
    );
    pasadas.sort((a, b) =>
      `${b.fecha_cita} ${b.hora_cita || '00:00'}`.localeCompare(
        `${a.fecha_cita} ${a.hora_cita || '00:00'}`
      )
    );

    return { citasFuturas: futuras, citasPasadas: pasadas };
  }, [citas]);

  const abrirModalCita = () => {
    if (!pacienteActivo) return;
    setCitaFecha(obtenerFechaHoyISO());
    setCitaHora('09:00');
    setCitaMotivo('');
    setCitaNotas('');
    setModalCitaAbierto(true);
  };

  const handleGuardarCita = async (e) => {
    e.preventDefault();
    if (!pacienteActivo) return;

    setGuardandoCita(true);
    try {
      const res = await fetch(`${API_BASE}/api/atencion-medica/citas`, {
        method: 'POST',
        headers: {
          ...getAuthHeaders(),
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          paciente_id: Number(pacienteActivo.id),
          fecha_cita: citaFecha,
          hora_cita: citaHora,
          motivo: citaMotivo.trim(),
          notas: citaNotas.trim(),
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(json?.error || 'No se pudo registrar la cita.');
      }
      setModalCitaAbierto(false);
      await cargarCitas(pacienteActivo.id);
      Swal.fire({
        icon: 'success',
        title: 'Cita agendada',
        timer: 1400,
        showConfirmButton: false,
      });
    } catch (err) {
      Swal.fire('Error', err.message || 'Ocurrió un error al agendar la cita.', 'error');
    } finally {
      setGuardandoCita(false);
    }
  };

  const handleCambiarEstatusCita = async (citaId, nuevoEstatusCita) => {
    if (!pacienteActivo) return;
    try {
      const res = await fetch(`${API_BASE}/api/atencion-medica/citas/${citaId}`, {
        method: 'PUT',
        headers: {
          ...getAuthHeaders(),
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ estatus_cita: nuevoEstatusCita }),
      });
      if (!res.ok) throw new Error('No se pudo actualizar la cita.');
      await cargarCitas(pacienteActivo.id);
    } catch (err) {
      Swal.fire('Error', err.message || 'Error al actualizar estatus.', 'error');
    }
  };

  const handleEliminarCita = async (citaId) => {
    if (!pacienteActivo) return;
    const confirm = await Swal.fire({
      icon: 'warning',
      title: '¿Eliminar cita?',
      showCancelButton: true,
      confirmButtonColor: '#be123c',
      confirmButtonText: 'Eliminar',
      cancelButtonText: 'Cancelar',
    });
    if (!confirm.isConfirmed) return;

    try {
      const res = await fetch(`${API_BASE}/api/atencion-medica/citas/${citaId}`, {
        method: 'DELETE',
        headers: getAuthHeaders(),
      });
      if (!res.ok) throw new Error('No se pudo eliminar la cita.');
      await cargarCitas(pacienteActivo.id);
    } catch (err) {
      Swal.fire('Error', err.message || 'Error al eliminar la cita.', 'error');
    }
  };

  const abrirModalAgregar = () => {
    setBusqConductor('');
    setConductorSeleccionado(null);
    setNuevoEstatus('EN_CONTROL');
    setNuevasRestricciones('');
    setModalAgregarAbierto(true);
    cargarCatalogoConductores();
  };

  const handleGuardarDetalle = async (e) => {
    e.preventDefault();
    if (!pacienteActivo) return;

    setGuardandoDetalle(true);
    try {
      const res = await fetch(`${API_BASE}/api/atencion-medica/pacientes/${pacienteActivo.id}`, {
        method: 'PUT',
        headers: {
          ...getAuthHeaders(),
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          estatus_control: estatusEdit,
          restricciones_medicas: restriccionesEdit,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(json?.error || json?.message || 'No se pudo actualizar el expediente.');
      }

      await cargarPacientes();
      Swal.fire({
        icon: 'success',
        title: 'Expediente guardado',
        text: 'Estatus y restricciones médicas actualizados.',
        timer: 1500,
        showConfirmButton: false,
      });
    } catch (err) {
      Swal.fire('Error', err.message || 'Ocurrió un error al guardar.', 'error');
    } finally {
      setGuardandoDetalle(false);
    }
  };

  const handleRegistrarAvance = async (e) => {
    e.preventDefault();
    if (!pacienteActivo) return;
    if (!nuevoAvanceNota.trim() || nuevoAvanceNota.trim().length < 3) {
      Swal.fire('Nota requerida', 'Describe cómo avanza el paciente en esta valoración.', 'warning');
      return;
    }

    setGuardandoAvance(true);
    try {
      const res = await fetch(
        `${API_BASE}/api/atencion-medica/pacientes/${pacienteActivo.id}/seguimientos`,
        {
          method: 'POST',
          headers: {
            ...getAuthHeaders(),
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            fecha_registro: nuevoAvanceFecha,
            tipo_valoracion: 'SEGUIMIENTO',
            estatus_control: nuevoAvanceEstatus,
            nota_evolucion: nuevoAvanceNota.trim(),
          }),
        }
      );
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        const primerError = json?.errors ? Object.values(json.errors).flat()[0] : null;
        throw new Error(primerError || json?.error || 'No se pudo registrar el avance.');
      }

      setNuevoAvanceNota('');
      await Promise.all([cargarSeguimientos(pacienteActivo.id), cargarPacientes()]);
    } catch (err) {
      Swal.fire('Error', err.message || 'Ocurrió un problema al registrar el avance.', 'error');
    } finally {
      setGuardandoAvance(false);
    }
  };

  const handleEliminarAvance = async (seguimientoId) => {
    if (!pacienteActivo) return;
    const confirm = await Swal.fire({
      icon: 'warning',
      title: '¿Eliminar registro de monitoreo?',
      showCancelButton: true,
      confirmButtonColor: '#be123c',
      confirmButtonText: 'Eliminar',
      cancelButtonText: 'Cancelar',
    });
    if (!confirm.isConfirmed) return;

    try {
      const res = await fetch(`${API_BASE}/api/atencion-medica/seguimientos/${seguimientoId}`, {
        method: 'DELETE',
        headers: getAuthHeaders(),
      });
      if (!res.ok) {
        throw new Error('No se pudo eliminar el registro.');
      }
      await cargarSeguimientos(pacienteActivo.id);
    } catch (err) {
      Swal.fire('Error', err.message || 'Ocurrió un error al eliminar.', 'error');
    }
  };

  const handleQuitarPaciente = async () => {
    if (!pacienteActivo) return;
    const confirm = await Swal.fire({
      icon: 'warning',
      title: '¿Retirar de la lista de pacientes?',
      text: `${pacienteActivo.nombre} (T-${pacienteActivo.tarjeton}) dejará de mostrarse en Atención Médica.`,
      showCancelButton: true,
      confirmButtonColor: '#be123c',
      confirmButtonText: 'Sí, retirar',
      cancelButtonText: 'Cancelar',
    });
    if (!confirm.isConfirmed) return;

    try {
      const res = await fetch(`${API_BASE}/api/atencion-medica/pacientes/${pacienteActivo.id}`, {
        method: 'DELETE',
        headers: getAuthHeaders(),
      });
      if (!res.ok) {
        const json = await res.json().catch(() => ({}));
        throw new Error(json?.error || 'No se pudo retirar al paciente.');
      }
      setPacienteActivoId(null);
      await cargarPacientes();
    } catch (err) {
      Swal.fire('Error', err.message || 'Ocurrió un error al retirar al paciente.', 'error');
    }
  };

  const handleAgregarPaciente = async (e) => {
    e.preventDefault();
    if (!conductorSeleccionado) {
      Swal.fire('Selecciona un operador', 'Busca y selecciona un conductor de la lista.', 'warning');
      return;
    }

    setGuardandoNuevo(true);
    try {
      const res = await fetch(`${API_BASE}/api/atencion-medica/pacientes`, {
        method: 'POST',
        headers: {
          ...getAuthHeaders(),
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          conductor_id: conductorSeleccionado.id,
          estatus_control: nuevoEstatus,
          restricciones_medicas: nuevasRestricciones,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(json?.error || json?.message || 'No se pudo agregar el paciente.');
      }

      setModalAgregarAbierto(false);
      await cargarPacientes();
      if (json?.paciente?.id) {
        setPacienteActivoId(json.paciente.id);
      }
      Swal.fire({
        icon: 'success',
        title: 'Paciente integrado',
        text: `${conductorSeleccionado.nombre} fue agregado a Atención Médica.`,
        timer: 1600,
        showConfirmButton: false,
      });
    } catch (err) {
      Swal.fire('Error', err.message || 'No se pudo agregar al paciente.', 'error');
    } finally {
      setGuardandoNuevo(false);
    }
  };

  return (
    <div className="med-page">
      <Header />

      <main className="med-shell">
        {/* Cabecera clínica compacta */}
        <header className="med-topbar">
          <div className="med-topbar__brand">
            <div className="med-topbar__pulse" aria-hidden="true">
              <svg width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2.2" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" d="M4 12h4l2.5-6 3 12 2.5-6H20" />
              </svg>
            </div>
            <div>
              <h1 className="med-topbar__title">Atención Médica</h1>
              <p className="med-topbar__sub">Seguimiento clínico y restricciones de operadores</p>
            </div>
          </div>

          <div className="med-topbar__right">
            <div className="med-filter-pills" role="tablist" aria-label="Filtrar por estatus médico">
              <button
                type="button"
                role="tab"
                aria-selected={filtroEstatus === 'TODOS'}
                className={`med-pill ${filtroEstatus === 'TODOS' ? 'active' : ''}`}
                onClick={() => setFiltroEstatus('TODOS')}
              >
                Todos <span>{resumen.total}</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={filtroEstatus === 'EN_CONTROL'}
                className={`med-pill med-pill--ok ${filtroEstatus === 'EN_CONTROL' ? 'active' : ''}`}
                onClick={() => setFiltroEstatus('EN_CONTROL')}
              >
                En control <span>{resumen.en_control}</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={filtroEstatus === 'SIN_CONTROL'}
                className={`med-pill med-pill--warn ${filtroEstatus === 'SIN_CONTROL' ? 'active' : ''}`}
                onClick={() => setFiltroEstatus('SIN_CONTROL')}
              >
                Sin control <span>{resumen.sin_control}</span>
              </button>
            </div>

            <button
              type="button"
              className="med-btn-add"
              onClick={abrirModalAgregar}
            >
              <svg width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.4" viewBox="0 0 24 24" aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4" />
              </svg>
              <span>Agregar paciente</span>
            </button>
          </div>
        </header>

        {error && (
          <div className="med-error" role="alert">
            {error}
          </div>
        )}

        {/* Workspace dividido: Directorio de pacientes (izq) + Expediente clínico (der) */}
        <section className="med-workspace">
          {/* Columna izquierda: Lista de pacientes */}
          <aside className="med-directory">
            <div className="med-directory__search">
              <svg width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24" aria-hidden="true">
                <circle cx="11" cy="11" r="7" />
                <path strokeLinecap="round" d="M20 20l-3.5-3.5" />
              </svg>
              <input
                type="text"
                value={busqueda}
                onChange={(e) => setBusqueda(e.target.value)}
                placeholder="Buscar paciente por tarjetón o nombre..."
              />
            </div>

            <div className="med-directory__list">
              {cargando ? (
                <div className="med-directory__empty">Cargando pacientes...</div>
              ) : pacientesFiltrados.length === 0 ? (
                <div className="med-directory__empty">
                  {pacientes.length === 0
                    ? 'No hay pacientes asignados todavía. Usa "Agregar paciente" para seleccionar conductores.'
                    : 'Ningún paciente coincide con la búsqueda.'}
                </div>
              ) : (
                pacientesFiltrados.map((p) => {
                  const seleccionado = p.id === pacienteActivoId;
                  const sinControl = p.estatus_control === 'SIN_CONTROL';
                  return (
                    <button
                      key={p.id}
                      type="button"
                      className={`med-patient-card ${seleccionado ? 'selected' : ''}`}
                      onClick={() => setPacienteActivoId(p.id)}
                    >
                      <div className={`med-avatar ${sinControl ? 'warn' : 'ok'}`}>
                        {obtenerIniciales(p.nombre)}
                      </div>

                      <div className="med-patient-card__info">
                        <div className="med-patient-card__top">
                          <span className="med-tarjeton">T-{p.tarjeton || 'N/D'}</span>
                          <span className={`med-status-dot ${sinControl ? 'warn' : 'ok'}`}>
                            {p.estatus_control_label}
                          </span>
                        </div>
                        <strong className="med-patient-card__name">{p.nombre}</strong>
                        {(p.valoracion_periodica || p.valoracion_anual) && (
                          <div className="med-card-tags">
                            {p.valoracion_periodica && (
                              <span className="med-tag med-tag--periodica">
                                En buen control / controlado
                              </span>
                            )}
                            {p.valoracion_anual && (
                              <span className="med-tag med-tag--anual">
                                Valoración anual
                              </span>
                            )}
                          </div>
                        )}
                        {p.restricciones_medicas && (
                          <span className="med-patient-card__hint">
                            {p.restricciones_medicas}
                          </span>
                        )}
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </aside>

          {/* Columna derecha: Detalle del paciente */}
          <div className="med-detail">
            {!pacienteActivo ? (
              <div className="med-detail__placeholder">
                <div className="med-detail__placeholder-icon" aria-hidden="true">
                  <svg width="34" height="34" fill="none" stroke="currentColor" strokeWidth="1.7" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M9 12h6m-3-3v6m-6 6h12a2 2 0 002-2V7a2 2 0 00-2-2h-3.5l-1-1h-3l-1 1H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
                  </svg>
                </div>
                <h2>Selecciona un paciente</h2>
                <p>
                  Haz clic en un operador de la lista para consultar sus{' '}
                  <strong>Observaciones generales del operador</strong> y registrar sus restricciones médicas.
                </p>
              </div>
            ) : (
              <div className="med-record">
                <div className="med-record__header">
                  <div className="med-record__identity">
                    <div
                      className={`med-avatar med-avatar--lg ${
                        estatusEdit === 'SIN_CONTROL' ? 'warn' : 'ok'
                      }`}
                    >
                      {obtenerIniciales(pacienteActivo.nombre)}
                    </div>
                    <div>
                      <span className="med-tarjeton">Tarjetón T-{pacienteActivo.tarjeton}</span>
                      <h2 className="med-record__name">{pacienteActivo.nombre}</h2>
                    </div>
                  </div>

                  <button
                    type="button"
                    className="med-btn-remove"
                    onClick={handleQuitarPaciente}
                    disabled={guardandoDetalle}
                  >
                    Retirar de pacientes
                  </button>
                </div>

                {/* Pestañas internas del paciente */}
                <div className="med-patient-tabs" role="tablist" aria-label="Secciones del paciente">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={tabPaciente === 'expediente'}
                    className={`med-view-tab ${tabPaciente === 'expediente' ? 'active' : ''}`}
                    onClick={() => setTabPaciente('expediente')}
                  >
                    Expediente y Monitoreo
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={tabPaciente === 'citas'}
                    className={`med-view-tab ${tabPaciente === 'citas' ? 'active' : ''}`}
                    onClick={() => setTabPaciente('citas')}
                  >
                    Citas <span>{citas.length}</span>
                  </button>
                </div>

                {tabPaciente === 'expediente' ? (
                  <>
                    <form onSubmit={handleGuardarDetalle} className="med-record__form">
                      {/* Estatus de control */}
                      <div className="med-block">
                        <span className="med-block__label">Estatus del paciente</span>
                        <div className="med-status-switch">
                          {ESTATUS_OPCIONES.map((op) => {
                            const activo = estatusEdit === op.value;
                            return (
                              <button
                                key={op.value}
                                type="button"
                                className={`med-status-switch__btn ${
                                  activo ? `active ${op.value === 'SIN_CONTROL' ? 'warn' : 'ok'}` : ''
                                }`}
                                onClick={() => setEstatusEdit(op.value)}
                              >
                                <span className="med-dot" aria-hidden="true" />
                                {op.label}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {/* Observaciones generales del operador */}
                      <div className="med-obs-card">
                        <div className="med-obs-card__head">
                          <span>Observaciones generales del operador</span>
                        </div>
                        <p className="med-obs-card__body">
                          {pacienteActivo.observaciones_generales || 'Sin observaciones registradas.'}
                        </p>
                      </div>

                      {/* Campo abierto para restricciones médicas */}
                      <label className="med-block">
                        <span className="med-block__label">Restricciones médicas</span>
                        <textarea
                          rows={3}
                          value={restriccionesEdit}
                          onChange={(e) => setRestriccionesEdit(e.target.value)}
                          placeholder="Escribe aquí las restricciones médicas, indicaciones clínicas o limitaciones operativas del conductor..."
                        />
                      </label>

                      <div className="med-record__footer">
                        <button
                          type="submit"
                          className="med-btn-save"
                          disabled={guardandoDetalle}
                        >
                          {guardandoDetalle ? 'Guardando...' : 'Guardar cambios'}
                        </button>
                      </div>
                    </form>

                    {/* Monitoreo y avance del paciente */}
                    <section className="med-monitoring">
                      <div className="med-monitoring__head">
                        <h3>Monitoreo y Avance del Paciente</h3>
                        <span>{seguimientos.length} {seguimientos.length === 1 ? 'registro' : 'registros'}</span>
                      </div>

                      <form onSubmit={handleRegistrarAvance} className="med-monitoring__form">
                        <div className="med-monitoring__grid">
                          <label className="med-block">
                            <span className="med-block__label">Fecha</span>
                            <input
                              type="date"
                              value={nuevoAvanceFecha}
                              onChange={(e) => setNuevoAvanceFecha(e.target.value)}
                              required
                            />
                          </label>

                          <label className="med-block">
                            <span className="med-block__label">Estatus</span>
                            <select
                              value={nuevoAvanceEstatus}
                              onChange={(e) => setNuevoAvanceEstatus(e.target.value)}
                            >
                              {ESTATUS_OPCIONES.map((op) => (
                                <option key={op.value} value={op.value}>
                                  {op.label}
                                </option>
                              ))}
                            </select>
                          </label>
                        </div>

                        <label className="med-block">
                          <span className="med-block__label">Evolución / Avance del paciente *</span>
                          <textarea
                            rows={3}
                            value={nuevoAvanceNota}
                            onChange={(e) => setNuevoAvanceNota(e.target.value)}
                            placeholder="Registra cómo avanza el paciente, resultados de valoración, ajustes de tratamiento..."
                            required
                          />
                        </label>

                        <div className="med-monitoring__actions">
                          <button
                            type="submit"
                            className="med-btn-add"
                            disabled={guardandoAvance}
                          >
                            {guardandoAvance ? 'Registrando...' : '+ Registrar avance'}
                          </button>
                        </div>
                      </form>

                      <div className="med-timeline">
                        {cargandoSeguimientos ? (
                          <div className="med-timeline__empty">Cargando historial de monitoreo...</div>
                        ) : seguimientos.length === 0 ? (
                          <div className="med-timeline__empty">
                            Aún no hay registros de monitoreo para este paciente.
                          </div>
                        ) : (
                          seguimientos.map((seg) => (
                            <article key={seg.id} className="med-timeline__item">
                              <div className="med-timeline__top">
                                <div className="med-timeline__badges">
                                  <span className="med-timeline__date">
                                    {formatearFechaMX(seg.fecha_registro)}
                                  </span>
                                  <span className={`med-status-dot ${seg.estatus_control === 'SIN_CONTROL' ? 'warn' : 'ok'}`}>
                                    {seg.estatus_control_label}
                                  </span>
                                </div>
                                <button
                                  type="button"
                                  className="med-timeline__del"
                                  onClick={() => handleEliminarAvance(seg.id)}
                                  title="Eliminar registro"
                                >
                                  ×
                                </button>
                              </div>
                              <p className="med-timeline__note">{seg.nota_evolucion}</p>
                              {seg.registrado_por && (
                                <span className="med-timeline__author">
                                  Registrado por: {seg.registrado_por}
                                </span>
                              )}
                            </article>
                          ))
                        )}
                      </div>
                    </section>
                  </>
                ) : (
                  <div className="med-citas-view">
                    <div className="med-citas-patient-bar">
                      <div>
                        <h3>Citas de {pacienteActivo.nombre}</h3>
                        <p>Consulta citas futuras programadas y el historial de citas pasadas</p>
                      </div>
                      <button
                        type="button"
                        className="med-btn-add"
                        onClick={abrirModalCita}
                      >
                        <svg width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.4" viewBox="0 0 24 24" aria-hidden="true">
                          <path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4" />
                        </svg>
                        <span>Agendar cita</span>
                      </button>
                    </div>

                    {cargandoCitas ? (
                      <div className="med-citas-empty">Cargando citas...</div>
                    ) : (
                      <div className="med-citas-columns">
                        <div className="med-citas-panel">
                          <div className="med-citas-panel__head">
                            <h3>Próximas citas (Hoy y futuras)</h3>
                            <span className="med-citas-count future">{citasFuturas.length}</span>
                          </div>

                          {citasFuturas.length === 0 ? (
                            <div className="med-citas-empty">Sin citas futuras programadas.</div>
                          ) : (
                            <div className="med-citas-list">
                              {citasFuturas.map((c) => (
                                <article key={c.id} className="med-cita-card future">
                                  <div className="med-cita-card__top">
                                    <div className="med-cita-card__when">
                                      <strong>{formatearFechaMX(c.fecha_cita)}</strong>
                                      {c.hora_cita && <span>{c.hora_cita} hrs</span>}
                                    </div>
                                    <div className="med-cita-card__controls">
                                      <select
                                        value={c.estatus_cita}
                                        onChange={(e) => handleCambiarEstatusCita(c.id, e.target.value)}
                                        aria-label="Estatus de la cita"
                                      >
                                        {ESTATUS_CITA_OPCIONES.map((op) => (
                                          <option key={op.value} value={op.value}>
                                            {op.label}
                                          </option>
                                        ))}
                                      </select>
                                      <button
                                        type="button"
                                        className="med-timeline__del"
                                        onClick={() => handleEliminarCita(c.id)}
                                        title="Eliminar cita"
                                      >
                                        ×
                                      </button>
                                    </div>
                                  </div>
                                  {c.motivo && <p className="med-cita-card__motivo">{c.motivo}</p>}
                                  {c.notas && <p className="med-cita-card__notas">{c.notas}</p>}
                                </article>
                              ))}
                            </div>
                          )}
                        </div>

                        <div className="med-citas-panel">
                          <div className="med-citas-panel__head">
                            <h3>Citas pasadas</h3>
                            <span className="med-citas-count past">{citasPasadas.length}</span>
                          </div>

                          {citasPasadas.length === 0 ? (
                            <div className="med-citas-empty">Sin citas pasadas registradas.</div>
                          ) : (
                            <div className="med-citas-list">
                              {citasPasadas.map((c) => (
                                <article key={c.id} className="med-cita-card past">
                                  <div className="med-cita-card__top">
                                    <div className="med-cita-card__when">
                                      <strong>{formatearFechaMX(c.fecha_cita)}</strong>
                                      {c.hora_cita && <span>{c.hora_cita} hrs</span>}
                                    </div>
                                    <div className="med-cita-card__controls">
                                      <select
                                        value={c.estatus_cita}
                                        onChange={(e) => handleCambiarEstatusCita(c.id, e.target.value)}
                                        aria-label="Estatus de la cita"
                                      >
                                        {ESTATUS_CITA_OPCIONES.map((op) => (
                                          <option key={op.value} value={op.value}>
                                            {op.label}
                                          </option>
                                        ))}
                                      </select>
                                      <button
                                        type="button"
                                        className="med-timeline__del"
                                        onClick={() => handleEliminarCita(c.id)}
                                        title="Eliminar cita"
                                      >
                                        ×
                                      </button>
                                    </div>
                                  </div>
                                  {c.motivo && <p className="med-cita-card__motivo">{c.motivo}</p>}
                                  {c.notas && <p className="med-cita-card__notas">{c.notas}</p>}
                                </article>
                              ))}
                            </div>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        </section>
      </main>

      {/* Pop-up para agendar nueva cita para el paciente seleccionado */}
      {modalCitaAbierto && pacienteActivo && (
        <div className="med-modal-overlay" onClick={() => setModalCitaAbierto(false)}>
          <div className="med-modal" onClick={(e) => e.stopPropagation()}>
            <div className="med-modal__header">
              <div>
                <h3>Agendar Cita</h3>
                <p>T-{pacienteActivo.tarjeton} · {pacienteActivo.nombre}</p>
              </div>
              <button
                type="button"
                className="med-modal__close"
                onClick={() => setModalCitaAbierto(false)}
                aria-label="Cerrar"
              >
                ×
              </button>
            </div>

            <form onSubmit={handleGuardarCita} className="med-modal__body">
              <div className="med-monitoring__grid">
                <label className="med-block">
                  <span className="med-block__label">Fecha de la cita *</span>
                  <input
                    type="date"
                    value={citaFecha}
                    onChange={(e) => setCitaFecha(e.target.value)}
                    required
                  />
                </label>

                <label className="med-block">
                  <span className="med-block__label">Hora</span>
                  <input
                    type="time"
                    value={citaHora}
                    onChange={(e) => setCitaHora(e.target.value)}
                  />
                </label>
              </div>

              <label className="med-block">
                <span className="med-block__label">Motivo de la cita</span>
                <input
                  type="text"
                  value={citaMotivo}
                  onChange={(e) => setCitaMotivo(e.target.value)}
                  placeholder="Ej. Control de presión arterial, revisión de estudios..."
                />
              </label>

              <label className="med-block">
                <span className="med-block__label">Notas (opcional)</span>
                <textarea
                  rows={2}
                  value={citaNotas}
                  onChange={(e) => setCitaNotas(e.target.value)}
                  placeholder="Indicaciones previas para el paciente..."
                />
              </label>

              <div className="med-modal__footer">
                <button
                  type="button"
                  className="med-btn-ghost"
                  onClick={() => setModalCitaAbierto(false)}
                  disabled={guardandoCita}
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="med-btn-save"
                  disabled={guardandoCita}
                >
                  {guardandoCita ? 'Agendando...' : 'Guardar cita'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Pop-up para seleccionar conductores y agregarlos como pacientes */}
      {modalAgregarAbierto && (
        <div className="med-modal-overlay" onClick={() => setModalAgregarAbierto(false)}>
          <div className="med-modal" onClick={(e) => e.stopPropagation()}>
            <div className="med-modal__header">
              <div>
                <h3>Seleccionar Paciente</h3>
                <p>Agrega un operador al seguimiento de Atención Médica</p>
              </div>
              <button
                type="button"
                className="med-modal__close"
                onClick={() => setModalAgregarAbierto(false)}
                aria-label="Cerrar"
              >
                ×
              </button>
            </div>

            <form onSubmit={handleAgregarPaciente} className="med-modal__body">
              <div className="med-block">
                <span className="med-block__label">Buscar conductor (tarjetón o nombre) *</span>
                <input
                  type="text"
                  value={busqConductor}
                  onChange={(e) => {
                    setBusqConductor(e.target.value);
                    setConductorSeleccionado(null);
                  }}
                  placeholder="Ej. 0067 o Pérez..."
                  autoFocus
                />
              </div>

              {conductorSeleccionado ? (
                <div className="med-selected-chip">
                  <span>
                    <strong>T-{conductorSeleccionado.tarjeton}</strong> · {conductorSeleccionado.nombre}
                  </span>
                  <button type="button" onClick={() => setConductorSeleccionado(null)}>
                    Cambiar
                  </button>
                </div>
              ) : (
                <div className="med-picker-list">
                  {cargandoCatalogo ? (
                    <div className="med-picker-empty">Cargando conductores...</div>
                  ) : conductoresDisponibles.length === 0 ? (
                    <div className="med-picker-empty">No hay conductores disponibles.</div>
                  ) : (
                    conductoresDisponibles.map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        className="med-picker-item"
                        onClick={() => setConductorSeleccionado(c)}
                      >
                        <strong>T-{c.tarjeton}</strong>
                        <span>{c.nombre}</span>
                      </button>
                    ))
                  )}
                </div>
              )}

              <div className="med-block">
                <span className="med-block__label">Estatus inicial</span>
                <div className="med-status-switch">
                  {ESTATUS_OPCIONES.map((op) => {
                    const activo = nuevoEstatus === op.value;
                    return (
                      <button
                        key={op.value}
                        type="button"
                        className={`med-status-switch__btn ${
                          activo ? `active ${op.value === 'SIN_CONTROL' ? 'warn' : 'ok'}` : ''
                        }`}
                        onClick={() => setNuevoEstatus(op.value)}
                      >
                        <span className="med-dot" aria-hidden="true" />
                        {op.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <label className="med-block">
                <span className="med-block__label">Restricciones médicas (opcional)</span>
                <textarea
                  rows={3}
                  value={nuevasRestricciones}
                  onChange={(e) => setNuevasRestricciones(e.target.value)}
                  placeholder="Escribe restricciones médicas si aplica..."
                />
              </label>

              <div className="med-modal__footer">
                <button
                  type="button"
                  className="med-btn-ghost"
                  onClick={() => setModalAgregarAbierto(false)}
                  disabled={guardandoNuevo}
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="med-btn-save"
                  disabled={guardandoNuevo || !conductorSeleccionado}
                >
                  {guardandoNuevo ? 'Agregando...' : 'Agregar paciente'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
