import React, { useState, useEffect, useLayoutEffect, useMemo, useContext, useRef } from 'react';
import { AuthContext } from '../../context/AuthContext';
import { useNavigate } from 'react-router-dom';
import Swal from 'sweetalert2';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import Header from '../../components/Header/Header';
import ExcelPreview from './ExcelVista/ExcelVista';
import ModalTrasladoPatioNorte from './ModalTrasladoPatioNorte';
import ModalReservaT6 from './ModalReservaT6';
import ModalCambioUnidad from './ModalCambioUnidad';
import ModalComparativaAlimentadoras from './ModalComparativaAlimentadoras';
import ModalCiclos from './ModalCiclos';
import LoaderBusAcotma from '../../components/PantallaCarga/LoaderBusAcotma';
import PantallaCargaAcotma from '../../components/PantallaCarga/PantallaCargaAcotma';
import './CargaExcel.css';
import API_BASE from '../../config/api';
import { getFechaActualLocal } from '../../utils/itinerarioUtils';

const ESTATUS_NO_OPERATIVOS = new Set(['mantenimiento', 'percance', 'reserva']);

const normalizeEcoKey = (eco) => String(eco ?? '').trim().replace(/^0+/, '') || '0';

const normalizarEstatusFila = (estatus) => {
  const st = String(estatus || '').trim().toLowerCase();
  if (st.includes('no_programada') || st.includes('no programada')) return 'reserva';
  return st;
};
const valorComparable = (v) => {
  if (v === null || v === undefined || v === false) return '';
  if (typeof v === 'object') return JSON.stringify(v);
  return String(v);
};

const mismoValor = (a, b, k) => valorComparable(a?.[k]) === valorComparable(b?.[k]);

// Detecta relevos asignados a unidades que están fuera de operación en el servidor
// (ej. enviadas a mantenimiento/reserva o reemplazadas por Mesa de Control mientras se editaba).
// Permite que usuarios de Programación/Pasteles activen intencionalmente una unidad de reserva a operación.
const detectarRelevosEnUnidadesNoOperativas = ({ modificadas, baseline, frescos, isRelevos }) => {
  const invalidas = [];
  const invalidEcoKeys = new Set();

  modificadas.forEach((row) => {
    const eco = String(row.ECONOMICO ?? '');
    const ecoKey = normalizeEcoKey(eco);
    const base = baseline.get(ecoKey);
    const fresca = frescos.get(ecoKey);
    if (!fresca) return;

    const cambioRelevo = !mismoValor(row, base, 'RELEVO_TARJETON') ||
                         !mismoValor(row, base, 'RELEVO_CONDUCTOR') ||
                         !mismoValor(row, base, 'RELEVO_HORA');
    const tieneRelevoNuevo = Boolean(
      String(row.RELEVO_TARJETON || '').trim() ||
      String(row.RELEVO_CONDUCTOR || '').trim() ||
      String(row.RELEVO_HORA || '').trim()
    );
    if (!cambioRelevo || !tieneRelevoNuevo) return;

    const estatusBase = normalizarEstatusFila(base?.ESTATUS);
    const estatusFresco = normalizarEstatusFila(fresca.ESTATUS);
    const estatusMio = normalizarEstatusFila(row.ESTATUS);
    const esNoOperativaEnServidor = ESTATUS_NO_OPERATIVOS.has(estatusFresco);

    if (!esNoOperativaEnServidor) return;

    const cambioEnServidorANoOperativa = estatusFresco !== estatusBase;
    const bloqueadoParaEsteUsuario = isRelevos || cambioEnServidorANoOperativa || estatusMio !== 'operacion';
    if (!bloqueadoParaEsteUsuario) return;

    // Buscar si esta unidad fue reemplazada por otra unidad activa en operación
    let reemplazo = null;
    for (const item of frescos.values()) {
      const rawDesde = String(item.CAMBIO_DESDE || item.cambio_desde || '').trim();
      if (rawDesde && normalizeEcoKey(rawDesde) === ecoKey && normalizarEstatusFila(item.ESTATUS) === 'operacion') {
        reemplazo = item;
        break;
      }
    }

    invalidEcoKeys.add(ecoKey);
    invalidas.push({
      eco,
      estatus: estatusFresco,
      reemplazoEco: reemplazo ? String(reemplazo.ECONOMICO) : null,
      reemplazoRuta: reemplazo ? String(reemplazo.RUTA || '') : '',
      reemplazoCorrida: reemplazo ? String(reemplazo.CORRIDAS || '') : '',
    });
  });

  return { invalidas, invalidEcoKeys };
};

// Reconstruye la tabla con los datos frescos del servidor, descartando únicamente los cambios
// en unidades inválidas y conservando los demás relevos/cambios válidos ya capturados por el usuario.
const sincronizarPreviewConServidor = ({ datosFrescosRaw, previewData, baseline, frescos, invalidEcoKeys }) => {
  const previewMap = new Map(previewData.map((r) => [normalizeEcoKey(r.ECONOMICO), r]));

  const datosActualizados = datosFrescosRaw.map((item) => {
    const fresca = normalizarFilaServidor(item);
    const ecoKey = normalizeEcoKey(fresca.ECONOMICO);
    if (invalidEcoKeys.has(ecoKey)) {
      return fresca;
    }
    const userRow = previewMap.get(ecoKey);
    const oldBase = baseline.get(ecoKey);
    if (userRow && oldBase && JSON.stringify(oldBase) !== JSON.stringify(userRow)) {
      const merged = { ...fresca };
      Object.keys(userRow).forEach((k) => {
        if (!mismoValor(userRow, oldBase, k)) {
          merged[k] = userRow[k];
        }
      });
      return merged;
    }
    return fresca;
  });

  const quedanCambiosValidos = datosActualizados.some((r) => {
    const ecoKey = normalizeEcoKey(r.ECONOMICO);
    const freshRow = frescos.get(ecoKey);
    return !freshRow || JSON.stringify(freshRow) !== JSON.stringify(r);
  });

  return { datosActualizados, quedanCambiosValidos };
};

// /despacho/hoy devuelve en TARJETON/NOMBRE_CONDUCTOR al conductor "efectivo" (el de relevo si ya pasó su
// hora). Para editar y guardar se debe usar siempre al titular real; de lo contrario, al guardar el relevo
// quedaría como titular y duplicado en la misma unidad.
const normalizarFilaServidor = (item) => {
  let row = { ...item };
  if (item.ESTATUS === 'no_programada' || item.ESTATUS === 'no programada') {
    row.ESTATUS = 'reserva';
  }
  if ('TARJETON_TITULAR' in row && row.TARJETON_TITULAR) {
    row.TARJETON = row.TARJETON_TITULAR;
    row.NOMBRE_CONDUCTOR = row.CONDUCTOR_TITULAR || row.NOMBRE_CONDUCTOR || '';
  }
  const encierroVal = row.HORA_ENCIERRO || row.hora_encierro || row['HORA DE ENCIERRO'] || '';
  row.HORA_ENCIERRO = encierroVal;
  row.hora_encierro = encierroVal;
  row['HORA DE ENCIERRO'] = encierroVal;
  return row;
};

// Genera un resumen legible de los cambios realizados en una unidad económica para notificar al usuario en alertas
const describirCambiosUnidad = (row, base) => {
  const cambios = [];
  const tipo = row.TIPO_DE_UNIDAD || row.TIPO || '';

  if (!base) {
    if (row.RUTA) cambios.push(`Ruta ${row.RUTA}`);
    if (row.CORRIDAS) cambios.push(`Corrida ${row.CORRIDAS}`);
    if (row.TARJETON || row.NOMBRE_CONDUCTOR) {
      const parts = [row.TARJETON ? `Tarjetón ${row.TARJETON}` : '', row.NOMBRE_CONDUCTOR].filter(Boolean);
      cambios.push(parts.join(' - '));
    }
    if (row.ESTATUS) cambios.push(`Estatus: ${row.ESTATUS}`);
    return { tipo, texto: cambios.length > 0 ? cambios.join(', ') : 'Nueva unidad agregada' };
  }

  const estNuevo = String(row.ESTATUS || '').toLowerCase().trim();
  const estBase = String(base.ESTATUS || '').toLowerCase().trim();

  // Si la unidad fue dada de baja de servicio a reserva o mantenimiento (como en cambio de unidad o falta de T6)
  if (estNuevo !== estBase && (estNuevo === 'reserva' || estNuevo === 'mantenimiento' || estNuevo === 'percance')) {
    const motivo = row.FALLA || row.MOTIVO || row.MOTIVO_ESTATUS || '';
    const detalleBaja = motivo ? ` (${motivo})` : ' (Servicio retirado)';
    return { tipo, texto: `Pasó a ${estNuevo.toUpperCase()}${detalleBaja}` };
  }

  if (!mismoValor(row, base, 'ESTATUS')) {
    cambios.push(`Estatus: ${row.ESTATUS}`);
  }
  if (!mismoValor(row, base, 'RUTA')) {
    cambios.push(row.RUTA ? `Ruta ${row.RUTA}` : 'Ruta retirada');
  }
  if (!mismoValor(row, base, 'CORRIDAS')) {
    cambios.push(row.CORRIDAS ? `Corrida ${row.CORRIDAS}` : 'Corrida retirada');
  }
  if (!mismoValor(row, base, 'TARJETON') || !mismoValor(row, base, 'NOMBRE_CONDUCTOR')) {
    const chofer = row.NOMBRE_CONDUCTOR || '';
    const tarj = row.TARJETON ? `Tarjetón ${row.TARJETON}` : '';
    const info = [tarj, chofer].filter(Boolean).join(' - ');
    cambios.push(info || 'Conductor retirado');
  }
  if (!mismoValor(row, base, 'RELEVO_TARJETON') || !mismoValor(row, base, 'RELEVO_CONDUCTOR') || !mismoValor(row, base, 'RELEVO_HORA')) {
    const relChofer = row.RELEVO_CONDUCTOR || (row.RELEVO_TARJETON ? `Tarj. ${row.RELEVO_TARJETON}` : '');
    const relHora = row.RELEVO_HORA ? ` (${row.RELEVO_HORA})` : '';
    const infoRel = `${relChofer}${relHora}`.trim();
    if (infoRel) {
      cambios.push(`Relevo: ${infoRel}`);
    }
  }
  if (!mismoValor(row, base, 'HORA_DE_ACOPLE') || !mismoValor(row, base, 'ACOPLE')) {
    const valAcople = row.HORA_DE_ACOPLE || row.ACOPLE || '';
    if (valAcople) {
      cambios.push(`Acople: ${valAcople}`);
    }
  }
  if (!mismoValor(row, base, 'HORA_ENCIERRO')) {
    if (row.HORA_ENCIERRO) {
      cambios.push(`Encierro: ${row.HORA_ENCIERRO}`);
    }
  }
  if (!mismoValor(row, base, 'FALLA') || !mismoValor(row, base, 'MOTIVO')) {
    const mot = row.FALLA || row.MOTIVO || '';
    if (mot) {
      cambios.push(`Motivo: ${mot}`);
    }
  }

  if (cambios.length === 0) {
    cambios.push('Modificación de datos');
  }

  return { tipo, texto: cambios.join(', ') };
};

export default function CargaExcel({ isPasteles = false }) {
  const navigate = useNavigate();
  const { user } = useContext(AuthContext);
  const queryClient = useQueryClient();
  const [previewData, setPreviewData] = useState([]);
  const fileInputRef = useRef(null);
  const [hasChanges, setHasChanges] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [verInicio, setVerInicio] = useState(false);
  const [inicioData, setInicioData] = useState([]);
  const [cargandoInicio, setCargandoInicio] = useState(false);
  const [tabActiva, setTabActiva] = useState('HOY');
  const [showTrasladoModal, setShowTrasladoModal] = useState(false);
  const [showReservaModal, setShowReservaModal] = useState(false);
  const [showCiclosModal, setShowCiclosModal] = useState(false);
  const [showComparativaModal, setShowComparativaModal] = useState(false);
  const [modalCambioData, setModalCambioData] = useState({
    isOpen: false,
    unidadSaliente: null,
    outgoingIndex: null,
    nuevoEstatus: 'mantenimiento',
  });

  const _roleCodigo = String(user?.role?.codigo || '').toUpperCase().trim();
  const _roleNombre = String(user?.role?.nombre || '').toUpperCase().trim();
  const _usuario = String(user?.usuario || '').toLowerCase().trim();
  const _nombreCompleto = String(user?.nombre_completo || '').toLowerCase().trim();
  const isAdminOrEnrique = _roleCodigo === 'ADMIN' || _roleCodigo === 'ADMINISTRADOR'
    || _roleNombre === 'ADMIN' || _roleNombre === 'ADMINISTRADOR'
    || _usuario.includes('enrique')
    || _usuario.includes('erik')
    || _nombreCompleto.includes('erik');
  const isRelevos = _roleCodigo === 'RELEVOS' || _roleCodigo === 'REVELOS'
    || _roleNombre === 'RELEVOS' || _roleNombre === 'REVELOS'
    || sessionStorage.getItem('vistaPreview') === 'RELEVOS';
  const [isApplyingCambioDia, setIsApplyingCambioDia] = useState(false);

  const getAuthHeaders = () => {
    const token = (localStorage.getItem('token') || sessionStorage.getItem('token'));
    return {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${token}`
    };
  };

  const fetchCatalogos = async ({ signal }) => {
    const headers = getAuthHeaders();
    const [resUnidades, resConductores, resRutas, resManiobristas] = await Promise.all([
      fetch(`${API_BASE}/api/despacho/catalogo/unidades`, { headers, signal }),
      fetch(`${API_BASE}/api/conductores`, { headers, signal }),
      fetch(`${API_BASE}/api/despacho/rutas`, { headers, signal }),
      fetch(`${API_BASE}/api/maniobristas`, { headers, signal })
    ]);

    if (!resUnidades.ok || !resConductores.ok || !resRutas.ok || !resManiobristas.ok) {
      throw new Error('Error al cargar catálogos');
    }

    const unidades = await resUnidades.json();
    const conductores = await resConductores.json();
    const rutas = await resRutas.json();
    const maniobristas = await resManiobristas.json();

    return {
      unidades: Array.isArray(unidades) ? unidades : [],
      conductores: Array.isArray(conductores) ? conductores : [],
      maniobristas: Array.isArray(maniobristas) ? maniobristas : [],
      rutasObj: rutas || { troncales: [], alimentadoras: [] }
    };
  };

  const { data: catalogos } = useQuery({
    queryKey: ['capturista-catalogos'],
    queryFn: fetchCatalogos,
    staleTime: 1000 * 60 * 30,
  });

  const catalogUnidades = catalogos?.unidades || [];
  const catalogConductores = catalogos?.conductores || [];
  const catalogManiobristas = catalogos?.maniobristas || [];
  const catalogRutasObj = catalogos?.rutasObj || { troncales: [], alimentadoras: [] };

  // Conexión con Atención Médica: alertas por restricciones médicas al asignar conductor/relevo
  const { data: restriccionesMedicasList = [] } = useQuery({
    queryKey: ['atencion-medica-restricciones'],
    queryFn: async ({ signal }) => {
      try {
        const res = await fetch(`${API_BASE}/api/atencion-medica/restricciones-activas`, {
          headers: getAuthHeaders(),
          signal,
        });
        if (!res.ok) return [];
        const json = await res.json().catch(() => ({}));
        return Array.isArray(json?.restricciones) ? json.restricciones : [];
      } catch {
        return [];
      }
    },
    staleTime: 1000 * 60,
    refetchOnWindowFocus: true,
  });

  const restriccionesMedicasMap = useMemo(() => {
    const mapa = {};
    for (const item of restriccionesMedicasList) {
      const raw = String(item?.tarjeton || '').trim();
      const n = parseInt(raw, 10);
      const tNorm = isNaN(n) ? raw : String(n);
      if (tNorm) {
        mapa[tNorm] = item;
      }
    }
    return mapa;
  }, [restriccionesMedicasList]);

  const verificarRestriccionMedica = async (tarjeton, fila, rol = 'titular') => {
    const tNorm = normalizeTarjeton(tarjeton);
    const restriccion = restriccionesMedicasMap[tNorm];
    if (!restriccion) return true;

    const textoMedico = String(restriccion.restricciones_medicas || '').trim();
    if (!textoMedico) return true;

    const ecoLabel = fila?.['ECONOMICO'] || 'esta unidad';
    const rolLabel = rol === 'relevo' ? ' como relevo' : '';

    const detalleHtml = `
      <div style="text-align:left;font-size:0.9rem;line-height:1.45;">
        <p style="margin:0 0 8px;">
          El operador <strong>${restriccion.nombre}</strong> (<strong>T-${restriccion.tarjeton}</strong>)
          cuenta con una restricción médica registrada en <strong>Atención Médica</strong> (${restriccion.estatus_control_label}).
        </p>
        <p style="margin:0;padding:8px 10px;background:#f8fafc;border-left:3px solid #0f766e;border-radius:6px;">
          <strong>Restricción médica:</strong> ${textoMedico}
        </p>
      </div>
    `;

    const res = await Swal.fire({
      icon: 'warning',
      title: 'Restricción Médica del Operador',
      html: detalleHtml,
      showCancelButton: true,
      confirmButtonColor: '#0f766e',
      cancelButtonColor: '#6b7280',
      confirmButtonText: `Continuar y asignar${rolLabel} (Unidad ${ecoLabel})`,
      cancelButtonText: 'Cancelar',
    });

    return Boolean(res.isConfirmed);
  };

  const fetchDatos = async ({ queryKey, signal }) => {
    const [_key, tab] = queryKey;
    const headers = getAuthHeaders();
    let url = `${API_BASE}/api/despacho/hoy`;
    if (tab === 'MANANA') url = `${API_BASE}/api/despacho/manana`;
    else if (tab === 'FESTIVO') url = `${API_BASE}/api/despacho/especifico/festivo`;

    const response = await fetch(url, {
      signal,
      headers
    });
    if (!response.ok) {
      if (response.status === 401) throw new Error('Tu sesión ha expirado. Por favor recarga o inicia sesión de nuevo.');
      if (response.status === 504 || response.status === 502) throw new Error('El servidor tardó demasiado en responder (Timeout).');
      let msg = `Error ${response.status} al consultar el estado de ${tab}`;
      try {
        const errJson = await response.json();
        if (errJson?.message) msg = errJson.message;
      } catch (_) {}
      throw new Error(msg);
    }
    const datos = await response.json();
    return Array.isArray(datos) ? datos : [];
  };

  const [moduloInicializado, setModuloInicializado] = useState(false);

  const { data: serverData, isLoading: cargandoTabla, refetch: refetchData } = useQuery({
    queryKey: ['despacho-datos', tabActiva],
    queryFn: fetchDatos,
    staleTime: 5000,
    refetchInterval: false, // Prevención de sobreescritura de tabla por Polling (15s)
    refetchOnWindowFocus: false,
  });

  useEffect(() => {
    if (!cargandoTabla && serverData) {
      setModuloInicializado(true);
    }
  }, [cargandoTabla, serverData]);


  // Snapshot de lo que está en el servidor al cargar (por ECONOMICO). Permite guardar solo las unidades
  // realmente modificadas y detectar si alguien más las cambió mientras se editaba.
  const baselineRef = useRef(new Map());

  useLayoutEffect(() => {
    if (serverData && !hasChanges) {
      const dataToSet = serverData.map(normalizarFilaServidor);
      const newMap = new Map();
      dataToSet.forEach(r => {
        newMap.set(normalizeEcoKey(r.ECONOMICO), r);
      });
      baselineRef.current = newMap;
      setPreviewData(dataToSet);
    }
  }, [serverData, hasChanges, tabActiva]);

  const handleTabChange = (nuevaTab) => {
    if (tabActiva === nuevaTab) return;
    if (hasChanges && !window.confirm("Tienes cambios sin guardar. ¿Deseas descartarlos y cambiar de pestaña?")) return;
    setHasChanges(false);
    setPreviewData([]);
    setTabActiva(nuevaTab);
  };

  const trimString = (str) => String(str ?? '').trim();

  const normalizeTarjeton = (t) => {
    const n = parseInt(String(t || '').trim(), 10);
    return isNaN(n) ? String(t || '').trim() : String(n);
  };

  const normalizarTipoUnidad = (tipo) => {
    if (!tipo) return 'URBANUSS';
    let t = tipo.toString().trim().toUpperCase();
    return t === 'URBANUS' ? 'URBANUSS' : t;
  };

  const excelPreviewData = useMemo(() => {
    if (verInicio) return inicioData;
    return previewData.map((fila, originalIndex) => ({ ...fila, __originalIndex: originalIndex }));
  }, [verInicio, inicioData, previewData]);


  const faltaEnProcesoRef = useRef(new Set());

  const solicitarFaltaSiAplica = async (originalTarjeton, originalName, ecoUnidad, rol = 'conductor') => {
    // Si no estamos en la pestaña del día operativo (HOY), ej. DÍA SIGUIENTE (MANANA),
    // no se debe registrar falta al operador reemplazado porque es planificación futura.
    if (tabActiva !== 'HOY') return;
    if (!originalTarjeton) return;
    const origConductorObj = catalogConductores.find(
      c => normalizeTarjeton(c.tarjeton) === normalizeTarjeton(originalTarjeton)
    );

    if (!origConductorObj) return;

    const fechaHoy = getFechaActualLocal();
    const lockKey = `${origConductorObj.id || originalTarjeton}_${fechaHoy}`;

    // Si ya se está procesando una falta para este conductor o ya está en estatus de falta hoy, evitar duplicados
    if (faltaEnProcesoRef.current.has(lockKey)) {
      console.warn('Ya se está procesando la solicitud de falta para este conductor:', lockKey);
      return;
    }

    if (origConductorObj.estado_servicio === 'falta') {
      console.log('El operador ya se encuentra en estatus de falta, no se registrará duplicado.');
      return;
    }

    faltaEnProcesoRef.current.add(lockKey);
    const labelRol = rol === 'relevo' ? 'relevo' : 'conductor';

    try {
      const confirmFalta = await Swal.fire({
        title: `¿Registrar falta al ${labelRol} anterior?`,
        html: `
          <div style="text-align: left; font-size: 0.9rem; color: #334155; line-height: 1.5;">
            <p style="margin-bottom: 0.5rem;">Se ha retirado/reemplazado al ${labelRol} <strong>${originalName || originalTarjeton}</strong> (Tarjetón: <strong>${originalTarjeton}</strong>) de la unidad <strong>Eco #${ecoUnidad || 'N/A'}</strong>.</p>
            <p style="color: #64748b;">¿Deseas registrar una <strong>falta no justificada</strong> a su expediente en el sistema?</p>
          </div>
        `,
        icon: 'question',
        showCancelButton: true,
        confirmButtonColor: '#dc2626',
        cancelButtonColor: '#475569',
        confirmButtonText: 'Sí, registrar falta',
        cancelButtonText: 'No, solo reemplazar',
        reverseButtons: true,
        showLoaderOnConfirm: true,
        allowOutsideClick: () => !Swal.isLoading(),
        preConfirm: async () => {
          try {
            const headers = { ...getAuthHeaders(), 'Content-Type': 'application/json' };
            const response = await fetch(`${API_BASE}/api/conductores/${origConductorObj.id}/agregar-falta`, {
              method: 'POST',
              headers,
              body: JSON.stringify({
                fecha: fechaHoy,
                motivo: `Inasistencia por reemplazo de tarjetón en Programación (Eco: ${ecoUnidad || 'N/A'})`
              })
            });

            const data = await response.json();
            if (!response.ok) {
              throw new Error(data.message || 'No se pudo registrar la falta.');
            }
            return data;
          } catch (err) {
            Swal.showValidationMessage(err.message || 'Error de conexión con el servidor');
            return false;
          }
        }
      });

      if (confirmFalta.isConfirmed && confirmFalta.value) {
        const data = confirmFalta.value;
        origConductorObj.estado_servicio = 'falta';

        if (!data.duplicada_evitada && !data.ya_existia) {
          origConductorObj.faltas = (origConductorObj.faltas || 0) + 1;
        }

        if (data.inhabilitado) {
          origConductorObj.estatus = 'inhabilitado';
          Swal.fire({
            icon: 'warning',
            title: 'Operador No Asignado',
            html: `El operador <b>${origConductorObj.nombre}</b> ha quedado <b>NO ASIGNADO</b> automáticamente al acumular 4 faltas en un lapso de 30 días.<br/><br/><small style="color: #64748b;">No podrá ser asignado en ninguna unidad del sistema hasta justificar sus faltas.</small>`,
            confirmButtonColor: '#ef4444'
          });
        } else {
          Swal.fire({
            icon: 'success',
            title: data.ya_existia || data.duplicada_evitada ? 'Falta Ya Registrada' : 'Falta Registrada',
            text: data.message || `Se ha registrado la falta en el expediente de ${origConductorObj.nombre}.`,
            confirmButtonColor: '#10b981',
            timer: 1800
          });
        }
      }
    } catch (err) {
      console.error('Error al solicitar falta:', err);
    } finally {
      setTimeout(() => {
        faltaEnProcesoRef.current.delete(lockKey);
      }, 1000);
    }
  };

  const handleUpdateRecord = async (index, field, value) => {
    if (index == null || index < 0 || index >= previewData.length) return;
    const updatedData = [...previewData];
    updatedData[index] = { ...updatedData[index] };
    const valStr = String(value ?? '').trim();

    if (field === 'ESTATUS') {
      if (valStr === 'mantenimiento') {
        if (isPasteles) {
          const currentEco = updatedData[index]?.ECONOMICO;
          const hasService = Boolean(
            updatedData[index]['RUTA'] ||
            updatedData[index]['TARJETON'] ||
            updatedData[index]['NOMBRE_CONDUCTOR'] ||
            updatedData[index]['CORRIDAS'] ||
            String(updatedData[index]['ESTATUS'] || '').toLowerCase() === 'operacion'
          );

          if (hasService) {
            setModalCambioData({
              isOpen: true,
              unidadSaliente: { ...updatedData[index] },
              outgoingIndex: index,
              nuevoEstatus: valStr,
            });
            return;
          }
        }
      }

      if (valStr === 'mantenimiento' || valStr === 'reserva') {

        updatedData[index]['ESTATUS'] = valStr;
        updatedData[index]['RUTA'] = '';
        updatedData[index]['TARJETON'] = '';
        updatedData[index]['NOMBRE_CONDUCTOR'] = '';
        updatedData[index]['RELEVO_TARJETON'] = '';
        updatedData[index]['RELEVO_CONDUCTOR'] = '';
        updatedData[index]['RELEVO_HORA'] = '';
        updatedData[index]['HORA_DE_ACOPLE'] = '';
        updatedData[index]['HORA_SALIDA_PATIO'] = '';
        updatedData[index]['ACOPLE'] = '';
        updatedData[index]['HORA_REAL_SALIDA_PATIO'] = '';
        updatedData[index]['CORRIDAS'] = null;
        updatedData[index]['PATIO_NORTE'] = false;
        updatedData[index]['ITINERARIO'] = false;
        updatedData[index]['HORA_INCORPORACION'] = '';
        updatedData[index]['HORA_DESINCORPORACION'] = '';
        updatedData[index]['TARJETON_MANIOBRISTA'] = '';
        updatedData[index]['NOMBRE_MANIOBRISTA'] = '';
        if (valStr === 'reserva') {
          updatedData[index]['FALLA'] = '';
          updatedData[index]['CICLO'] = '';
          updatedData[index]['MOTIVO'] = '';
          updatedData[index]['MOTIVO_ESTATUS'] = '';
        }
      } else {
        updatedData[index]['ESTATUS'] = valStr;
      }
      setPreviewData(updatedData);
      setHasChanges(true);
      return;
    }

    if (field === 'RELEVO_TARJETON') {
      if (valStr === '') {
        updatedData[index]['RELEVO_TARJETON'] = '';
        updatedData[index]['RELEVO_CONDUCTOR'] = '';
        setPreviewData(updatedData);
        setHasChanges(true);
        return;
      }

      const newDriverConductor = catalogConductores.find(c => normalizeTarjeton(c.tarjeton) === normalizeTarjeton(valStr));
      const newDriverName = newDriverConductor ? (newDriverConductor.nombre || '').toUpperCase() : '';

      if (newDriverConductor && newDriverConductor.estatus === 'inhabilitado') {
        Swal.fire({
          icon: 'error',
          title: 'Operador No Asignado',
          text: `El operador ${newDriverName} (Tarjetón: ${newDriverConductor.tarjeton}) está NO ASIGNADO por acumulación de faltas y no puede ser asignado.`,
          confirmButtonColor: '#ef4444'
        });
        return;
      }

      if (newDriverConductor && newDriverConductor.estado_servicio === 'falta') {
        const confirm = await Swal.fire({
          title: 'Confirmar asignación',
          text: `El operador ${newDriverName} está en estatus de FALTA. ¿Deseas asignarlo a la unidad ${updatedData[index]['ECONOMICO']} como relevo y cambiar su estatus a en servicio?`,
          icon: 'warning',
          showCancelButton: true,
          confirmButtonColor: '#c5a059',
          cancelButtonColor: '#6b7280',
          confirmButtonText: 'Sí, asignar',
          cancelButtonText: 'Cancelar'
        });
        if (!confirm.isConfirmed) return;
        newDriverConductor.estado_servicio = 'en_servicio';
      }

      if (valStr) {
        const st = normalizarEstatusFila(updatedData[index]['ESTATUS']);
        if (st === 'mantenimiento' || st === 'percance') {
          Swal.fire({
            icon: 'warning',
            title: 'Unidad no operativa',
            text: `La unidad Eco #${updatedData[index]['ECONOMICO']} se encuentra en ${st.toUpperCase()} y no puede recibir relevo.`,
            confirmButtonColor: '#c5a059'
          });
          return;
        }
        if (st === 'reserva') {
          Swal.fire({
            icon: 'warning',
            title: 'Unidad en Reserva',
            text: `La unidad Eco #${updatedData[index]['ECONOMICO']} está en RESERVA (sin ruta asignada). Solo las unidades en operación pueden tener relevo.`,
            confirmButtonColor: '#c5a059'
          });
          return;
        }
      }

      const permitidoMedico = await verificarRestriccionMedica(valStr, updatedData[index], 'relevo');
      if (!permitidoMedico) return;

      updatedData[index]['RELEVO_TARJETON'] = valStr;
      updatedData[index]['RELEVO_CONDUCTOR'] = newDriverName;
      setPreviewData(updatedData);
      setHasChanges(true);
      return;
    }

    if (field === 'RELEVO_HORA') {
      if (valStr) {
        const st = normalizarEstatusFila(updatedData[index]['ESTATUS']);
        if (ESTATUS_NO_OPERATIVOS.has(st)) {
          Swal.fire({
            icon: 'warning',
            title: 'Unidad no operativa',
            text: `La unidad Eco #${updatedData[index]['ECONOMICO']} se encuentra en ${st.toUpperCase()} y no puede recibir horario de relevo.`,
            confirmButtonColor: '#c5a059'
          });
          return;
        }
      }
      updatedData[index]['RELEVO_HORA'] = value;
      setPreviewData(updatedData);
      setHasChanges(true);
      return;
    }

    if (field === 'TARJETON') {
      const currentTarjeton = updatedData[index]['TARJETON'];
      const currentDriverName = updatedData[index]['NOMBRE_CONDUCTOR'];
      const currentEco = updatedData[index]['ECONOMICO'];

      if (valStr === '') {
        if (isPasteles && currentTarjeton) {
          await solicitarFaltaSiAplica(currentTarjeton, currentDriverName, currentEco, 'conductor');
        }
        updatedData[index]['TARJETON'] = '';
        updatedData[index]['NOMBRE_CONDUCTOR'] = '';
        setPreviewData(updatedData);
        setHasChanges(true);
        return;
      }

      const newDriverConductor = catalogConductores.find(c => normalizeTarjeton(c.tarjeton) === normalizeTarjeton(valStr));
      const newDriverName = newDriverConductor ? (newDriverConductor.nombre || '').toUpperCase() : '';

      if (newDriverConductor && newDriverConductor.estatus === 'inhabilitado') {
        Swal.fire({
          icon: 'error',
          title: 'Operador No Asignado',
          text: `El operador ${newDriverName} (Tarjetón: ${newDriverConductor.tarjeton}) está NO ASIGNADO por acumulación de faltas y no puede ser asignado.`,
          confirmButtonColor: '#ef4444'
        });
        return;
      }

      if (newDriverConductor && newDriverConductor.estado_servicio === 'falta') {
        const confirm = await Swal.fire({
          title: 'Confirmar asignación',
          text: `El operador ${newDriverName} está en estatus de FALTA. ¿Deseas asignarlo a la unidad ${updatedData[index]['ECONOMICO']} y cambiar su estatus a en servicio?`,
          icon: 'warning',
          showCancelButton: true,
          confirmButtonColor: '#c5a059',
          cancelButtonColor: '#6b7280',
          confirmButtonText: 'Sí, asignar',
          cancelButtonText: 'Cancelar'
        });
        if (!confirm.isConfirmed) return;
        newDriverConductor.estado_servicio = 'en_servicio';
      }

      const permitidoMedico = await verificarRestriccionMedica(valStr, updatedData[index], 'titular');
      if (!permitidoMedico) return;

      if (isPasteles && currentTarjeton && normalizeTarjeton(currentTarjeton) !== normalizeTarjeton(valStr)) {
        await solicitarFaltaSiAplica(currentTarjeton, currentDriverName, currentEco, 'conductor');
      }

      updatedData[index]['TARJETON'] = valStr;
      updatedData[index]['NOMBRE_CONDUCTOR'] = newDriverName;
      if (valStr) {
        const st = String(updatedData[index]['ESTATUS'] || '').toLowerCase();
        if (st === 'reserva' || st === 'mantenimiento' || st === 'percance' || st.includes('no_programada') || st.includes('no programada')) {
          updatedData[index]['ESTATUS'] = 'operacion';
        }
      }
      setPreviewData(updatedData);
      setHasChanges(true);
      return;
    } else if (field === 'TARJETON_MANIOBRISTA') {
      if (valStr === '') {
        updatedData[index]['TARJETON_MANIOBRISTA'] = '';
        updatedData[index]['NOMBRE_MANIOBRISTA'] = '';
        setPreviewData(updatedData);
        setHasChanges(true);
        return;
      }

      const newManiobristaCatalog = catalogManiobristas.find(m => normalizeTarjeton(m.tarjeton) === normalizeTarjeton(valStr));
      const newManiobristaName = newManiobristaCatalog ? newManiobristaCatalog.nombre : '';

      if (newManiobristaCatalog && newManiobristaCatalog.estado_servicio === 'falta') {
        const confirm = await Swal.fire({
          title: 'Confirmar asignación',
          text: `El maniobrista ${newManiobristaName} está en estatus de FALTA. ¿Deseas asignarlo a la unidad ${updatedData[index]['ECONOMICO']} y cambiar su estatus a en servicio?`,
          icon: 'warning',
          showCancelButton: true,
          confirmButtonColor: '#c5a059',
          cancelButtonColor: '#6b7280',
          confirmButtonText: 'Sí, asignar',
          cancelButtonText: 'Cancelar'
        });
        if (!confirm.isConfirmed) return;
        newManiobristaCatalog.estado_servicio = 'en_servicio';
      }

      updatedData[index]['TARJETON_MANIOBRISTA'] = valStr;
      updatedData[index]['NOMBRE_MANIOBRISTA'] = newManiobristaName;
      setPreviewData(updatedData);
      setHasChanges(true);
      return;
    } else if (field === 'ECONOMICO') {
      const shortcutEco = valStr ? valStr.padStart(3, '0') : '';
      const unidad = catalogUnidades.find(u => trimString(u.numero_eco) === shortcutEco || trimString(u.numero_eco) === valStr);
      updatedData[index]['ECONOMICO'] = shortcutEco;
      if (unidad) {
        updatedData[index]['TIPO_DE_UNIDAD'] = normalizarTipoUnidad(unidad.tipo);
      }
    } else if (field === 'HORA_DE_ACOPLE' || field === 'HORA_SALIDA_PATIO') {
      updatedData[index]['HORA_DE_ACOPLE'] = value;
      updatedData[index]['HORA_SALIDA_PATIO'] = value;
      if (value) {
        const st = String(updatedData[index]['ESTATUS'] || '').toLowerCase();
        if (st === 'reserva' || st === 'mantenimiento' || st === 'percance' || st.includes('no_programada') || st.includes('no programada')) {
          updatedData[index]['ESTATUS'] = 'operacion';
        }
      }
    } else if (field === 'HORA_ENCIERRO' || field === 'hora_encierro' || field === 'HORA DE ENCIERRO') {
      updatedData[index]['HORA_ENCIERRO'] = value;
      updatedData[index]['hora_encierro'] = value;
      updatedData[index]['HORA DE ENCIERRO'] = value;
    } else {
      updatedData[index][field] = value;
      if ((field === 'RUTA' || field === 'CORRIDAS') && value) {
        const st = String(updatedData[index]['ESTATUS'] || '').toLowerCase();
        if (st === 'reserva' || st === 'mantenimiento' || st === 'percance' || st.includes('no_programada') || st.includes('no programada')) {
          updatedData[index]['ESTATUS'] = 'operacion';
        }
      }
    }

    setPreviewData(updatedData);
    setHasChanges(true);
  };

  // ─── HELPER: CARGA UNA IMAGEN DESDE /public Y LA CONVIERTE A PNG BASE64 ──────
  // Usa un <canvas> intermedio para: 1) soportar WEBP en jsPDF (que solo acepta
  // JPEG/PNG/otros formatos rasterizados de forma confiable) y 2) obtener las
  // dimensiones reales de la imagen para poder calcular su proporción y que
  // nunca se vea deformada al insertarla en el PDF.
  const loadImageAsBase64 = (url) => {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        const canvas = document.createElement('canvas');
        canvas.width = img.naturalWidth;
        canvas.height = img.naturalHeight;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0);
        resolve({
          base64: canvas.toDataURL('image/png'),
          width: img.naturalWidth,
          height: img.naturalHeight,
        });
      };
      img.onerror = reject;
      img.src = url;
    });
  };

  // ─── GENERA EL PDF Y RETORNA EL BASE64 ───────────────────────────────────────
  const generarPDFProgramacion = async () => {
    const [jsPdfMod, autoTableMod] = await Promise.all([
      import('jspdf'),
      import('jspdf-autotable'),
    ]);
    const jsPDF = jsPdfMod.jsPDF || jsPdfMod.default;
    const autoTable = autoTableMod.default || autoTableMod;

    const doc = new jsPDF({ orientation: 'landscape' });
    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();

    const fecha = new Date().toLocaleDateString('es-MX', {
      weekday: 'long', year: 'numeric', month: 'long', day: 'numeric'
    });
    const horaGeneracion = new Date().toLocaleTimeString('es-MX', {
      hour: '2-digit', minute: '2-digit'
    });

    // ── Colores corporativos ──
    const vino = [107, 29, 51];
    const vinoOscuro = [74, 16, 32];
    const dorado = [197, 160, 89];
    const grisTexto = [75, 85, 99];

    // ── ENCABEZADO ──
    const headerAlto = 26;
    doc.setFillColor(...vino);
    doc.rect(0, 0, pageWidth, headerAlto, 'F');
    // Franja dorada inferior del header
    doc.setFillColor(...dorado);
    doc.rect(0, headerAlto, pageWidth, 1.2, 'F');

    const logoAltoMM = 15; // alto máximo que ocupará cada logo dentro del header
    const logoY = (headerAlto - logoAltoMM) / 2;

    let textoX = 14; // límite izquierdo del bloque de título (se ajusta si carga el logo izq.)
    let textoRightLimit = pageWidth - 14; // límite derecho (se ajusta si carga el logo der.)

    // ── LOGO IZQUIERDO: ACOTMA ──
    try {
      const { base64, width, height } = await loadImageAsBase64('/images/acotma_logo_connombre_contorno_v2.png');
      const anchoMM = (width / height) * logoAltoMM;
      doc.addImage(base64, 'PNG', 14, logoY, anchoMM, logoAltoMM, undefined, 'FAST');
      textoX = 14 + anchoMM + 6;
    } catch (e) {
      console.warn('No se pudo cargar el logo acotma_logo_connombre_contorno_v2.png para el PDF:', e);
    }

    // ── LOGO DERECHO: Escudo Hidalgo ──
    try {
      const { base64, width, height } = await loadImageAsBase64('/images/escudo_hidalgo.png');
      const anchoMM = (width / height) * logoAltoMM;
      const logoXDerecho = pageWidth - 14 - anchoMM;
      doc.addImage(base64, 'PNG', logoXDerecho, logoY, anchoMM, logoAltoMM, undefined, 'FAST');
      textoRightLimit = logoXDerecho - 6;
    } catch (e) {
      console.warn('No se pudo cargar el logo escudo_hidalgo.png para el PDF:', e);
    }

    // ── TÍTULO (centrado entre ambos logos) ──
    const tituloAncho = textoRightLimit - textoX;
    const tituloCentro = textoX + tituloAncho / 2;

    doc.setTextColor(255, 255, 255);
    doc.setFontSize(15);
    doc.setFont('helvetica', 'bold');
    doc.text('Programación Operativa Diaria', tituloCentro, 11, { align: 'center' });

    doc.setFontSize(8.5);
    doc.setFont('helvetica', 'normal');
    doc.text('Reporte de unidades, conductores y rutas', tituloCentro, 17, { align: 'center' });

    const fechaCapitalizada = fecha.charAt(0).toUpperCase() + fecha.slice(1);
    doc.setFontSize(7.5);
    doc.text(`${fechaCapitalizada} · Generado a las ${horaGeneracion} hrs`, tituloCentro, 22.5, { align: 'center' });

    // ── RESUMEN POR ESTATUS ──
    const conteo = (Array.isArray(previewData) ? previewData : []).reduce((acc, fila) => {
      const est = String(fila.ESTATUS || 'sin_estatus').toLowerCase().trim();
      if (est.includes('operaci')) acc.operacion = (acc.operacion || 0) + 1;
      else if (est.includes('reserva')) acc.reserva = (acc.reserva || 0) + 1;
      else if (est.includes('mantenimiento')) acc.mantenimiento = (acc.mantenimiento || 0) + 1;
      else if (est.includes('percance')) acc.percance = (acc.percance || 0) + 1;
      return acc;
    }, { operacion: 0, reserva: 0, mantenimiento: 0, percance: 0 });

    const totalProgramadas = conteo.operacion;

    const resumenItems = [
      { label: 'Total programadas', valor: totalProgramadas, color: vinoOscuro },
      { label: 'En operación', valor: conteo.operacion || 0, color: [46, 125, 50] },
      { label: 'En reserva', valor: conteo.reserva || 0, color: [30, 90, 168] },
      { label: 'Mantenimiento', valor: conteo.mantenimiento || 0, color: [184, 134, 11] },
    ];

    const resumenY = 34;
    const boxWidth = (pageWidth - 28 - 3 * 4) / 4; // 4 cajas, márgenes de 14 c/lado, 4mm de separación
    resumenItems.forEach((item, i) => {
      const x = 14 + i * (boxWidth + 4);
      doc.setFillColor(248, 248, 248);
      doc.setDrawColor(220, 220, 220);
      doc.roundedRect(x, resumenY, boxWidth, 14, 1.5, 1.5, 'FD');
      // Barrita de color a la izquierda
      doc.setFillColor(...item.color);
      doc.roundedRect(x, resumenY, 2, 14, 1, 1, 'F');

      doc.setTextColor(...item.color);
      doc.setFontSize(13);
      doc.setFont('helvetica', 'bold');
      doc.text(String(item.valor), x + 6, resumenY + 7);

      doc.setTextColor(...grisTexto);
      doc.setFontSize(7.5);
      doc.setFont('helvetica', 'normal');
      doc.text(item.label, x + 6, resumenY + 11.5);
    });

    // ── TABLA ──
    const columnas = ['Económico', 'Tipo', 'Estatus', 'Ruta', 'Tarjetón', 'Conductor', 'Hora Acople', 'Hora Salida', 'Patio Norte', 'Acople', 'Corrida'];
    const filas = previewData.map(fila => {
      const isPatioNorte = fila.PATIO_NORTE === true || fila.PATIO_NORTE === 1 || fila.PATIO_NORTE === '1' || String(fila.PATIO_NORTE).toLowerCase() === 'true' || String(fila.PATIO_NORTE).toUpperCase() === 'SÍ' || String(fila.PATIO_NORTE).toUpperCase() === 'SI' || fila.TRANSPORTE_PATIO_NORTE === true || fila.TRANSPORTE_PATIO_NORTE === 1 || fila.TRANSPORTE_PATIO_NORTE === '1' || String(fila.TRANSPORTE_PATIO_NORTE).toLowerCase() === 'true' || String(fila.TRANSPORTE_PATIO_NORTE).toUpperCase() === 'SÍ' || String(fila.TRANSPORTE_PATIO_NORTE).toUpperCase() === 'SI' || fila['PATIO NORTE'] || fila['Patio Norte'];
      return [
        fila.ECONOMICO ?? '',
        fila.TIPO_DE_UNIDAD ?? '',
        (fila.ESTATUS ?? '').toUpperCase(),
        fila.RUTA ?? '',
        fila.TARJETON ?? '',
        fila.NOMBRE_CONDUCTOR ?? '',
        fila.HORA_DE_ACOPLE ?? '',
        fila.HORA_REAL_SALIDA_PATIO ?? '',
        isPatioNorte ? 'SÍ' : '',
        fila.ACOPLE ?? '',
        fila.CORRIDAS ?? '',
      ];
    });

    // ── LEYENDA DE COLORES (arriba de la tabla) ──
    const leyenda = [
      { color: [198, 239, 206], label: 'Operación' },
      { color: [221, 235, 247], label: 'Reserva' },
      { color: [255, 242, 204], label: 'Mantenimiento' },
      { color: [252, 228, 228], label: 'Percance' },
    ];
    let legendX = 14;
    doc.setFontSize(7.5);
    leyenda.forEach(item => {
      doc.setFillColor(...item.color);
      doc.setDrawColor(200, 200, 200);
      doc.roundedRect(legendX, resumenY + 18, 4, 4, 0.5, 0.5, 'FD');
      doc.setTextColor(...grisTexto);
      doc.text(item.label, legendX + 6, resumenY + 21.2);
      legendX += doc.getTextWidth(item.label) + 16;
    });

    autoTable(doc, {
      head: [columnas],
      body: filas,
      startY: resumenY + 28,
      margin: { left: 14, right: 14 },
      styles: {
        fontSize: 8.5,
        cellPadding: 3,
        valign: 'middle',
        lineColor: [225, 225, 225],
        lineWidth: 0.1,
      },
      headStyles: {
        fillColor: vino,
        textColor: 255,
        fontStyle: 'bold',
        halign: 'center',
        fontSize: 9,
      },
      bodyStyles: { halign: 'center', textColor: [40, 40, 40] },
      alternateRowStyles: { fillColor: [250, 248, 245] },
      columnStyles: {
        5: { halign: 'left' }, // Conductor alineado a la izquierda, se lee mejor
      },
      didParseCell: (data) => {
        if (data.section === 'body' && data.column.index === 2) {
          const estatus = String(filas[data.row.index]?.[2] ?? '').toLowerCase();
          if (estatus === 'operacion') {
            data.cell.styles.fillColor = [198, 239, 206];
            data.cell.styles.textColor = [30, 90, 30];
            data.cell.styles.fontStyle = 'bold';
          }
          if (estatus === 'reserva') {
            data.cell.styles.fillColor = [221, 235, 247];
            data.cell.styles.textColor = [20, 60, 110];
            data.cell.styles.fontStyle = 'bold';
          }
          if (estatus === 'mantenimiento') {
            data.cell.styles.fillColor = [255, 242, 204];
            data.cell.styles.textColor = [130, 95, 10];
            data.cell.styles.fontStyle = 'bold';
          }
          if (estatus === 'percance') {
            data.cell.styles.fillColor = [252, 228, 228];
            data.cell.styles.textColor = [150, 40, 40];
            data.cell.styles.fontStyle = 'bold';
          }
        }
      },
      didDrawPage: () => {
        // ── PIE DE PÁGINA en cada página ──
        const pageCount = doc.internal.getNumberOfPages();
        const currentPage = doc.internal.getCurrentPageInfo().pageNumber;

        doc.setDrawColor(...dorado);
        doc.setLineWidth(0.4);
        doc.line(14, pageHeight - 12, pageWidth - 14, pageHeight - 12);

        doc.setFontSize(7.5);
        doc.setTextColor(...grisTexto);
        doc.setFont('helvetica', 'normal');
        doc.text('Sistema de Despacho — Documento generado automáticamente', 14, pageHeight - 7);
        doc.text(`Página ${currentPage} de ${pageCount}`, pageWidth - 14, pageHeight - 7, { align: 'right' });
      },
    });

    // Retorna solo el base64 sin el prefijo data URI
    return doc.output('datauristring').split(',')[1];
  };

  // ─── ALERTA CLARA SI FALLA EL GUARDADO ────────────────────────────────────────
  const alertarFalloGuardado = async (modificadas, baseline) => {
    const listaHtml = modificadas.map((row) => {
      const ecoKey = normalizeEcoKey(row.ECONOMICO);
      const base = baseline.get(ecoKey);
      const { tipo, texto } = describirCambiosUnidad(row, base);
      const tipoStr = tipo ? ` (${tipo})` : '';
      return `<li style="margin-bottom: 4px;"><b>Eco ${row.ECONOMICO}</b>${tipoStr}: ${texto}</li>`;
    }).join('');

    const iconoInfo = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#c5a059" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" style="flex-shrink:0;margin-top:1px"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="16" x2="12" y2="12"></line><line x1="12" y1="8" x2="12.01" y2="8"></line></svg>';

    const resp = await Swal.fire({
      icon: 'warning',
      title: 'No se guardaron tus cambios',
      html: `
        <div style="text-align: left; font-size: 0.92rem; color: #334155; line-height: 1.5;">
          <p style="margin-bottom: 0.6rem;">
            Tu conexión a internet se interrumpió antes de terminar de guardar los cambios de las siguientes unidades:
          </p>
          <ul style="margin: 0.4rem 0 0.8rem 1.2rem; padding: 0; max-height: 200px; overflow-y: auto;">
            ${listaHtml}
          </ul>
          <div style="display: flex; gap: 8px; align-items: flex-start; background: #fffbeb; border: 1px solid #fde68a; border-left: 4px solid #c5a059; border-radius: 8px; padding: 8px 12px; margin-top: 0.6rem; font-size: 0.84rem; color: #78350f;">
            ${iconoInfo}
            <div>Revisa tu conexión y presiona <b>"Reintentar Guardar"</b>. Tus cambios siguen en pantalla, no recargues la página.</div>
          </div>
        </div>
      `,
      showCancelButton: true,
      confirmButtonColor: '#c5a059',
      cancelButtonColor: '#6b7280',
      confirmButtonText: 'Reintentar Guardar',
      cancelButtonText: 'Cancelar'
    });

    return resp.isConfirmed;
  };

  // ─── GUARDAR DIRECTO (retorna booleano) ──────────────────────────────────────
  const handleSaveChangesDirectly = async () => {
    const tieneIncompletos = previewData.some(fila => !fila.ECONOMICO);
    if (tieneIncompletos) {
      Swal.fire({
        icon: 'error',
        title: 'Error de validación',
        text: 'Hay registros sin número económico. Por favor complétalos o elimínalos.',
        confirmButtonColor: '#6b1d33'
      });
      return false;
    }

    // ─── Solo se envían las unidades que ESTE usuario modificó ───
    // Antes se enviaba la tabla completa cargada hace minutos: si otra persona/módulo había cambiado
    // otras unidades en ese lapso, este guardado las regresaba a su valor viejo ("se borran datos").
    const baseline = baselineRef.current;
    const modificadas = previewData.filter((row) => {
      const ecoKey = normalizeEcoKey(row.ECONOMICO);
      const base = baseline.get(ecoKey);
      return !base || JSON.stringify(base) !== JSON.stringify(row);
    });

    if (modificadas.length === 0) {
      setHasChanges(false);
      Swal.fire({
        icon: 'info',
        title: 'Sin cambios',
        text: 'No hay modificaciones pendientes por guardar.',
        confirmButtonColor: '#c5a059'
      });
      return false;
    }

    // Candado preventivo para relevos: solo cuando se modificaron campos de relevo,
    // verificar contra datos frescos del servidor si alguna unidad fue enviada a
    // mantenimiento/percance/reserva o reemplazada por Mesa de Control mientras se editaba.
    const hayCambiosDeRelevo = modificadas.some((row) => {
      const base = baseline.get(normalizeEcoKey(row.ECONOMICO));
      return !mismoValor(row, base, 'RELEVO_TARJETON') ||
             !mismoValor(row, base, 'RELEVO_CONDUCTOR') ||
             !mismoValor(row, base, 'RELEVO_HORA');
    });

    if (hayCambiosDeRelevo) {
      let datosFrescosRaw = null;
      let frescos = null;
      try {
        datosFrescosRaw = await fetchDatos({ queryKey: ['despacho-datos', tabActiva] });
        frescos = new Map(datosFrescosRaw.map((item) => {
          const r = normalizarFilaServidor(item);
          return [normalizeEcoKey(r.ECONOMICO), r];
        }));
      } catch (e) {
        // Si falla la verificación ligera, continuar al POST normal (el backend también tiene el candado)
        datosFrescosRaw = null;
        frescos = null;
      }

      if (frescos && datosFrescosRaw) {
        const { invalidas: unidadesRelevoInvalidas, invalidEcoKeys } = detectarRelevosEnUnidadesNoOperativas({
          modificadas,
          baseline,
          frescos,
          isRelevos,
        });

        if (unidadesRelevoInvalidas.length > 0) {
          const listaDetalles = unidadesRelevoInvalidas.map((u) => {
            const txtReemplazo = u.reemplazoEco
              ? ` (fue reemplazada por la unidad <b>Eco #${u.reemplazoEco}</b> en Ruta ${u.reemplazoRuta || 'S/R'} Corrida ${u.reemplazoCorrida || 'S/C'})`
              : '';
            return `<li><b>Eco #${u.eco}</b> se encuentra en <b>${u.estatus.toUpperCase()}</b>${txtReemplazo}</li>`;
          }).join('');

          await Swal.fire({
            icon: 'warning',
            title: 'Movimiento detectado en Mesa de Control',
            html: `<div style="text-align: left; font-size: 0.9rem; line-height: 1.5;">
              <p>Mientras tenías la pantalla abierta, se detectaron movimientos en las siguientes unidades:</p>
              <ul style="margin: 0.6rem 0 0.8rem 1.2rem;">${listaDetalles}</ul>
              <p style="color: #64748b;">No se puede asignar relevo a unidades fuera de operación. Al actualizar, la tabla se sincronizará con Mesa de Control <b>conservando los demás relevos válidos que ya capturaste</b>.</p>
            </div>`,
            allowOutsideClick: false,
            confirmButtonColor: '#c5a059',
            confirmButtonText: 'Entendido, actualizar tabla'
          });

          const { datosActualizados, quedanCambiosValidos } = sincronizarPreviewConServidor({
            datosFrescosRaw,
            previewData,
            baseline,
            frescos,
            invalidEcoKeys,
          });

          baselineRef.current = frescos;
          setPreviewData(datosActualizados);
          setHasChanges(quedanCambiosValidos);
          queryClient.setQueryData(['despacho-datos', tabActiva], datosFrescosRaw);
          return false;
        }
      }
    }

    const payloadUnidades = modificadas;

    try {
      let url = `${API_BASE}/api/despacho/actualizar`;
      if (tabActiva === 'MANANA') url = `${API_BASE}/api/despacho/actualizar-manana`;
      else if (tabActiva === 'FESTIVO') url = `${API_BASE}/api/despacho/actualizar-especifico/festivo`;

      const response = await fetch(url, {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify({
          unidades: payloadUnidades,
          parcial: true,
          origen: isRelevos ? 'RELEVOS' : isPasteles ? 'PASTELES' : 'PROGRAMACION'
        })
      });

      const result = await response.json();
      if (!response.ok) throw new Error(result.message || 'Error al guardar');

      if (result.status === 'error' || (Array.isArray(result.errores) && result.errores.length > 0)) {
        throw new Error(result.message || result.errores.join('; '));
      }

      modificadas.forEach((row) => {
        const ecoKey = normalizeEcoKey(row.ECONOMICO);
        if (ecoKey) {
          baseline.set(ecoKey, JSON.parse(JSON.stringify(row)));
        }
      });
      setHasChanges(false);
      Swal.fire({
        icon: 'success',
        title: '¡Guardado!',
        text: 'La programación operativa se ha guardado correctamente.',
        confirmButtonColor: '#c5a059'
      });
      queryClient.invalidateQueries({ queryKey: ['despacho-datos'] });
      queryClient.invalidateQueries({ queryKey: ['despacho-datos', tabActiva] });
      return true;
    } catch (error) {
      const reintentar = await alertarFalloGuardado(modificadas, baseline);
      if (reintentar) {
        return await handleSaveChangesDirectly();
      }
      return false;
    }
  };

  // ─── GUARDAR + PREGUNTAR SI ENVIAR PDF ───────────────────────────────────────
  const handleSaveChanges = async () => {
    setIsSaving(true);
    const guardadoExitoso = await handleSaveChangesDirectly();
    setIsSaving(false);

    if (!guardadoExitoso) return;

    const { isConfirmed } = await Swal.fire({
      title: '¿Enviar programación a FORTALEZA?',
      text: 'Se enviará la programación operativa actual en PDF al correo de FORTALEZA.',
      icon: 'question',
      showCancelButton: true,
      confirmButtonColor: '#6b1d33',
      cancelButtonColor: '#6b7280',
      confirmButtonText: 'Sí, enviar',
      cancelButtonText: 'No, omitir',
      // Evita que un click accidental fuera de la alerta (o la tecla ESC) la cierre
      // sin que el usuario tome una decisión explícita.
      allowOutsideClick: false,
      allowEscapeKey: false,
    });

    if (!isConfirmed) return;

    try {
      Swal.fire({
        title: 'Enviando PDF...',
        text: 'Por favor espera.',
        allowOutsideClick: false,
        didOpen: () => Swal.showLoading(),
      });

      const fecha = new Date().toISOString().split('T')[0];
      const pdfBase64 = await generarPDFProgramacion();

      const res = await fetch(`${API_BASE}/api/despacho/enviar-pdf-fortaleza`, {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify({
          pdf_base64: pdfBase64,
          nombre_archivo: `Programacion_Operativa_${fecha}.pdf`,
        }),
      });

      const data = await res.json();

      if (res.ok && data.status === 'success') {
        Swal.fire({
          icon: 'success',
          title: '¡PDF enviado!',
          text: 'La programación fue enviada correctamente a FORTALEZA.',
          confirmButtonColor: '#6b1d33',
          timer: 3000,
        });
      } else {
        throw new Error(data.message || 'Error al enviar el PDF');
      }
    } catch (error) {
      Swal.fire({
        icon: 'error',
        title: 'Error al enviar',
        text: error.message || 'No se pudo enviar el PDF. Intenta de nuevo.',
        confirmButtonColor: '#6b1d33',
      });
    }
  };

  // ─── BLOQUEAR CIERRE SI HAY CAMBIOS ──────────────────────────────────────────
  useEffect(() => {
    const handleBeforeUnload = (e) => {
      if (hasChanges) {
        e.preventDefault();
        e.returnValue = 'Tienes cambios sin guardar en la programación operativa.';
        return e.returnValue;
      }
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [hasChanges]);

  // ─── EXPORTAR EXCEL ───────────────────────────────────────────────────────────
  const handleExportExcel = async () => {
    if (!previewData || previewData.length === 0) {
      Swal.fire({
        icon: 'info',
        title: 'Sin datos',
        text: 'No hay registros cargados para exportar.',
        confirmButtonColor: '#c5a059'
      });
      return;
    }

    const xlsxMod = await import('xlsx-js-style');
    const XLSX = xlsxMod.default || xlsxMod;

    let columnas;
    let encabezados;
    let dataToExport = previewData;

    if (isRelevos) {
      columnas = ['TIPO_DE_UNIDAD', 'ECONOMICO', 'RUTA', 'CORRIDAS', 'RELEVO_TARJETON', 'RELEVO_CONDUCTOR', 'RELEVO_HORA', 'ESTATUS'];
      encabezados = ['Tipo Unidad', 'Económico', 'Ruta', 'Corrida', 'Tarjetón Relevo', 'Conductor Relevo', 'Hora Relevo', 'Estatus'];

      const customSortOrder = ['URBANUSS', 'ZAFIRO', 'VAGONETA', 'ORION'];

      // Filtrar solo los de operacion y ordenar igual que la tabla de la pantalla
      dataToExport = dataToExport.filter(fila => {
        const statusNorm = String(fila.ESTATUS || 'operacion')
          .trim()
          .toLowerCase()
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '');

        const noEsOperacion =
          statusNorm.includes('reserva') ||
          statusNorm.includes('mantenimiento') ||
          statusNorm.includes('inhabilitad') ||
          statusNorm.includes('percance') ||
          statusNorm.includes('encierro') ||
          statusNorm.includes('baja') ||
          statusNorm.includes('taller');

        return !noEsOperacion;
      }).sort((a, b) => {
        const typeA = String(a.TIPO_DE_UNIDAD || '').toUpperCase();
        const typeB = String(b.TIPO_DE_UNIDAD || '').toUpperCase();
        const normA = typeA === 'URBANUS' ? 'URBANUSS' : typeA;
        const normB = typeB === 'URBANUS' ? 'URBANUSS' : typeB;

        let indexA = customSortOrder.indexOf(normA);
        if (indexA === -1) indexA = 999;
        let indexB = customSortOrder.indexOf(normB);
        if (indexB === -1) indexB = 999;

        if (indexA !== indexB) {
          return indexA - indexB;
        }

        const ecoA = parseInt(a.ECONOMICO || '0', 10);
        const ecoB = parseInt(b.ECONOMICO || '0', 10);
        return ecoA - ecoB;
      });

    } else {
      columnas = ['ECONOMICO', 'TIPO_DE_UNIDAD', 'ESTATUS', 'RUTA', 'TARJETON', 'NOMBRE_CONDUCTOR', 'HORA_DE_ACOPLE', 'ACOPLE', 'HORA_ENCIERRO', 'HORA_REAL_SALIDA_PATIO', 'CORRIDAS', 'PATIO_NORTE', 'ITINERARIO', 'HORA_DESINCORPORACION', 'HORA_INCORPORACION'];
      encabezados = ['Económico', 'Tipo de Unidad', 'Estatus', 'Ruta', 'Tarjetón', 'Conductor', 'Hora de salida de patio', 'Acople', 'Hora de Encierro', 'Hora Salida', 'Corrida', 'Patio Norte', 'Itinerario', 'Hora de desincorporación', 'Hora de incorporación'];
    }

    const displayTarjeton = (t) => {
      const raw = String(t ?? '').trim();
      if (!raw) return '';
      const n = parseInt(raw, 10);
      return isNaN(n) ? raw : String(n).padStart(4, '0');
    };

    const datosHoja = [
      encabezados,
      ...dataToExport.map(fila => columnas.map(col => {
        let value = fila[col] ?? '';
        if (col === 'PATIO_NORTE' || col === 'ITINERARIO') {
          if (value === true || value === 1 || value === '1' || value === 'true') value = 'SÍ';
          else value = 'NO';
        } else if (col === 'RELEVO_TARJETON' || col === 'TARJETON') {
          value = displayTarjeton(value);
        } else if (col === 'RELEVO_CONDUCTOR' || col === 'NOMBRE_CONDUCTOR') {
          value = String(value).toUpperCase();
        } else if (col === 'ESTATUS') {
          const rawSt = String(value).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
          if (rawSt.includes('operaci')) value = 'Operación';
          else if (rawSt.includes('reserva')) value = 'Reserva';
          else if (rawSt.includes('mantenimiento')) value = 'Mantenimiento';
        } else if (col === 'ECONOMICO') {
          const rawEco = String(value).trim();
          const nEco = parseInt(rawEco, 10);
          if (!isNaN(nEco) && rawEco.length < 3) {
            value = String(nEco).padStart(3, '0');
          }
        }
        return value;
      }))
    ];

    const worksheet = XLSX.utils.aoa_to_sheet(datosHoja);

    worksheet['!cols'] = encabezados.map((h, i) => ({
      wch: Math.max(h.length, ...dataToExport.map(fila => String(fila[columnas[i]] ?? '').length)) + 3
    }));

    const colorPorEstatus = {
      operacion: 'C6EFCE',
      reserva: 'DDEBF7',
      mantenimiento: 'FFF2CC'
    };

    const rango = XLSX.utils.decode_range(worksheet['!ref']);

    for (let col = rango.s.c; col <= rango.e.c; col++) {
      const celdaRef = XLSX.utils.encode_cell({ r: 0, c: col });
      if (!worksheet[celdaRef]) continue;
      worksheet[celdaRef].s = {
        fill: { fgColor: { rgb: '6B1D33' } },
        font: { bold: true, color: { rgb: 'FFFFFF' } },
        alignment: { horizontal: 'center', vertical: 'center' },
        border: {
          top: { style: 'thin', color: { rgb: '4A1020' } },
          bottom: { style: 'thin', color: { rgb: '4A1020' } },
          left: { style: 'thin', color: { rgb: '4A1020' } },
          right: { style: 'thin', color: { rgb: '4A1020' } }
        }
      };
    }

    dataToExport.forEach((fila, rowIdx) => {
      const excelRow = rowIdx + 1;
      const rawSt = String(fila.ESTATUS || '').toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
      const stKey = rawSt.includes('mantenimiento') ? 'mantenimiento' : rawSt.includes('reserva') ? 'reserva' : 'operacion';
      const bgColor = colorPorEstatus[stKey] || 'FFFFFF';

      for (let col = rango.s.c; col <= rango.e.c; col++) {
        const celdaRef = XLSX.utils.encode_cell({ r: excelRow, c: col });
        if (!worksheet[celdaRef]) continue;
        worksheet[celdaRef].s = {
          fill: { fgColor: { rgb: bgColor } },
          alignment: { horizontal: 'center', vertical: 'center' },
          border: {
            top: { style: 'thin', color: { rgb: 'D1D5DB' } },
            bottom: { style: 'thin', color: { rgb: 'D1D5DB' } },
            left: { style: 'thin', color: { rgb: 'D1D5DB' } },
            right: { style: 'thin', color: { rgb: 'D1D5DB' } }
          }
        };
      }
    });

    const sheetName = isRelevos ? 'Relevos_T6' : isPasteles ? 'Pasteles' : 'Despacho';
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, sheetName);

    const fecha = new Date().toISOString().split('T')[0];
    const fileName = isRelevos
      ? `Relevos_T6_${fecha}.xlsx`
      : isPasteles
        ? `Programacion_Pasteles_${fecha}.xlsx`
        : `Despacho_Diario_${fecha}.xlsx`;

    XLSX.writeFile(workbook, fileName, { cellStyles: true });
  };

  // ─── DESCARGAR PLANTILLA ────────────────────────────────────────────────────────
  const handleDownloadTemplate = async () => {
    const xlsxMod = await import('xlsx-js-style');
    const XLSX = xlsxMod.default || xlsxMod;

    const encabezados = [
      'TIPO UNIDAD',
      'SERVICIO',
      'ECONOMICO',
      'HORA ENTRADA T6',
      'TARJETON',
      'HORA DE SALIDA DE PATIO',
      'HORA DE ACOPLE',
      'HORA DE ENCIERRO',
      'ITINERARIO',
      'HORA DE DESINCORPORACION',
      'HORA DE INCORPORACION'
    ];
    const tiposHoja = ['URBANUSS', 'ZAFIRO', 'VAGONETA', 'ORION'];

    const workbook = XLSX.utils.book_new();

    // ─── HOJA 1: GUÍA DE LLENADO ───
    const rutasDisponibles = [
      ...(catalogRutasObj.troncales || []),
      ...(catalogRutasObj.alimentadoras || [])
    ].join(', ');

    const guiaHoja = [
      ['GUÍA RÁPIDA PARA LLENAR EL EXCEL'],
      [],
      ['COLUMNA', '¿QUÉ PONER?', 'EJEMPLOS'],
      ['TIPO UNIDAD', 'El tipo de unidad, igual al nombre de la hoja, en MAYÚSCULAS.', 'URBANUSS, ZAFIRO, VAGONETA, ORION'],
      ['SERVICIO', 'Ruta y corrida separadas por guion: RUTA-CORRIDA.', 'T05-06, T01-10'],
      ['ECONOMICO', 'Número económico de la unidad.', '01, 02, 081'],
      ['HORA ENTRADA T6', 'Hora en formato de 24 horas.', '05:07'],
      ['TARJETON', 'Solo el número del tarjetón del conductor. Sin nombres ni letras.', '044, 165'],
      ['HORA DE SALIDA DE PATIO', 'Hora en formato de 24 horas.', '05:00, 14:30'],
      ['HORA DE ACOPLE', 'Hora en formato de 24 horas.', '05:15, 14:45'],
      ['HORA DE ENCIERRO', 'Hora en formato de 24 horas a la que la unidad debe encerrarse por programación (opcional).', '21:30, 22:45'],
      ['ITINERARIO', 'Indicar si la unidad entra en itinerario (SÍ / NO).', 'SÍ, NO'],
      ['HORA DE DESINCORPORACION', 'Hora en formato de 24 horas a la que sale de ruta por itinerario (opcional).', '09:30, 13:00'],
      ['HORA DE INCORPORACION', 'Hora en formato de 24 horas a la que se reincorpora a la ruta (opcional).', '16:30, 17:00'],
      [],
      ['Llena cada unidad en la hoja que corresponde a su tipo. Si una unidad no sale hoy, no la agregues.'],
      [],
      ['RUTAS VÁLIDAS EN EL SISTEMA (usa la parte antes del guion en SERVICIO):'],
      [rutasDisponibles]
    ];

    const worksheetGuia = XLSX.utils.aoa_to_sheet(guiaHoja);
    worksheetGuia['!cols'] = [{ wch: 28 }, { wch: 68 }, { wch: 32 }];
    for (let col = 0; col < 3; col++) {
      const ref = XLSX.utils.encode_cell({ r: 2, c: col });
      if (worksheetGuia[ref]) {
        worksheetGuia[ref].s = { fill: { fgColor: { rgb: '6B1D33' } }, font: { color: { rgb: 'FFFFFF' }, bold: true } };
      }
    }
    XLSX.utils.book_append_sheet(workbook, worksheetGuia, '1. GUÍA DE LLENADO');

    // ─── UNA HOJA POR TIPO DE UNIDAD (solo encabezados, sin datos) ───
    tiposHoja.forEach(tipo => {
      const worksheet = XLSX.utils.aoa_to_sheet([encabezados]);
      worksheet['!cols'] = encabezados.map((h, i) => ({ wch: i === 4 ? 16 : 24 }));
      XLSX.utils.book_append_sheet(workbook, worksheet, tipo);
    });

    const fecha = new Date().toISOString().split('T')[0];
    XLSX.writeFile(workbook, `Plantilla_Programacion_${fecha}.xlsx`, { cellStyles: true });
  };

  // ─── IMPORTAR EXCEL ───────────────────────────────────────────────────────────
  const handleUploadExcel = (e) => {
    const file = e.target.files[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = async (evt) => {
      try {
        const xlsxMod = await import('xlsx-js-style');
        const XLSX = xlsxMod.default || xlsxMod;
        const bstr = evt.target.result;
        const workbook = XLSX.read(bstr, { type: 'binary' });

        const newData = [...previewData];
        const errores = [];
        const actualizaciones = [];

        workbook.SheetNames.forEach(sheetName => {
          if (sheetName === '1. GUÍA DE LLENADO') return; // Saltarse la hoja de instrucciones

          const worksheet = workbook.Sheets[sheetName];
          const jsonData = XLSX.utils.sheet_to_json(worksheet, { defval: "" });

          if (!jsonData || jsonData.length === 0) return;

          // Validar columnas requeridas globalmente en la hoja
          const firstRowKeys = Object.keys(jsonData[0] || {}).map(k => k.trim().toUpperCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, '_'));
          const requiredCols = {
            'ECONOMICO': 'ECONOMICO',
            'SERVICIO': 'SERVICIO',
            'TARJETON': 'TARJETON',
            'HORA_DE_SALIDA_DE_PATIO': 'HORA DE SALIDA DE PATIO',
            'HORA_DE_ACOPLE': 'HORA DE ACOPLE'
          };

          let faltanColumnas = false;
          Object.keys(requiredCols).forEach(reqKey => {
            if (!firstRowKeys.includes(reqKey)) {
              errores.push(`Hoja "${sheetName}": Falta la columna obligatoria "${requiredCols[reqKey]}". Por favor usa la plantilla correcta.`);
              faltanColumnas = true;
            }
          });

          if (faltanColumnas) return; // Si faltan columnas, saltarse el procesamiento de filas de esta hoja

          if (tabActiva === 'MANANA') {
            // Para MANANA, acumulamos todo directo para mandar al backend
            jsonData.forEach((row, index) => {
              const normalizedRow = {};
              Object.keys(row).forEach(k => {
                const cleanKey = k.trim().toUpperCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, '_');
                normalizedRow[cleanKey] = String(row[k]).trim().toUpperCase();
                if (cleanKey.startsWith('HORA')) {
                  const v = row[k];
                  let horaTexto;
                  if (typeof v === 'number' && v >= 0 && v < 1) {
                    const totalMin = Math.round(v * 24 * 60) % (24 * 60);
                    horaTexto = `${String(Math.floor(totalMin / 60)).padStart(2, '0')}:${String(totalMin % 60).padStart(2, '0')}`;
                  } else {
                    const s = String(v ?? '').trim();
                    const m = s.match(/^(\d{1,2}):(\d{2})/);
                    horaTexto = m ? `${m[1].padStart(2, '0')}:${m[2]}` : s;
                  }
                  normalizedRow[cleanKey] = horaTexto;
                }
              });

              if (normalizedRow['ECONOMICO']) {
                const isPatioNorte = normalizedRow['PATIO_NORTE'] === 'TRUE' || normalizedRow['PATIO_NORTE'] === '1' || normalizedRow['PATIO_NORTE'] === 'SÍ' || normalizedRow['PATIO_NORTE'] === 'SI' || normalizedRow['TRANSPORTE_PATIO_NORTE'] === 'TRUE' || normalizedRow['TRANSPORTE_PATIO_NORTE'] === '1' || normalizedRow['TRANSPORTE_PATIO_NORTE'] === 'SÍ' || normalizedRow['TRANSPORTE_PATIO_NORTE'] === 'SI';
                const isItinerario = normalizedRow['ITINERARIO'] === 'TRUE' || normalizedRow['ITINERARIO'] === '1' || normalizedRow['ITINERARIO'] === 'SÍ' || normalizedRow['ITINERARIO'] === 'SI';
                const hDesinc = normalizedRow['HORA_DE_DESINCORPORACION'] || normalizedRow['HORA_DESINCORPORACION'] || '';
                const hIncorp = normalizedRow['HORA_DE_INCORPORACION'] || normalizedRow['HORA_INCORPORACION'] || '';
                const hEncierro = normalizedRow['HORA_DE_ENCIERRO'] || normalizedRow['HORA_ENCIERRO'] || normalizedRow['ENCIERRO'] || '';

                actualizaciones.push({
                  'HOJA': sheetName,
                  'FILA': index + 2,
                  'ECONOMICO': normalizedRow['ECONOMICO'],
                  'SERVICIO': normalizedRow['SERVICIO'],
                  'TARJETON': normalizedRow['TARJETON'],
                  'CONDUCTOR': (normalizedRow['CONDUCTOR'] || normalizedRow['NOMBRE_CONDUCTOR'] || normalizedRow['NOMBRE'] || '').toUpperCase(),
                  'NOMBRE_CONDUCTOR': (normalizedRow['NOMBRE_CONDUCTOR'] || normalizedRow['CONDUCTOR'] || normalizedRow['NOMBRE'] || '').toUpperCase(),
                  'HORA DE SALIDA DE PATIO': normalizedRow['HORA_DE_SALIDA_DE_PATIO'],
                  'HORA DE ACOPLE': normalizedRow['HORA_DE_ACOPLE'],
                  'HORA DE ENCIERRO': hEncierro,
                  'HORA ENTRADA T6': normalizedRow['HORA_ENTRADA_T6'],
                  'PATIO_NORTE': isPatioNorte,
                  'ITINERARIO': isItinerario,
                  'HORA DE DESINCORPORACION': hDesinc,
                  'HORA DE INCORPORACION': hIncorp
                });
              }
            });
            return;
          }

          const aHoraTexto = (v) => {

            if (typeof v === 'number' && v >= 0 && v < 1) {
              const totalMin = Math.round(v * 24 * 60) % (24 * 60);
              return `${String(Math.floor(totalMin / 60)).padStart(2, '0')}:${String(totalMin % 60).padStart(2, '0')}`;
            }
            const s = String(v ?? '').trim();
            const m = s.match(/^(\d{1,2}):(\d{2})/);
            return m ? `${m[1].padStart(2, '0')}:${m[2]}` : s;
          };

          jsonData.forEach((row, index) => {
            const normalizedRow = {};
            Object.keys(row).forEach(k => {
              // Removemos acentos para asegurar un match correcto con las columnas de la plantilla
              const cleanKey = k.trim().toUpperCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, '_');
              normalizedRow[cleanKey] = String(row[k]).trim().toUpperCase();
              if (cleanKey.startsWith('HORA') || cleanKey.includes('ENCIERRO')) normalizedRow[`RAW_${cleanKey}`] = row[k];
            });

            const eco = normalizedRow['ECONOMICO'] || '';
            if (!eco) return; // Si no hay económico, ignorar fila

            const tipoFila = normalizarTipoUnidad(normalizedRow['TIPO_UNIDAD'] || sheetName);
            const ecoNum = parseInt(eco, 10);
            const mismoEco = (d) => {
              const dNum = parseInt(String(d.ECONOMICO).trim(), 10);
              return (!isNaN(ecoNum) && !isNaN(dNum)) ? dNum === ecoNum : String(d.ECONOMICO).trim() === eco;
            };
            const existingIndex = newData.findIndex(d => mismoEco(d) && normalizarTipoUnidad(d.TIPO_DE_UNIDAD) === tipoFila);
            if (existingIndex === -1) {
              errores.push(`Hoja "${sheetName}", Fila ${index + 2}: El económico ${eco} (${tipoFila}) no se encuentra en la programación actual.`);
              return;
            }

            // SERVICIO viene como RUTA-CORRIDA (ej. T05-06 o 1A 01)
            const servicio = normalizedRow['SERVICIO'] || '';
            const partesServicio = servicio.includes('-') ? servicio.split('-') : servicio.split(/\s+/);
            const ruta = (partesServicio[0] || '').trim();
            const corridaRaw = (partesServicio[1] || '').trim();
            const corrida = corridaRaw !== '' && !isNaN(parseInt(corridaRaw, 10)) ? String(parseInt(corridaRaw, 10)) : corridaRaw;
            const tarjeton = normalizedRow['TARJETON'] || '';
            const horaSalida = aHoraTexto(normalizedRow['RAW_HORA_DE_SALIDA_DE_PATIO']);
            const horaAcople = aHoraTexto(normalizedRow['RAW_HORA_DE_ACOPLE']);
            const horaEncierro = aHoraTexto(normalizedRow['RAW_HORA_DE_ENCIERRO'] || normalizedRow['RAW_HORA_ENCIERRO'] || normalizedRow['RAW_ENCIERRO']) || '';
            const horaDesinc = aHoraTexto(normalizedRow['RAW_HORA_DE_DESINCORPORACION'] || normalizedRow['RAW_HORA_DESINCORPORACION']) || '';
            const horaIncorp = aHoraTexto(normalizedRow['RAW_HORA_DE_INCORPORACION'] || normalizedRow['RAW_HORA_INCORPORACION']) || '';
            const isItinerario = normalizedRow['ITINERARIO'] === 'TRUE' || normalizedRow['ITINERARIO'] === '1' || normalizedRow['ITINERARIO'] === 'SÍ' || normalizedRow['ITINERARIO'] === 'SI';
            const pn = normalizedRow['PATIO_NORTE'] === 'TRUE' || normalizedRow['PATIO_NORTE'] === '1' || normalizedRow['PATIO_NORTE'] === 'SÍ' || normalizedRow['PATIO_NORTE'] === 'SI';

            let nombreConductor = '';
            if (tarjeton) {
              const conductorObj = catalogConductores.find(c => normalizeTarjeton(c.tarjeton) === normalizeTarjeton(tarjeton));
              if (!conductorObj) {
                errores.push(`Hoja "${sheetName}", Fila ${index + 2} (Eco ${eco}): El tarjetón ${tarjeton} no existe o no está activo.`);
              } else {
                nombreConductor = (conductorObj.nombre || '').toUpperCase();
              }
            } else if (normalizedRow['CONDUCTOR'] || normalizedRow['NOMBRE_CONDUCTOR']) {
              nombreConductor = String(normalizedRow['CONDUCTOR'] || normalizedRow['NOMBRE_CONDUCTOR']).trim().toUpperCase();
            }

            const horaEntradaT6 = aHoraTexto(normalizedRow['RAW_HORA_ENTRADA_T6']) || '';

            actualizaciones.push({
              index: existingIndex,
              ECONOMICO: eco,
              SERVICIO: servicio,
              TARJETON: tarjeton,
              ruta,
              corrida,
              tarjeton,
              nombreConductor: (nombreConductor || '').toUpperCase(),
              horaSalida,
              horaAcople,
              horaEncierro,
              horaEntrada: horaEntradaT6,
              horaDesinc,
              horaIncorp,
              itinerario: isItinerario,
              'HORA DE SALIDA DE PATIO': horaSalida,
              'HORA DE ACOPLE': horaAcople,
              'HORA DE ENCIERRO': horaEncierro,
              'HORA_ENCIERRO': horaEncierro,
              'hora_encierro': horaEncierro,
              'HORA ENTRADA T6': horaEntradaT6,
              'HORA DE DESINCORPORACION': horaDesinc,
              'HORA DE INCORPORACION': horaIncorp,
              pn
            });
          });
        });

        if (actualizaciones.length === 0 && errores.length === 0) {
          throw new Error('El archivo Excel no contiene unidades para cargar.');
        }


        if (tabActiva === 'MANANA') {
          if (actualizaciones.length === 0) {
            Swal.fire({ icon: 'warning', title: 'Excel vacío', text: 'No se encontraron datos para procesar.' });
            if (fileInputRef.current) fileInputRef.current.value = '';
            return;
          }

          Swal.fire({
            title: 'Procesando...',
            text: 'Enviando programación del día siguiente',
            allowOutsideClick: false,
            didOpen: () => Swal.showLoading()
          });

          fetch(`${API_BASE}/api/despacho/cargar-programacion-excel`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              ...getAuthHeaders(),
            },
            body: JSON.stringify({ datos: actualizaciones })
          })
            .then(res => res.json())
            .then(resData => {
              if (resData.errores && resData.errores.length > 0) {
                Swal.fire({
                  icon: 'warning',
                  title: 'Datos con errores',
                  html: '<div style="max-height: 200px; overflow-y: auto; text-align: left; font-size: 0.85em;">' + resData.errores.join('<br/>') + '</div>',
                  confirmButtonColor: '#c5a059'
                });
              } else if (resData.error) {
                throw new Error(resData.error || resData.message);
              } else {
                Swal.fire({ icon: 'success', title: '¡Éxito!', text: 'Programación cargada correctamente.', timer: 2000, showConfirmButton: false });
                refetchData();
              }
            })
            .catch(err => {
              Swal.fire({ icon: 'error', title: 'Error', text: err.message || 'Error al enviar los datos al servidor.' });
            })
            .finally(() => {
              if (fileInputRef.current) fileInputRef.current.value = '';
            });

          return;
        }

        if (errores.length > 0) {

          Swal.fire({
            icon: 'error',
            title: 'Errores en el archivo',
            html: `<div style="text-align: left; max-height: 200px; overflow-y: auto; font-size: 0.9em;">
                      <ul style="padding-left: 20px; margin: 0;">
                        ${errores.map(err => `<li style="margin-bottom: 4px;">${err}</li>`).join('')}
                      </ul>
                    </div>
                    <p style="margin-top: 10px; font-weight: bold; color: #dc2626;">No se ha cargado ninguna fila. Por favor corrige el archivo y vuelve a subirlo.</p>`,
            confirmButtonColor: '#6b1d33',
            width: '500px'
          });
          if (fileInputRef.current) fileInputRef.current.value = '';
          return;
        }

        actualizaciones.forEach(act => {
          newData[act.index].RUTA = act.ruta;
          newData[act.index].CORRIDAS = act.corrida;
          newData[act.index].TARJETON = act.tarjeton;
          newData[act.index].NOMBRE_CONDUCTOR = (act.nombreConductor || '').toUpperCase();
          newData[act.index].HORA_SALIDA_PATIO = act.horaSalida;
          newData[act.index].ACOPLE = act.horaAcople;
          newData[act.index].HORA_DE_ACOPLE = act.horaAcople;
          newData[act.index].HORA_ENCIERRO = act.horaEncierro;
          newData[act.index].hora_encierro = act.horaEncierro;
          if (act.pn) newData[act.index].PATIO_NORTE = true;
          newData[act.index].ITINERARIO = act.itinerario;
          newData[act.index].HORA_DESINCORPORACION = act.horaDesinc;
          newData[act.index].HORA_INCORPORACION = act.horaIncorp;

          const tieneServicio = act.ruta || act.tarjeton || act.corrida;
          if (tieneServicio) {
            newData[act.index].ESTATUS = 'operacion';
          } else {
            newData[act.index].ESTATUS = 'reserva';
          }
        });

        setPreviewData(newData);
        setHasChanges(true);

        Swal.fire({
          icon: 'success',
          title: 'Excel importado',
          text: 'Los datos han sido cargados. Revisa la tabla y presiona "Guardar Todo" cuando estés listo.',
          confirmButtonColor: '#c5a059'
        });

      } catch (err) {
        console.error(err);
        Swal.fire({
          icon: 'error',
          title: 'Error al procesar Excel',
          text: err.message || 'El formato del Excel no es válido.',
          confirmButtonColor: 'var(--color-maroon)'
        });
      }

      if (fileInputRef.current) fileInputRef.current.value = '';
    };

    reader.readAsBinaryString(file);
  };


  // ─── VER INICIO DEL DÍA ───────────────────────────────────────────────────────
  const handleVerInicio = async () => {
    if (verInicio) {
      setVerInicio(false);
      return;
    }
    setCargandoInicio(true);
    try {
      const response = await fetch(`${API_BASE}/api/despacho/inicio-hoy`, {
        method: 'GET',
        headers: getAuthHeaders()
      });
      if (!response.ok) throw new Error('Error al obtener datos de inicio');
      const data = await response.json();

      const finalData = data.map(item => {
        if (item.ESTATUS === 'no_programada' || item.ESTATUS === 'no programada') {
          return { ...item, ESTATUS: 'reserva' };
        }
        return item;
      });

      setInicioData(finalData);
      setVerInicio(true);
    } catch (error) {
      console.error(error);
      Swal.fire({
        icon: 'error',
        title: 'Error',
        text: 'No se pudo cargar la programación de inicio de hoy.',
        confirmButtonColor: 'var(--color-maroon)'
      });
    } finally {
      setCargandoInicio(false);
    }
  };

  const handleCambioDiaManual = async () => {
    if (!isAdminOrEnrique) {
      Swal.fire({
        icon: 'error',
        title: 'Acceso Denegado',
        text: 'Solo administradores autorizados o Enrique pueden ejecutar esta acción.',
        confirmButtonColor: 'var(--color-maroon)'
      });
      return;
    }

    const result = await Swal.fire({
      title: '¿Sobrescribir el Día Operativo?',
      html: `
        <div style="text-align: left; font-size: 0.92rem; line-height: 1.5; color: #1f2937;">
          <div style="display: flex; align-items: center; gap: 8px; color: #b91c1c; font-weight: 700; font-size: 0.98rem; margin-bottom: 8px;">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#dc2626" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" style="flex-shrink: 0;">
              <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"></path>
              <line x1="12" y1="9" x2="12" y2="13"></line>
              <line x1="12" y1="17" x2="12.01" y2="17"></line>
            </svg>
            <span>Acción Crítica e Irreversible</span>
          </div>

          <p style="margin: 0 0 10px 0; color: #374151;">
            Esta operación reemplazará inmediatamente toda la programación activa de <strong>Día Operativo (Actual)</strong> con la información capturada en <strong>Día Siguiente</strong>.
          </p>

          <div style="background-color: #fef2f2; border: 1px solid #fecaca; border-left: 4px solid #dc2626; border-radius: 6px; padding: 10px 12px; margin-bottom: 12px;">
            <div style="font-weight: 700; color: #991b1b; margin-bottom: 6px; font-size: 0.88rem; display: flex; align-items: center; gap: 6px;">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#dc2626" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
                <circle cx="12" cy="12" r="10"></circle>
                <line x1="15" y1="9" x2="9" y2="15"></line>
                <line x1="9" y1="9" x2="15" y2="15"></line>
              </svg>
              Riesgos e impacto de esta acción:
            </div>
            <ul style="margin: 0; padding-left: 1.15rem; font-size: 0.84rem; color: #7f1d1d; line-height: 1.45;">
              <li><strong>Pérdida de avances diarios:</strong> Se eliminarán las validaciones, firmas y horas reales de salida de patio ya registradas hoy.</li>
              <li><strong>Sobrescritura de operación:</strong> Las asignaciones de unidades en ruta, corridas y conductores del día actual serán sustituidas.</li>
              <li><strong>Preservación de flota bloqueada:</strong> Las unidades actualmente en <em>Mantenimiento</em> o <em>Percance</em> conservarán su estatus, fallas y folios intactos (salvo que en Día Siguiente se les haya asignado un servicio explícito en ruta).</li>
              <li><strong>Vaciado de Día Siguiente:</strong> La tabla de mañana quedará en blanco para la próxima carga.</li>
            </ul>
          </div>

          <div style="background-color: #f8fafc; border: 1px solid #e2e8f0; border-radius: 6px; padding: 8px 12px; margin-bottom: 12px; display: flex; align-items: flex-start; gap: 8px; color: #475569; font-size: 0.82rem; line-height: 1.4;">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#64748b" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="flex-shrink: 0; margin-top: 2px;">
              <circle cx="12" cy="12" r="10"></circle>
              <polyline points="12 6 12 12 16 14"></polyline>
            </svg>
            <span><strong>Ejecución automática regular:</strong> El servidor aplica este traspaso automáticamente cada medianoche a las <strong>12:00 AM</strong>. Utiliza este botón únicamente si requieres adelantar el cambio de forma manual.</span>
          </div>

          <p style="color: #b91c1c; font-weight: 700; margin: 0; text-align: center; font-size: 0.92rem;">
            ¿Estás seguro de que deseas forzar la sobrescritura ahora?
          </p>
        </div>
      `,
      icon: 'warning',
      showCancelButton: true,
      confirmButtonColor: '#dc2626',
      cancelButtonColor: '#4b5563',
      confirmButtonText: 'Sí, sobrescribir y aplicar',
      cancelButtonText: 'Cancelar',
      focusCancel: true
    });

    if (!result.isConfirmed) return;

    try {
      setIsApplyingCambioDia(true);

      const response = await fetch(`${API_BASE}/api/despacho/aplicar-cambio-dia`, {
        method: 'POST',
        headers: getAuthHeaders()
      });

      const data = await response.json();

      if (!response.ok || data.status === 'error') {
        throw new Error(data.message || 'Error al ejecutar el cambio de día.');
      }

      await Swal.fire({
        icon: 'success',
        title: 'Programación Aplicada',
        text: data.message || 'La programación de "Día Siguiente" se ha aplicado exitosamente al "Día Operativo (Actual)".',
        confirmButtonColor: 'var(--color-maroon)'
      });

      setHasChanges(false);
      setVerInicio(false);
      setTabActiva('HOY');
      await queryClient.invalidateQueries();
      await refetchData();

    } catch (error) {
      console.error('Error al aplicar cambio de día:', error);
      Swal.fire({
        icon: 'error',
        title: 'Error',
        text: error.message || 'Ocurrió un error al intentar aplicar el cambio de día.',
        confirmButtonColor: 'var(--color-maroon)'
      });
    } finally {
      setIsApplyingCambioDia(false);
    }
  };

  const fechaHoyStr = new Date().toLocaleDateString('es-MX', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const dManana = new Date();
  dManana.setDate(dManana.getDate() + 1);
  const fechaMananaStr = dManana.toLocaleDateString('es-MX', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });

  // ─── JSX ──────────────────────────────────────────────────────────────────────
  return (
    <div className="excel-layout">
      <Header hasUnsavedChanges={hasChanges} onSaveAndExit={handleSaveChangesDirectly} />
      <main className="excel-main-content">
        <div className="excel-top-bar" style={{ flexDirection: 'column' }}>
          <div style={{ display: 'flex', width: '100%', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '2rem', marginBottom: '20px' }}>
            <div className="page-header-container" style={{ margin: '0', flex: '1 1 400px', textAlign: 'center', minWidth: '300px' }}>
              <p className="page-eyebrow">
                {isRelevos ? 'GESTIÓN DE OPERACIONES' : 'SISTEMA DE'}
              </p>
              <h1 className="page-title">
                {isRelevos ? 'RELEVOS DE T6' : isPasteles ? 'PROGRAMACIÓN Y LOGÍSTICA (PASTELES)' : 'PROGRAMACIÓN Y LOGÍSTICA'}
              </h1>
              <p className="excel-subtitle">
                {isRelevos ? (
                  'Gestiona, asiste y concilia los relevos operativos de los T6'
                ) : isPasteles ? (
                  'Vista y gestión de la programación operativa del día'
                ) : tabActiva === 'HOY' ? (
                  'Vista y conciliación de la programación operativa directamente en el sistema'
                ) : tabActiva === 'MANANA' ? (
                  'Edición y planificación de la programación correspondiente al día siguiente'
                ) : (
                  'Organiza, edita y concilia la programación operativa directamente en el sistema'
                )}
              </p>
              <div style={{
                marginTop: '12px',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '8px',
                backgroundColor: '#fffbeb',
                color: '#92400e',
                border: '1px solid #fcd34d',
                padding: '8px 14px',
                borderRadius: '6px',
                fontSize: '0.85rem',
                fontWeight: '500',
                visibility: (!isRelevos && !isPasteles && tabActiva === 'MANANA') ? 'visible' : 'hidden',
                pointerEvents: (!isRelevos && !isPasteles && tabActiva === 'MANANA') ? 'auto' : 'none'
              }}>
                <svg width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                </svg>
                <span><strong>Nota importante:</strong> La programación operativa de esta pantalla se transferirá automáticamente al día en curso a las 12:00 AM (medianoche).</span>
              </div>
            </div>

            {!isPasteles && (
              <div className="excel-tabs-container" style={{ margin: '0', flexShrink: 0 }}>
                {[
                  { id: 'HOY', label: 'Día Operativo (Actual)' },
                  { id: 'MANANA', label: 'Día Siguiente' },
                  { id: 'FESTIVO', label: 'Días Festivos' },
                ].map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    className={`excel-tab-btn ${tabActiva === tab.id ? 'active' : ''}`}
                    onClick={() => handleTabChange(tab.id)}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.6rem 0.75rem', flexWrap: 'wrap', width: '100%' }}>

            <button
              type="button"
              onClick={handleVerInicio}
              disabled={cargandoInicio}
              className={`excel-btn-capsule excel-btn-capsule--gold ${verInicio ? 'active' : ''}`}
              style={{ display: isRelevos ? 'none' : 'inline-flex' }}
            >
              {cargandoInicio ? (
                <span className="spinner-mini"></span>
              ) : verInicio ? (
                <svg width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.2" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M9 15L3 9m0 0l6-6M3 9h12a6 6 0 010 12h-3" />
                </svg>
              ) : (
                <svg width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.2" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M12 6.042A8.967 8.967 0 006 3.75c-1.052 0-2.062.18-3 .512v14.25A8.987 8.987 0 016 18c2.305 0 4.408.867 6 2.292m0-14.25a8.966 8.966 0 016-2.292c1.052 0 2.062.18 3 .512v14.25A8.987 8.987 0 0018 18a8.967 8.967 0 00-6 2.292m0-14.25v14.25" />
                </svg>
              )}
              {verInicio ? 'Volver a Edición' : 'Ver Inicio del Día'}
            </button>
            <button
              type="button"
              onClick={() => setShowTrasladoModal(true)}
              className="excel-btn-capsule excel-btn-capsule--vino"
            >
              <svg width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.2" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" d="M8 7h12m0 0l-4-4m4 4l-4 4m0 6H4m0 0l4 4m-4-4l4-4" />
              </svg>
              Traslado Patio Norte
            </button>
            <button
              type="button"
              onClick={() => setShowReservaModal(true)}
              className="excel-btn-capsule excel-btn-capsule--gold"
            >
              <svg width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.2" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 4.354a4 4 0 110 5.292M15 21H3v-1a6 6 0 0112 0v1zm0 0h6v-1a6 6 0 00-9-5.197M13 7a4 4 0 11-8 0 4 4 0 018 0z" />
              </svg>
              Reserva T6
            </button>
            {!isRelevos && (tabActiva === 'MANANA' || tabActiva === 'HOY' || isPasteles) && (
              <button
                type="button"
                onClick={() => setShowCiclosModal(true)}
                className="excel-btn-capsule excel-btn-capsule--gold"
                title="Configurar número total de ciclos programados"
              >
                <svg width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.2" viewBox="0 0 24 24" aria-hidden="true">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
                </svg>
                CICLOS
              </button>
            )}
            {isPasteles && (
              <button
                type="button"
                onClick={() => setShowComparativaModal(true)}
                className="excel-btn-capsule excel-btn-capsule--vino"
              >
                <svg width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.2" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
                </svg>
                Historial Alimentadoras
              </button>
            )}
            <button
              type="button"
              onClick={handleExportExcel}
              className="excel-btn-capsule excel-btn-capsule--verde"
            >
              <svg width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.2" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 10v6m0 0l-3-3m3 3l3-3m2 8H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
              </svg>
              Descargar Excel
            </button>
            {!isPasteles && !isRelevos && tabActiva !== 'HOY' && (
              <>
                <button
                  type="button"
                  onClick={handleDownloadTemplate}
                  className="excel-btn-capsule excel-btn-capsule--gold"
                >
                  <svg width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.2" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M12 10v6m0 0l-3-3m3 3l3-3m2 8H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                  </svg>
                  Descargar Plantilla
                </button>
                <input
                  type="file"
                  accept=".xlsx, .xls, .csv"
                  multiple={false}
                  ref={fileInputRef}
                  style={{ display: 'none' }}
                  onChange={handleUploadExcel}
                  onClick={(e) => { e.target.value = null; }}
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current && fileInputRef.current.click()}
                  className="excel-btn-capsule excel-btn-capsule--verde"
                  style={{ backgroundColor: '#2e7d32', color: 'white', borderColor: '#2e7d32' }}
                >
                  <svg width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.2" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12" />
                  </svg>
                  Subir Excel
                </button>
              </>
            )}

            {/* Botón Exclusivo: Aplicar Programación del Día Siguiente al Día Operativo Actual (Solo Admin / Enrique en pestaña Día Siguiente) */}
            {isAdminOrEnrique && !isPasteles && !isRelevos && tabActiva === 'MANANA' && (
              <button
                type="button"
                onClick={handleCambioDiaManual}
                disabled={isApplyingCambioDia}
                className="excel-btn-capsule excel-btn-capsule--rojo"
                title="Traslada la programación revisada de Día Siguiente al Día Operativo (Actual)"
              >
                {isApplyingCambioDia ? (
                  <span className="spinner-mini" style={{ borderColor: 'rgba(220, 38, 38, 0.3)', borderTopColor: '#dc2626' }}></span>
                ) : (
                  <svg width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.2" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
                  </svg>
                )}
                {isApplyingCambioDia ? 'Aplicando...' : 'Aplicar al Día Operativo (Actual)'}
              </button>
            )}
          </div>
        </div>

        <PantallaCargaAcotma
          visible={Boolean(!moduloInicializado && cargandoTabla && previewData.length === 0)}
          debajoHeader={true}
          mensaje={
            isPasteles
              ? 'Cargando Programación y Logística (Pasteles)...'
              : isRelevos
                ? 'Cargando Relevos de T6...'
                : 'Cargando Programación y Logística...'
          }
          subtitulo="APLICACIÓN DE CONTROL DE TRANSPORTE MASIVO"
        />

        {(!moduloInicializado && cargandoTabla) ? (
          <div className="excel-card-table-loading bg-white border border-slate-200 rounded-2xl shadow-sm p-8 flex items-center justify-center min-h-[360px]">
            <LoaderBusAcotma />
          </div>
        ) : (
          <ExcelPreview
            readOnly={verInicio}
            isLoading={cargandoTabla && !verInicio}
            tabActiva={tabActiva}
            fechaHoyStr={fechaHoyStr}
            fechaMananaStr={fechaMananaStr}
            data={excelPreviewData}
            catalogUnidades={catalogUnidades}
            catalogConductores={catalogConductores}
            catalogManiobristas={catalogManiobristas}
            catalogRutasObj={catalogRutasObj}
            onUpdate={handleUpdateRecord}
            onSave={handleSaveChanges}
            hasChanges={hasChanges}
            isSaving={isSaving}
            isPasteles={isPasteles}
            isRelevos={isRelevos}
            onOpenCambioUnidad={(fila, originalIndex) => {
              setModalCambioData({
                isOpen: true,
                unidadSaliente: { ...fila },
                outgoingIndex: originalIndex,
                nuevoEstatus: 'reserva',
              });
            }}
          />
        )}
      </main>

      <ModalTrasladoPatioNorte
        isOpen={showTrasladoModal}
        onClose={() => setShowTrasladoModal(false)}
        previewData={previewData}
        logoUrl="/images/logo_tuzobus.png"
      />

      <ModalReservaT6
        isOpen={showReservaModal}
        onClose={() => setShowReservaModal(false)}
        catalogConductores={catalogConductores}
        tabActiva={tabActiva}
        isPasteles={isPasteles}
      />

      <ModalCiclos
        isOpen={showCiclosModal}
        onClose={() => setShowCiclosModal(false)}
        tabActiva={isPasteles ? 'HOY' : tabActiva}
        fechaTexto={isPasteles || tabActiva === 'HOY' ? fechaHoyStr : fechaMananaStr}
      />

      <ModalComparativaAlimentadoras
        isOpen={showComparativaModal}
        onClose={() => setShowComparativaModal(false)}
        previewData={previewData}
        catalogConductores={catalogConductores}
        catalogRutasObj={catalogRutasObj}
        onUpdateRecord={handleUpdateRecord}
        onOpenCambioUnidad={(fila, originalIndex) => {
          setModalCambioData({
            isOpen: true,
            unidadSaliente: { ...fila },
            outgoingIndex: originalIndex,
            nuevoEstatus: 'reserva',
          });
        }}
      />

      {/* Modal para sustitución de unidad en modo Pasteles */}
      <ModalCambioUnidad
        isOpen={modalCambioData.isOpen}
        onClose={() => setModalCambioData(prev => ({ ...prev, isOpen: false }))}
        unidadSaliente={modalCambioData.unidadSaliente}
        nuevoEstatus={modalCambioData.nuevoEstatus}
        unidadesDisponibles={previewData.filter(u => {
          const estatus = String(u.ESTATUS || '').toLowerCase().trim();
          return estatus === 'reserva';
        })}
        onConfirmarCambio={(unidadReserva, nuevoEstatus) => {
          const updatedData = [...previewData];
          const outIdx = modalCambioData.outgoingIndex;
          if (outIdx === null || outIdx === undefined || !updatedData[outIdx]) return;

          const outgoing = { ...updatedData[outIdx] };
          const reserveIdx = updatedData.findIndex(
            (row, idx) => idx !== outIdx && String(row.ECONOMICO).trim() === String(unidadReserva.ECONOMICO).trim()
          );

          if (reserveIdx === -1) {
            Swal.fire({
              icon: 'error',
              title: 'Unidad no encontrada',
              text: `No se encontró la unidad en reserva Eco #${unidadReserva.ECONOMICO} en la lista.`,
              confirmButtonColor: '#6b1d33'
            });
            return;
          }

          // Solo si la unidad original ya estaba despachada/validada, la sustituta conserva esa hora de salida para mostrarse en encierro.
          // Si la unidad original aún NO se despachaba, HORA_REAL_SALIDA_PATIO queda vacía para quedarse en despacho hasta ser validada.
          const fueDespachada = Boolean(outgoing.HORA_REAL_SALIDA_PATIO && String(outgoing.HORA_REAL_SALIDA_PATIO).trim() !== '');

          // 1. La unidad de reserva recibe la corrida completa y pasa a 'operacion'
          updatedData[reserveIdx] = {
            ...updatedData[reserveIdx],
            ESTATUS: 'operacion',
            RUTA: outgoing.RUTA,
            CORRIDAS: outgoing.CORRIDAS,
            TARJETON: outgoing.TARJETON,
            NOMBRE_CONDUCTOR: outgoing.NOMBRE_CONDUCTOR,
            RELEVO_TARJETON: outgoing.RELEVO_TARJETON,
            RELEVO_CONDUCTOR: outgoing.RELEVO_CONDUCTOR,
            RELEVO_HORA: outgoing.RELEVO_HORA,
            HORA_DE_ACOPLE: outgoing.HORA_DE_ACOPLE || outgoing.HORA_SALIDA_PATIO || '',
            HORA_SALIDA_PATIO: outgoing.HORA_SALIDA_PATIO || outgoing.HORA_DE_ACOPLE || '',
            ACOPLE: outgoing.ACOPLE,
            HORA_ENCIERRO: outgoing.HORA_ENCIERRO || outgoing.hora_encierro || outgoing['HORA DE ENCIERRO'] || '',
            hora_encierro: outgoing.HORA_ENCIERRO || outgoing.hora_encierro || outgoing['HORA DE ENCIERRO'] || '',
            'HORA DE ENCIERRO': outgoing.HORA_ENCIERRO || outgoing.hora_encierro || outgoing['HORA DE ENCIERRO'] || '',
            ITINERARIO: outgoing.ITINERARIO ?? false,
            HORA_INCORPORACION: outgoing.HORA_INCORPORACION || '',
            HORA_DESINCORPORACION: outgoing.HORA_DESINCORPORACION || '',
            HORA_REAL_SALIDA_PATIO: fueDespachada ? outgoing.HORA_REAL_SALIDA_PATIO : '',
            PATIO_NORTE: outgoing.PATIO_NORTE,
            TARJETON_MANIOBRISTA: outgoing.TARJETON_MANIOBRISTA,
            NOMBRE_MANIOBRISTA: outgoing.NOMBRE_MANIOBRISTA,
          };

          // 2. La unidad saliente pasa al nuevo estatus (mantenimiento o reserva) y se liberan sus campos
          updatedData[outIdx] = {
            ...updatedData[outIdx],
            ESTATUS: nuevoEstatus,
            RUTA: '',
            CORRIDAS: null,
            TARJETON: '',
            NOMBRE_CONDUCTOR: '',
            RELEVO_TARJETON: '',
            RELEVO_CONDUCTOR: '',
            RELEVO_HORA: '',
            HORA_DE_ACOPLE: '',
            HORA_SALIDA_PATIO: '',
            ACOPLE: '',
            HORA_REAL_SALIDA_PATIO: '',
            PATIO_NORTE: false,
            TARJETON_MANIOBRISTA: '',
            NOMBRE_MANIOBRISTA: '',
            FALLA: '',
            CICLO: '',
            MOTIVO: '',
            MOTIVO_ESTATUS: '',
          };

          setPreviewData(updatedData);
          setHasChanges(true);
          setModalCambioData({ isOpen: false, unidadSaliente: null, outgoingIndex: null, nuevoEstatus: 'mantenimiento' });

          Swal.fire({
            icon: 'success',
            title: 'Sustitución realizada',
            html: `Se asignó el servicio a la unidad <b>Eco #${unidadReserva.ECONOMICO}</b>.<br/><br/>La unidad <b>Eco #${outgoing.ECONOMICO}</b> pasó a <b>${nuevoEstatus.toUpperCase()}</b>.<br/><br/><small style="color: #64748b;">Recuerda hacer clic en "Guardar cambios" para guardar en el sistema.</small>`,
            confirmButtonColor: '#c5a059'
          });
        }}
        onContinuarSinCambio={(nuevoEstatus, motivoPersonalizado) => {
          const updatedData = [...previewData];
          const outIdx = modalCambioData.outgoingIndex;
          if (outIdx !== null && outIdx !== undefined && updatedData[outIdx]) {
            const outgoing = { ...updatedData[outIdx] };
            const esFaltaT6 = (nuevoEstatus || '').toLowerCase() === 'reserva';
            const motivoTexto = motivoPersonalizado || (esFaltaT6 ? 'O2 FALTA DE T6' : '');

            const rutaOriginal = outgoing.RUTA || outgoing.MANTENIMIENTO_RUTA || outgoing.mantenimiento_ruta || '';
            const corridaOriginal = outgoing.CORRIDAS ?? outgoing.MANTENIMIENTO_CORRIDA ?? outgoing.mantenimiento_corrida ?? '';
            const horaProgOriginal = outgoing.HORA_SALIDA_PATIO || outgoing.HORA_DE_ACOPLE || outgoing.ACOPLE || outgoing.hora_salida_patio || outgoing.hora_de_acople || '';
            const acopleOriginal = outgoing.ACOPLE || outgoing.acople || '';

            updatedData[outIdx] = {
              ...updatedData[outIdx],
              ESTATUS: nuevoEstatus,
              RUTA: '',
              CORRIDAS: null,
              TARJETON: '',
              NOMBRE_CONDUCTOR: '',
              RELEVO_TARJETON: '',
              RELEVO_CONDUCTOR: '',
              RELEVO_HORA: '',
              HORA_DE_ACOPLE: '',
              HORA_SALIDA_PATIO: '',
              ACOPLE: '',
              HORA_REAL_SALIDA_PATIO: '',
              PATIO_NORTE: false,
              TARJETON_MANIOBRISTA: '',
              NOMBRE_MANIOBRISTA: '',
              FALLA: motivoTexto,
              CICLO: '',
              MOTIVO: motivoTexto,
              MOTIVO_ESTATUS: motivoTexto,
              motivo: motivoTexto,
              motivo_estatus: motivoTexto,
              MANTENIMIENTO_RUTA: rutaOriginal,
              mantenimiento_ruta: rutaOriginal,
              MANTENIMIENTO_CORRIDA: corridaOriginal,
              mantenimiento_corrida: corridaOriginal,
              HORA_PROGRAMADA_ORIGINAL: horaProgOriginal,
              hora_salida_programada: horaProgOriginal,
              ACOPLE_ORIGINAL: acopleOriginal,
              ES_CORRIDA_PERDIDA: esFaltaT6,
              es_corrida_perdida: esFaltaT6,
            };
            setPreviewData(updatedData);
            setHasChanges(true);

            if (esFaltaT6) {
              Swal.fire({
                icon: 'warning',
                title: 'O2 FALTA DE T6',
                html: `La unidad <b>Eco #${outgoing.ECONOMICO}</b> fue enviada a <b>RESERVA</b> y se registró como <b>CORRIDA PERDIDA</b> (O2 FALTA DE T6).<br/><br/><small style="color: #64748b;">Recuerda hacer clic en "Guardar cambios" para aplicar en el sistema.</small>`,
                confirmButtonColor: '#6a1b33',
              });
            }
          }
          setModalCambioData({ isOpen: false, unidadSaliente: null, outgoingIndex: null, nuevoEstatus: 'mantenimiento' });
        }}
      />
    </div>
  );
}
