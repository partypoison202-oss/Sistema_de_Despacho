// src/pages/Mantenimiento/DetalleUnidadMantenimiento.jsx
import React, { useState, useEffect, useRef, useMemo, useContext } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate, useParams, useSearchParams, useLocation } from 'react-router-dom';
import { transportModules } from '../../config/transportModules';
import Header from '../../components/Header/Header';
import PantallaCargaAcotma from '../../components/PantallaCarga/PantallaCargaAcotma';
import Swal from 'sweetalert2';
import '../Unidades/DetalleUnidad.css';
import UnitSelector from './components/UnitSelector';
import FuelInspection from './components/FuelInspection';
import ChecklistForm from '../CheckList/CheckList';
import LocalSearchBar from '../../components/LocalSearchBar/LocalSearchBar';
import CONDUCTORES from '../../data/conductores';
import { generarPDFChecklist } from '../../utils/generarPDFChecklist';
import MaintenanceReportWizard from '../../components/Mantenimiento/MaintenanceReportWizard';
import API_BASE from '../../config/api';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AuthContext } from '../../context/AuthContext';
import { getFechaActualLocal } from '../../utils/itinerarioUtils';

const MESES_ABREV = ['ENE', 'FEB', 'MAR', 'ABR', 'MAY', 'JUN', 'JUL', 'AGO', 'SEP', 'OCT', 'NOV', 'DIC'];
const getMesActualAbrev = () => MESES_ABREV[new Date().getMonth()];
const parsearCodigoMes = (valor) => {
  if (!valor || typeof valor !== 'string') {
    return { mes: getMesActualAbrev(), codigo: '' };
  }
  const match = valor.trim().match(/^([A-Za-z]{3})-(.*)$/);
  if (match) {
    const mesCand = match[1].toUpperCase();
    if (MESES_ABREV.includes(mesCand)) {
      return { mes: mesCand, codigo: match[2].toUpperCase() };
    }
  }
  return { mes: getMesActualAbrev(), codigo: valor.trim().toUpperCase() };
};

const getToken = () => (localStorage.getItem('token') || sessionStorage.getItem('token'));
const formatearEco = (valor) => `ECO${String(valor ?? '').padStart(3, '0')}`;
const extraerNumeroEco = (valor) => {
  const texto = String(valor ?? '');
  const matchNumeros = texto.match(/\d+/);
  return matchNumeros ? String(matchNumeros[0]).padStart(3, '0') : '';
};

export default function DetalleUnidadMantenimiento() {
  const { tipoTransporte } = useParams();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const location = useLocation();
  const isInspeccion = location.pathname.startsWith('/carga-combustible');
  const queryClient = useQueryClient();
  const { canEditModulo } = useContext(AuthContext);
  const isLectura = !canEditModulo('mantenimiento');

  // ── Migración de localStorage: limpiar datos con esquema viejo ──
  useEffect(() => {
    try {
      const keysToDelete = [];
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (key && key.startsWith('mantenimiento_')) {
          const raw = localStorage.getItem(key);
          if (raw) {
            const parsed = JSON.parse(raw);
            if ('kilometraje' in parsed || 'fechaUltimaCarga' in parsed) {
              keysToDelete.push(key);
            }
          }
        }
      }
      keysToDelete.forEach(key => localStorage.removeItem(key));
      if (keysToDelete.length > 0) {
        console.log(`[Mantenimiento] Limpieza de ${keysToDelete.length} entradas con esquema viejo.`);
      }
    } catch (e) {
      console.warn('[Mantenimiento] Error en migración de localStorage', e);
    }
  }, []);

  const [openDropdown, setOpenDropdown] = useState(null);
  const [selectedOption, setSelectedOption] = useState(null);
  const [selectedEstado, setSelectedEstado] = useState(null);
  const [statusDestinoModal, setStatusDestinoModal] = useState('mantenimiento');
  const [cargandoDatos, setCargandoDatos] = useState(false);
  const [cambiandoEstatus, setCambiandoEstatus] = useState(false);
  const [isGenerandoFolio, setIsGenerandoFolio] = useState(false);
  
  const [isFolioModalOpen, setIsFolioModalOpen] = useState(false);
  const [isIncidenceModalOpen, setIsIncidenceModalOpen] = useState(false);
  const [incidenciaFormValue, setIncidenciaFormValue] = useState('');
  const [fallaFormValue, setFallaFormValue] = useState('');
  const [isGuardandoIncidencia, setIsGuardandoIncidencia] = useState(false);
  const [folioFormValue, setFolioFormValue] = useState('');
  const [fallaReportadaFormValue, setFallaReportadaFormValue] = useState('');
  const [isGuardandoFolio, setIsGuardandoFolio] = useState(false);
  const [incidenciaMesPrefijo, setIncidenciaMesPrefijo] = useState(getMesActualAbrev());
  const [isEditandoIncidenciaMes, setIsEditandoIncidenciaMes] = useState(false);

  const [datosOperativos, setDatosOperativos] = useState({
    conductor: 'Seleccione una unidad...',
    ruta: 'Seleccione una unidad...',
    corrida: '',
    corridasPerdidas: '',
    corridaPerdidaOtro: '',
    tarjeton: '',
    estatus: 'operacion',
    motivo_estatus: null,
    horaRealSalidaPatio: null,
    horaSalidaPatio: null,
    horaDespacho: null,
  });

  useEffect(() => {
    if (isFolioModalOpen) {
      setFolioFormValue(datosOperativos?.folio_mantenimiento || '');
    }
  }, [isFolioModalOpen, datosOperativos?.folio_mantenimiento]);

  useEffect(() => {
    if (isIncidenceModalOpen) {
      const parsed = parsearCodigoMes(datosOperativos?.numero_incidencia);
      setIncidenciaMesPrefijo(parsed.mes);
      setIncidenciaFormValue(parsed.codigo);
      setIsEditandoIncidenciaMes(false);
    }
  }, [isIncidenceModalOpen, datosOperativos?.numero_incidencia]);

  useEffect(() => {
    if (isFolioModalOpen) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = 'visible';
    }
    return () => {
      document.body.style.overflow = 'visible';
    };
  }, [isFolioModalOpen]);

  // Copiar al portapapeles con toast de confirmación estilo SweetAlert2
  const copiarAlPortapapeles = (texto, tipo = 'Folio') => {
    if (!texto) return;
    navigator.clipboard.writeText(texto);
    Swal.fire({
      toast: true,
      position: 'top-end',
      icon: 'success',
      title: `${tipo} copiado: ${texto}`,
      showConfirmButton: false,
      timer: 1800,
      timerProgressBar: true
    });
  };

  // Formateador limpio para el banner superior: si no tiene hora real registrada evita el "00:00"
  const formatearFechaHoraBanner = (fechaStr) => {
    if (!fechaStr) return null;
    try {
      const f = new Date(fechaStr);
      if (isNaN(f.getTime())) return fechaStr;
      const fechaParte = f.toLocaleDateString('es-MX', { day: '2-digit', month: '2-digit', year: 'numeric' });
      const str = String(fechaStr).trim();
      const esCero = (f.getHours() === 0 && f.getMinutes() === 0) && (str.length <= 10 || str.endsWith('00:00:00') || str.endsWith('00:00'));
      if (esCero) {
        return fechaParte;
      }
      return fechaParte + ', ' + f.toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit' });
    } catch (e) {
      return fechaStr;
    }
  };

  const handleGuardarFolio = async () => {
    if (isLectura) return;
    const codigoLimpio = folioFormValue.trim().toUpperCase();
    if (!codigoLimpio) {
      Swal.fire('Atención', 'Debes ingresar el número de folio.', 'warning');
      return;
    }
    const folioCompleto = codigoLimpio;
    setIsGuardandoFolio(true);
    try {
      const token = getToken();
      const fechaActualIso = new Date().toISOString();
      const currentEstatus = String(datosOperativos.estatus || 'mantenimiento').toLowerCase();
      const estatusToSave = currentEstatus === 'percance' ? 'percance' : 'mantenimiento';
      const response = await fetch(`${API_BASE}/api/unidades/cambiar-estatus`, {
        method: 'POST',
        headers: { 
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({
          numero_eco: selectedOption.replace(/\D/g, '').padStart(3, '0'),
          tipo: tipoTransporte,
          estatus: estatusToSave,
          motivo_estatus: estatusToSave.toUpperCase(),
          folio_mantenimiento: folioCompleto,
          fecha_folio_mantenimiento: fechaActualIso
        })
      });
      const data = await response.json();
      if (response.ok && data.status === 'success') {
        setDatosOperativos(prev => ({
          ...prev,
          estatus: estatusToSave,
          motivo_estatus: estatusToSave.toUpperCase(),
          folio_mantenimiento: folioCompleto,
          fecha_folio_mantenimiento: fechaActualIso
        }));
        setSelectedEstado(estatusToSave);
        setIsFolioModalOpen(false);
        setFolioFormValue('');
        Swal.fire({
          icon: 'success',
          title: estatusToSave === 'percance' ? 'Unidad con Percance' : 'Unidad en Mantenimiento',
          text: `Número de folio: ${folioCompleto}`,
          timer: 1500,
          showConfirmButton: false
        });
        const numeroLimpio = selectedOption.replace(/\D/g, '').padStart(3, '0');
        queryClient.setQueryData(['unidades-list', tipoTransporte], (old = []) =>
          old.map((u) => {
            if (String(u.eco).padStart(3, '0') === numeroLimpio) {
              return {
                ...u,
                estado: estatusToSave,
                estatus: estatusToSave,
                folio_mantenimiento: folioCompleto,
              };
            }
            return u;
          })
        );
        queryClient.invalidateQueries({ queryKey: ['unidades-list', tipoTransporte] });
        queryClient.invalidateQueries({ queryKey: ['conteo-unidades-global'] });
        queryClient.invalidateQueries({ queryKey: ['unidad-detalle-mantenimiento', tipoTransporte, numeroLimpio] });
        queryClient.invalidateQueries({ queryKey: ['historial-mantenimiento'] });
        queryClient.invalidateQueries({ queryKey: ['historial-folios'] });
        queryClient.invalidateQueries({ queryKey: ['auditoria-folios-global'] });
        if (typeof BroadcastChannel !== 'undefined') {
          try {
            const bc = new BroadcastChannel('unidades_estatus_channel');
            bc.postMessage({ tipo: 'CAMBIO_ESTATUS', tipoTransporte, eco: numeroLimpio, estatus: estatusToSave });
            bc.close();
          } catch (e) {
            console.error('Error al emitir por BroadcastChannel:', e);
          }
        }
      } else {
        Swal.fire('Error', data.message || 'Error al asignar el folio', 'error');
      }
    } catch (error) {
      Swal.fire('Error', 'Error de red al asignar el folio', 'error');
    } finally {
      setIsGuardandoFolio(false);
    }
  };

  const handleGuardarIncidencia = async () => {
    if (isLectura) return;
    if (!fallaFormValue.trim()) {
      Swal.fire({
        icon: 'warning',
        title: 'Atención',
        text: statusDestinoModal === 'percance' ? 'La descripción del percance es obligatoria.' : 'La falla reportada es obligatoria.',
        customClass: { container: '!z-[100000]' }
      });
      return;
    }
    
    setIsGuardandoIncidencia(true);
    try {
      const token = getToken();
      const currentEstatus = String(statusDestinoModal || datosOperativos.estatus || 'mantenimiento').toLowerCase();
      const estatusFinal = currentEstatus === 'percance' ? 'percance' : 'mantenimiento';
      const codigoIncidenciaLimpio = incidenciaFormValue.trim().toUpperCase();
      const incidenciaCompleta = codigoIncidenciaLimpio ? `${incidenciaMesPrefijo}-${codigoIncidenciaLimpio}` : null;

      const response = await fetch(`${API_BASE}/api/unidades/cambiar-estatus`, {
        method: 'POST',
        headers: { 
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({
          numero_eco: selectedOption.replace(/\D/g, '').padStart(3, '0'),
          tipo: tipoTransporte,
          estatus: estatusFinal,
          motivo_estatus: estatusFinal.toUpperCase(),
          numero_incidencia: incidenciaCompleta,
          falla_reportada: fallaFormValue.trim() || null,
          folio_mantenimiento: null,
          fecha_folio_mantenimiento: null
        })
      });
      const data = await response.json();
      if (response.ok && (data.status === 'success' || data.success)) {
        const hasIncidencia = !!incidenciaCompleta;
        
        setDatosOperativos(prev => ({
          ...prev,
          estatus: estatusFinal,
          motivo_estatus: estatusFinal.toUpperCase(),
          numero_incidencia: incidenciaCompleta,
          falla_reportada: fallaFormValue.trim(),
          folio_mantenimiento: null,
          fecha_folio_mantenimiento: null
        }));
        setSelectedEstado(estatusFinal);
        setIsIncidenceModalOpen(false);
        setIncidenciaFormValue('');
        setFallaFormValue('');
        
        await Swal.fire({
          icon: 'success',
          title: estatusFinal === 'percance' ? 'Unidad con Percance' : 'Unidad en Mantenimiento',
          text: hasIncidencia 
            ? `Número de incidencia (${incidenciaCompleta}) asignado con éxito.`
            : (estatusFinal === 'percance' ? 'La unidad se ha registrado con percance.' : 'La unidad se ha enviado a mantenimiento.'),
          timer: 1500,
          showConfirmButton: false
        });
        const numeroLimpio = selectedOption.replace(/\D/g, '').padStart(3, '0');
        queryClient.setQueryData(['unidades-list', tipoTransporte], (old = []) =>
          old.map((u) => {
            if (String(u.eco).padStart(3, '0') === numeroLimpio) {
              return {
                ...u,
                estado: estatusFinal,
                estatus: estatusFinal,
                motivo_estatus: estatusFinal.toUpperCase(),
                numero_incidencia: incidenciaCompleta,
                falla_reportada: fallaFormValue.trim(),
                folio_mantenimiento: null,
                fecha_folio_mantenimiento: null,
                nombre_conductor: 'No reportado hoy',
                ruta: 'Sin ruta',
                tarjeton: '',
              };
            }
            return u;
          })
        );
        queryClient.invalidateQueries({ queryKey: ['unidades-list', tipoTransporte] });
        queryClient.invalidateQueries({ queryKey: ['conteo-unidades-global'] });
        queryClient.invalidateQueries({ queryKey: ['unidad-detalle-mantenimiento', tipoTransporte, numeroLimpio] });
        queryClient.invalidateQueries({ queryKey: ['historial-mantenimiento'] });
        queryClient.invalidateQueries({ queryKey: ['historial-folios'] });
        queryClient.invalidateQueries({ queryKey: ['auditoria-folios-global'] });
        if (typeof BroadcastChannel !== 'undefined') {
          try {
            const bc = new BroadcastChannel('unidades_estatus_channel');
            bc.postMessage({ tipo: 'CAMBIO_ESTATUS', tipoTransporte, eco: numeroLimpio, estatus: estatusFinal });
            bc.close();
          } catch (e) {
            console.error('Error al emitir por BroadcastChannel:', e);
          }
        }

        // Abre el wizard de creación del PDF Automáticamente solo si hay incidencia
        if (hasIncidencia) {
          handleOpenMaintenanceWizard();
        }
      } else {
        Swal.fire('Error', data.message || (estatusFinal === 'percance' ? 'Error al registrar percance' : 'Error al enviar a mantenimiento'), 'error');
      }
    } catch (error) {
      Swal.fire('Error', 'Error de red al procesar la solicitud', 'error');
    } finally {
      setIsGuardandoIncidencia(false);
    }
  };

  const [wizardPrintOnly, setWizardPrintOnly] = useState(false);

  const handleOpenMaintenanceWizard = () => {
    setStatusDestinoModal(String(datosOperativos.estatus || 'mantenimiento').toLowerCase());
    setWizardPrintOnly(false);
    setIsMaintenanceWizardOpen(true);
  };


  const [reemplazoActivo, setReemplazoActivo] = useState(false);
  const [unidadReemplazoSeleccionada, setUnidadReemplazoSeleccionada] = useState(null);
  const [searchReserva, setSearchReserva] = useState('');
  const [rutaTipoSeleccionada, setRutaTipoSeleccionada] = useState('troncales');
  const [reemplazoForm, setReemplazoForm] = useState({
    unidadNuevaEco: '',
    tarjeton: '',
    conductorNombre: '',
    ruta: '',
    corrida: '',
    corridaPerdida: '',
    corridaPerdidaOtro: '',
  });

  // Check List states
  const [showChecklist, setShowChecklist] = useState(false);
  const [hasCompletedChecklist, setHasCompletedChecklist] = useState(false);
  const [viewingChecklist, setViewingChecklist] = useState(false);
  const [isEditingChecklist, setIsEditingChecklist] = useState(false);
  const [recentChecklist, setRecentChecklist] = useState(null);
  const [lightboxDibujo, setLightboxDibujo] = useState(null);
  const [descargandoPDF, setDescargandoPDF] = useState(false);

  // Modal de asignación
  const [modalEstatusOpen, setModalEstatusOpen] = useState(false);
  const [modalEstatusNuevo, setModalEstatusNuevo] = useState(null);
  const [modalEstatusConductor, setModalEstatusConductor] = useState('');
  const [modalEstatusRuta, setModalEstatusRuta] = useState('');
  const [modalEstatusCorrida, setModalEstatusCorrida] = useState('');
  const [modalEstatusConductorDropdown, setModalEstatusConductorDropdown] = useState(false);
  const [modalEstatusRutaDropdown, setModalEstatusRutaDropdown] = useState(false);
  const [isMaintenanceWizardOpen, setIsMaintenanceWizardOpen] = useState(false);
  const [rutasOpciones, setRutasOpciones] = useState([]);

  const modalConductorRef = useRef(null);
  const modalRutaRef = useRef(null);
  const unitSelectorsRef = useRef(null);

  const configActual = transportModules.find((m) => m.id === tipoTransporte);


  // Cerrar dropdowns del modal y selectores de unidad
  useEffect(() => {
    const handleClickOutside = (e) => {
      if (modalConductorRef.current && !modalConductorRef.current.contains(e.target)) {
        setModalEstatusConductorDropdown(false);
      }
      if (modalRutaRef.current && !modalRutaRef.current.contains(e.target)) {
        setModalEstatusRutaDropdown(false);
      }
      if (unitSelectorsRef.current && !unitSelectorsRef.current.contains(e.target)) {
        setOpenDropdown(null);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // ── Conductores (React Query) ──
  const { data: dbConductores = [] } = useQuery({
    queryKey: ['mantenimiento-conductores'],
    queryFn: async () => {
      const token = getToken();
      if (!token) return [];
      const res = await fetch(`${API_BASE}/api/conductores`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) return [];
      const data = await res.json();
      return Array.isArray(data)
        ? data.map((c) => ({
            id: c.tarjeton,
            tarjeton: c.tarjeton,
            nombre: c.nombre,
            estado_servicio: c.estado_servicio,
          }))
        : [];
    },
    staleTime: 30 * 60 * 1000,
  });

  // ── Rutas ──
  const { data: _rutasData } = useQuery({
    queryKey: ['mantenimiento-rutas'],
    queryFn: async () => {
      const token = getToken();
      const res = await fetch(`${API_BASE}/api/despacho/rutas`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) return { troncales: [], alimentadoras: [] };
      return res.json();
    },
    staleTime: 30 * 60 * 1000,
    enabled: !!configActual,
  });

  useEffect(() => {
    if (!_rutasData) return;
    if (configActual?.id === 'urbanuss') {
      setRutasOpciones(_rutasData.troncales || []);
    } else {
      setRutasOpciones(_rutasData.alimentadoras || []);
    }
  }, [_rutasData, configActual]);

  const isTroncal = configActual?.id === 'urbanuss';

  const conductoresDisponibles = dbConductores.filter((c) => {
    if (c.estado_servicio !== 'disponible' && c.estado_servicio !== 'falta') return false;
    if (isTroncal) {
      return c.tipo_tarjeton === 'C';
    } else {
      return c.tipo_tarjeton === 'B' || c.tipo_tarjeton === 'C';
    }
  });

  const conductoresSoloDisponibles = dbConductores.filter((c) => {
    if (c.estado_servicio !== 'disponible') return false;
    if (isTroncal) {
      return c.tipo_tarjeton === 'C';
    } else {
      return c.tipo_tarjeton === 'B' || c.tipo_tarjeton === 'C';
    }
  });

  const rutaOptionsByType = useMemo(() => ({
    troncales: _rutasData?.troncales || [],
    alimentadoras: _rutasData?.alimentadoras || [],
  }), [_rutasData]);

  const corridasPerdidasOptions = useMemo(() => [
    '0.5', '1', '1.5', '2', '2.5', '3', '3.5', '4', '4.5', '5', '5.5', '6', '6.5', '7', '7.5', '8', '8.5', '9', '9.5', '10', 'OTRO'
  ], []);



  const mostrarReemplazo = selectedOption && ['mantenimiento', 'reserva', 'percance'].includes(String(selectedEstado || '').toLowerCase());

  // ── Lista de unidades ──
  const fetchUnidades = async () => {
    const token = getToken();
    if (!token) {
      navigate('/');
      return [];
    }
    const respuesta = await fetch(`${API_BASE}/api/unidades/listar/${tipoTransporte}`, {
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
    });
    if (respuesta.status === 401) {
      localStorage.removeItem('token');
      sessionStorage.removeItem('token');
      window.location.href = '/login';
      return [];
    }
    if (!respuesta.ok) throw new Error('Error al obtener la lista de unidades');
    const datos = await respuesta.json();
    return (Array.isArray(datos) ? datos : []).map((u) => ({
      eco: String(u.numero_eco ?? '').padStart(3, '0'),
      tarjeton: String(u.tarjeton ?? '').trim(),
      display: `ECO${String(u.numero_eco ?? '').padStart(3, '0')}`,
      estado: String(u.estatus ?? 'operacion').toLowerCase(),
      desincorporada_itinerario: Boolean(u.desincorporada_itinerario),
    }));
  };

  const { data: unidadesList = [], isLoading: cargandoUnidades } = useQuery({
    queryKey: ['unidades-list', tipoTransporte],
    queryFn: fetchUnidades,
    staleTime: 2000,
    refetchInterval: 4000,
  });

  // Sincronización instantánea de estatus entre módulos y pestañas en tiempo real
  useEffect(() => {
    if (typeof BroadcastChannel === 'undefined') return;
    let bc;
    try {
      bc = new BroadcastChannel('unidades_estatus_channel');
      bc.onmessage = (event) => {
        if (event.data?.tipo === 'CAMBIO_ESTATUS') {
          queryClient.invalidateQueries({ queryKey: ['unidades-list', tipoTransporte] });
          queryClient.invalidateQueries({ queryKey: ['conteo-unidades-global'] });
          if (event.data.eco && selectedOption?.includes(event.data.eco)) {
            queryClient.invalidateQueries({ queryKey: ['unidad-detalle-mantenimiento', tipoTransporte, event.data.eco] });
          }
        }
      };
    } catch (e) {
      console.error('Error en listener de BroadcastChannel:', e);
    }
    return () => {
      if (bc) bc.close();
    };
  }, [queryClient, tipoTransporte, selectedOption]);

  // ── Prefetch de detalles ──
  useEffect(() => {
    if (!unidadesList.length) return;
    const token = getToken();
    if (!token) return;
    const unidadesAPrecalentar = unidadesList.slice(0, 30);
    unidadesAPrecalentar.forEach((u) => {
      queryClient.prefetchQuery({
        queryKey: ['unidad-detalle-mantenimiento', tipoTransporte, u.eco],
        queryFn: async () => {
          const res = await fetch(
            `${API_BASE}/api/unidades/detalle/${tipoTransporte}/${u.eco}`,
            { headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' } }
          );
          if (!res.ok) return null;
          return res.json();
        },
        staleTime: 30 * 1000,
      });
    });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [unidadesList, tipoTransporte]);

  const unidadesPorEstado = (estado) => (unidadesList || []).filter((u) => {
    if (estado === 'operacion') {
      return (u.estado || '').toLowerCase() === 'operacion' && !u.desincorporada_itinerario;
    }
    if (estado === 'desinc_itinerario') {
      return Boolean(u.desincorporada_itinerario);
    }
    return (u.estado || '').toLowerCase() === estado.toLowerCase() && !u.desincorporada_itinerario;
  });
  const unidadesReserva = unidadesPorEstado('reserva');

  const unidadesReservaFiltradas = useMemo(() => {
    const filtro = searchReserva.trim().toLowerCase();
    if (!filtro) return unidadesReserva;
    return unidadesReserva.filter((u) =>
      `${u.display} ${u.eco} ${u.tarjeton}`.toLowerCase().includes(filtro) || u.tarjeton.toLowerCase().includes(filtro)
    );
  }, [searchReserva, unidadesReserva]);


  const getConductorDisplay = () => {
    const val = datosOperativos.conductor;
    if (!val || val === 'Sin conductor') return 'No asignado';
    const isNum = !isNaN(val) && String(val).trim() !== '';
    if (isNum) {
      const found = CONDUCTORES.find((c) => c.id === Number(val));
      if (found) return found.nombre;
    }
    return val;
  };

  const handleToggleReemplazo = () => {
    const nuevoEstado = !reemplazoActivo;
    setReemplazoActivo(nuevoEstado);
    if (nuevoEstado) {
      setRutaTipoSeleccionada(configActual?.id === 'urbanuss' ? 'troncales' : 'alimentadoras');
      setReemplazoForm((prev) => ({
        ...prev,
        unidadNuevaEco: '',
        tarjeton: datosOperativos.tarjeton || '',
        conductorNombre: getConductorDisplay() || '',
        ruta: datosOperativos.ruta || '',
        corrida: datosOperativos.corrida || '',
        corridaPerdida: datosOperativos.corridasPerdidas || '',
        corridaPerdidaOtro: datosOperativos.corridaPerdidaOtro || '',
      }));
    }
  };

  const handleSelectReservaUnit = (unidad) => {
    setUnidadReemplazoSeleccionada(unidad);
    setReemplazoForm((prev) => ({
      ...prev,
      unidadNuevaEco: unidad.display || `ECO${String(unidad.eco).padStart(3, '0')}`,
    }));
  };

  const handleTarjetonSelect = (tarjeton) => {
    const conductor = conductoresSoloDisponibles.find((c) => c.tarjeton === tarjeton);
    setReemplazoForm((prev) => ({
      ...prev,
      tarjeton,
      conductorNombre: conductor ? conductor.nombre : prev.conductorNombre,
    }));
  };

  const handleApplyReplacement = () => {
    if (!reemplazoForm.unidadNuevaEco || !reemplazoForm.tarjeton || !reemplazoForm.ruta) {
      Swal.fire({
        icon: 'warning',
        title: 'Datos incompletos',
        text: 'Selecciona unidad en reserva, tarjetón disponible y ruta.',
        confirmButtonColor: '#601a2a',
      });
      return;
    }

    setDatosOperativos((prev) => ({
      ...prev,
      conductor: reemplazoForm.conductorNombre || prev.conductor,
      tarjeton: reemplazoForm.tarjeton,
      ruta: reemplazoForm.ruta,
      corrida: reemplazoForm.corrida,
      corridasPerdidas: reemplazoForm.corridaPerdida,
      corridaPerdidaOtro: reemplazoForm.corridaPerdidaOtro,
    }));
    setSelectedOption(reemplazoForm.unidadNuevaEco);
    setUnidadReemplazoSeleccionada(null);
    setReemplazoActivo(false);
    Swal.fire({
      icon: 'success',
      title: 'Reemplazo aplicado',
      text: `La unidad original se reemplazó por ${reemplazoForm.unidadNuevaEco}.`,
      confirmButtonColor: '#6b1d33',
    });
  };

  const handleRutaTipoChange = (tipo) => {
    setRutaTipoSeleccionada(tipo);
    setReemplazoForm((prev) => ({ ...prev, ruta: '' }));
  };

  const handleCorridaPerdidaChange = (value) => {
    setReemplazoForm((prev) => ({
      ...prev,
      corridaPerdida: value,
      corridaPerdidaOtro: value === 'OTRO' ? prev.corridaPerdidaOtro : '',
    }));
  };

  const checkHistory = async (ecoNumber) => {
    try {
      const token = getToken();
      if (!token) return;
      const today = getFechaActualLocal();
      const res = await fetch(`${API_BASE}/api/checklists?period=daily&date=${today}&economico=${ecoNumber}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const data = await res.json();
        if (data.checklists && data.checklists.length > 0) {
          setHasCompletedChecklist(true);
          setRecentChecklist(data.checklists[0]);
        } else {
          setHasCompletedChecklist(false);
          setRecentChecklist(null);
        }
      }
    } catch (e) {
      console.error('Error al revisar historial', e);
    }
  };

  useEffect(() => {
    setHasCompletedChecklist(false);
    setShowChecklist(false);
    setViewingChecklist(false);

    if (selectedOption) {
      const ecoNum = selectedOption.replace(/\D/g, '');
      if (ecoNum) checkHistory(ecoNum);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedOption]);

  const handleHacerCheckList = () => setShowChecklist(true);
  const handleRevisarCheckList = () => {
    if (recentChecklist) setViewingChecklist(prev => !prev);
  };

  // ── Seleccionar unidad ──
  const handleSelectUnit = async (unidad) => {
    const unidadSeleccionada =
      typeof unidad === 'object' && unidad !== null
        ? unidad
        : unidadesList.find(
            (item) =>
              item.display === unidad ||
              item.eco === unidad ||
              String(item.tarjeton ?? '').trim() === String(unidad ?? '').trim()
          ) || null;

    const ecoSeleccionado = unidadSeleccionada
      ? formatearEco(unidadSeleccionada.eco)
      : formatearEco(extraerNumeroEco(unidad));

    let estadoInicial = null;
    if (unidadSeleccionada?.desincorporada_itinerario) {
      estadoInicial = 'desinc_itinerario';
    } else if (unidadSeleccionada) {
      estadoInicial = unidadSeleccionada.estado;
    }

    setSelectedOption(ecoSeleccionado);
    setSelectedEstado(estadoInicial);
    setOpenDropdown(null);
    setCargandoDatos(true);

    const numeroLimpio = unidadSeleccionada
      ? String(unidadSeleccionada.eco).padStart(3, '0')
      : extraerNumeroEco(ecoSeleccionado);

    try {
      const token = getToken();
      if (!token) {
        navigate('/');
        return;
      }

      const url = `${API_BASE}/api/unidades/detalle/${tipoTransporte}/${numeroLimpio}`;
      const resultado = await queryClient.fetchQuery({
        queryKey: ['unidad-detalle-mantenimiento', tipoTransporte, numeroLimpio],
        queryFn: async () => {
          const res = await fetch(url, {
            headers: {
              Authorization: `Bearer ${token}`,
              'Content-Type': 'application/json',
            },
          });
          if (!res.ok) throw new Error('Error en peticion');
          return res.json();
        },
        staleTime: 0,
        cacheTime: 0,
      });

      if (resultado.status === 'success') {
        const isDesincItin = Boolean(resultado.desincorporada_itinerario ?? unidadSeleccionada?.desincorporada_itinerario);
        const horaDespacho = resultado.hora_real_salida_patio || resultado.hora_salida_patio || resultado.acople || null;
        setDatosOperativos({
          conductor: resultado.conductor || 'No reportado hoy',
          ruta: resultado.ruta || 'Sin ruta',
          corrida: resultado.corrida || resultado.corridas || '',
          tarjeton: resultado.tarjeton || '',
          estatus: resultado.estatus || unidadSeleccionada?.estado || 'operacion',
          motivo_estatus: resultado.motivo_estatus || null,
          horaRealSalidaPatio: resultado.hora_real_salida_patio || null,
          horaSalidaPatio: resultado.hora_salida_patio || null,
          horaDespacho,
          folio_mantenimiento: resultado.folio_mantenimiento || null,
          numero_incidencia: resultado.numero_incidencia || null,
          fecha_folio_mantenimiento: resultado.fecha_folio_mantenimiento || null,
          fecha_registro: resultado.fecha_registro || null,
          falla_reportada: resultado.falla_reportada || null,
          diagnostico: resultado.diagnostico || null,
          firma_base64: resultado.firma_base64 || null,
          kilometraje: resultado.kilometraje || null,
          mantenimiento_conductor: resultado.mantenimiento_conductor || null,
          mantenimiento_tarjeton: resultado.mantenimiento_tarjeton || null,
          mantenimiento_ruta: resultado.mantenimiento_ruta || null,
          mantenimiento_corrida: resultado.mantenimiento_corrida || null,
          mantenimiento_kilometraje: resultado.mantenimiento_kilometraje || null,
          desincorporada_itinerario: isDesincItin,
        });
        setSelectedEstado(isDesincItin ? 'desinc_itinerario' : (resultado.estatus || unidadSeleccionada?.estado || 'operacion'));
      } else {
        setDatosOperativos({
          conductor: 'No reportado hoy',
          ruta: 'Sin ruta',
          corrida: '',
          tarjeton: '',
          estatus: 'operacion',
          motivo_estatus: null,
          horaRealSalidaPatio: null,
          horaSalidaPatio: null,
          horaDespacho: null,
        });
      }
    } catch (error) {
      console.error('Error detallado en la petición:', error.message, error.stack);
      setDatosOperativos({
        conductor: 'Error de conexión',
        ruta: 'No se pudo obtener',
        tarjeton: '',
        estatus: 'operacion',
        motivo_estatus: null,
        horaRealSalidaPatio: null,
      });
    } finally {
      setCargandoDatos(false);
    }
  };

  // ── Efecto para eco desde query string ──
  useEffect(() => {
    const ecoDesdeRuta = searchParams.get('eco');
    if (!ecoDesdeRuta || !unidadesList.length) return;

    const normalizarNumeroEco = (valor) => {
      const digitos = String(valor ?? '').trim().toUpperCase().match(/\d+/)?.[0] ?? '';
      return digitos.padStart(3, '0');
    };

    const ecoNormalizado = normalizarNumeroEco(ecoDesdeRuta);
    const unidadEncontrada = unidadesList.find(
      (unidad) => unidad.eco === ecoNormalizado || unidad.display === formatearEco(ecoNormalizado)
    );

    if (unidadEncontrada && selectedOption !== unidadEncontrada.display) {
      handleSelectUnit(unidadEncontrada);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams, unidadesList]);

  // ── Cambio de estatus (Movilidad y Estatus) ──
  const handleCambiarEstatus = async (nuevoEstatus) => {
    if (isLectura) {
      Swal.fire({ icon: 'error', title: 'Acceso Denegado', text: 'No tienes permisos para modificar estatus.' });
      return;
    }
    if (!selectedOption) return;

    const currentEstatus = String(datosOperativos.estatus || '').toLowerCase();
    const esMismoEstatus = currentEstatus === nuevoEstatus;

    // En el módulo de mantenimiento no se permite enviar directamente a operación
    if (nuevoEstatus === 'operacion') {
      Swal.fire({
        icon: 'warning',
        title: 'Operación no permitida',
        text: 'No es posible enviar una unidad a Operación directamente desde el módulo de Mantenimiento.',
      });
      return;
    }

    // Si es el mismo estatus, SOLO permitimos si es 'mantenimiento' o 'percance' para actualizar el motivo o folio
    if (esMismoEstatus && nuevoEstatus !== 'mantenimiento' && nuevoEstatus !== 'percance') {
      return;
    }

    let payloadUpdate = {
      numero_eco: null,
      tipo: tipoTransporte,
      estatus: nuevoEstatus,
      motivo_estatus: null,
    };

    // Determinar si requiere motivo (reserva, mantenimiento, percance o actualización de motivo)
    const requiereMotivo = nuevoEstatus === 'reserva' || nuevoEstatus === 'mantenimiento' || nuevoEstatus === 'percance' || esMismoEstatus;

    let motivoCapturado = null;

    if (requiereMotivo) {
      // Configurar el Swal para seleccionar motivo (el mismo código existente)

      if (nuevoEstatus === 'mantenimiento' || nuevoEstatus === 'percance') {
        setStatusDestinoModal(nuevoEstatus);
        setIsIncidenceModalOpen(true);
        return; // Salimos, el Incidence Modal se encargará de hacer la petición al guardar
      } else {
      const motivosPredefinidos = [
        'FALTA DE OPERADOR',
        'MANTENIMIENTO',
        'ACCIDENTE',
        'FALTA DE COMBUSTIBLE',
        'CONDICIONES CLIMATICAS',
        'DESVIO OPERACIONAL',
        'VERIFICACIÓN',
        'OTRO'
      ];

      const swalOptions = {
        title: esMismoEstatus ? 'Actualizar motivo de Mantenimiento' : '¿Cambiar Estatus?',
        text: esMismoEstatus
          ? `La unidad ${selectedOption} ya está en MANTENIMIENTO. Puedes actualizar el motivo.`
          : `¿Seguro que deseas mover la unidad ${selectedOption} a ${nuevoEstatus.toUpperCase()}?`,
        icon: 'question',
        showCancelButton: true,
        confirmButtonColor: '#6b1d33',
        cancelButtonColor: '#9ca3af',
        confirmButtonText: 'Sí, cambiar',
        cancelButtonText: 'Cancelar',
        html: `
          <div style="text-align: left; margin-top: 0.5rem; position: relative;">
            <label style="display: block; font-weight: 600; font-size: 0.88rem; color: #374151; margin-bottom: 0.5rem;">
              Seleccione el motivo de ${nuevoEstatus.toUpperCase()}:
            </label>
            
            <div style="position: relative;">
              <button type="button" id="swal-motivo-trigger" style="display: flex; align-items: center; justify-content: space-between; width: 100%; height: 44px; padding: 0 1rem; background: #ffffff; border: 1.5px solid #e5e7eb; border-radius: 8px; font-size: 0.88rem; font-weight: 700; color: #1f2937; cursor: pointer; outline: none; transition: all 0.2s ease;">
                <span id="swal-motivo-trigger-text" style="text-transform: uppercase; color: #6b7280;">Seleccionar motivo</span>
                <svg id="swal-motivo-arrow" style="width: 16px; height: 16px; color: #6b1d33; transition: transform 0.2s ease;" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M7 10l5 5 5-5H7z" />
                </svg>
              </button>

              <div id="swal-motivo-menu" style="display: none; position: absolute; top: calc(100% + 4px); left: 0; right: 0; background: #ffffff; border: 1.5px solid #e5e7eb; border-radius: 8px; box-shadow: 0 10px 15px -3px rgba(0, 0, 0, 0.1), 0 4px 6px -2px rgba(0, 0, 0, 0.05); z-index: 9999; max-height: 180px; overflow-y: auto;">
                ${motivosPredefinidos.map(m => `
                  <div class="swal-motivo-item" data-value="${m}" style="padding: 0.75rem 1rem; font-size: 0.88rem; font-weight: 600; color: #4b5563; cursor: pointer; border-bottom: 1px solid #f3f4f6; transition: background-color 0.2s ease, color 0.2s ease;">
                    ${m}
                  </div>
                `).join('')}
              </div>
            </div>
            <input type="hidden" id="swal-motivo-hidden" value="" />

            <div id="swal-motivo-custom-container" style="display: none; margin-top: 0.75rem;">
              <textarea id="swal-motivo-textarea" class="swal2-textarea" placeholder="Escribe el motivo detallado..." maxlength="70" style="width: 100%; height: 60px; margin: 0; border-radius: 8px; font-size: 0.88rem; resize: none; border: 1.5px solid #e5e7eb; padding: 0.6rem 0.8rem;"></textarea>
              <div id="swal-motivo-counter" style="text-align: right; font-size: 10px; font-weight: 500; color: #9ca3af; margin-top: 4px;">0/70</div>
            </div>
          </div>
        `,
        didOpen: () => {
          const popup = Swal.getPopup();
          if (popup) popup.style.overflow = 'visible';

          const htmlContainer = Swal.getHtmlContainer();
          if (htmlContainer) {
            htmlContainer.style.overflow = 'visible';
            htmlContainer.style.position = 'relative';
            htmlContainer.style.zIndex = '100';
          }

          const actions = Swal.getActions();
          if (actions) {
            actions.style.position = 'relative';
            actions.style.zIndex = '1';
          }

          const trigger = document.getElementById('swal-motivo-trigger');
          const triggerText = document.getElementById('swal-motivo-trigger-text');
          const arrow = document.getElementById('swal-motivo-arrow');
          const menu = document.getElementById('swal-motivo-menu');
          const hiddenInput = document.getElementById('swal-motivo-hidden');
          const customContainer = document.getElementById('swal-motivo-custom-container');
          const textarea = document.getElementById('swal-motivo-textarea');
          const counter = document.getElementById('swal-motivo-counter');

          let isOpen = false;

          const toggleMenu = () => {
            isOpen = !isOpen;
            if (menu) menu.style.display = isOpen ? 'block' : 'none';
            if (arrow) arrow.style.transform = isOpen ? 'rotate(180deg)' : 'rotate(0deg)';
            if (trigger) trigger.style.borderColor = isOpen ? '#6b1d33' : '#e5e7eb';
          };

          if (trigger) {
            trigger.addEventListener('click', (e) => {
              e.stopPropagation();
              toggleMenu();
            });
          }

          const items = document.querySelectorAll('.swal-motivo-item');
          items.forEach(item => {
            item.addEventListener('mouseenter', () => {
              item.style.background = '#f9fafb';
              item.style.color = '#1f2937';
            });
            item.addEventListener('mouseleave', () => {
              item.style.background = 'none';
              item.style.color = '#4b5563';
            });
            item.addEventListener('click', (e) => {
              e.stopPropagation();
              const val = item.getAttribute('data-value');
              if (hiddenInput) hiddenInput.value = val;
              if (triggerText) {
                triggerText.innerText = val;
                triggerText.style.color = '#1f2937';
              }
              
              toggleMenu();

              if (val === 'OTRO') {
                if (customContainer) customContainer.style.display = 'block';
                if (textarea) textarea.focus();
              } else {
                if (customContainer) customContainer.style.display = 'none';
                if (textarea) textarea.value = '';
              }
            });
          });

          document.addEventListener('click', (e) => {
            if (isOpen && menu && trigger && !menu.contains(e.target) && !trigger.contains(e.target)) {
              isOpen = false;
              menu.style.display = 'none';
              if (arrow) arrow.style.transform = 'rotate(0deg)';
              if (trigger) trigger.style.borderColor = '#e5e7eb';
            }
          });

          if (textarea) {
            textarea.addEventListener('input', () => {
              const len = textarea.value.length;
              if (counter) {
                counter.innerText = `${len}/70`;
                counter.style.color = len >= 70 ? '#ef4444' : '#9ca3af';
              }
            });
          }
        },
        preConfirm: () => {
          const hiddenInput = document.getElementById('swal-motivo-hidden');
          const textarea = document.getElementById('swal-motivo-textarea');

          const val = hiddenInput ? hiddenInput.value : '';
          if (!val) {
            Swal.showValidationMessage('Debe seleccionar un motivo.');
            return false;
          }

          if (val === 'OTRO') {
            const customVal = textarea ? textarea.value.trim() : '';
            if (!customVal) {
              Swal.showValidationMessage('Por favor escriba el motivo en el cuadro de texto.');
              return false;
            }
            return customVal;
          }

          return val;
        }
      };

      const confirmacion = await Swal.fire(swalOptions);
      if (!confirmacion.isConfirmed) return;
      motivoCapturado = confirmacion.value || null;
      }
    }

    // Si es mismo estatus, mantener el estatus actual en el payload
    if (esMismoEstatus) {
      payloadUpdate.estatus = datosOperativos.estatus;
    }
    payloadUpdate.motivo_estatus = motivoCapturado;

    setCambiandoEstatus(true);
    try {
      const token = getToken();
      const matchNumeros = selectedOption.match(/\d+/);
      const numeroLimpio = matchNumeros ? String(matchNumeros[0]).padStart(3, '0') : '';

      const response = await fetch(`${API_BASE}/api/unidades/cambiar-estatus`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          ...payloadUpdate,
          numero_eco: numeroLimpio,
        }),
      });

      const result = await response.json();

      if (response.ok && result.status === 'success') {
        Swal.fire({
          icon: 'success',
          title: 'Estatus Actualizado',
          text: `La unidad ${selectedOption} ahora está en ${payloadUpdate.estatus.toUpperCase()}${payloadUpdate.motivo_estatus ? ` (Motivo: ${payloadUpdate.motivo_estatus})` : ''}`,
          confirmButtonColor: '#c5a059',
          timer: 2000,
          showConfirmButton: false,
        });

        setDatosOperativos((prev) => {
          const isClearFields = ['reserva', 'mantenimiento', 'percance'].includes(payloadUpdate.estatus);
          return {
            ...prev,
            estatus: payloadUpdate.estatus,
            motivo_estatus: payloadUpdate.motivo_estatus || null, // <-- NUEVO: actualizar motivo
            conductor: isClearFields ? 'No reportado hoy' : prev.conductor,
            ruta: isClearFields ? 'Sin ruta' : prev.ruta,
            tarjeton: isClearFields ? '' : prev.tarjeton,
          };
        });
        setSelectedEstado(payloadUpdate.estatus);
        // fetchConductores(); // si es necesario

        // Actualizar cachés
        queryClient.setQueryData(['unidad-detalle-mantenimiento', tipoTransporte, numeroLimpio], (old) => {
          if (!old) return old;
          const isClearFields = ['reserva', 'mantenimiento', 'percance'].includes(payloadUpdate.estatus);
          return {
            ...old,
            estatus: payloadUpdate.estatus,
            motivo_estatus: payloadUpdate.motivo_estatus || null,
            conductor: isClearFields ? 'No reportado hoy' : old.conductor,
            ruta: isClearFields ? 'Sin ruta' : old.ruta,
            tarjeton: isClearFields ? '' : old.tarjeton,
            asignado: true,
          };
        });

        queryClient.setQueryData(['unidades-list', tipoTransporte], (old = []) =>
          old.map((u) => {
            if (String(u.eco).padStart(3, '0') === numeroLimpio) {
              const isClearFields = ['reserva', 'mantenimiento', 'percance'].includes(payloadUpdate.estatus);
              return {
                ...u,
                estado: payloadUpdate.estatus,
                estatus: payloadUpdate.estatus,
                motivo_estatus: payloadUpdate.motivo_estatus || null,
                nombre_conductor: isClearFields ? 'No reportado hoy' : u.nombre_conductor,
                ruta: isClearFields ? 'Sin ruta' : u.ruta,
                tarjeton: isClearFields ? '' : u.tarjeton,
              };
            }
            return u;
          })
        );

        queryClient.invalidateQueries({ queryKey: ['unidades-list', tipoTransporte] });
        queryClient.invalidateQueries({ queryKey: ['conteo-unidades-global'] });
        queryClient.invalidateQueries({ queryKey: ['unidad-detalle-mantenimiento', tipoTransporte, numeroLimpio] });
        queryClient.invalidateQueries({ queryKey: ['historial-mantenimiento'] });
        queryClient.invalidateQueries({ queryKey: ['historial-folios'] });
        queryClient.invalidateQueries({ queryKey: ['auditoria-folios-global'] });
        if (typeof BroadcastChannel !== 'undefined') {
          try {
            const bc = new BroadcastChannel('unidades_estatus_channel');
            bc.postMessage({ tipo: 'CAMBIO_ESTATUS', tipoTransporte, eco: numeroLimpio, estatus: payloadUpdate.estatus });
            bc.close();
          } catch (e) {
            console.error('Error al emitir por BroadcastChannel:', e);
          }
        }
      } else {
        Swal.fire({ icon: 'error', title: 'Error', text: result.message || 'No se pudo cambiar el estatus', confirmButtonColor: '#601a2a' });
      }
    } catch (error) {
      Swal.fire({ icon: 'error', title: 'Error', text: 'Problema de conexión al servidor', confirmButtonColor: '#601a2a' });
    } finally {
      setCambiandoEstatus(false);
    }
  };

  const confirmModalEstatus = async () => {
    if (!modalEstatusConductor || !modalEstatusRuta) return;

    setModalEstatusOpen(false);
    setCambiandoEstatus(true);
    const matchNumeros = selectedOption.match(/\d+/);
    const numeroLimpio = matchNumeros ? String(matchNumeros[0]).padStart(3, '0') : '';

    const foundConductor = (conductoresDisponibles || dbConductores || []).find((c) => c.id.toString() === modalEstatusConductor);

    let payloadUpdate = {
      numero_eco: numeroLimpio,
      tipo: tipoTransporte,
      estatus: modalEstatusNuevo,
      motivo_estatus: null,
      nombre_conductor: foundConductor ? foundConductor.nombre : '',
      numero_tarjeton: modalEstatusConductor,
      ruta: modalEstatusRuta,
      corrida: modalEstatusCorrida,
      cambio_unidad_activo: reemplazoActivo ? 1 : 0,
    };

    try {
      const res = await fetch(`${API_BASE}/api/unidades/cambiar-estatus`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${getToken()}`,
        },
        body: JSON.stringify(payloadUpdate),
      });

      const data = await res.json();
      if (res.ok && (data.success || data.status === 'success')) {
        Swal.fire({
          icon: 'success',
          title: 'Estatus Actualizado',
          text: 'La unidad cambió a operación.',
          timer: 2000,
          showConfirmButton: false,
        });

        setDatosOperativos((prev) => ({
          ...prev,
          estatus: modalEstatusNuevo,
          conductor: foundConductor ? foundConductor.nombre : (data.conductor_asignado || prev.conductor),
          ruta: modalEstatusRuta || data.ruta_asignada || prev.ruta,
          tarjeton: modalEstatusConductor || data.tarjeton || prev.tarjeton,
          corrida: modalEstatusCorrida || data.corridas || prev.corrida,
          motivo_estatus: null, // <-- NUEVO: al pasar a operación, limpiar motivo
        }));
        setSelectedEstado(modalEstatusNuevo);
        // fetchConductores();

        queryClient.setQueryData(['unidad-detalle-mantenimiento', tipoTransporte, numeroLimpio], (old) => {
          if (!old) return old;
          return {
            ...old,
            estatus: modalEstatusNuevo,
            motivo_estatus: null,
            conductor: foundConductor ? foundConductor.nombre : (data.conductor_asignado || old.conductor),
            ruta: modalEstatusRuta || data.ruta_asignada || old.ruta,
            tarjeton: modalEstatusConductor || data.tarjeton || old.tarjeton,
            corrida: modalEstatusCorrida || data.corridas || old.corrida,
            asignado: true,
          };
        });

        queryClient.setQueryData(['unidades-list', tipoTransporte], (old = []) =>
          old.map((u) => {
            if (String(u.eco).padStart(3, '0') === numeroLimpio) {
              return {
                ...u,
                estado: modalEstatusNuevo,
                estatus: modalEstatusNuevo,
                motivo_estatus: null,
                nombre_conductor: foundConductor ? foundConductor.nombre : (data.conductor_asignado || u.nombre_conductor),
                ruta: modalEstatusRuta || data.ruta_asignada || u.ruta,
                tarjeton: modalEstatusConductor || data.tarjeton || u.tarjeton,
                corridas: modalEstatusCorrida || data.corridas || u.corridas,
              };
            }
            return u;
          })
        );

        queryClient.invalidateQueries({ queryKey: ['unidades-list', tipoTransporte] });
        queryClient.invalidateQueries({ queryKey: ['conteo-unidades-global'] });
        queryClient.invalidateQueries({ queryKey: ['unidad-detalle-mantenimiento', tipoTransporte, numeroLimpio] });
        queryClient.invalidateQueries({ queryKey: ['historial-mantenimiento'] });
        queryClient.invalidateQueries({ queryKey: ['historial-folios'] });
        queryClient.invalidateQueries({ queryKey: ['auditoria-folios-global'] });
        if (typeof BroadcastChannel !== 'undefined') {
          try {
            const bc = new BroadcastChannel('unidades_estatus_channel');
            bc.postMessage({ tipo: 'CAMBIO_ESTATUS', tipoTransporte, eco: numeroLimpio, estatus: modalEstatusNuevo });
            bc.close();
          } catch (e) {
            console.error('Error al emitir por BroadcastChannel:', e);
          }
        }
      } else {
        Swal.fire('Error', data.message || 'No se pudo cambiar el estatus', 'error');
      }
    } catch (error) {
      console.error(error);
      Swal.fire('Error', 'Error de red al cambiar estatus', 'error');
    } finally {
      setCambiandoEstatus(false);
    }
  };

  if (!configActual) {
    return (
      <div className="p-8">
        Transporte no encontrado. <button onClick={() => navigate(isInspeccion ? '/carga-combustible' : '/mantenimiento')}>Volver</button>
      </div>
    );
  }

  const renderAlertaDias = (fecha) => {
    if (!fecha) return null;
    const dias = Math.floor((Date.now() - new Date(fecha)) / 86400000);
    const alerta = dias > 3;
    return (
      <span
        style={{
          fontSize: '0.7rem',
          fontWeight: 700,
          marginTop: '0.35rem',
          display: 'block',
          color: alerta ? '#ef4444' : '#10b981',
        }}
      >
        {dias === 0 ? 'Hoy' : `Hace ${dias} día${dias > 1 ? 's' : ''}`} {alerta && '⚠️ revisar carga'}
      </span>
    );
  };

  return (
    <div className="layout-container">
      <PantallaCargaAcotma
        visible={cargandoUnidades && unidadesList.length === 0}
        debajoHeader={true}
        mensaje={isInspeccion ? `Cargando unidades ${configActual?.title || ''}...` : `Cargando mantenimiento ${configActual?.title || ''}...`}
        subtitulo="APLICACIÓN DE CONTROL DE TRANSPORTE MASIVO"
      />
      <Header
        title={selectedOption || 'Seleccione Unidad'}
        eyebrow={isInspeccion 
          ? `${configActual.title} / Carga de Combustible — Detalle de Unidad` 
          : `${configActual.title} / Mantenimiento — Detalle de Unidad`}
      />

      <main className="main-content">
        <div className="unit-control-panel">
          <LocalSearchBar 
            unidades={unidadesList} 
            onSelectUnit={handleSelectUnit} 
            moduleName={configActual?.title || 'esta sección'} 
          />
          <div className="unit-control-panel__selectors" ref={unitSelectorsRef}>
            <UnitSelector
              isOpen={openDropdown === 'operacion'}
              setIsOpen={(open) => setOpenDropdown(open ? 'operacion' : null)}
              selectedOption={selectedOption}
              selectedEstado={selectedEstado}
              estado="operacion"
              titulo="Operación"
              unidades={unidadesPorEstado('operacion')}
              cargandoUnidades={cargandoUnidades}
              configActual={configActual}
              onSelectUnit={handleSelectUnit}
            />
            <UnitSelector
              isOpen={openDropdown === 'mantenimiento'}
              setIsOpen={(open) => setOpenDropdown(open ? 'mantenimiento' : null)}
              selectedOption={selectedOption}
              selectedEstado={selectedEstado}
              estado="mantenimiento"
              titulo="Mantenimiento"
              unidades={unidadesPorEstado('mantenimiento')}
              cargandoUnidades={cargandoUnidades}
              configActual={configActual}
              onSelectUnit={handleSelectUnit}
            />
            <UnitSelector
              isOpen={openDropdown === 'reserva'}
              setIsOpen={(open) => setOpenDropdown(open ? 'reserva' : null)}
              selectedOption={selectedOption}
              selectedEstado={selectedEstado}
              estado="reserva"
              titulo="Reserva"
              unidades={unidadesPorEstado('reserva')}
              cargandoUnidades={cargandoUnidades}
              configActual={configActual}
              onSelectUnit={handleSelectUnit}
            />
            <UnitSelector
              isOpen={openDropdown === 'percance'}
              setIsOpen={(open) => setOpenDropdown(open ? 'percance' : null)}
              selectedOption={selectedOption}
              selectedEstado={selectedEstado}
              estado="percance"
              titulo="Percance"
              unidades={unidadesPorEstado('percance')}
              cargandoUnidades={cargandoUnidades}
              configActual={configActual}
              onSelectUnit={handleSelectUnit}
            />
            <UnitSelector
              isOpen={openDropdown === 'desinc_itinerario'}
              setIsOpen={(open) => setOpenDropdown(open ? 'desinc_itinerario' : null)}
              selectedOption={selectedOption}
              selectedEstado={selectedEstado}
              estado="desinc_itinerario"
              titulo="Desinc. Itinerario"
              unidades={unidadesPorEstado('desinc_itinerario')}
              cargandoUnidades={cargandoUnidades}
              configActual={configActual}
              onSelectUnit={handleSelectUnit}
            />
          </div>

          <div className="info-panel">
            {selectedOption ? (
              <div className="unit-dashboard-container animate-fade-in-up">
                {/* Banner con ECO */}
                <div className="dashboard-header-card">
                  <div className="dashboard-header-card__left">
                    <div className="dashboard-header-card__icon-box">
                      <img src={configActual.image} alt={configActual.title} className="dashboard-header-card__image" />
                    </div>
                    <div>
                      <div className="dashboard-header-card__eyebrow">{configActual.title}</div>
                      <h2 className="dashboard-header-card__eco">{selectedOption}</h2>
                      <div style={{ marginTop: '0.55rem', display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                        {datosOperativos?.desincorporada_itinerario && (
                          <div style={{
                            background: 'rgba(245, 158, 11, 0.15)',
                            border: '1.5px solid #d97706',
                            color: '#fef3c7',
                            padding: '0.35rem 0.85rem',
                            borderRadius: '9999px',
                            fontSize: '0.75rem',
                            fontWeight: 800,
                            letterSpacing: '0.04em',
                            display: 'flex',
                            alignItems: 'center',
                            gap: '0.5rem',
                            boxShadow: '0 2px 10px rgba(217, 119, 6, 0.2)'
                          }}>
                            <span style={{ width: '8px', height: '8px', borderRadius: '50%', backgroundColor: '#f59e0b', display: 'inline-block' }} />
                            <span>DESINCORPORADA POR ITINERARIO</span>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>

                   {['mantenimiento', 'percance'].includes(String(datosOperativos.estatus || '').toLowerCase()) && (
                    <div style={{ textAlign: 'right', color: 'rgba(255,255,255,0.95)', display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: 'flex-end', gap: '2px' }}>
                       <div style={{ display: 'flex', gap: '32px', alignItems: 'flex-start', marginBottom: '4px' }}>
                         <div style={{ textAlign: 'right' }}>
                           <div style={{ fontSize: '0.72rem', opacity: 0.82, textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: '3px', fontWeight: 600 }}>Incidencia Asignada</div>
                           {datosOperativos.numero_incidencia ? (
                             <div
                               onClick={() => copiarAlPortapapeles(datosOperativos.numero_incidencia, 'Incidencia')}
                               className="mantenimiento-header-copy-pill mantenimiento-header-copy-pill--incidencia"
                               title="Haga clic para copiar la incidencia al portapapeles"
                             >
                               <span className="pill-code">{datosOperativos.numero_incidencia}</span>
                               <span className="pill-icon">
                                 <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                                   <rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect>
                                   <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path>
                                 </svg>
                               </span>
                             </div>
                           ) : (
                             <div style={{ fontSize: '1.25rem', fontWeight: 'bold', lineHeight: '1.2', opacity: 0.65, fontStyle: 'italic' }}>
                               Sin Asignar
                             </div>
                           )}
                           {datosOperativos.numero_incidencia && (datosOperativos.fecha_registro || datosOperativos.fecha_folio_mantenimiento) && (
                             <div style={{ fontSize: '0.78rem', opacity: 0.85, fontWeight: 500, marginTop: '2px' }}>
                               {formatearFechaHoraBanner(datosOperativos.fecha_registro || datosOperativos.fecha_folio_mantenimiento)}
                             </div>
                           )}
                         </div>
                         {datosOperativos.folio_mantenimiento && (
                           <div style={{ textAlign: 'right' }}>
                             <div style={{ fontSize: '0.72rem', opacity: 0.82, textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: '3px', fontWeight: 600 }}>Folio Asignado</div>
                             <div
                               onClick={() => copiarAlPortapapeles(datosOperativos.folio_mantenimiento, 'Folio')}
                               className="mantenimiento-header-copy-pill mantenimiento-header-copy-pill--folio"
                               title="Haga clic para copiar el folio al portapapeles"
                             >
                               <span className="pill-code">{datosOperativos.folio_mantenimiento}</span>
                               <span className="pill-icon">
                                 <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                                   <rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect>
                                   <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path>
                                 </svg>
                               </span>
                             </div>
                             {datosOperativos.fecha_folio_mantenimiento && (
                               <div style={{ fontSize: '0.78rem', opacity: 0.85, fontWeight: 500, marginTop: '2px' }}>
                                 {formatearFechaHoraBanner(datosOperativos.fecha_folio_mantenimiento)}
                               </div>
                             )}
                           </div>
                         )}
                       </div>
                         <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginTop: '8px', marginBottom: '4px' }}>
                           <button
                             onClick={
                               datosOperativos.numero_incidencia
                                 ? () => { 
                                     const hasSignature = !!datosOperativos.firma_base64;
                                     setWizardPrintOnly(hasSignature); 
                                     setIsMaintenanceWizardOpen(true); 
                                   }
                                 : handleOpenMaintenanceWizard
                             }
                             className={`btn-accion-rapida ${datosOperativos.numero_incidencia && !datosOperativos.firma_base64 ? 'btn-accion-rapida--outline-blue' : 'btn-accion-rapida--outline'}`}
                           >
                             <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                               {datosOperativos.numero_incidencia ? (
                                 <path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
                               ) : (
                                 <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                               )}
                             </svg>
                             {datosOperativos.numero_incidencia 
                               ? (datosOperativos.firma_base64 ? 'VER REPORTE' : 'COMPLETAR REPORTE') 
                               : 'REGISTRAR INCIDENCIA'}
                           </button>
                           
                           <button
                             onClick={() => setIsFolioModalOpen(true)}
                             disabled={!!datosOperativos.folio_mantenimiento || !datosOperativos.numero_incidencia}
                             title={!datosOperativos.numero_incidencia ? 'Debes registrar una incidencia antes de generar el folio' : ''}
                             className={`btn-accion-rapida btn-accion-rapida--gold ${(datosOperativos.folio_mantenimiento || !datosOperativos.numero_incidencia) ? 'opacity-50 cursor-not-allowed' : ''}`}
                           >
                             <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                               <path strokeLinecap="round" strokeLinejoin="round" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                             </svg>
                             GENERAR FOLIO
                           </button>
                         </div>
                         
                      </div>
                   )}
                </div>

                <div className="detalle-dashboard-grid">
                  {/* CARD: SERVICIO ACTIVO */}
                  <div className="info-card info-card--double">
                    <div className="info-card__header">
                      <svg className="info-card__header-icon" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
                      </svg>
                      <h3 className="info-card__title">Servicio Activo</h3>
                    </div>

                    <div className="info-card__body">
                      <div className="info-card__item">
                        <span className="info-card__label">Número de Tarjetón</span>
                        <div className="info-card__value-wrapper">
                          <svg className="info-card__item-icon" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" d="M10 6H5a2 2 0 00-2 2v9a2 2 0 002 2h14a2 2 0 002-2V8a2 2 0 00-2-2h-5m-4 0V5a2 2 0 114 0v1m-4 0a2 2 0 104 0m-5 8a2 2 0 100-4 2 2 0 000 4zm0 0c1.378-1.377 2.622-1.377 4 0" />
                          </svg>
                          <p className="info-card__value">
                            {cargandoDatos ? 'Buscando...' : (datosOperativos.tarjeton || datosOperativos.mantenimiento_tarjeton || 'No asignado')}
                          </p>
                        </div>
                      </div>

                      <div className="info-card__item" style={{ marginTop: '0.85rem' }}>
                        <span className="info-card__label">Persona Conductora</span>
                        <div className="info-card__value-wrapper">
                          <svg className="info-card__item-icon" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
                          </svg>
                          <p className="info-card__value" style={{ fontSize: '0.9rem' }}>
                            {cargandoDatos ? 'Buscando...' : ((datosOperativos.conductor && datosOperativos.conductor !== 'No reportado hoy' && datosOperativos.conductor !== 'Sin conductor') ? datosOperativos.conductor : (datosOperativos.mantenimiento_conductor || 'No asignado'))}
                          </p>
                        </div>
                      </div>

                      <div className="info-card__item" style={{ marginTop: '0.85rem' }}>
                        <span className="info-card__label">Ruta Asignada</span>
                        <div className="info-card__value-wrapper">
                          <svg className="info-card__item-icon" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z" />
                            <path strokeLinecap="round" strokeLinejoin="round" d="M15 11a3 3 0 11-6 0 3 3 0 016 0z" />
                          </svg>
                          <p className="info-card__value">
                            {cargandoDatos ? 'Buscando...' : ((datosOperativos.ruta && datosOperativos.ruta !== 'Sin ruta' && datosOperativos.ruta !== 'Sin ruta asignada') ? datosOperativos.ruta : (datosOperativos.mantenimiento_ruta || 'Sin ruta'))}
                          </p>
                        </div>
                      </div>

                      <div className="info-card__item" style={{ marginTop: '0.85rem' }}>
                        <span className="info-card__label">Corrida</span>
                        <div className="info-card__value-wrapper">
                          <svg className="info-card__item-icon" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" d="M12 18.75a6.75 6.75 0 100-13.5 6.75 6.75 0 000 13.5z" />
                            <path strokeLinecap="round" strokeLinejoin="round" d="M12 8.25v3.375l2.25 1.125" />
                          </svg>
                          <p className="info-card__value">
                            {cargandoDatos ? 'Buscando...' : (datosOperativos.corrida || datosOperativos.mantenimiento_corrida || 'No asignada')}
                          </p>
                        </div>
                      </div>
                    </div>
                  </div>

                  {mostrarReemplazo && (
                    <div className="info-card info-card--double" style={{ paddingBottom: '1.5rem' }}>
                      <div className="info-card__header" style={{ alignItems: 'flex-start' }}>
                        <svg className="info-card__header-icon" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                        </svg>
                        <div>
                          <h3 className="info-card__title">Reemplazo de unidad</h3>
                          <p style={{ margin: 0, fontSize: '0.85rem', color: '#475569' }}>
                            Si desincorporas esta unidad, selecciona una unidad en reserva y ajusta los datos.
                          </p>
                        </div>
                      </div>
                      <div className="info-card__body" style={{ display: 'grid', gap: '1rem' }}>
                        <label style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', fontWeight: 700, cursor: 'pointer' }}>
                          <input
                            type="checkbox"
                            checked={reemplazoActivo}
                            onChange={handleToggleReemplazo}
                            style={{ width: '1rem', height: '1rem' }}
                          />
                          Reemplazar unidad original por otra en reserva
                        </label>

                        {reemplazoActivo && (
                          <>
                            <div style={{ display: 'grid', gap: '0.75rem' }}>
                              <div style={{ display: 'grid', gap: '0.25rem' }}>
                                <span className="info-card__label">Unidad original</span>
                                <div style={{ padding: '0.9rem 1rem', borderRadius: '0.75rem', background: '#f8fafc', border: '1px solid #e5e7eb' }}>
                                  {selectedOption}
                                </div>
                              </div>

                              <div style={{ display: 'grid', gap: '0.25rem' }}>
                                <span className="info-card__label">Buscar unidad en reserva</span>
                                <input
                                  type="text"
                                  value={searchReserva}
                                  onChange={(e) => setSearchReserva(e.target.value)}
                                  placeholder="Buscar ECO o tarjetón en reserva"
                                  className="interactive-input"
                                  style={{ width: '100%', padding: '0.8rem 1rem', borderRadius: '0.75rem', border: '1px solid #d1d5db' }}
                                />
                              </div>
                            </div>

                            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '0.4rem', maxHeight: '180px', overflowY: 'auto', padding: '0.5rem', borderRadius: '1rem', border: '1px solid #e5e7eb', background: '#ffffff' }}>
                              {unidadesReservaFiltradas.length ? (
                                unidadesReservaFiltradas.slice(0, 10).map((unidad) => (
                                  <button
                                    key={unidad.eco}
                                    type="button"
                                    onClick={() => handleSelectReservaUnit(unidad)}
                                    style={{
                                      width: '100%', textAlign: 'left', padding: '0.85rem 0.9rem', borderRadius: '0.75rem', border: unidadReemplazoSeleccionada?.eco === unidad.eco ? '2px solid #6b1d33' : '1px solid #e5e7eb',
                                      backgroundColor: unidadReemplazoSeleccionada?.eco === unidad.eco ? '#f8eef0' : 'white',
                                      cursor: 'pointer',
                                    }}
                                  >
                                    <div style={{ display: 'flex', justifyContent: 'space-between', gap: '1rem' }}>
                                      <span style={{ fontWeight: 700 }}>{unidad.display}</span>
                                      <span style={{ color: '#6b7280' }}>{unidad.tarjeton}</span>
                                    </div>
                                  </button>
                                ))
                              ) : (
                                <span style={{ color: '#6b7280', fontSize: '0.95rem' }}>No se encontraron unidades en reserva.</span>
                              )}
                            </div>

                            <div style={{ display: 'grid', gap: '0.95rem' }}>
                              <div style={{ display: 'grid', gap: '0.25rem' }}>
                                <span className="info-card__label">Nuevo eco</span>
                                <input
                                  type="text"
                                  value={reemplazoForm.unidadNuevaEco}
                                  readOnly
                                  placeholder="Seleccione una unidad de reserva"
                                  className="interactive-input"
                                  style={{ padding: '0.85rem 1rem', borderRadius: '0.75rem', border: '1px solid #d1d5db', background: '#f8fafc' }}
                                />
                              </div>

                              <div style={{ display: 'grid', gap: '0.25rem' }}>
                                <span className="info-card__label">Tarjetón (disponible)</span>
                                <select
                                  value={reemplazoForm.tarjeton}
                                  onChange={(e) => handleTarjetonSelect(e.target.value)}
                                  className="interactive-input"
                                  style={{ width: '100%', padding: '0.85rem 1rem', borderRadius: '0.75rem', border: '1px solid #d1d5db', background: 'white' }}
                                >
                                  <option value="">Seleccione un tarjetón</option>
                                  {conductoresSoloDisponibles.map((c) => (
                                    <option key={c.id} value={c.tarjeton}>
                                      {c.tarjeton} — {c.nombre}
                                    </option>
                                  ))}
                                </select>
                              </div>

                              <div style={{ display: 'grid', gap: '0.25rem' }}>
                                <span className="info-card__label">Conductor</span>
                                <input
                                  type="text"
                                  value={reemplazoForm.conductorNombre}
                                  onChange={(e) => setReemplazoForm((prev) => ({ ...prev, conductorNombre: e.target.value }))}
                                  placeholder="Nombre del conductor"
                                  className="interactive-input"
                                  style={{ width: '100%', padding: '0.85rem 1rem', borderRadius: '0.75rem', border: '1px solid #d1d5db' }}
                                />
                              </div>

                              <div style={{ display: 'grid', gap: '0.25rem' }}>
                                <span className="info-card__label">Tipo de ruta</span>
                                <select
                                  value={rutaTipoSeleccionada}
                                  onChange={(e) => handleRutaTipoChange(e.target.value)}
                                  className="interactive-input"
                                  style={{ width: '100%', padding: '0.85rem 1rem', borderRadius: '0.75rem', border: '1px solid #d1d5db', background: 'white' }}
                                >
                                  <option value="troncales">Troncales</option>
                                  <option value="alimentadoras">Alimentadoras</option>
                                </select>
                              </div>

                              <div style={{ display: 'grid', gap: '0.25rem' }}>
                                <span className="info-card__label">Ruta</span>
                                <select
                                  value={reemplazoForm.ruta}
                                  onChange={(e) => setReemplazoForm((prev) => ({ ...prev, ruta: e.target.value }))}
                                  className="interactive-input"
                                  style={{ width: '100%', padding: '0.85rem 1rem', borderRadius: '0.75rem', border: '1px solid #d1d5db', background: 'white' }}
                                >
                                  <option value="">Seleccione una ruta</option>
                                  {rutaOptionsByType[rutaTipoSeleccionada].map((ruta) => (
                                    <option key={ruta} value={ruta}>{ruta}</option>
                                  ))}
                                </select>
                              </div>

                              <div style={{ display: 'grid', gap: '0.25rem' }}>
                                <span className="info-card__label">Corrida</span>
                                <input
                                  type="text"
                                  value={reemplazoForm.corrida}
                                  onChange={(e) => setReemplazoForm((prev) => ({ ...prev, corrida: e.target.value }))}
                                  placeholder="Ej. 123"
                                  className="interactive-input"
                                  style={{ width: '100%', padding: '0.85rem 1rem', borderRadius: '0.75rem', border: '1px solid #d1d5db' }}
                                />
                              </div>

                              <div style={{ display: 'grid', gap: '0.25rem' }}>
                                <span className="info-card__label">Ciclos Perdidos</span>
                                <select
                                  value={reemplazoForm.corridaPerdida}
                                  onChange={(e) => handleCorridaPerdidaChange(e.target.value)}
                                  className="interactive-input"
                                  style={{ width: '100%', padding: '0.85rem 1rem', borderRadius: '0.75rem', border: '1px solid #d1d5db', background: 'white' }}
                                >
                                  <option value="">Seleccione una opción</option>
                                  {corridasPerdidasOptions.map((option) => (
                                    <option key={option} value={option}>{option}</option>
                                  ))}
                                </select>
                              </div>

                              {reemplazoForm.corridaPerdida === 'OTRO' && (
                                <div style={{ display: 'grid', gap: '0.25rem' }}>
                                  <span className="info-card__label">Especifique ciclos perdidos</span>
                                  <input
                                    type="text"
                                    value={reemplazoForm.corridaPerdidaOtro}
                                    onChange={(e) => setReemplazoForm((prev) => ({ ...prev, corridaPerdidaOtro: e.target.value }))}
                                    placeholder="Escribe aquí"
                                    className="interactive-input"
                                    style={{ width: '100%', padding: '0.85rem 1rem', borderRadius: '0.75rem', border: '1px solid #d1d5db' }}
                                  />
                                </div>
                              )}
                            </div>

                            <button
                              type="button"
                              onClick={handleApplyReplacement}
                              disabled={!reemplazoForm.unidadNuevaEco || !reemplazoForm.tarjeton || !reemplazoForm.ruta}
                              style={{
                                width: '100%', padding: '0.95rem 1rem', borderRadius: '0.85rem', backgroundColor: reemplazoForm.unidadNuevaEco && reemplazoForm.tarjeton && reemplazoForm.ruta ? '#6b1d33' : '#9ca3af',
                                color: 'white', border: 'none', cursor: reemplazoForm.unidadNuevaEco && reemplazoForm.tarjeton && reemplazoForm.ruta ? 'pointer' : 'not-allowed', fontWeight: 700,
                              }}
                            >
                              Aplicar reemplazo
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  )}

                  {/* CARD: INSPECCIÓN */}
                  {isInspeccion && (
                    <div className="info-card info-card--double">
                      <div className="info-card__header">
                        <svg className="info-card__header-icon" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                        </svg>
                        <h3 className="info-card__title">Carga de Combustible</h3>
                      </div>
                      <FuelInspection
                        eco={selectedOption}
                        tipoTransporte={tipoTransporte}
                        token={getToken()}
                      />
                    </div>
                  )}

                  {/* CARD: MOVILIDAD Y ESTATUS */}
                  {!isInspeccion && (
                    <div className="info-card info-card--double">
                      <div className="info-card__header">
                        <svg className="info-card__header-icon" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-3 7h3m-3 4h3m-6-4h.01M9 16h.01" />
                        </svg>
                        <h3 className="info-card__title">Encierro Operativo</h3>
                      </div>
                      <div className="info-card__body" style={{ display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mt-2">
                          {[
                            { id: 'reserva', label: 'RESERVA', color: 'var(--status-blue-text)', bgActive: 'var(--status-blue-light)' },
                            { id: 'mantenimiento', label: 'MANTENIMIENTO', color: 'var(--status-yellow-text)', bgActive: 'var(--status-yellow-light)' },
                            { id: 'percance', label: 'PERCANCE', color: '#b91c1c', bgActive: '#fef2f2' },
                          ].map((st) => {
                            const isActive = String(datosOperativos.estatus || '').toLowerCase() === st.id;
                            return (
                              <button
                                key={st.id}
                                onClick={() => handleCambiarEstatus(st.id)}
                                disabled={cambiandoEstatus}
                                style={{
                                  padding: '1rem 0.5rem',
                                  borderRadius: '0.75rem',
                                  border: `2px solid ${isActive ? st.color : 'transparent'}`,
                                  backgroundColor: isActive ? st.bgActive : 'var(--tw-color-gray-100)',
                                  color: isActive ? st.color : 'var(--tw-color-gray-500)',
                                  fontWeight: isActive ? 700 : 500,
                                  fontSize: '0.85rem',
                                  cursor: cambiandoEstatus ? 'not-allowed' : 'pointer',
                                  transition: 'all 0.2s',
                                  display: 'flex',
                                  flexDirection: 'column',
                                  alignItems: 'center',
                                  gap: '0.35rem',
                                  opacity: cambiandoEstatus && !isActive ? 0.5 : 1,
                                }}
                              >
                                <div style={{ width: '12px', height: '12px', borderRadius: '50%', backgroundColor: isActive ? st.color : 'var(--tw-color-gray-300)' }}></div>
                                {st.label}
                              </button>
                            );
                          })}
                        </div>

                      </div>
                    </div>
                  )}

                  {/* CARD: CHECKLIST - (sin cambios relevantes) */}
                  {!isInspeccion && (
                    <div className="info-card" style={{ gridColumn: '1 / -1', display: 'flex', flexDirection: 'column' }}>
                      <div className="info-card__header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                          <svg className="info-card__header-icon" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                          </svg>
                          <h3 className="info-card__title">Check List</h3>
                        </div>
                        {hasCompletedChecklist && (
                          <span style={{ fontSize: '0.75rem', backgroundColor: 'var(--state-green-light)', color: 'var(--state-green-text)', padding: '0.35rem 0.75rem', borderRadius: '9999px', fontWeight: '800', display: 'flex', alignItems: 'center', gap: '0.3rem', boxShadow: '0 1px 2px rgba(0,0,0,0.05)' }}>
                            <svg width="14" height="14" fill="none" stroke="currentColor" strokeWidth="3" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" /></svg>
                            Realizado
                          </span>
                        )}
                      </div>
                      <div className="info-card__body" style={{ display: 'flex', flexDirection: 'row', gap: '1.5rem', flex: 1, paddingBottom: '0.5rem', alignItems: 'stretch' }}>
                        {!hasCompletedChecklist ? (
                          <button
                            onClick={handleHacerCheckList}
                            className="interactive-input"
                            style={{
                              flex: 1,
                              borderRadius: '0.75rem',
                              border: 'none',
                              backgroundColor: '#6b1d33',
                              color: 'white',
                              fontSize: '1.25rem',
                              fontWeight: '800',
                              cursor: 'pointer',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              boxShadow: '0 4px 10px -2px rgba(107, 29, 51, 0.4)',
                              transition: 'transform 0.1s, background-color 0.2s',
                              padding: '1rem',
                            }}
                            onMouseOver={(e) => (e.currentTarget.style.backgroundColor = '#4a1020')}
                            onMouseOut={(e) => (e.currentTarget.style.backgroundColor = '#6b1d33')}
                            onMouseDown={(e) => (e.currentTarget.style.transform = 'scale(0.98)')}
                            onMouseUp={(e) => (e.currentTarget.style.transform = 'scale(1)')}
                          >
                            Hacer Check list
                          </button>
                        ) : (
                          <div style={{ display: 'flex', gap: '1rem', flex: 1 }}>
                            <button
                              onClick={handleRevisarCheckList}
                              disabled={!recentChecklist}
                              className="interactive-input"
                              style={{
                                flex: 2,
                                borderRadius: '0.75rem',
                                border: 'none',
                                backgroundColor: !recentChecklist ? '#9ca3af' : '#c29b53',
                                color: 'white',
                                fontSize: '1.25rem',
                                fontWeight: '800',
                                cursor: !recentChecklist ? 'not-allowed' : 'pointer',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                boxShadow: '0 4px 10px -2px rgba(194, 155, 83, 0.4)',
                                transition: 'transform 0.1s, background-color 0.2s',
                                padding: '1rem',
                                opacity: !recentChecklist ? 0.6 : 1,
                              }}
                              onMouseOver={(e) => !(!recentChecklist) && (e.currentTarget.style.backgroundColor = '#a88344')}
                              onMouseOut={(e) => !(!recentChecklist) && (e.currentTarget.style.backgroundColor = '#c29b53')}
                              onMouseDown={(e) => !(!recentChecklist) && (e.currentTarget.style.transform = 'scale(0.98)')}
                              onMouseUp={(e) => !(!recentChecklist) && (e.currentTarget.style.transform = 'scale(1)')}
                            >
                              {viewingChecklist ? 'Ocultar detalles' : 'Revisar check list'}
                            </button>
                            
                            {recentChecklist && (
                              <button
                                onClick={() => { setIsEditingChecklist(true); setShowChecklist(true); }}
                                className="interactive-input"
                                style={{
                                  flex: 1,
                                  borderRadius: '0.75rem',
                                  border: 'none',
                                  backgroundColor: '#1d4ed8',
                                  color: 'white',
                                  fontSize: '1.25rem',
                                  fontWeight: '800',
                                  cursor: 'pointer',
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                  boxShadow: '0 4px 10px -2px rgba(29, 78, 216, 0.4)',
                                  transition: 'transform 0.1s, background-color 0.2s',
                                  padding: '1rem',
                                }}
                                onMouseOver={(e) => (e.currentTarget.style.backgroundColor = '#1e3a8a')}
                                onMouseOut={(e) => (e.currentTarget.style.backgroundColor = '#1d4ed8')}
                                onMouseDown={(e) => (e.currentTarget.style.transform = 'scale(0.98)')}
                                onMouseUp={(e) => (e.currentTarget.style.transform = 'scale(1)')}
                              >
                                Editar
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    {(showChecklist && (!hasCompletedChecklist || isEditingChecklist)) && (
                      <div style={{ padding: '0 0.5rem 1rem 0.5rem', marginTop: '1rem', borderTop: '1px solid #e5e7eb', paddingTop: '1rem' }}>
                      <ChecklistForm
                        origen="mantenimiento"
                        inline={true}
                        editMode={isEditingChecklist}
                        prefillData={
                          isEditingChecklist ? {
                            ...recentChecklist,
                            numero_eco: selectedOption ? selectedOption.replace(/\D/g, '') : '',
                            tipoTransporte: configActual.id,
                            conductorNombre: getConductorDisplay() !== 'No asignado' ? getConductorDisplay() : '',
                            servicio: (() => {
                              let r = datosOperativos.ruta || '';
                              if (r === 'Sin ruta') r = '';
                              if (configActual.id === 'URBANUSS') {
                                if (r.includes('T-01')) return 'T01';
                                if (r.includes('T-02')) return 'T02';
                                if (r.includes('T-04')) return 'T04';
                                if (r.includes('T-05')) return 'T05';
                                if (r.includes('ESPECIAL')) return 'SE';
                                if (r.includes('METROPOLITANO')) return 'TM';
                                if (r.includes('POTENCIA')) return 'HP';
                                if (r.includes('MOVILIDAD')) return 'TLM';
                              }
                              return r;
                            })(),
                          } : {
                            numero_eco: selectedOption ? selectedOption.replace(/\D/g, '') : '',
                            tipoTransporte: configActual.id,
                            conductorNombre: getConductorDisplay() !== 'No asignado' ? getConductorDisplay() : '',
                            servicio: (() => {
                              let r = datosOperativos.ruta || '';
                              if (r === 'Sin ruta') r = '';
                              if (configActual.id === 'URBANUSS') {
                                if (r.includes('T-01')) return 'T01';
                                if (r.includes('T-02')) return 'T02';
                                if (r.includes('T-04')) return 'T04';
                                if (r.includes('T-05')) return 'T05';
                                if (r.includes('ESPECIAL')) return 'SE';
                                if (r.includes('METROPOLITANO')) return 'TM';
                                if (r.includes('POTENCIA')) return 'HP';
                                if (r.includes('MOVILIDAD')) return 'TLM';
                              }
                              return r;
                            })(),
                          }
                        }
                        onClose={() => {
                          setShowChecklist(false);
                          setIsEditingChecklist(false);
                        }}
                        onComplete={(checklist) => {
                          setHasCompletedChecklist(true);
                          setShowChecklist(false);
                          setIsEditingChecklist(false);
                          setRecentChecklist(checklist);
                          Swal.fire({
                            icon: 'success',
                            title: '¡Check list completado!',
                            text: 'El check list ha sido guardado correctamente.',
                            confirmButtonColor: '#6b1d33',
                          });
                        }}
                      />
                    </div>
                  )}
                  {viewingChecklist && recentChecklist && (() => {
                    const pts = typeof recentChecklist.puntos === 'string'
                      ? JSON.parse(recentChecklist.puntos)
                      : recentChecklist.puntos;

                    const entries = pts ? Object.entries(pts) : [];
                    const totalPuntos = entries.length;
                    const totalBien = entries.filter(([_, val]) => val?.estado === 'bien').length;
                    const totalMal = entries.filter(([_, val]) => val?.estado === 'mal').length;
                    const totalPendiente = totalPuntos - totalBien - totalMal;

                    const PUNTOS_LABEL = {
                      carroceria_exterior: 'Carrocería exterior',
                      mobitec: 'Mobitec',
                      torreta: 'Torreta',
                      pintura_vinil: 'Pintura y vinil',
                      parabrisas_cristales: 'Parabrisas y cristales',
                      luces_exteriores: 'Luces exteriores',
                      puertas: 'Puertas',
                      llantas: 'Llantas',
                      rines: 'Rines',
                      retrovisores: 'Retrovisores',
                      limpieza: 'Limpieza',
                      asientos: 'Asientos',
                      extintor_seguridad: 'Extintor y seguridad',
                      documentacion: 'Documentación',
                      tecnologia: 'Tecnología',
                      alerta_tablero: 'Alerta en tablero',
                    };

                    return (
                      <div className="animate-fade-in-up mt-6 rounded-2xl border border-rose-900/10 bg-white p-5 shadow-md">
                        <div className="flex items-center justify-between mb-4 border-b border-slate-100 pb-3">
                          <h4 className="text-base font-extrabold text-rose-950">Puntos Evaluados</h4>
                          <button
                            onClick={async () => {
                              if (descargandoPDF) return;
                              setDescargandoPDF(true);
                              try {
                                await generarPDFChecklist(recentChecklist, 'download');
                              } finally {
                                setDescargandoPDF(false);
                              }
                            }}
                            disabled={descargandoPDF}
                            className="flex items-center gap-2 bg-rose-50 text-rose-900 hover:bg-rose-100 transition-colors px-3 py-1.5 rounded-xl font-bold shadow-sm disabled:opacity-50 disabled:cursor-not-allowed"
                            title="Descargar PDF"
                          >
                            {descargandoPDF ? (
                              <svg className="animate-spin h-5 w-5 text-rose-900" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                              </svg>
                            ) : (
                              <svg width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" d="M12 10v6m0 0l-3-3m3 3l3-3m2 8H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                              </svg>
                            )}
                            {descargandoPDF ? 'Descargando...' : 'Descargar'}
                          </button>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 mb-4 text-center">
                          <div className="bg-emerald-50 border border-emerald-100 py-2 rounded-xl">
                            <span className="block text-lg font-extrabold text-emerald-600 leading-none">{totalBien}</span>
                            <span className="text-[9px] font-bold uppercase text-emerald-700 tracking-wider">Bien</span>
                          </div>
                          <div className="bg-rose-50 border border-rose-100 py-2 rounded-xl">
                            <span className="block text-lg font-extrabold text-rose-600 leading-none">{totalMal}</span>
                            <span className="text-[9px] font-bold uppercase text-rose-700 tracking-wider">Mal</span>
                          </div>
                          <div className="bg-slate-100 border border-slate-200 py-2 rounded-xl">
                            <span className="block text-lg font-extrabold text-slate-600 leading-none">{totalPendiente}</span>
                            <span className="text-[9px] font-bold uppercase text-slate-700 tracking-wider">Pendientes</span>
                          </div>
                        </div>

                        <div className="mb-4">
                          <div className="flex flex-col gap-2 max-h-60 overflow-y-auto pr-1 border border-slate-100 rounded-xl p-2 bg-slate-50/50">
                            {entries.length > 0 ? (
                              entries.map(([key, val], idx) => {
                                const isBien = val?.estado === 'bien';
                                return (
                                  <div key={idx} className="bg-white p-3 rounded-xl border border-slate-100 shadow-sm flex items-start gap-2.5">
                                    <div className={`mt-0.5 flex h-5 w-5 flex-shrink-0 items-center justify-center rounded-full ${isBien ? 'bg-emerald-100 text-emerald-600' : 'bg-rose-100 text-rose-600'}`}>
                                      {isBien ? (
                                        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" className="h-3.5 w-3.5">
                                          <path fillRule="evenodd" d="M16.704 4.153a.75.75 0 0 1 .143 1.052l-8 10.5a.75.75 0 0 1-1.127.075l-4.5-4.5a.75.75 0 0 1 1.06-1.06l3.894 3.893 7.48-9.817a.75.75 0 0 1 1.05-.143Z" clipRule="evenodd" />
                                        </svg>
                                      ) : (
                                        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" className="h-3.5 w-3.5">
                                          <path d="M6.28 5.22a.75.75 0 0 0-1.06 1.06L8.94 10l-3.72 3.72a.75.75 0 1 0 1.06 1.06L10 11.06l3.72 3.72a.75.75 0 1 0 1.06-1.06L11.06 10l3.72-3.72a.75.75 0 0 0-1.06-1.06L10 8.94 6.28 5.22Z" />
                                        </svg>
                                      )}
                                    </div>
                                    <div className="flex-1">
                                      <p className="text-xs font-bold text-slate-800 leading-tight">{PUNTOS_LABEL[key] || key.replace(/_/g, ' ').replace(/\b\w/g, (l) => l.toUpperCase())}</p>
                                      {val?.observaciones ? (
                                        <p className="mt-1 text-[10px] text-slate-500 break-words">
                                          <span className="font-semibold text-slate-400">Obs:</span> {val.observaciones}
                                        </p>
                                      ) : (
                                        <p className="mt-0.5 text-[9px] italic text-slate-400">Sin observaciones</p>
                                      )}

                                      {(val?.foto || (val?.fotos && val.fotos.length > 0)) && (
                                        <div className="mt-2 flex flex-wrap gap-1.5">
                                          {val.foto && (
                                            <img
                                              src={val.foto}
                                              alt="Evidencia"
                                              className="h-12 w-12 rounded-lg object-cover border border-slate-100 shadow-sm cursor-zoom-in hover:opacity-90 transition-opacity"
                                              onClick={() => setLightboxDibujo(val.foto)}
                                              title="Clic para ampliar"
                                            />
                                          )}
                                          {val.fotos && val.fotos.map((imgUrl, fIdx) => (
                                            <img
                                              key={fIdx}
                                              src={imgUrl}
                                              alt={`Evidencia ${fIdx + 1}`}
                                              className="h-12 w-12 rounded-lg object-cover border border-slate-100 shadow-sm cursor-zoom-in hover:opacity-90 transition-opacity"
                                              onClick={() => setLightboxDibujo(imgUrl)}
                                              title="Clic para ampliar"
                                            />
                                          ))}
                                        </div>
                                      )}
                                    </div>
                                  </div>
                                );
                              })
                            ) : (
                              <span className="text-xs text-slate-400 italic text-center py-4">No hay puntos evaluados.</span>
                            )}
                          </div>
                        </div>

                        {recentChecklist.dibujo && (
                          <div className="mb-4">
                            <p className="text-xs font-bold text-slate-700 mb-2">Referencia Visual de Fallas</p>
                            <div className="flex justify-center p-2 border border-slate-100 rounded-xl bg-slate-50/50">
                              <img
                                src={recentChecklist.dibujo}
                                alt="Evidencia de fallas"
                                className="w-full rounded-lg object-contain cursor-zoom-in hover:opacity-90 transition-opacity"
                                style={{ aspectRatio: '5/3' }}
                                onClick={() => setLightboxDibujo(recentChecklist.dibujo)}
                                title="Clic para ampliar"
                              />
                            </div>
                          </div>
                        )}

                        {lightboxDibujo && createPortal(
                          <div
                            className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/80 backdrop-blur-sm"
                            onClick={() => setLightboxDibujo(null)}
                          >
                            <button
                              className="absolute top-4 right-4 text-white/70 hover:text-white transition"
                              onClick={() => setLightboxDibujo(null)}
                            >
                              <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" className="h-8 w-8">
                                <path d="M6.28 5.22a.75.75 0 0 0-1.06 1.06L8.94 10l-3.72 3.72a.75.75 0 1 0 1.06 1.06L10 11.06l3.72 3.72a.75.75 0 1 0 1.06-1.06L11.06 10l3.72-3.72a.75.75 0 0 0-1.06-1.06L10 8.94 6.28 5.22Z" />
                              </svg>
                            </button>
                            <img
                              src={lightboxDibujo}
                              alt="Vista ampliada"
                              className="max-w-[92vw] max-h-[90vh] rounded-xl shadow-2xl object-contain"
                              onClick={(e) => e.stopPropagation()}
                            />
                          </div>,
                          document.body
                        )}
                      </div>
                    );
                  })()}
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <div className="info-panel__placeholder">
                <p>Selecciona una unidad desde cualquiera de los botones de estado para ver su información.</p>
              </div>
            )}
          </div>
        </div>
      </main>

      {modalEstatusOpen && (
        <div className="custom-modal-overlay" onClick={() => setModalEstatusOpen(false)}>
          <div className="custom-modal-content" onClick={(e) => e.stopPropagation()}>
            <h2 className="custom-modal-title">Asignar Conductor y Ruta</h2>

            <div style={{ textAlign: 'left', marginBottom: '1rem' }}>
              <label style={{ display: 'block', fontWeight: '600', fontSize: '14px', marginBottom: '5px', color: '#374151' }}>
                Conductor Disponible
              </label>
              <div ref={modalConductorRef} style={{ position: 'relative', width: '100%' }}>
                <button
                  type="button"
                  className="interactive-input"
                  style={{
                    display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0 0.85rem', cursor: 'pointer', textAlign: 'left', background: 'var(--tw-color-white)', height: '2.5rem', fontSize: '0.9rem', width: '100%', fontWeight: '600', borderRadius: '0.6rem',
                    border: modalEstatusConductorDropdown ? '1.5px solid var(--brand-maroon-text)' : '1.5px solid var(--tw-color-gray-200)',
                    color: modalEstatusConductorDropdown ? 'var(--brand-maroon-text)' : 'var(--tw-color-gray-900)',
                  }}
                  onClick={() => { setModalEstatusConductorDropdown(!modalEstatusConductorDropdown); setModalEstatusRutaDropdown(false); }}
                >
                  <span>
                    {modalEstatusConductor
                      ? (() => {
                          const found = (dbConductores || []).find((c) => c.id.toString() === modalEstatusConductor);
                          return found ? `${found.nombre} (${found.id})` : 'Seleccione un conductor...';
                        })()
                      : 'Seleccione un conductor...'}
                  </span>
                  <svg
                    className="arrow-icon"
                    style={{
                      transition: 'transform 0.2s', width: '0.75rem', height: '0.75rem',
                      transform: modalEstatusConductorDropdown ? 'rotate(180deg)' : 'none',
                      color: modalEstatusConductorDropdown ? 'var(--brand-maroon-text)' : 'inherit',
                    }}
                    fill="currentColor" viewBox="0 0 24 24"
                  >
                    <path d="M24 22h-24l12-20z" transform="rotate(180 12 12)" />
                  </svg>
                </button>
                {modalEstatusConductorDropdown && (
                  <div className="dropdown-menu" style={{ display: 'block', width: '100%', minWidth: 'unset', top: '100%', background: 'var(--tw-color-white)', zIndex: 9999 }}>
                    <div className="dropdown-menu__scroll" style={{ maxHeight: '12rem' }}>
                      {(conductoresDisponibles || []).map((c) => (
                        <button
                          key={c.id}
                          type="button"
                          className="dropdown-menu__item"
                          style={{ padding: '0.6rem 1rem', fontSize: '0.85rem', color: 'var(--tw-color-gray-900)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}
                          onClick={async () => {
                            if (c.estado_servicio === 'falta') {
                              const confirm = await Swal.fire({
                                title: 'Confirmar asignación',
                                text: `El operador ${c.nombre} está en estatus de FALTA. ¿Deseas asignarlo a esta unidad y cambiar his estatus a EN SERVICIO?`,
                                icon: 'warning',
                                showCancelButton: true,
                                confirmButtonColor: '#c5a059',
                                cancelButtonColor: '#6b7280',
                                confirmButtonText: 'Sí, asignar',
                                cancelButtonText: 'Cancelar'
                              });
                              if (!confirm.isConfirmed) return;
                            }
                            setModalEstatusConductor(c.id.toString());
                            setModalEstatusConductorDropdown(false);
                          }}
                        >
                          <span>{c.nombre} ({c.id})</span>
                          {c.estado_servicio === 'falta' && (
                            <span style={{
                              fontSize: '0.65rem',
                              padding: '0.15rem 0.4rem',
                              borderRadius: '4px',
                              backgroundColor: '#fee2e2',
                              color: '#b91c1c',
                              fontWeight: '700'
                            }}>
                              FALTA
                            </span>
                          )}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
              <p style={{ fontSize: "11px", color: "#9ca3af", marginTop: "4px" }}>* Seleccione un conductor de la lista.</p>
            </div>

            <div style={{ textAlign: 'left', marginBottom: '1.5rem' }}>
              <label style={{ display: 'block', fontWeight: '600', fontSize: '14px', marginBottom: '5px', color: '#374151' }}>
                Ruta
              </label>
              <div ref={modalRutaRef} style={{ position: 'relative', width: '100%' }}>
                <button
                  type="button"
                  className="interactive-input"
                  style={{
                    display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0 0.85rem', cursor: 'pointer', textAlign: 'left', background: 'var(--tw-color-white)', height: '2.5rem', fontSize: '0.9rem', width: '100%', fontWeight: '600', borderRadius: '0.6rem',
                    border: modalEstatusRutaDropdown ? '1.5px solid var(--brand-maroon-text)' : '1.5px solid var(--tw-color-gray-200)',
                    color: modalEstatusRutaDropdown ? 'var(--brand-maroon-text)' : 'var(--tw-color-gray-900)',
                  }}
                  onClick={() => { setModalEstatusRutaDropdown(!modalEstatusRutaDropdown); setModalEstatusConductorDropdown(false); }}
                >
                  <span>{modalEstatusRuta || 'Seleccione una ruta...'}</span>
                  <svg
                    className="arrow-icon"
                    style={{
                      transition: 'transform 0.2s', width: '0.75rem', height: '0.75rem',
                      transform: modalEstatusRutaDropdown ? 'rotate(180deg)' : 'none',
                      color: modalEstatusRutaDropdown ? 'var(--brand-maroon-text)' : 'inherit',
                    }}
                    fill="currentColor" viewBox="0 0 24 24"
                  >
                    <path d="M24 22h-24l12-20z" transform="rotate(180 12 12)" />
                  </svg>
                </button>
                {modalEstatusRutaDropdown && (
                  <div className="dropdown-menu" style={{ display: 'block', width: '100%', minWidth: 'unset', top: '100%', background: 'var(--tw-color-white)', zIndex: 9999 }}>
                    <div className="dropdown-menu__scroll" style={{ maxHeight: '12rem' }}>
                      {(rutasOpciones || []).map((r) => (
                        <button
                          key={r}
                          type="button"
                          className="dropdown-menu__item"
                          style={{ padding: '0.6rem 1rem', fontSize: '0.85rem', color: 'var(--tw-color-gray-900)' }}
                          onClick={() => { setModalEstatusRuta(r); setModalEstatusRutaDropdown(false); }}
                        >
                          {r}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
              <p style={{ fontSize: '11px', color: '#9ca3af', marginTop: '4px' }}>* Seleccione una ruta de la lista.</p>
            </div>

            {/* --- Corrida --- */}
            <div style={{ textAlign: 'left', marginBottom: '1.5rem', marginTop: '1.5rem' }}>
              <label style={{ display: 'block', fontWeight: '600', fontSize: '14px', marginBottom: '5px', color: '#374151' }}>
                Corrida
              </label>
              <input
                type="text"
                value={modalEstatusCorrida}
                onChange={(e) => setModalEstatusCorrida(e.target.value.replace(/\D/g, ''))}
                inputMode="numeric"
                pattern="[0-9]*"
                className="interactive-input"
                placeholder="Ingrese la corrida (solo números)..."
                style={{
                  width: '100%',
                  padding: '0 0.85rem',
                  height: '2.5rem',
                  fontSize: '0.9rem',
                  borderRadius: '0.6rem',
                  border: '1.5px solid var(--tw-color-gray-200)',
                  color: 'var(--tw-color-gray-900)'
                }}
              />
            </div>

            <div className="custom-modal-actions">
              <button
                type="button"
                className="custom-modal-btn-save"
                onClick={confirmModalEstatus}
                disabled={!modalEstatusConductor || !modalEstatusRuta}
                style={{ opacity: !modalEstatusConductor || !modalEstatusRuta ? 0.5 : 1, cursor: !modalEstatusConductor || !modalEstatusRuta ? 'not-allowed' : 'pointer' }}
              >
                Guardar
              </button>
              <button
                type="button"
                className="custom-modal-btn-cancel"
                onClick={() => setModalEstatusOpen(false)}
              >
                Cancelar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* === MODAL/WIZARD DE REPORTE DE FALLA === */}
{/* === MODAL/WIZARD DE REPORTE DE FALLA === */}
      {isMaintenanceWizardOpen && (
        <MaintenanceReportWizard 
          isOpen={isMaintenanceWizardOpen}
          onClose={() => setIsMaintenanceWizardOpen(false)}
          initialStep={1}
          printOnly={wizardPrintOnly}
          conductores={dbConductores}
          initialData={{
            numero_eco: selectedOption ? String(selectedOption.replace(/\D/g, '')).padStart(3, '0') : '',
            tipoTransporte: configActual.id,
            numero_incidencia: datosOperativos.numero_incidencia || '',
            folio_mantenimiento: datosOperativos.folio_mantenimiento || '',
            fecha_folio_mantenimiento: datosOperativos.fecha_folio_mantenimiento || '',
            conductorNombre: (() => {
              const cond = (datosOperativos.mantenimiento_conductor || datosOperativos.conductor || '').trim();
              if (cond && cond !== 'Sin asignar' && cond !== 'NO ASIGNADO' && cond !== 'Desconocido') return cond;
              return '';
            })(),
            tarjeton: datosOperativos.mantenimiento_tarjeton || datosOperativos.tarjeton || '',
            corrida: datosOperativos.mantenimiento_corrida || datosOperativos.corrida || '',
            servicio: (() => {
              let r = datosOperativos.mantenimiento_ruta || datosOperativos.ruta || '';
              if (r === 'Sin ruta') r = '';
              if (configActual.id === 'URBANUSS') {
                if (r.includes('T-01')) return 'T01';
                if (r.includes('T-02')) return 'T02';
                if (r.includes('T-04')) return 'T04';
                if (r.includes('T-05')) return 'T05';
                if (r.includes('ESPECIAL')) return 'SE';
                if (r.includes('METROPOLITANO')) return 'TM';
                if (r.includes('POTENCIA')) return 'HP';
              }
              return r;
            })(),
            falla_reportada: datosOperativos.falla_reportada || '',
            diagnostico: datosOperativos.diagnostico || '',
            firma_base64: datosOperativos.firma_base64 || '',
            km: datosOperativos.mantenimiento_kilometraje || datosOperativos.kilometraje || ''
          }}
          onSuccess={async (data) => {
            try {
              setCambiandoEstatus(true);
              const token = getToken();
              // Extraer solo los dígitos del ECO seleccionado (ej: "ECO023" -> "023")
              const ecoLimpio = String(selectedOption ?? '').trim().toUpperCase().match(/\d+/)?.[0]?.padStart(3, '0') ?? selectedOption;
              const url = `${API_BASE}/api/unidades/cambiar-estatus`;
              
              const currentEstatus = String(datosOperativos.estatus || 'mantenimiento').toLowerCase();
              const estatusWizard = currentEstatus === 'percance' ? 'percance' : 'mantenimiento';
              const payload = {
                numero_eco: ecoLimpio,
                tipo: tipoTransporte,
                estatus: estatusWizard,
                motivo_estatus: data.motivo,
                numero_incidencia: data.numero_incidencia || null,
                folio_mantenimiento: data.folio_mantenimiento || null,
                fecha_folio_mantenimiento: data.folio_mantenimiento ? (data.fecha_folio_mantenimiento || null) : null,
                falla_reportada: data.falla_reportada,
                diagnostico: data.diagnostico,
                firma_base64: data.firma_base64,
                kilometraje: data.kilometraje,
                mantenimiento_conductor: data.mantenimiento_conductor,
                mantenimiento_tarjeton: data.mantenimiento_tarjeton,
                mantenimiento_ruta: data.mantenimiento_ruta,
                mantenimiento_corrida: data.mantenimiento_corrida,
                mantenimiento_kilometraje: data.mantenimiento_kilometraje
              };

              const response = await fetch(url, {
                method: 'POST',
                headers: {
                  'Content-Type': 'application/json',
                  'Authorization': `Bearer ${token}`
                },
                body: JSON.stringify(payload)
              });

              if (!response.ok) {
                const resData = await response.json().catch(() => ({}));
                throw new Error(resData.message || 'Error al cambiar estatus');
              }

              // Ya no se genera el folio automáticamente en ningún caso.
              // El usuario debe hacerlo manualmente con el botón "GENERAR FOLIO"
              let folioFinal = data.folio_mantenimiento || null;
              let fechaFolioFinal = folioFinal ? (data.fecha_folio_mantenimiento || null) : null;

              // Refrescar estado local (incluyendo numero_incidencia para que se muestre en el panel)
              setDatosOperativos(prev => ({
                ...prev,
                estatus: estatusWizard,
                motivo_estatus: data.motivo,
                numero_incidencia: data.numero_incidencia || prev.numero_incidencia || null,
                folio_mantenimiento: folioFinal,
                fecha_folio_mantenimiento: fechaFolioFinal,
                falla_reportada: data.falla_reportada || prev.falla_reportada || null,
                diagnostico: data.diagnostico || prev.diagnostico || null,
                firma_base64: data.firma_base64 || prev.firma_base64 || null,
                kilometraje: data.kilometraje || prev.kilometraje || null,
                mantenimiento_conductor: data.mantenimiento_conductor || prev.mantenimiento_conductor || null,
                mantenimiento_tarjeton: data.mantenimiento_tarjeton || prev.mantenimiento_tarjeton || null,
                mantenimiento_ruta: data.mantenimiento_ruta || prev.mantenimiento_ruta || null,
                mantenimiento_corrida: data.mantenimiento_corrida || prev.mantenimiento_corrida || null,
                mantenimiento_kilometraje: data.mantenimiento_kilometraje || prev.mantenimiento_kilometraje || null
              }));

              setSelectedEstado(estatusWizard);

              // Invalidar y actualizar query
              queryClient.setQueryData(['unidades-list', tipoTransporte], (old = []) =>
                old.map((u) => {
                  if (String(u.eco).padStart(3, '0') === ecoLimpio) {
                    return {
                      ...u,
                      estado: estatusWizard,
                      estatus: estatusWizard,
                      motivo_estatus: data.motivo,
                      folio_mantenimiento: folioFinal || u.folio_mantenimiento || null,
                      numero_incidencia: data.numero_incidencia || u.numero_incidencia || null,
                    };
                  }
                  return u;
                })
              );
              queryClient.invalidateQueries({ queryKey: ['unidades-list', tipoTransporte] });
              queryClient.invalidateQueries({ queryKey: ['conteo-unidades-global'] });
              queryClient.invalidateQueries({ queryKey: ['unidad-detalle-mantenimiento', tipoTransporte, ecoLimpio] });
              queryClient.invalidateQueries({ queryKey: ['historial-mantenimiento'] });
              queryClient.invalidateQueries({ queryKey: ['historial-folios'] });
              queryClient.invalidateQueries({ queryKey: ['auditoria-folios-global'] });

              if (typeof BroadcastChannel !== 'undefined') {
                try {
                  const bc = new BroadcastChannel('unidades_estatus_channel');
                  bc.postMessage({ tipo: 'CAMBIO_ESTATUS', tipoTransporte, eco: ecoLimpio, estatus: estatusWizard });
                  bc.close();
                } catch (e) {
                  console.error('Error al emitir por BroadcastChannel:', e);
                }
              }

              Swal.fire({
                icon: 'success',
                title: 'Éxito',
                text: 'Reporte generado y guardado.',
                timer: 1500,
                showConfirmButton: false
              });
              
              return Promise.resolve();
            } finally {
              setCambiandoEstatus(false);
            }
          }}
        />
      )}

      {/* MODAL PARA ASIGNAR NÚMERO DE FOLIO */}
      {isFolioModalOpen && createPortal(
        <div 
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-sm transition-opacity" 
          style={{ overscrollBehavior: 'none' }}
          onClick={() => setIsFolioModalOpen(false)}
          onWheel={(e) => e.stopPropagation()}
          onTouchMove={(e) => e.stopPropagation()}
        >
          <div className="bg-white rounded-2xl w-full max-w-md p-6 shadow-2xl animate-fade-in-up" onClick={(e) => e.stopPropagation()}>
            <h2 className="text-xl font-bold text-slate-800 text-center mb-6">Asignar Número de Folio</h2>
            
            <div className="flex flex-col gap-4">
              <div>
                <label htmlFor="folioInput" className="block text-sm font-semibold text-slate-700 mb-1">
                  Asignar número de folio:
                </label>
                <div className="flex items-center w-full border border-slate-300 rounded-lg overflow-hidden focus-within:border-brand-maroon focus-within:ring-1 focus-within:ring-brand-maroon bg-white transition-all shadow-xs px-3 py-1">
                  <input
                    id="folioInput"
                    type="text"
                    placeholder="Ej. 111 o F-102"
                    value={folioFormValue}
                    onChange={(e) => setFolioFormValue(e.target.value.toUpperCase())}
                    className="flex-1 py-1 text-slate-800 font-bold focus:outline-none bg-transparent uppercase tracking-wider text-base"
                    autoFocus
                  />
                </div>
                <span className="text-slate-400 text-xs mt-1 block font-medium" style={{ fontSize: '0.75rem' }}>Escribe el número de folio físico (números y letras en mayúsculas).</span>
              </div>

              <div className="flex gap-2 mt-4">
                <button
                  type="button"
                  onClick={() => setIsFolioModalOpen(false)}
                  className="flex-1 py-2 bg-slate-400 text-white font-bold rounded-lg hover:bg-slate-500 transition-colors"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={handleGuardarFolio}
                  disabled={isGuardandoFolio}
                  className="flex-1 py-2 text-white font-bold rounded-lg transition-colors"
                  style={{ background: 'var(--brand-maroon-text, #601a2a)' }}
                >
                  {isGuardandoFolio ? 'Guardando...' : 'Guardar'}
                </button>
              </div>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* MODAL PARA ASIGNAR NÚMERO DE INCIDENCIA */}
      {isIncidenceModalOpen && createPortal(
        <div 
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm transition-opacity" 
          style={{ overscrollBehavior: 'none' }}
          onClick={() => setIsIncidenceModalOpen(false)}
          onWheel={(e) => e.stopPropagation()}
          onTouchMove={(e) => e.stopPropagation()}
        >
          <div className="bg-white rounded-xl w-full max-w-md p-8 shadow-2xl animate-fade-in-up" onClick={(e) => e.stopPropagation()}>
            <h2 className="text-2xl font-bold text-slate-800 text-center mb-6">
              {statusDestinoModal === 'percance' ? 'Registrar Percance / Incidencia' : 'Asignar Número de Incidencia'}
            </h2>
            
            <div className="flex flex-col gap-5">
              <div>
                <label htmlFor="incidenciaInput" className="block text-sm font-bold text-slate-700 mb-2">
                  Asignar número de Incidencia (Opcional):
                </label>
                <div className="flex items-center w-full border-2 border-slate-200 rounded-lg overflow-hidden focus-within:border-brand-maroon focus-within:ring-0 bg-white transition-colors">
                  {isEditandoIncidenciaMes ? (
                    <div className="bg-slate-100 border-r border-slate-300 flex items-center px-2 py-2">
                      <input
                        type="text"
                        value={incidenciaMesPrefijo}
                        maxLength={3}
                        autoFocus
                        disabled={isLectura}
                        onChange={(e) => setIncidenciaMesPrefijo(e.target.value.replace(/[^a-zA-Z]/g, '').toUpperCase())}
                        onBlur={() => {
                          if (!incidenciaMesPrefijo.trim()) setIncidenciaMesPrefijo(getMesActualAbrev());
                          setIsEditandoIncidenciaMes(false);
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            if (!incidenciaMesPrefijo.trim()) setIncidenciaMesPrefijo(getMesActualAbrev());
                            setIsEditandoIncidenciaMes(false);
                          }
                        }}
                        className="w-14 px-1 py-1 text-center font-bold text-slate-800 bg-white border border-brand-maroon rounded text-xs focus:outline-none uppercase shadow-xs"
                        placeholder="MES"
                      />
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => !isLectura && setIsEditandoIncidenciaMes(true)}
                      title="Haz clic para editar el mes (ej. OCT)"
                      disabled={isLectura}
                      className="bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold px-4 py-3 border-r border-slate-300 select-none flex items-center gap-1.5 text-sm tracking-wide transition-colors cursor-pointer group disabled:cursor-not-allowed"
                    >
                      <span className="group-hover:text-brand-maroon">{incidenciaMesPrefijo}</span>
                      {!isLectura && (
                        <svg className="w-3.5 h-3.5 text-slate-400 group-hover:text-brand-maroon transition-colors" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" />
                        </svg>
                      )}
                    </button>
                  )}
                  <span className="text-slate-400 font-extrabold select-none pl-3 pr-1">-</span>
                  <input
                    id="incidenciaInput"
                    type="text"
                    placeholder=""
                    value={incidenciaFormValue}
                    onChange={(e) => setIncidenciaFormValue(e.target.value.replace(/[^a-zA-Z0-9]/g, '').toUpperCase())}
                    className="flex-1 px-3 py-3 text-slate-700 font-bold uppercase focus:outline-none bg-transparent"
                    autoFocus={!isEditandoIncidenciaMes}
                    disabled={isLectura}
                  />
                </div>
                <span className="text-slate-400 text-xs mt-1 block font-medium" style={{ fontSize: '0.75rem' }}>Haz clic en el mes para editarlo si es necesario.</span>
              </div>

              <div>
                <label htmlFor="fallaInput" className="block text-sm font-bold text-slate-700 mb-2">
                  {statusDestinoModal === 'percance' ? 'Descripción del Percance:' : 'Falla Reportada:'}
                </label>
                <textarea
                  id="fallaInput"
                  placeholder={statusDestinoModal === 'percance' ? "Describa el percance brevemente..." : "Describa la falla brevemente..."}
                  value={fallaFormValue}
                  maxLength={100}
                  onChange={(e) => setFallaFormValue(e.target.value.replace(/[^a-zA-ZáéíóúÁÉÍÓÚñÑ\s.,;()]/g, '').toUpperCase())}
                  rows={4}
                  className="w-full px-4 py-3 border-2 border-slate-200 rounded-lg focus:outline-none focus:border-brand-maroon focus:ring-0 text-slate-700 font-medium resize-none transition-colors"
                  disabled={isLectura}
                ></textarea>
                <div className="text-right mt-1">
                  <span className={`text-xs font-semibold ${fallaFormValue.length >= 100 ? 'text-red-500' : 'text-slate-400'}`}>
                    {fallaFormValue.length} / 100 letras
                  </span>
                </div>
              </div>

              <div className="flex justify-center gap-4 mt-6">
                <button
                  type="button"
                  onClick={() => setIsIncidenceModalOpen(false)}
                  className="px-6 py-2.5 bg-slate-500 text-white font-semibold rounded-lg hover:bg-slate-600 transition-colors shadow-sm"
                >
                  Cancelar
                </button>
                {!isLectura && (
                  <button
                    type="button"
                    onClick={handleGuardarIncidencia}
                    disabled={isGuardandoIncidencia}
                    className="px-6 py-2.5 text-white font-semibold rounded-lg transition-colors shadow-sm flex items-center justify-center gap-2 hover:opacity-90 disabled:opacity-50"
                    style={{ background: 'var(--brand-maroon-text, #601a2a)' }}
                  >
                    {isGuardandoIncidencia ? 'Guardando...' : 'Continuar →'}
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}