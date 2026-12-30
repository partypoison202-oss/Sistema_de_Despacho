import React, { useState, useEffect, useLayoutEffect, useRef, useContext, useMemo, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate, useLocation } from 'react-router-dom';
import Swal from 'sweetalert2';
import Header from '../../components/Header/Header';
import { AuthContext } from '../../context/AuthContext';
import API_BASE from '../../config/api';
import './Operadores.css';
import InfoGeneralOperador from './InfoGeneralOperador';
import KardexExpedienteT6 from './KardexExpedienteT6';
import { acquireBodyScrollLock, invalidateConductorKardexCache } from '../../utils/generarPDFExpedienteConductor';
import AppleDatePicker from '../Mantenimiento/components/AppleDatePicker';
import GeneracionGafete from './GeneracionGafete';
import EstadisticasOperadores from './EstadisticasOperadores';
import GestionFaltasOperadores from './GestionFaltasOperadores';
import ItinerarioAsistencias from './ItinerarioAsistencias';
import ReporteriaVigencias from './ReporteriaVigencias';
import ModalAsignarFechas from './ModalAsignarFechas';
import ModalCapacitacionesConductor from './ModalCapacitacionesConductor';
import LoaderBusAcotma from '../../components/PantallaCarga/LoaderBusAcotma';
import { getFechaActualLocal } from '../../utils/itinerarioUtils';
import PantallaCargaAcotma from '../../components/PantallaCarga/PantallaCargaAcotma';


// Helper para comprimir imágenes antes de enviarlas al servidor (evita errores 413 de Nginx y optimiza memoria)
const compressImage = async (file, maxWidth = 800, maxHeight = 800, quality = 0.82) => {
  if (!file || !file.type || !file.type.startsWith('image/')) return file;
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      const img = new Image();
      img.onload = () => {
        let width = img.width;
        let height = img.height;
        if (width > maxWidth || height > maxHeight) {
          if (width > height) {
            height = Math.round((height * maxWidth) / width);
            width = maxWidth;
          } else {
            width = Math.round((width * maxHeight) / height);
            height = maxHeight;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, width, height);
        canvas.toBlob((blob) => {
          if (!blob) return resolve(file);
          const compressed = new File([blob], file.name.replace(/\.[^/.]+$/, "") + ".jpg", {
            type: 'image/jpeg',
            lastModified: Date.now()
          });
          resolve(compressed);
        }, 'image/jpeg', quality);
      };
      img.onerror = () => resolve(file);
      img.src = e.target.result;
    };
    reader.onerror = () => resolve(file);
    reader.readAsDataURL(file);
  });
};

// Componente de Select Personalizado igual a la ventana de cambio de estatus de despacho
function CustomSelect({ value, onChange, options }) {
  const [isOpen, setIsOpen] = useState(false);
  const dropdownRef = useRef(null);

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const selectedOption = options.find(o => o.value === value) || options[0];

  return (
    <div className="custom-dropdown-container" ref={dropdownRef}>
      <button
        type="button"
        className={`custom-dropdown-trigger ${isOpen ? 'open' : ''}`}
        onClick={() => setIsOpen(!isOpen)}
      >
        <span className="selected-text">{selectedOption ? selectedOption.label : 'SELECCIONAR TIPO'}</span>
        <svg
          className={`arrow-icon ${isOpen ? 'open' : ''}`}
          viewBox="0 0 24 24"
        >
          <path d="M7 10l5 5 5-5H7z" fill="#6b1d33" />
        </svg>
      </button>

      {isOpen && (
        <div className="custom-dropdown-menu">
          {options.map((opt) => (
            <div
              key={opt.value}
              className={`custom-dropdown-item ${value === opt.value ? 'active' : ''}`}
              onClick={() => {
                onChange(opt.value);
                setIsOpen(false);
              }}
            >
              {opt.label}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// Componente de Dropdown de Estatus de Servicio para Operadores
function StatusDropdown({ value, onChange, disabled = false }) {
  const [isOpen, setIsOpen] = useState(false);
  const dropdownRef = useRef(null);

  const [menuStyle, setMenuStyle] = useState({});

  useLayoutEffect(() => {
    const handleClickOutside = (e) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target) && !e.target.closest('.status-dropdown-menu')) {
        setIsOpen(false);
      }
    };


    if (isOpen && dropdownRef.current) {
      const rect = dropdownRef.current.getBoundingClientRect();
      const spaceBelow = window.innerHeight - rect.bottom;
      const dropdownHeight = 160; // Altura estimada del menú (4 opciones)

      let style = {
        position: 'fixed',
        left: rect.left,
        width: rect.width,
        zIndex: 9999
      };

      // Si no hay suficiente espacio abajo y hay más espacio arriba que abajo, desplegar hacia arriba
      if (spaceBelow < dropdownHeight && rect.top > spaceBelow) {
        style.bottom = window.innerHeight - rect.top + 4;
        style.top = 'auto';
      } else {
        style.top = rect.bottom + 4;
        style.bottom = 'auto';
      }

      setMenuStyle({ ...style });
      document.addEventListener('mousedown', handleClickOutside);
    }

    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isOpen]);

  const options = [
    { value: 'disponible', label: 'DISPONIBLE', class: 'disponible' },
    { value: 'en_servicio', label: 'EN SERVICIO', class: 'en_servicio' },
    { value: 'falta', label: 'FALTA', class: 'falta' },
    { value: 'permuta', label: 'PERMUTA', class: 'permuta' },
    { value: 'incapacidad', label: 'INCAPACIDAD', class: 'incapacidad' },
    { value: 'descanso', label: 'DESCANSO', class: 'descanso' }
  ];

  // Si el operador está marcado como maniobrista o inhabilitado, mostrar badge de solo lectura
  if (value === 'inhabilitado') {
    return (
      <div className="status-dropdown-container" ref={dropdownRef}>
        <div
          className="status-dropdown-trigger inhabilitado"
          title="Este operador está NO ASIGNADO por acumulación de 4 faltas en 30 días"
          style={{ cursor: 'default', backgroundColor: '#dc2626', color: '#ffffff', fontWeight: 'bold' }}
        >
          <span className="status-text">NO ASIGNADO</span>
        </div>
      </div>
    );
  }

  if (value === 'maniobrista') {
    return (
      <div className="status-dropdown-container" ref={dropdownRef}>
        <div
          className="status-dropdown-trigger maniobrista"
          title="Este operador está gestionado como Maniobrista"
          style={{ cursor: 'default', opacity: 0.85 }}
        >
          <span className="status-text">MANIOBRISTA</span>
        </div>
      </div>
    );
  }

  const selectedOpt = options.find(o => o.value === (value || 'disponible')) || options[0];

  return (
    <div className="status-dropdown-container" ref={dropdownRef}>
      <button
        type="button"
        className={`status-dropdown-trigger ${selectedOpt.class} ${isOpen ? 'open' : ''}`}
        onClick={() => {
          if (disabled) return;
          setIsOpen(!isOpen);
        }}
        style={{ cursor: disabled ? 'default' : 'pointer' }}
      >
        <span className="status-text">{selectedOpt.label}</span>
        {!disabled && (
          <svg
            className={`arrow-icon ${isOpen ? 'open' : ''}`}
            viewBox="0 0 24 24"
            width="16"
            height="16"
          >
            <path d="M7 10l5 5 5-5H7z" fill="currentColor" />
          </svg>
        )}
      </button>

      {isOpen && !disabled && createPortal(
        <div className="status-dropdown-menu" style={menuStyle}>
          {options.map((opt) => (
            <div
              key={opt.value}
              className={`status-dropdown-item ${opt.class} ${value === opt.value ? 'active' : ''}`}
              role="button"
              tabIndex={0}
              onClick={() => {
                onChange(opt.value);
                setIsOpen(false);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onChange(opt.value);
                  setIsOpen(false);
                }
              }}
            >
              {opt.label}
            </div>
          ))}
        </div>,
        document.body
      )}
    </div>
  );
}

const EditableCell = React.memo(({ value, onChange, type = 'text', placeholder = 'Vacío' }) => {
  const [isEditing, setIsEditing] = useState(false);
  const [localValue, setLocalValue] = useState(value);
  const [status, setStatus] = useState('idle'); // 'idle', 'saving', 'saved', 'error'
  const inputRef = useRef(null);

  useEffect(() => {
    if (!isEditing) {
      setLocalValue(value);
    }
  }, [value, isEditing]);

  useEffect(() => {
    if (isEditing && inputRef.current) {
      inputRef.current.focus();
    }
  }, [isEditing]);

  const handleBlur = async () => {
    setIsEditing(false);
    if (localValue !== value) {
      setStatus('saving');
      try {
        let finalValue = localValue;
        if (type === 'number') {
          finalValue = Number(localValue);
          if (isNaN(finalValue) || localValue === '') {
            finalValue = 0;
          }
        }
        await onChange(finalValue);
        setStatus('saved');
        setTimeout(() => setStatus('idle'), 2000);
      } catch (e) {
        setStatus('error');
        setLocalValue(value); // Revertir visualmente
        setTimeout(() => setStatus('idle'), 3000);
      }
    }
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Enter') {
      inputRef.current.blur();
    } else if (e.key === 'Escape') {
      setLocalValue(value);
      setIsEditing(false);
    }
  };

  if (isEditing) {
    return (
      <input
        ref={inputRef}
        type={type}
        min={type === 'number' ? '0' : undefined}
        className="kardex-input"
        style={{ width: '100%', textAlign: type === 'number' ? 'center' : 'left' }}
        value={localValue || ''}
        onChange={(e) => setLocalValue(type === 'number' ? (parseInt(e.target.value, 10) || 0) : e.target.value)}
        onBlur={handleBlur}
        onKeyDown={handleKeyDown}
      />
    );
  }

  return (
    <div
      onClick={() => setIsEditing(true)}
      style={{
        cursor: 'pointer',
        padding: '0.4rem',
        minHeight: '28px',
        display: 'flex',
        alignItems: 'center',
        justifyContent: type === 'number' ? 'center' : 'flex-start',
        gap: '8px',
        borderRadius: '4px',
        transition: 'background-color 0.2s',
        position: 'relative'
      }}
      className="editable-cell-display"
      title="Haz clic para editar"
    >
      <span style={{
        color: value ? 'inherit' : '#aaa',
        fontStyle: value ? 'normal' : 'italic'
      }}>
        {value === 0 ? '0' : (value || placeholder)}
      </span>
      {status === 'saving' && (
        <svg width="14" height="14" fill="none" stroke="#9ca3af" strokeWidth="2" viewBox="0 0 24 24" className="animate-spin">
          <path strokeLinecap="round" strokeLinejoin="round" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
        </svg>
      )}
      {status === 'saved' && (
        <svg width="14" height="14" fill="none" stroke="#16a34a" strokeWidth="2" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
        </svg>
      )}
      {status === 'error' && (
        <svg width="14" height="14" fill="none" stroke="#ef4444" strokeWidth="2" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
        </svg>
      )}
    </div>
  );
}, (prevProps, nextProps) => {
  return prevProps.value === nextProps.value && prevProps.type === nextProps.type;
});

const mostrarAlertaErrorConductores = (err) => {
  const esSesionExpirada = err.message === 'Sesión expirada. Por favor, inicia sesión nuevamente.';
  Swal.fire({
    icon: 'error',
    title: esSesionExpirada ? 'Sesión expirada' : 'Error',
    text: esSesionExpirada ? err.message : 'No se pudieron cargar los operadores.',
    confirmButtonColor: '#6b1d33'
  }).then((result) => {
    if (result.isConfirmed && esSesionExpirada) {
      localStorage.removeItem('token');
      sessionStorage.removeItem('token');
      window.location.href = '/login';
    }
  });
};

export default function Operadores() {
  const { user = null } = useContext(AuthContext) || {};
  const [modalFaltasOpen, setModalFaltasOpen] = useState(false);
  const [selectedConductorForFalta, setSelectedConductorForFalta] = useState('');
  const [selectedEstadoForAsignar, setSelectedEstadoForAsignar] = useState('falta');
  const [busquedaFaltas, setBusquedaFaltas] = useState('');
  const [conductores, setConductores] = useState([]);
  const [loading, setLoading] = useState(true);
  const [moduloInicializado, setModuloInicializado] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [filterTipo, setFilterTipo] = useState('');
  const [filterEstadoServicio, setFilterEstadoServicio] = useState('');
  const [soloBajasKardex, setSoloBajasKardex] = useState(false);
  const [kardexViewMode, setKardexViewMode] = useState('tabla'); // 'tabla' | 'expediente'
  const [selectedKardexConductor, setSelectedKardexConductor] = useState(null);
  const [showKardexSuggestions, setShowKardexSuggestions] = useState(false);
  const navigate = useNavigate();

  // Paginación para Kardex
  const [paginaKardex, setPaginaKardex] = useState(1);
  const kardexPorPagina = 50;

  // Modal states
  const [showAddModal, setShowAddModal] = useState(false);
  const [showEditModal, setShowEditModal] = useState(false);
  const [selectedConductor, setSelectedConductor] = useState(null);

  // Form states
  const [nombres, setNombres] = useState('');
  const [apellidos, setApellidos] = useState('');
  const [tipoTarjeton, setTipoTarjeton] = useState('');
  const [expedicionTarjeton, setExpedicionTarjeton] = useState('');
  const [vencimientoTarjeton, setVencimientoTarjeton] = useState('');
  const [numeroLicencia, setNumeroLicencia] = useState('');
  const [vigenciaLicencia, setVigenciaLicencia] = useState('');
  const [sexo, setSexo] = useState('');
  const [fechaNacimiento, setFechaNacimiento] = useState('');
  const [telefono, setTelefono] = useState('');
  const [ref1Telefono, setRef1Telefono] = useState('');
  const [ref2Telefono, setRef2Telefono] = useState('');
  const [fechaIngreso, setFechaIngreso] = useState('');
  const [fechaContrato, setFechaContrato] = useState('');
  const [numeroEmpleado, setNumeroEmpleado] = useState('');
  const [validacionRhDaf, setValidacionRhDaf] = useState(false);
  const [foto, setFoto] = useState(null);
  const [qrFile, setQrFile] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [tarjetonManual, setTarjetonManual] = useState('');
  const [tarjetonStatus, setTarjetonStatus] = useState(null);
  const [verificandoTarjeton, setVerificandoTarjeton] = useState(false);
  const tarjetonDebounceRef = useRef(null);
  const fetchAbortControllerRef = useRef(null);

  const tipoOptions = [
    { value: '', label: 'Seleccionar...' },
    { value: 'B', label: 'TIPO B' },
    { value: 'C', label: 'TIPO C' }
  ];

  const sexoOptions = [
    { value: '', label: 'Seleccionar...' },
    { value: 'Masculino', label: 'MASCULINO' },
    { value: 'Femenino', label: 'FEMENINO' }
  ];

  const getAuthHeaders = () => {
    const token = localStorage.getItem('token') || sessionStorage.getItem('token');
    return {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${token}`
    };
  };

  // Validación en tiempo real: solo letras, acentos, ñ y espacios
  const handleNombresChange = (e) => {
    const val = e.target.value.toUpperCase();
    const filtered = val.replace(/[^a-zA-ZáéíóúÁÉÍÓÚñÑ\s]/g, '');
    if (filtered.length <= 100) {
      setNombres(filtered);
    }
  };

  const handleApellidosChange = (e) => {
    const val = e.target.value.toUpperCase();
    const filtered = val.replace(/[^a-zA-ZáéíóúÁÉÍÓÚñÑ\s]/g, '');
    if (filtered.length <= 100) {
      setApellidos(filtered);
    }
  };

  const handlePhoneChange = (e, setter) => {
    const val = e.target.value.replace(/\D/g, ''); // Solo números
    if (val.length <= 10) {
      setter(val);
    }
  };

  const handleNumeroLicenciaChange = (e) => {
    const val = e.target.value.toUpperCase();
    const filtered = val.replace(/[^A-Z0-9/\s-]/g, '');
    if (filtered.length <= 50) {
      setNumeroLicencia(filtered);
    }
  };

  const extractRefPhone = (refStr) => {
    if (!refStr) return '';
    const str = String(refStr).trim();
    const parts = str.split(' - ');
    const candidate = parts.length >= 2 ? parts[parts.length - 1] : str;
    return candidate.replace(/\D/g, '').slice(0, 10);
  };

  const handleNumeroEmpleadoChange = (e) => {
    const val = e.target.value.toUpperCase();
    const filtered = val.replace(/[^A-Z0-9-]/g, '');
    if (filtered.length <= 50) {
      setNumeroEmpleado(filtered);
    }
  };

  const formatFechaCorta = (fechaStr) => {
    if (!fechaStr) return '';
    const raw = String(fechaStr).substring(0, 10);
    const partes = raw.split('-');
    if (partes.length === 3 && partes[0].length === 4) {
      return `${partes[2]}/${partes[1]}/${partes[0]}`;
    }
    return raw;
  };

  const handleTarjetonChange = (e) => {
    // Estricto: Sólo números
    const val = e.target.value.replace(/\D/g, '');
    if (val.length <= 10) {
      setTarjetonManual(val);
      if (tarjetonDebounceRef.current) clearTimeout(tarjetonDebounceRef.current);
      if (!val.trim()) {
        setTarjetonStatus(null);
      } else if (val.trim().length >= 1) {
        tarjetonDebounceRef.current = setTimeout(() => {
          void verificarTarjetonBackend(val);
        }, 350);
      }
    }
  };

  const verificarTarjetonBackend = async (valor) => {
    const val = (valor !== undefined ? valor : tarjetonManual).trim();
    if (!val) {
      setTarjetonStatus(null);
      return;
    }
    setVerificandoTarjeton(true);
    try {
      const res = await fetch(`${API_BASE}/api/conductores/verificar-tarjeton/${encodeURIComponent(val)}`, {
        headers: getAuthHeaders()
      });
      if (res.ok) {
        const data = await res.json();
        setTarjetonStatus(data);
        if (data.es_baja && data.conductor) {
          const c = data.conductor;
          // Jalar y llenar en automático todos los datos previamente guardados en mayúsculas
          if (c.nombres) setNombres(c.nombres.toUpperCase());
          if (c.apellidos) setApellidos(c.apellidos.toUpperCase());
          if (c.tipo_tarjeton) setTipoTarjeton(c.tipo_tarjeton);
          if (c.expedicion_tarjeton) setExpedicionTarjeton(String(c.expedicion_tarjeton).substring(0, 10));
          if (c.vencimiento_tarjeton) setVencimientoTarjeton(String(c.vencimiento_tarjeton).substring(0, 10));
          if (c.sexo) setSexo(c.sexo);
          if (c.telefono) setTelefono(c.telefono);
          if (c.numero_licencia) setNumeroLicencia(c.numero_licencia.toUpperCase());
          if (c.vigencia_licencia) setVigenciaLicencia(String(c.vigencia_licencia).substring(0, 10));
          if (c.fecha_nacimiento) setFechaNacimiento(c.fecha_nacimiento);
          // Para reingreso: la fecha a mostrar debe ser la nueva fecha de reingreso (por defecto hoy)
          // La primera fecha original queda guardada intacta en el expediente del operador
          setFechaIngreso(getFechaActualLocal());
          if (c.fecha_contrato) setFechaContrato(String(c.fecha_contrato).substring(0, 10));
          if (c.numero_empleado) setNumeroEmpleado(String(c.numero_empleado).toUpperCase());
          setValidacionRhDaf(Boolean(c.validacion_rh_daf));
          if (c.referencia_1) {
            setRef1Telefono(extractRefPhone(c.referencia_1));
          }
          if (c.referencia_2) {
            setRef2Telefono(extractRefPhone(c.referencia_2));
          }
        }
      } else {
        setTarjetonStatus(null);
      }
    } catch (error) {
      console.error('Error al verificar tarjetón:', error);
    } finally {
      setVerificandoTarjeton(false);
    }
  };

  const location = useLocation();
  const [activeTab, setActiveTab] = useState(() => {
    const params = new URLSearchParams(window.location.search);
    const tabParam = params.get('tab');
    const validTabs = ['catalogo', 'kardex', 'gestion_faltas', 'itinerario', 'info_general', 'generacion_gafete', 'reporteria'];
    return tabParam && validTabs.includes(tabParam) ? tabParam : 'catalogo';
  });
  const [initialConductorId, setInitialConductorId] = useState(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('conductor_id') || null;
  });

  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const tabParam = params.get('tab');
    const condParam = params.get('conductor_id');
    const validTabs = ['catalogo', 'kardex', 'gestion_faltas', 'itinerario', 'info_general', 'generacion_gafete', 'reporteria'];
    if (tabParam && validTabs.includes(tabParam)) {
      setActiveTab(tabParam);
    }
    if (condParam) {
      setInitialConductorId(condParam);
    }
  }, [location.search]);
  const [savingId, setSavingId] = useState(null);

  // Modal Detalles (Amonestaciones/Reconocimientos)
  const [showDetailsModal, setShowDetailsModal] = useState(false);
  const [detailsType, setDetailsType] = useState(''); // 'amonestaciones' or 'reconocimientos'
  const [detailsConductor, setDetailsConductor] = useState(null);
  const [newDetailMotivo, setNewDetailMotivo] = useState('');
  const [newSiniestroFecha, setNewSiniestroFecha] = useState(() => getFechaActualLocal());
  const [newSiniestroTipo, setNewSiniestroTipo] = useState('Choque');
  const [newSiniestroTipoCustom, setNewSiniestroTipoCustom] = useState('');
  const [newSiniestroResponsabilidad, setNewSiniestroResponsabilidad] = useState('CONDUCTOR');
  const [savingDetail, setSavingDetail] = useState(false);

  // Modal Acumulativo de Capacitaciones (Fecha -> Curso -> Horas)
  const [capModalOpen, setCapModalOpen] = useState(false);
  const [capModalConductor, setCapModalConductor] = useState(null);
  const [capModalInitialFecha, setCapModalInitialFecha] = useState('');

  const openCapacitacionModal = useCallback((c, fechaPreseleccionada = '') => {
    setCapModalConductor(c);
    setCapModalInitialFecha(fechaPreseleccionada || '');
    setCapModalOpen(true);
  }, []);

  const getDetailArray = (conductor, type) => {
    if (!conductor) return [];
    const val = conductor[`${type}_detalle`];
    let items = [];
    if (Array.isArray(val)) {
      items = [...val];
    } else if (typeof val === 'string' && val.trim() !== '') {
      try {
        const parsed = JSON.parse(val);
        if (Array.isArray(parsed)) items = [...parsed];
      } catch {
        items = [];
      }
    }

    if (type === 'faltas') {
      return items.filter(f => f.estado !== 'retardo');
    }

    if (type === 'retardos') {
      const faltasVal = conductor.faltas_detalle;
      let faltasItems = [];
      if (Array.isArray(faltasVal)) {
        faltasItems = faltasVal;
      } else if (typeof faltasVal === 'string' && faltasVal.trim() !== '') {
        try {
          const parsed = JSON.parse(faltasVal);
          if (Array.isArray(parsed)) faltasItems = parsed;
        } catch {
          faltasItems = [];
        }
      }
      const retardosEnFaltas = faltasItems.filter(f => f.estado === 'retardo');
      retardosEnFaltas.forEach(rf => {
        if (!items.some(it => (it.id && it.id === rf.id) || (it.fecha && it.fecha === rf.fecha))) {
          items.push(rf);
        }
      });

      const retardosNumericos = Number(conductor.retardos) || 0;
      if (retardosNumericos > items.length) {
        const diff = retardosNumericos - items.length;
        for (let i = 0; i < diff; i++) {
          items.push({
            id: `virtual_retardo_${conductor.id}_${i}`,
            fecha: conductor.updated_at ? String(conductor.updated_at).substring(0, 10) : 'Fecha sin registrar',
            motivo: 'Retardo registrado en sistema',
            estado: 'retardo'
          });
        }
      }
    }

    return items;
  };

  const openDetailsModal = useCallback((c, type) => {
    setDetailsType(type);
    setDetailsConductor(c);
    setNewDetailMotivo('');
    setNewSiniestroFecha(getFechaActualLocal());
    setNewSiniestroTipo('Choque');
    setNewSiniestroTipoCustom('');
    setNewSiniestroResponsabilidad('CONDUCTOR');
    setShowDetailsModal(true);
  }, []);

  const handleClearKardexSelection = useCallback(() => {
    setSelectedKardexConductor(null);
    setSearchTerm('');
  }, []);

  const handleAddDetail = async (e) => {
    e.preventDefault();
    if (!newDetailMotivo.trim() || savingDetail) return;

    setSavingDetail(true);
    const fieldName = `${detailsType}_detalle`;
    const existing = getDetailArray(detailsConductor, detailsType);

    let newDetail;
    if (detailsType === 'accidentes_siniestros') {
      const respMap = {
        CONDUCTOR: 'Conductor',
        TERCERO: 'Particular',
        CADA_QUIEN: 'Cada quien su daño'
      };
      const tipoFinal = newSiniestroTipo === 'Otro'
        ? (newSiniestroTipoCustom.trim() || 'Otro Siniestro')
        : newSiniestroTipo;

      newDetail = {
        id: Date.now(),
        fecha: newSiniestroFecha || getFechaActualLocal(),
        tipo: tipoFinal,
        tipo_label: tipoFinal,
        responsabilidad: newSiniestroResponsabilidad,
        responsable: respMap[newSiniestroResponsabilidad] || 'Conductor',
        motivo: newDetailMotivo.trim()
      };
    } else {
      newDetail = { id: Date.now(), motivo: newDetailMotivo.trim(), fecha: new Date().toISOString() };
    }

    const updatedDetails = [...existing, newDetail];

    try {
      const res = await fetch(`${API_BASE}/api/conductores/${detailsConductor.id}`, {
        method: 'PUT',
        headers: getAuthHeaders(),
        body: JSON.stringify({
          [fieldName]: updatedDetails,
          [detailsType]: updatedDetails.length
        })
      });
      if (!res.ok) throw new Error('Error al guardar detalle');

      setNewDetailMotivo('');
      invalidateConductorKardexCache(detailsConductor.id);
      fetchConductores(true); // silent fetch para no recargar visualmente el fondo

      setDetailsConductor({
        ...detailsConductor,
        [fieldName]: updatedDetails,
        [detailsType]: updatedDetails.length
      });

    } catch (err) {
      Swal.fire('Error', err.message, 'error');
    } finally {
      setSavingDetail(false);
    }
  };

  const handleRemoveDetail = async (detailId) => {
    if (savingDetail) return;
    setSavingDetail(true);
    const fieldName = `${detailsType}_detalle`;
    const updatedDetails = getDetailArray(detailsConductor, detailsType).filter(d => d.id !== detailId);

    try {
      const res = await fetch(`${API_BASE}/api/conductores/${detailsConductor.id}`, {
        method: 'PUT',
        headers: getAuthHeaders(),
        body: JSON.stringify({
          [fieldName]: updatedDetails,
          [detailsType]: updatedDetails.length
        })
      });
      if (!res.ok) throw new Error('Error al eliminar detalle');

      invalidateConductorKardexCache(detailsConductor.id);
      fetchConductores(true); // silent fetch para no parpadear toda la tabla
      setDetailsConductor({
        ...detailsConductor,
        [fieldName]: updatedDetails,
        [detailsType]: updatedDetails.length
      });
    } catch (err) {
      Swal.fire('Error', err.message, 'error');
    } finally {
      setSavingDetail(false);
    }
  };

  const fetchConductores = async (silent = false) => {
    if (fetchAbortControllerRef.current) {
      fetchAbortControllerRef.current.abort();
    }
    const controller = new AbortController();
    fetchAbortControllerRef.current = controller;

    if (!silent) setLoading(true);
    try {
      const res = await fetch(`${API_BASE}/api/conductores?incluir_bajas=true`, {
        signal: controller.signal,
        headers: getAuthHeaders()
      });
      if (res.status === 401) {
        throw new Error('Sesión expirada. Por favor, inicia sesión nuevamente.');
      }
      if (!res.ok) {
        throw new Error('Error al cargar operadores');
      }
      const data = await res.json();
      setConductores(Array.isArray(data) ? data : []);
    } catch (err) {
      if (err.name !== 'AbortError') {
        console.error(err);
        if (!silent) {
          mostrarAlertaErrorConductores(err);
        }
      }
    } finally {
      if (fetchAbortControllerRef.current === controller && !silent) {
        setLoading(false);
        setModuloInicializado(true);
      }
    }
  };

  const autoSaveField = async (id, field, value) => {
    const finalValue = typeof value === 'string' ? value.toUpperCase() : value;

    // Optimistic update
    setConductores(prev => prev.map(c => c.id === id ? { ...c, [field]: finalValue } : c));

    const payload = { [field]: finalValue };

    const res = await fetch(`${API_BASE}/api/conductores/${id}`, {
      method: 'PUT',
      headers: getAuthHeaders(),
      body: JSON.stringify(payload)
    });

    if (!res.ok) {
      throw new Error('Error al guardar');
    }
    invalidateConductorKardexCache(id);
  };

  // Carga inicial y limpieza de peticiones al desmontar
  useEffect(() => {
    fetchConductores();
    return () => {
      if (fetchAbortControllerRef.current) {
        fetchAbortControllerRef.current.abort();
      }
    };
  }, []);

  // Bloqueo seguro por referencia: nunca deja trabado el scroll al cerrar modales
  useEffect(() => {
    const isAnyModalOpen = showDetailsModal || showEditModal || showAddModal || modalFaltasOpen || capModalOpen;
    if (!isAnyModalOpen) return undefined;
    return acquireBodyScrollLock();
  }, [showDetailsModal, showEditModal, showAddModal, modalFaltasOpen, capModalOpen]);

  const handleOpenAddModal = () => {
    setNombres('');
    setApellidos('');
    setTarjetonManual('');
    setTarjetonStatus(null);
    setVerificandoTarjeton(false);
    setTipoTarjeton('');
    setExpedicionTarjeton('');
    setVencimientoTarjeton('');
    setNumeroLicencia('');
    setFoto(null);
    setQrFile(null);
    setVigenciaLicencia('');
    setSexo('');
    setFechaNacimiento('');
    setTelefono('');
    setRef1Telefono('');
    setRef2Telefono('');
    setFechaIngreso('');
    setFechaContrato('');
    setNumeroEmpleado('');
    setValidacionRhDaf(false);
    setShowAddModal(true);
  };

  const handleAddSubmit = async (e) => {
    e.preventDefault();
    const nombresLimpio = nombres.trim();
    const apellidosLimpio = apellidos.trim();
    if (!nombresLimpio || !apellidosLimpio || !tipoTarjeton.trim() || !sexo) {
      Swal.fire({
        icon: 'warning',
        title: 'Campos requeridos',
        text: 'Por favor ingresa nombres, apellidos, tipo de tarjetón y sexo.',
        confirmButtonColor: '#c5a059'
      });
      return;
    }

    if (tarjetonStatus && !tarjetonStatus.disponible) {
      Swal.fire({
        icon: 'warning',
        title: 'Tarjetón no disponible',
        text: tarjetonStatus.mensaje || 'El número de tarjetón ya está asignado a otro operador activo.',
        confirmButtonColor: '#c5a059'
      });
      return;
    }

    const phoneRegex = /^\d{10}$/;
    if ((telefono && !phoneRegex.test(telefono)) || (ref1Telefono && !phoneRegex.test(ref1Telefono)) || (ref2Telefono && !phoneRegex.test(ref2Telefono))) {
      Swal.fire({
        icon: 'warning',
        title: 'Teléfono inválido',
        text: 'Todos los números de teléfono deben tener exactamente 10 dígitos numéricos.',
        confirmButtonColor: '#c5a059'
      });
      return;
    }

    setSubmitting(true);
    try {
      const payload = {
        nombres: nombresLimpio.toUpperCase(),
        apellidos: apellidosLimpio.toUpperCase(),
        tipo_tarjeton: tipoTarjeton.trim(),
      };
      if (tarjetonManual.trim()) {
        payload.tarjeton = tarjetonManual.trim();
      }
      if (expedicionTarjeton) payload.expedicion_tarjeton = expedicionTarjeton;
      if (vencimientoTarjeton) payload.vencimiento_tarjeton = vencimientoTarjeton;
      if (numeroLicencia.trim()) payload.numero_licencia = numeroLicencia.trim().toUpperCase();
      if (vigenciaLicencia) payload.vigencia_licencia = vigenciaLicencia;
      if (sexo) payload.sexo = sexo;
      if (fechaNacimiento) payload.fecha_nacimiento = fechaNacimiento;
      if (telefono) payload.telefono = telefono;
      if (ref1Telefono.trim()) payload.referencia_1 = ref1Telefono.trim();
      if (ref2Telefono.trim()) payload.referencia_2 = ref2Telefono.trim();
      
      if (tarjetonStatus?.es_baja) {
        payload.fecha_reingreso = fechaIngreso;
      } else if (fechaIngreso) {
        payload.fecha_ingreso = fechaIngreso;
      }
      if (fechaContrato) payload.fecha_contrato = fechaContrato;
      if (numeroEmpleado.trim()) payload.numero_empleado = numeroEmpleado.trim().toUpperCase();
      payload.validacion_rh_daf = Boolean(validacionRhDaf);

      const res = await fetch(`${API_BASE}/api/conductores`, {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify(payload)
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Error al agregar operador');

      // Subir la foto si se seleccionó una
      if (foto && data.conductor?.id) {
        const fotoComprimida = await compressImage(foto);
        const formData = new FormData();
        formData.append('foto', fotoComprimida);

        const photoRes = await fetch(`${API_BASE}/api/conductores/${data.conductor.id}/foto`, {
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${localStorage.getItem('token') || sessionStorage.getItem('token')}`
          },
          body: formData
        });

        if (!photoRes.ok) {
          const errData = await photoRes.json().catch(() => ({}));
          console.error("Error al subir foto durante la creación del operador:", errData);
        }
      }

      // Subir QR si se seleccionó uno
      if (qrFile && data.conductor?.id) {
        const qrComprimido = await compressImage(qrFile, 1000, 1000, 0.9);
        const formDataQr = new FormData();
        formDataQr.append('qr', qrComprimido);

        const qrRes = await fetch(`${API_BASE}/api/conductores/${data.conductor.id}/qr`, {
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${localStorage.getItem('token') || sessionStorage.getItem('token')}`
          },
          body: formDataQr
        });
        if (!qrRes.ok) {
          const errData = await qrRes.json().catch(() => ({}));
          console.error("Error al subir código QR durante la creación del operador:", errData);
        }
      }

      setShowAddModal(false);
      const isReingreso = data.es_reingreso;
      Swal.fire({
        icon: 'success',
        title: isReingreso ? 'Reingreso Registrado' : 'Operador Registrado',
        text: isReingreso 
          ? `El operador se reactivó exitosamente con su Tarjetón: ${data.conductor.tarjeton}`
          : (tarjetonManual.trim() 
              ? `El operador se registró exitosamente con el Tarjetón: ${data.conductor.tarjeton}`
              : `El operador se creó exitosamente con el Tarjetón Automático: ${data.conductor.tarjeton}`),
        confirmButtonColor: '#c5a059'
      });
      fetchConductores();
    } catch (err) {
      Swal.fire({
        icon: 'error',
        title: 'Error',
        text: err.message,
        confirmButtonColor: '#6b1d33'
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleOpenEditModal = (c) => {
    setSelectedConductor(c);
    setNombres(c.nombres ? c.nombres.toUpperCase() : '');
    setApellidos(c.apellidos ? c.apellidos.toUpperCase() : '');
    setTipoTarjeton(c.tipo_tarjeton === 'C' ? 'C' : 'B');
    setExpedicionTarjeton(c.expedicion_tarjeton ? String(c.expedicion_tarjeton).substring(0, 10) : '');
    setVencimientoTarjeton(c.vencimiento_tarjeton ? String(c.vencimiento_tarjeton).substring(0, 10) : '');
    setNumeroLicencia(c.numero_licencia ? c.numero_licencia.toUpperCase() : '');
    setVigenciaLicencia(c.vigencia_licencia ? String(c.vigencia_licencia).substring(0, 10) : '');
    setSexo(c.sexo || '');
    setFechaNacimiento(c.fecha_nacimiento || '');
    setTelefono(c.telefono || '');
    setRef1Telefono(extractRefPhone(c.referencia_1));
    setRef2Telefono(extractRefPhone(c.referencia_2));
    setFechaIngreso(c.fecha_ingreso || '');
    setFechaContrato(c.fecha_contrato ? String(c.fecha_contrato).substring(0, 10) : '');
    setNumeroEmpleado(c.numero_empleado ? String(c.numero_empleado).toUpperCase() : '');
    setValidacionRhDaf(Boolean(c.validacion_rh_daf));
    setFoto(null);
    setQrFile(null);
    setShowEditModal(true);

    // Si el operador tiene foto o QR en BD pero no vino en el listado ligero, cargarlos bajo demanda
    if ((c.tiene_foto || c.tiene_qr || !c.foto) && c.id) {
      fetch(`${API_BASE}/api/conductores/${c.id}`, { headers: getAuthHeaders() })
        .then(res => res.ok ? res.json() : null)
        .then(full => {
          if (full) {
            setSelectedConductor(prev => (prev?.id === c.id ? { ...prev, foto: full.foto, qr_documento: full.qr_documento } : prev));
          }
        })
        .catch(() => {});
    }
  };

  const handleEditSubmit = async (e) => {
    e.preventDefault();
    const nombresLimpio = nombres.trim();
    const apellidosLimpio = apellidos.trim();
    if (!nombresLimpio || !apellidosLimpio || !tipoTarjeton.trim() || !sexo) {
      Swal.fire({
        icon: 'warning',
        title: 'Campos requeridos',
        text: 'Los nombres, apellidos, tipo de tarjetón y sexo del operador no pueden estar vacíos.',
        confirmButtonColor: '#c5a059'
      });
      return;
    }

    const phoneRegex = /^\d{10}$/;
    if ((telefono && !phoneRegex.test(telefono)) || (ref1Telefono && !phoneRegex.test(ref1Telefono)) || (ref2Telefono && !phoneRegex.test(ref2Telefono))) {
      Swal.fire({
        icon: 'warning',
        title: 'Teléfono inválido',
        text: 'Todos los números de teléfono deben tener exactamente 10 dígitos numéricos.',
        confirmButtonColor: '#c5a059'
      });
      return;
    }

    setSubmitting(true);
    try {
      const payload = {
        nombres: nombresLimpio.toUpperCase(),
        apellidos: apellidosLimpio.toUpperCase(),
        tipo_tarjeton: tipoTarjeton.trim(),
        expedicion_tarjeton: expedicionTarjeton || null,
        vencimiento_tarjeton: vencimientoTarjeton || null,
        numero_licencia: numeroLicencia.trim().toUpperCase() || null,
        vigencia_licencia: vigenciaLicencia || null,
      };
      if (sexo) payload.sexo = sexo;
      if (fechaNacimiento) payload.fecha_nacimiento = fechaNacimiento;
      if (telefono) payload.telefono = telefono;
      payload.referencia_1 = ref1Telefono.trim() || null;
      payload.referencia_2 = ref2Telefono.trim() || null;
      if (fechaIngreso) payload.fecha_ingreso = fechaIngreso;
      payload.fecha_contrato = fechaContrato || null;
      payload.numero_empleado = numeroEmpleado.trim().toUpperCase() || null;
      payload.validacion_rh_daf = Boolean(validacionRhDaf);

      const res = await fetch(`${API_BASE}/api/conductores/${selectedConductor.id}`, {
        method: 'PUT',
        headers: getAuthHeaders(),
        body: JSON.stringify(payload)
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Error al actualizar operador');

      // Subir la foto si se seleccionó una
      if (foto) {
        const fotoComprimida = await compressImage(foto);
        const formData = new FormData();
        formData.append('foto', fotoComprimida);

        const photoRes = await fetch(`${API_BASE}/api/conductores/${selectedConductor.id}/foto`, {
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${localStorage.getItem('token') || sessionStorage.getItem('token')}`
          },
          body: formData
        });

        if (!photoRes.ok) {
          const errData = await photoRes.json().catch(() => ({}));
          console.error("Error al subir foto:", errData);
          throw new Error(errData.message || 'Error al procesar la fotografía del operador');
        }
      }

      // Subir el QR si se seleccionó uno
      if (qrFile) {
        const qrComprimido = await compressImage(qrFile, 1000, 1000, 0.9);
        const formDataQr = new FormData();
        formDataQr.append('qr', qrComprimido);

        const qrRes = await fetch(`${API_BASE}/api/conductores/${selectedConductor.id}/qr`, {
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${localStorage.getItem('token') || sessionStorage.getItem('token')}`
          },
          body: formDataQr
        });

        if (!qrRes.ok) {
          const errData = await qrRes.json().catch(() => ({}));
          console.error("Error al subir código QR:", errData);
          throw new Error(errData.message || 'Error al procesar el código QR');
        }
      }

      invalidateConductorKardexCache(selectedConductor.id);
      setShowEditModal(false);
      Swal.fire({
        icon: 'success',
        title: 'Actualizado',
        text: 'Los datos del operador se han actualizado correctamente.',
        confirmButtonColor: '#c5a059'
      }).then(() => {
        // fetchConductores(); // It will be fetched by the interval, or we can fetch it explicitly
      });
      fetchConductores();
    } catch (err) {
      Swal.fire({
        icon: 'error',
        title: 'Error',
        text: err.message,
        confirmButtonColor: '#6b1d33'
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleDarDeBaja = async (c) => {
    const confirm = await Swal.fire({
      title: '¿Dar de baja al operador?',
      text: `El operador ${c.nombre} (Tarjetón: ${c.tarjeton}) se marcará como BAJA en el sistema. No se eliminará de la base de datos.`,
      icon: 'warning',
      showCancelButton: true,
      confirmButtonColor: '#6b1d33',
      cancelButtonColor: '#6b7280',
      confirmButtonText: 'Sí, dar de baja',
      cancelButtonText: 'Cancelar'
    });

    if (!confirm.isConfirmed) return;

    try {
      const res = await fetch(`${API_BASE}/api/conductores/${c.id}/baja`, {
        method: 'POST',
        headers: getAuthHeaders()
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Error al dar de baja');

      Swal.fire({
        icon: 'success',
        title: 'Operador en Baja',
        text: 'El operador se ha dado de baja correctamente.',
        confirmButtonColor: '#c5a059'
      });
      fetchConductores();
    } catch (err) {
      Swal.fire({
        icon: 'error',
        title: 'Error',
        text: err.message,
        confirmButtonColor: '#6b1d33'
      });
    }
  };

  const handleStatusChange = async (conductor, nuevoEstatus) => {
    try {
      const res = await fetch(`${API_BASE}/api/conductores/${conductor.id}`, {
        method: 'PUT',
        headers: getAuthHeaders(),
        body: JSON.stringify({
          estado_servicio: nuevoEstatus
        })
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Error al actualizar estatus');

      Swal.fire({
        icon: 'success',
        title: 'Estatus Actualizado',
        text: `El estatus de ${conductor.nombre} se actualizó a ${nuevoEstatus.replace('_', ' ').toUpperCase()}.`,
        confirmButtonColor: '#c5a059',
        timer: 1500
      });
      fetchConductores();
    } catch (err) {
      Swal.fire({
        icon: 'error',
        title: 'Error',
        text: err.message,
        confirmButtonColor: '#6b1d33'
      });
    }
  };

  const getTarjetonNumber = (tarjeton) => {
    if (!tarjeton) return 0;
    const match = tarjeton.match(/\d+/);
    return match ? parseInt(match[0], 10) : 0;
  };

  // Paginación Catálogo (Gestión de T6)
  const [paginaCatalogo, setPaginaCatalogo] = useState(1);
  const catalogoPorPagina = 50;

  const filteredConductores = useMemo(() => {
    return conductores.filter(c => {
      if (activeTab === 'catalogo' && c.estatus === 'baja') {
        return false;
      }
      if (activeTab === 'kardex' && soloBajasKardex && c.estatus !== 'baja') {
        return false;
      }

      // Filtros por Tipo y Estado
      if (filterTipo && c.tipo_tarjeton !== filterTipo) return false;
      if (filterEstadoServicio && c.estado_servicio !== filterEstadoServicio) return false;

      const term = searchTerm.toLowerCase();
      if (!term) return true;

      return (
        (c.nombre && c.nombre.toLowerCase().includes(term)) ||
        (c.tarjeton && c.tarjeton.toLowerCase().includes(term)) ||
        (c.numero_empleado && String(c.numero_empleado).toLowerCase().includes(term)) ||
        (c.tipo_tarjeton && c.tipo_tarjeton.toLowerCase().includes(term))
      );
    }).sort((a, b) => {
      return getTarjetonNumber(a.tarjeton) - getTarjetonNumber(b.tarjeton);
    });
  }, [conductores, activeTab, soloBajasKardex, filterTipo, filterEstadoServicio, searchTerm]);

  // Reset de página al cambiar filtros
  useEffect(() => {
    setPaginaCatalogo(1);
    setPaginaKardex(1);
  }, [searchTerm, filterTipo, filterEstadoServicio, soloBajasKardex, activeTab]);

  // Mantener sincronizado el conductor seleccionado en Kardex Expediente tras ediciones
  useEffect(() => {
    if (!selectedKardexConductor?.id) return;
    const updated = conductores.find((c) => c.id === selectedKardexConductor.id);
    if (updated) {
      setSelectedKardexConductor(updated);
    }
  }, [conductores]);

  const totalPaginasCatalogo = Math.ceil(filteredConductores.length / catalogoPorPagina) || 1;
  const indiceInicioCatalogo = (paginaCatalogo - 1) * catalogoPorPagina;
  const conductoresPaginadosCatalogo = useMemo(() => {
    return filteredConductores.slice(indiceInicioCatalogo, indiceInicioCatalogo + catalogoPorPagina);
  }, [filteredConductores, indiceInicioCatalogo, catalogoPorPagina]);

  // Paginación Kardex
  const totalPaginasKardex = Math.ceil(filteredConductores.length / kardexPorPagina) || 1;
  const indiceInicioKardex = (paginaKardex - 1) * kardexPorPagina;
  const conductoresPaginadosKardex = useMemo(() => {
    return filteredConductores.slice(indiceInicioKardex, indiceInicioKardex + kardexPorPagina);
  }, [filteredConductores, indiceInicioKardex, kardexPorPagina]);

  const isAdmin = user?.role?.codigo === 'ADMINISTRADOR';
  const isGestor = user?.role?.codigo === 'GESTOR_OPERADORES';
  const hasModulo = user?.modulos?.some?.((m) => (typeof m === 'object' ? m.modulo_codigo : m) === 'operadores') || user?.modulos?.includes('operadores');
  const canEdit = hasModulo || isAdmin || isGestor;

  return (
    <div className="operadores-layout">
      <Header title="Gestión de T6" />

      <main className="operadores-main-content">
        <div className="operadores-top-bar">
          <div className="page-header-container" style={{ margin: '0 auto 20px auto' }}>
            <p className="page-eyebrow">GESTIÓN DE PERSONAL</p>
            <h1 className="page-title">CONTROL DE PERSONAS CONDUCTORAS</h1>
            <p className="op-subtitle">Administra los conductores registrados en el sistema</p>
          </div>

          {canEdit && (
            <button
              type="button"
              className="btn-add-operador"
              onClick={handleOpenAddModal}
            >
              <svg width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 4.5v15m7.5-7.5h-15" />
              </svg>
              Nuevo Operador
            </button>
          )}
        </div>

        <div className="operadores-tabs-container">
          <div className="operadores-tabs">
            <button
              type="button"
              className={`tab-btn ${activeTab === 'catalogo' ? 'active' : ''}`}
              onClick={() => setActiveTab('catalogo')}
            >
              Gestión de T6
            </button>
            <button
              type="button"
              className={`tab-btn ${activeTab === 'kardex' ? 'active' : ''}`}
              onClick={() => setActiveTab('kardex')}
            >
              Kardex de T6
            </button>
            <button
              type="button"
              className={`tab-btn ${activeTab === 'estadisticas' ? 'active' : ''}`}
              onClick={() => setActiveTab('estadisticas')}
            >
              Estadísticas de Operadores
            </button>
            <button
              type="button"
              className={`tab-btn ${activeTab === 'gestion_faltas' ? 'active' : ''}`}
              onClick={() => setActiveTab('gestion_faltas')}
            >
              Gestión de Faltas
            </button>
            <button
              type="button"
              className={`tab-btn ${activeTab === 'info_general' ? 'active' : ''}`}
              onClick={() => setActiveTab('info_general')}
            >
              Información General de T6
            </button>
            <button
              type="button"
              className={`tab-btn ${activeTab === 'generacion_gafete' ? 'active' : ''}`}
              onClick={() => setActiveTab('generacion_gafete')}
            >
              Generación de Gafete
            </button>
            <button
              type="button"
              className={`tab-btn ${activeTab === 'itinerario' ? 'active' : ''}`}
              onClick={() => setActiveTab('itinerario')}
            >
              Itinerario de Asistencias
            </button>
            <button
              type="button"
              className={`tab-btn ${activeTab === 'reporteria' ? 'active' : ''}`}
              onClick={() => setActiveTab('reporteria')}
            >
              Reportería
            </button>
          </div>
        </div>

        {activeTab === 'estadisticas' && (
          <div className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden mb-6 p-6">
            <EstadisticasOperadores conductores={conductores} />
          </div>
        )}

        {activeTab !== 'info_general' && activeTab !== 'generacion_gafete' && activeTab !== 'estadisticas' && activeTab !== 'gestion_faltas' && activeTab !== 'itinerario' && activeTab !== 'reporteria' && (
          <div className="bg-white rounded-2xl p-4 mb-6 shadow-sm border border-slate-200">
            <div className="flex flex-col md:flex-row items-center gap-4">
              <div className="relative w-full md:flex-1">
                <div className="absolute inset-y-0 left-0 flex items-center pl-3.5 pointer-events-none">
                  <svg className="w-5 h-5 text-slate-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-5.197-5.197m0 0A7.5 7.5 0 105.196 5.196a7.5 7.5 0 0010.607 10.607z" />
                  </svg>
                </div>
                <input
                  type="text"
                  placeholder={
                    activeTab === 'kardex' && kardexViewMode === 'expediente'
                      ? 'Buscar conductor por nombre, tarjetón o no. empleado...'
                      : 'Buscar por nombre, tarjetón, no. empleado o tipo...'
                  }
                  value={searchTerm}
                  onFocus={() => {
                    if (activeTab === 'kardex' && kardexViewMode === 'expediente') {
                      setShowKardexSuggestions(true);
                    }
                  }}
                  onBlur={() => {
                    setTimeout(() => setShowKardexSuggestions(false), 180);
                  }}
                  onChange={(e) => {
                    setSearchTerm(e.target.value);
                    if (activeTab === 'kardex' && kardexViewMode === 'expediente') {
                      setShowKardexSuggestions(true);
                    }
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && activeTab === 'kardex' && kardexViewMode === 'expediente' && searchTerm.trim()) {
                      e.preventDefault();
                      const cleanTerm = searchTerm.trim().toLowerCase();
                      const exactMatch = filteredConductores.find((c) => {
                        const t = c.tarjeton ? String(c.tarjeton.split('_BAJA_')[0]).toLowerCase() : '';
                        return t === cleanTerm || t.replace(/^0+/, '') === cleanTerm.replace(/^0+/, '');
                      });
                      const chosen = exactMatch || filteredConductores[0];
                      if (chosen) {
                        setSelectedKardexConductor(chosen);
                        setSearchTerm('');
                        setShowKardexSuggestions(false);
                      }
                    }
                  }}
                  className="w-full pl-10 pr-4 py-2 bg-slate-50 border border-slate-200 text-slate-800 text-[0.95rem] rounded-full focus:ring-2 focus:ring-[#6b1d33]/20 focus:border-[#6b1d33] focus:bg-white transition-all outline-none placeholder:text-slate-400"
                />
                {searchTerm && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchTerm('');
                      setShowKardexSuggestions(false);
                    }}
                    className="absolute inset-y-0 right-0 flex items-center pr-3.5 text-slate-400 hover:text-slate-600 transition-colors"
                  >
                    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                    </svg>
                  </button>
                )}

                {/* Desplegable de coincidencias en Kardex Modo Expediente */}
                {activeTab === 'kardex' && kardexViewMode === 'expediente' && showKardexSuggestions && searchTerm.trim() !== '' && (
                  <div className="absolute left-0 right-0 top-full mt-1.5 bg-white border border-slate-200 rounded-xl shadow-xl max-h-72 overflow-y-auto z-50">
                    {filteredConductores.length > 0 ? (
                      <ul className="divide-y divide-slate-100 m-0 p-0 list-none">
                        {filteredConductores.slice(0, 15).map((c) => {
                          const tarj = c.tarjeton ? String(c.tarjeton.split('_BAJA_')[0]).padStart(4, '0') : '---';
                          return (
                            <li
                              key={c.id}
                              onMouseDown={(e) => {
                                e.preventDefault();
                                setSelectedKardexConductor(c);
                                setSearchTerm('');
                                setShowKardexSuggestions(false);
                              }}
                              className="px-4 py-2.5 hover:bg-rose-50/60 cursor-pointer flex items-center justify-between gap-3 transition-colors"
                            >
                              <div className="flex items-center gap-3 min-w-0">
                                <span className="tarjeton-badge shrink-0">{tarj}</span>
                                <div className="min-w-0">
                                  <p className="text-sm font-bold text-slate-800 truncate m-0">{c.nombre}</p>
                                  <p className="text-xs text-slate-500 m-0">Tipo {c.tipo_tarjeton || 'B'}</p>
                                </div>
                              </div>
                              <span
                                className={`px-2 py-0.5 text-[11px] font-bold rounded-full shrink-0 ${
                                  c.estatus === 'baja' ? 'bg-red-100 text-red-700' : 'bg-emerald-100 text-emerald-700'
                                }`}
                              >
                                {c.estatus === 'baja' ? 'Baja' : 'Activo'}
                              </span>
                            </li>
                          );
                        })}
                      </ul>
                    ) : (
                      <div className="p-4 text-center text-sm text-slate-500">
                        No se encontraron conductores con "{searchTerm}"
                      </div>
                    )}
                  </div>
                )}
              </div>

              {activeTab === 'catalogo' && (
                <div className="flex w-full md:w-auto items-center gap-3">
                  <CustomSelect
                    value={filterTipo}
                    onChange={setFilterTipo}
                    options={[
                      { value: '', label: 'TIPO TARJETÓN: TODOS' },
                      { value: 'B', label: 'TIPO B' },
                      { value: 'C', label: 'TIPO C' }
                    ]}
                  />

                  <CustomSelect
                    value={filterEstadoServicio}
                    onChange={setFilterEstadoServicio}
                    options={[
                      { value: '', label: 'ESTADO SERVICIO: TODOS' },
                      { value: 'disponible', label: 'DISPONIBLE' },
                      { value: 'en_servicio', label: 'EN SERVICIO' },
                      { value: 'falta', label: 'FALTA' },
                      { value: 'permuta', label: 'PERMUTA' }
                    ]}
                  />
                </div>
              )}

              {activeTab === 'kardex' && (
                <div className="flex w-full md:w-auto items-center justify-between md:justify-end gap-3">
                  <label className={`flex items-center gap-2 cursor-pointer text-sm font-bold px-3 py-2 rounded-lg border shadow-sm transition-all ${
                    soloBajasKardex 
                      ? 'bg-red-50 text-red-800 border-red-300 ring-2 ring-red-200' 
                      : 'text-gray-700 bg-gray-50 border-gray-200 hover:bg-gray-100'
                  }`}>
                    <input 
                      type="checkbox" 
                      className="w-4 h-4 text-[#6b1d33] rounded border-gray-300 focus:ring-[#6b1d33]"
                      checked={soloBajasKardex}
                      onChange={(e) => setSoloBajasKardex(e.target.checked)}
                    />
                    <span>Solo Operadores en Baja</span>
                  </label>

                  {/* Switch de vista estilo Finder (Tabla / Expediente) */}
                  <div className="finder-view-switch" role="group" aria-label="Cambiar modo de vista del Kardex">
                    <button
                      type="button"
                      className={`finder-view-btn ${kardexViewMode === 'tabla' ? 'active' : ''}`}
                      onClick={() => setKardexViewMode('tabla')}
                      title="Vista Tabla Kardex"
                      aria-label="Vista Tabla Kardex"
                      aria-pressed={kardexViewMode === 'tabla'}
                    >
                      <svg width="17" height="17" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round">
                        <circle cx="3.5" cy="5" r="1" fill="currentColor" stroke="none" />
                        <line x1="7" y1="5" x2="17" y2="5" />
                        <circle cx="3.5" cy="10" r="1" fill="currentColor" stroke="none" />
                        <line x1="7" y1="10" x2="17" y2="10" />
                        <circle cx="3.5" cy="15" r="1" fill="currentColor" stroke="none" />
                        <line x1="7" y1="15" x2="17" y2="15" />
                      </svg>
                    </button>
                    <button
                      type="button"
                      className={`finder-view-btn ${kardexViewMode === 'expediente' ? 'active' : ''}`}
                      onClick={() => setKardexViewMode('expediente')}
                      title="Vista Expediente del Conductor"
                      aria-label="Vista Expediente del Conductor"
                      aria-pressed={kardexViewMode === 'expediente'}
                    >
                      <svg width="17" height="17" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.7">
                        <rect x="2.5" y="2.5" width="6" height="6" rx="1.4" />
                        <rect x="11.5" y="2.5" width="6" height="6" rx="1.4" />
                        <rect x="2.5" y="11.5" width="6" height="6" rx="1.4" />
                        <rect x="11.5" y="11.5" width="6" height="6" rx="1.4" />
                      </svg>
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        <PantallaCargaAcotma
          visible={Boolean(!moduloInicializado && loading && conductores.length === 0)}
          debajoHeader={true}
          mensaje="Cargando Control de personas conductoras..."
          subtitulo="APLICACIÓN DE CONTROL DE TRANSPORTE MASIVO"
        />

        {(loading && conductores.length === 0 && activeTab !== 'itinerario') ? (
          <div className="bg-white border border-slate-200 rounded-2xl shadow-sm p-8 flex items-center justify-center min-h-[340px]">
            <LoaderBusAcotma />
          </div>
        ) : activeTab === 'catalogo' ? (
          <div>
            {/* Controles de Paginación Superior Catálogo */}
            {filteredConductores.length > 0 && (
              <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl mb-3 shadow-2xs gap-3">
                <div className="text-xs sm:text-sm text-slate-600">
                  Mostrando <span className="font-bold text-slate-800">{indiceInicioCatalogo + 1}</span> a <span className="font-bold text-slate-800">{Math.min(indiceInicioCatalogo + catalogoPorPagina, filteredConductores.length)}</span> de <span className="font-bold text-slate-800">{filteredConductores.length}</span> conductores
                </div>
                {totalPaginasCatalogo > 1 && (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setPaginaCatalogo(p => Math.max(1, p - 1))}
                      disabled={paginaCatalogo === 1}
                      className="px-3 py-1.5 text-xs sm:text-sm font-semibold border border-slate-300 rounded-lg bg-white text-slate-700 hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed transition-all shadow-2xs cursor-pointer"
                    >
                      Anterior
                    </button>
                    <span className="text-xs sm:text-sm font-bold text-slate-700 px-1">
                      Página {paginaCatalogo} de {totalPaginasCatalogo}
                    </span>
                    <button
                      type="button"
                      onClick={() => setPaginaCatalogo(p => Math.min(totalPaginasCatalogo, p + 1))}
                      disabled={paginaCatalogo === totalPaginasCatalogo}
                      className="px-3 py-1.5 text-xs sm:text-sm font-semibold border border-slate-300 rounded-lg bg-white text-slate-700 hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed transition-all shadow-2xs cursor-pointer"
                    >
                      Siguiente
                    </button>
                  </div>
                )}
              </div>
            )}

            <div className="operadores-table-card">
              <div className="table-responsive">
                <table className="operadores-table">
                  <thead>
                    <tr>
                      <th style={{ width: '120px' }}># Tarjetón</th>
                      <th style={{ width: '140px' }}>No. Empleado</th>
                      <th>Nombre Completo del Operador</th>
                      <th style={{ width: '130px' }}>Tipo Tarjetón</th>
                      <th style={{ width: '190px' }}>Contrato / RH DAF</th>
                      <th style={{ width: '160px' }}>Estado Servicio</th>
                      <th style={{ textAlign: 'center', width: '220px' }}>Acciones</th>
                    </tr>
                  </thead>
                  <tbody>
                    {conductoresPaginadosCatalogo.length === 0 ? (
                      <tr>
                        <td colSpan="7" className="empty-table-cell">
                          No se encontraron T6 registrados.
                        </td>
                      </tr>
                    ) : (
                      conductoresPaginadosCatalogo.map((c) => (
                      <tr key={c.id}>
                        <td>
                          <span className="tarjeton-badge">{c.tarjeton ? String(c.tarjeton.split('_BAJA_')[0]).padStart(4, '0') : ''}</span>
                        </td>
                        <td>
                          {c.numero_empleado ? (
                            <span style={{
                              display: 'inline-block',
                              fontFamily: 'monospace',
                              fontWeight: '700',
                              fontSize: '0.82rem',
                              color: '#334155',
                              backgroundColor: '#f1f5f9',
                              border: '1px solid #cbd5e1',
                              padding: '0.2rem 0.5rem',
                              borderRadius: '0.375rem'
                            }}>
                              {c.numero_empleado}
                            </span>
                          ) : (
                            <span style={{ color: '#94a3b8', fontSize: '0.8rem', fontStyle: 'italic' }}>Sin asignar</span>
                          )}
                        </td>
                        <td className="conductor-nombre">{c.nombre}</td>
                        <td>
                          <span className="tipo-badge">
                            TIPO {c.tipo_tarjeton || 'B'}
                          </span>
                        </td>
                        <td>
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '3px', alignItems: 'flex-start' }}>
                            <span style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '4px',
                              padding: '0.18rem 0.55rem',
                              borderRadius: '9999px',
                              fontSize: '0.72rem',
                              fontWeight: '700',
                              textTransform: 'uppercase',
                              backgroundColor: c.validacion_rh_daf ? '#dcfce7' : '#f1f5f9',
                              color: c.validacion_rh_daf ? '#166534' : '#64748b',
                              border: `1px solid ${c.validacion_rh_daf ? '#86efac' : '#cbd5e1'}`
                            }}>
                              {c.validacion_rh_daf ? '✓ Validado RH/DAF' : 'Pendiente RH/DAF'}
                            </span>
                            {c.fecha_contrato ? (
                              <span style={{ fontSize: '0.74rem', color: '#475569', fontWeight: '500' }}>
                                Contrato: {formatFechaCorta(c.fecha_contrato)}
                              </span>
                            ) : (
                              <span style={{ fontSize: '0.72rem', color: '#94a3b8', fontStyle: 'italic' }}>
                                Sin fecha contrato
                              </span>
                            )}
                          </div>
                        </td>
                        <td>
                          <StatusDropdown
                            value={c.estatus === 'inhabilitado' || c.info_ventana_faltas?.inhabilitado ? 'inhabilitado' : c.estado_servicio}
                            onChange={(newStatus) => handleStatusChange(c, newStatus)}
                            disabled={!canEdit}
                          />
                        </td>
                        <td>
                          <div className="actions-container">
                            {canEdit && (
                              <button
                                type="button"
                                className="btn-action edit"
                                onClick={() => handleOpenEditModal(c)}
                                title="Editar Operador"
                              >
                                <svg width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                                  <path strokeLinecap="round" strokeLinejoin="round" d="M16.862 4.487l1.687-1.688a1.875 1.875 0 112.652 2.652L10.582 16.07a4.5 4.5 0 01-1.897 1.13L6 18l.8-2.685a4.5 4.5 0 011.13-1.897l8.932-8.931zm0 0L19.5 7.125M18 14v4.75A2.25 2.25 0 0115.75 21H5.25A2.25 2.25 0 013 18.75V8.25A2.25 2.25 0 015.25 6H10" />
                                </svg>
                                <span>Editar</span>
                              </button>
                            )}

                            {/* Botón Dar de Baja habilitado para todos los usuarios con acceso al módulo */}
                            <button
                              type="button"
                              className="btn-action baja"
                              onClick={() => handleDarDeBaja(c)}
                              title="Dar de baja en sistema"
                            >
                              <svg width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" d="M19.5 12h-15" />
                              </svg>
                              <span>Dar de Baja</span>
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : activeTab === 'kardex' ? (
          kardexViewMode === 'expediente' ? (
            <KardexExpedienteT6
              conductor={selectedKardexConductor}
              onClearSelection={handleClearKardexSelection}
              onOpenManageDetails={openDetailsModal}
              onOpenCapacitaciones={openCapacitacionModal}
              onEditConductor={handleOpenEditModal}
              canEdit={canEdit}
            />
          ) : (
          <div>
            {/* Controles de Paginación Superior Kardex */}
            {filteredConductores.length > 0 && (
              <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl mb-3 shadow-2xs gap-3">
                <div className="text-xs sm:text-sm text-slate-600">
                  Mostrando <span className="font-bold text-slate-800">{indiceInicioKardex + 1}</span> a <span className="font-bold text-slate-800">{Math.min(indiceInicioKardex + kardexPorPagina, filteredConductores.length)}</span> de <span className="font-bold text-slate-800">{filteredConductores.length}</span> conductores
                </div>
                {totalPaginasKardex > 1 && (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setPaginaKardex(p => Math.max(1, p - 1))}
                      disabled={paginaKardex === 1}
                      className="px-3 py-1.5 text-xs sm:text-sm font-semibold border border-slate-300 rounded-lg bg-white text-slate-700 hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed transition-all shadow-2xs cursor-pointer"
                    >
                      Anterior
                    </button>
                    <span className="text-xs sm:text-sm font-bold text-slate-700 px-1">
                      Página {paginaKardex} de {totalPaginasKardex}
                    </span>
                    <button
                      type="button"
                      onClick={() => setPaginaKardex(p => Math.min(totalPaginasKardex, p + 1))}
                      disabled={paginaKardex === totalPaginasKardex}
                      className="px-3 py-1.5 text-xs sm:text-sm font-semibold border border-slate-300 rounded-lg bg-white text-slate-700 hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed transition-all shadow-2xs cursor-pointer"
                    >
                      Siguiente
                    </button>
                  </div>
                )}
              </div>
            )}

            <div className="operadores-table-card">
              <div className="table-responsive" style={{ overflowX: 'auto' }}>
                <table className="operadores-table kardex-table" style={{ minWidth: '4050px', tableLayout: 'fixed' }}>
                  <thead>
                    <tr>
                      <th style={{ width: '110px' }}>Tarjetón</th>
                      <th style={{ width: '140px' }}>Tipo Tarjetón</th>
                      <th style={{ width: '280px' }}>Nombre completo</th>
                      <th style={{ width: '90px', textAlign: 'center' }}>Edad</th>
                      <th style={{ width: '130px' }}>Estatus</th>
                      <th style={{ width: '160px' }}>No. Empleado</th>
                      <th style={{ width: '200px' }}>Fecha de Contrato</th>
                      <th style={{ width: '185px', textAlign: 'center' }}>Validación RH / DAF</th>
                      <th style={{ width: '210px' }}>Última capacitación</th>
                      <th style={{ width: '210px' }}>Próxima capacitación</th>
                      <th style={{ width: '200px', textAlign: 'center' }}>Accidentes y Siniestros</th>
                      <th style={{ width: '150px', textAlign: 'center' }}>Faltas</th>
                      <th style={{ width: '150px', textAlign: 'center' }}>Retardos</th>
                      <th style={{ width: '170px', textAlign: 'center' }}>Amonestaciones</th>
                      <th style={{ width: '170px', textAlign: 'center' }}>Reconocimientos</th>
                      <th style={{ width: '280px' }}>Condicionamientos médicos</th>
                      <th style={{ minWidth: '190px' }}>Condicionamientos Jurídicos</th>
                      <th style={{ width: '150px', textAlign: 'center' }}>Permutas</th>
                      <th style={{ width: '150px', textAlign: 'center' }}>Evaluación</th>
                      <th style={{ width: '350px' }}>Observaciones</th>
                    </tr>
                  </thead>
                  <tbody>
                    {conductoresPaginadosKardex.length === 0 ? (
                      <tr>
                        <td colSpan="20" className="empty-table-cell">
                          {soloBajasKardex ? 'No se encontraron T6 dados de baja.' : 'No se encontraron T6 registrados.'}
                        </td>
                      </tr>
                    ) : (
                      conductoresPaginadosKardex.map((c) => (
                        <tr key={c.id}>
                          <td>
                            <span className="tarjeton-badge">{c.tarjeton ? String(c.tarjeton.split('_BAJA_')[0]).padStart(4, '0') : ''}</span>
                          </td>
                          <td className="text-center">
                            <span className="tipo-badge">TIPO {c.tipo_tarjeton || 'B'}</span>
                          </td>
                          <td className="conductor-nombre">{c.nombre}</td>
                          <td className="text-center" style={{ fontWeight: 600, color: '#555' }}>{c.fecha_nacimiento ? Math.floor((new Date() - new Date(c.fecha_nacimiento)) / 31557600000) : 'N/A'}</td>
                          <td>
                            <span className={`estatus-badge ${c.estatus === 'baja' ? 'baja' : 'activo'}`} style={{
                              display: 'inline-block',
                              padding: '0.25rem 0.6rem',
                              borderRadius: '9999px',
                              fontSize: '0.75rem',
                              fontWeight: '700',
                              backgroundColor: c.estatus === 'baja' ? '#fee2e2' : '#dcfce7',
                              color: c.estatus === 'baja' ? '#b91c1c' : '#15803d',
                              textTransform: 'uppercase'
                            }}>
                              {c.estatus === 'baja' ? 'Baja' : 'Activo'}
                            </span>
                          </td>
                          <td>
                            <span style={{ padding: '0.4rem', display: 'inline-block', color: c.numero_empleado ? '#334155' : '#aaa', fontStyle: c.numero_empleado ? 'normal' : 'italic', fontWeight: c.numero_empleado ? 600 : 400 }}>
                              {c.numero_empleado || 'Sin asignar'}
                            </span>
                          </td>
                          <td>
                            <span style={{ padding: '0.4rem', display: 'inline-block', color: c.fecha_contrato ? '#334155' : '#aaa', fontStyle: c.fecha_contrato ? 'normal' : 'italic', fontWeight: c.fecha_contrato ? 600 : 400 }}>
                              {c.fecha_contrato ? formatFechaCorta(c.fecha_contrato) : 'Sin fecha'}
                            </span>
                          </td>
                          <td className="text-center">
                            <label
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '6px',
                                padding: '0.28rem 0.65rem',
                                borderRadius: '9999px',
                                fontSize: '0.75rem',
                                fontWeight: '700',
                                cursor: 'default',
                                backgroundColor: c.validacion_rh_daf ? '#dcfce7' : '#f1f5f9',
                                color: c.validacion_rh_daf ? '#166534' : '#64748b',
                                border: `1px solid ${c.validacion_rh_daf ? '#86efac' : '#cbd5e1'}`,
                                userSelect: 'none'
                              }}
                              title="Validación de contratación por RH / DAF"
                            >
                              <input
                                type="checkbox"
                                checked={Boolean(c.validacion_rh_daf)}
                                disabled
                                readOnly
                                style={{ width: '15px', height: '15px', accentColor: '#059669', cursor: 'default' }}
                              />
                              <span>{c.validacion_rh_daf ? 'Validado' : 'Pendiente'}</span>
                            </label>
                          </td>
                          <td>
                            <div style={{ width: '100%', minWidth: '160px' }}>
                              <AppleDatePicker
                                value={c.ultima_capacitacion || ''}
                                disableFuture={true}
                                onChange={(val) => {
                                  openCapacitacionModal(c, val);
                                }}
                              />
                            </div>
                          </td>
                          <td>
                            <div style={{ width: '100%', minWidth: '160px' }}>
                              <AppleDatePicker
                                value={c.proxima_capacitacion || ''}
                                disableFuture={false}
                                disablePast={true}
                                onChange={(val) => {
                                  autoSaveField(c.id, 'proxima_capacitacion', val);
                                }}
                              />
                            </div>
                          </td>
                          <td className="text-center">
                            <button
                              type="button"
                              className="btn-details-badge"
                              onClick={() => openDetailsModal(c, 'accidentes_siniestros')}
                            >
                              <span className="badge-number">{c.accidentes_siniestros ?? 0}</span>
                              <span className="badge-text">Detalles</span>
                            </button>
                          </td>
                          <td className="text-center">
                            <button
                              type="button"
                              className="btn-details-badge"
                              onClick={() => openDetailsModal(c, 'faltas')}
                            >
                              <span className="badge-number">{c.faltas ?? 0}</span>
                              <span className="badge-text">Detalles</span>
                            </button>
                          </td>
                          <td className="text-center">
                            <button
                              type="button"
                              className="btn-details-badge"
                              onClick={() => openDetailsModal(c, 'retardos')}
                            >
                              <span className="badge-number" style={{ backgroundColor: '#ea580c' }}>
                                {Math.max(Number(c.retardos) || 0, getDetailArray(c, 'retardos').length)}
                              </span>
                              <span className="badge-text">Detalles</span>
                            </button>
                          </td>
                          <td className="text-center">
                            <button
                              type="button"
                              className="btn-details-badge"
                              onClick={() => openDetailsModal(c, 'amonestaciones')}
                            >
                              <span className="badge-number">{c.amonestaciones ?? 0}</span>
                              <span className="badge-text">Detalles</span>
                            </button>
                          </td>
                          <td className="text-center">
                            <button
                              type="button"
                              className="btn-details-badge"
                              onClick={() => openDetailsModal(c, 'reconocimientos')}
                            >
                              <span className="badge-number">{c.reconocimientos ?? 0}</span>
                              <span className="badge-text">Detalles</span>
                            </button>
                          </td>
                          <td>
                            <EditableCell
                              type="text"
                              value={c.condicionamientos_medicos}
                              placeholder="Sin especificar"
                              onChange={(val) => autoSaveField(c.id, 'condicionamientos_medicos', val)}
                            />
                          </td>
                          <td>
                            <EditableCell
                              type="text"
                              value={c.condicionamientos_juridicos}
                              placeholder="Sin especificar"
                              onChange={(val) => autoSaveField(c.id, 'condicionamientos_juridicos', val)}
                            />
                          </td>
                          <td className="text-center">
                            <button
                              type="button"
                              className="btn-details-badge"
                              onClick={() => openDetailsModal(c, 'permutas')}
                            >
                              <span className="badge-number">{c.permutas ?? 0}</span>
                              <span className="badge-text">Detalles</span>
                            </button>
                          </td>
                          <td>
                            <EditableCell
                              type="text"
                              value={c.evaluacion}
                              placeholder="N/A"
                              onChange={(val) => autoSaveField(c.id, 'evaluacion', val)}
                            />
                          </td>
                          <td>
                            <EditableCell
                              type="text"
                              value={c.observaciones}
                              placeholder="Añadir nota..."
                              onChange={(val) => autoSaveField(c.id, 'observaciones', val)}
                            />
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
          )
        ) : activeTab === 'gestion_faltas' ? (
          <GestionFaltasOperadores conductores={conductores} onRefresh={fetchConductores} getAuthHeaders={getAuthHeaders} initialBusqueda={busquedaFaltas} />
        ) : activeTab === 'itinerario' ? (
          <ItinerarioAsistencias getAuthHeaders={getAuthHeaders} conductores={conductores} />
        ) : activeTab === 'info_general' ? (
          <InfoGeneralOperador conductores={conductores} initialConductorId={initialConductorId} />
        ) : activeTab === 'generacion_gafete' ? (
          <GeneracionGafete conductores={conductores} />
        ) : activeTab === 'reporteria' ? (
          <ReporteriaVigencias conductores={conductores} />
        ) : null}
      </main>

      {/* Modal Agregar T6 */}
      {showAddModal && (
        <div className="modal-backdrop">
          <div className="modal-content" style={{ position: 'relative', display: 'flex', flexDirection: 'column', maxHeight: '90vh' }}>
            <div className="modal-header" style={{ backgroundColor: '#6A1B29', borderBottom: 'none', flexShrink: 0 }}>
              <div className="modal-header-title">
                <h2 style={{ color: 'white', fontSize: '1.25rem', fontWeight: '600', margin: 0 }}>Agregar Nuevo T6</h2>
                <span style={{ color: 'rgba(255, 255, 255, 0.85)', fontSize: '0.78rem', display: 'block', marginTop: '3px' }}>
                  Los campos marcados con (<span style={{ color: '#fca5a5', fontWeight: 'bold' }}>*</span>) son obligatorios
                </span>
              </div>
              <button 
                className="close-btn" 
                onClick={() => setShowAddModal(false)} 
                aria-label="Cerrar"
                style={{ color: 'white', opacity: 0.8 }}
              >
                &times;
              </button>
            </div>
            <form onSubmit={handleAddSubmit} className="modal-form" style={{ padding: '2rem', overflowY: 'auto', flex: 1 }}>
              {/* Contenedor Flex para QR y Foto */}
              <div style={{ display: 'flex', justifyContent: 'center', gap: '2rem', marginBottom: '2rem' }}>
                
                {/* Campo para código QR (Izquierda) */}
                <div className="form-group" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', marginBottom: 0 }}>
                  <div 
                    style={{ 
                      width: '120px', 
                      height: '120px', 
                      borderRadius: '8px', 
                      backgroundColor: '#f3f4f6', 
                      display: 'flex', 
                      alignItems: 'center', 
                      justifyContent: 'center',
                      overflow: 'hidden',
                      marginBottom: '1rem',
                      border: '3px solid #e5e7eb',
                      position: 'relative'
                    }}
                  >
                    {qrFile ? (
                      <img
                        src={URL.createObjectURL(qrFile)}
                        alt="Vista previa QR"
                        style={{
                          width: '100%',
                          height: '100%',
                          objectFit: 'cover',
                        }}
                      />
                    ) : (
                      <svg style={{width: '50px', height: '50px', color: '#9ca3af'}} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M3 4a1 1 0 011-1h4a1 1 0 011 1v4a1 1 0 01-1 1H4a1 1 0 01-1-1V4zm2 1v2h2V5H5zm10-1a1 1 0 011-1h4a1 1 0 011 1v4a1 1 0 01-1 1h-4a1 1 0 01-1-1V4zm2 1v2h2V5h-2zM3 16a1 1 0 011-1h4a1 1 0 011 1v4a1 1 0 01-1 1H4a1 1 0 01-1-1v-4zm2 1v2h2v-2H5zm10-1a1 1 0 011-1h4a1 1 0 011 1v4a1 1 0 01-1 1h-4a1 1 0 01-1-1v-4zm2 1v2h2v-2h-2z" />
                      </svg>
                    )}
                  </div>
                  
                  <div style={{ position: 'relative', overflow: 'hidden', display: 'inline-block', width: '100%' }}>
                    <button type="button" className="custom-file-upload-btn">
                      <svg width="20" height="20" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12"/></svg>
                      Subir código QR
                    </button>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={(e) => setQrFile(e.target.files[0])}
                      style={{
                        position: 'absolute',
                        left: 0,
                        top: 0,
                        opacity: 0,
                        width: '100%',
                        height: '100%',
                        cursor: 'pointer'
                      }}
                    />
                  </div>
                  <small style={{ color: '#6b7280', fontSize: '0.75rem', marginTop: '0.5rem' }}>
                    JPG, PNG, GIF, WEBP (máx. 2 MB)
                  </small>
                </div>

                {/* Campo para foto de perfil (Derecha) */}
                <div className="form-group" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', marginBottom: 0 }}>
                  <div 
                    style={{ 
                      width: '120px', 
                      height: '120px', 
                      borderRadius: '50%', 
                      backgroundColor: '#f3f4f6', 
                      display: 'flex', 
                      alignItems: 'center', 
                      justifyContent: 'center',
                      overflow: 'hidden',
                      marginBottom: '1rem',
                      border: '3px solid #e5e7eb',
                      position: 'relative'
                    }}
                  >
                    {foto ? (
                      <img
                        src={URL.createObjectURL(foto)}
                        alt="Vista previa"
                        style={{
                          width: '100%',
                          height: '100%',
                          objectFit: 'cover',
                        }}
                      />
                    ) : (
                      <svg style={{width: '60px', height: '60px', color: '#9ca3af'}} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
                      </svg>
                    )}
                  </div>
                  
                  <div style={{ position: 'relative', overflow: 'hidden', display: 'inline-block', width: '100%' }}>
                    <button type="button" className="custom-file-upload-btn">
                      <svg width="20" height="20" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12"/></svg>
                      Subir foto de perfil
                    </button>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={(e) => setFoto(e.target.files[0])}
                      style={{
                        position: 'absolute',
                        left: 0,
                        top: 0,
                        opacity: 0,
                        width: '100%',
                        height: '100%',
                        cursor: 'pointer'
                      }}
                    />
                  </div>
                  <small style={{ color: '#6b7280', fontSize: '0.75rem', marginTop: '0.5rem' }}>
                    JPG, PNG, GIF, WEBP (máx. 2 MB)
                  </small>
                </div>
                
              </div>

              <div style={{
                display: 'flex',
                alignItems: 'center',
                gap: '0.5rem',
                backgroundColor: '#fff5f5',
                border: '1px solid #fed7d7',
                borderLeft: '4px solid #ef4444',
                padding: '0.55rem 0.85rem',
                borderRadius: '6px',
                marginBottom: '1.25rem',
                fontSize: '0.8rem',
                color: '#742a2a'
              }}>
                <span style={{ color: '#ef4444', fontWeight: 'bold', fontSize: '1.1rem', lineHeight: 1 }}>*</span>
                <span>Los campos marcados con un asterisco rojo (<strong style={{ color: '#ef4444' }}>*</strong>) son obligatorios.</span>
              </div>

              <div className="form-group">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.25rem' }}>
                  <label className="form-label" style={{ marginBottom: 0 }}>Número de Tarjetón (ID)</label>
                  <span style={{ fontSize: '0.75rem', color: '#6b7280', fontWeight: '500' }}>Opcional / Reingreso</span>
                </div>
                <div style={{ position: 'relative' }}>
                  <input
                    type="text"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    placeholder="Automático (o ingrese número para reingreso ej. 0184)"
                    value={tarjetonManual}
                    onChange={handleTarjetonChange}
                    onBlur={() => verificarTarjetonBackend()}
                    maxLength={10}
                    className="modal-input"
                    style={{
                      width: '100%',
                      borderColor: tarjetonStatus ? (tarjetonStatus.disponible ? (tarjetonStatus.es_baja ? '#f59e0b' : '#10b981') : '#ef4444') : undefined,
                      backgroundColor: tarjetonStatus && !tarjetonStatus.disponible ? '#fff1f2' : undefined,
                      paddingRight: verificandoTarjeton ? '35px' : undefined
                    }}
                  />
                  {verificandoTarjeton && (
                    <div style={{ position: 'absolute', right: '10px', top: '50%', transform: 'translateY(-50%)' }}>
                      <svg aria-hidden="true" className="animate-spin" style={{ width: '16px', height: '16px', color: '#6A1B29' }} viewBox="0 0 24 24" fill="none">
                        <circle cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" opacity="0.25"></circle>
                        <path fill="currentColor" d="M4 12a8 8 0 018-8v8H4z"></path>
                      </svg>
                    </div>
                  )}
                </div>

                {tarjetonStatus && (
                  <div style={{
                    marginTop: '0.5rem',
                    fontSize: '0.82rem',
                    padding: '8px 12px',
                    borderRadius: '6px',
                    display: 'flex',
                    alignItems: 'flex-start',
                    gap: '8px',
                    backgroundColor: tarjetonStatus.disponible ? (tarjetonStatus.es_baja ? '#fffbeb' : '#f0fdf4') : '#fef2f2',
                    color: tarjetonStatus.disponible ? (tarjetonStatus.es_baja ? '#92400e' : '#166534') : '#991b1b',
                    border: `1px solid ${tarjetonStatus.disponible ? (tarjetonStatus.es_baja ? '#fde68a' : '#bbf7d0') : '#fecaca'}`
                  }}>
                    {tarjetonStatus.disponible ? (
                      tarjetonStatus.es_baja ? (
                        <>
                          <svg aria-hidden="true" style={{ width: '18px', height: '18px', flexShrink: 0, marginTop: '2px' }} fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
                          <div>
                            <strong>Reingreso detectado:</strong> El Tarjetón <b>{tarjetonStatus.tarjeton}</b> perteneció a un operador dado de baja ({tarjetonStatus.conductor?.nombres} {tarjetonStatus.conductor?.apellidos}). Al guardar, se reactivará su expediente.
                          </div>
                        </>
                      ) : (
                        <>
                          <svg aria-hidden="true" style={{ width: '18px', height: '18px', flexShrink: 0, marginTop: '2px' }} fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M5 13l4 4L19 7" /></svg>
                          <div>
                            <strong>Tarjetón disponible:</strong> Se asignará el Tarjetón <b>{tarjetonStatus.tarjeton}</b> para este nuevo registro.
                          </div>
                        </>
                      )
                    ) : (
                      <>
                        <svg aria-hidden="true" style={{ width: '18px', height: '18px', flexShrink: 0, marginTop: '2px' }} fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
                        <div>
                          <strong>Tarjetón no disponible:</strong> {tarjetonStatus.mensaje}
                        </div>
                      </>
                    )}
                  </div>
                )}
              </div>

              <div className="form-group">
                <label htmlFor="add-apellidos" className="form-label">Apellidos del T6 <span style={{ color: '#ef4444' }}>*</span></label>
                <input
                  id="add-apellidos"
                  type="text"
                  required
                  placeholder="Ej. PÉREZ LÓPEZ"
                  value={apellidos}
                  onChange={handleApellidosChange}
                  maxLength={100}
                  className="modal-input"
                  style={{ textTransform: 'uppercase' }}
                />
              </div>

              <div className="form-group">
                <label htmlFor="add-nombres" className="form-label">Nombre(s) del T6 <span style={{ color: '#ef4444' }}>*</span></label>
                <input
                  id="add-nombres"
                  type="text"
                  required
                  placeholder="Ej. JUAN ARTURO"
                  value={nombres}
                  onChange={handleNombresChange}
                  maxLength={100}
                  className="modal-input"
                  style={{ textTransform: 'uppercase' }}
                />
              </div>

              <div className="form-group">
                <label className="form-label">Tipo de Tarjetón <span style={{ color: '#ef4444' }}>*</span></label>
                <CustomSelect
                  value={tipoTarjeton}
                  onChange={setTipoTarjeton}
                  options={tipoOptions}
                />
              </div>

              <h3 style={{ marginTop: '1rem', marginBottom: '0.5rem', color: '#6A1B29', fontSize: '1.1rem', borderBottom: '1px solid #ddd', paddingBottom: '0.3rem' }}>Datos Personales y Operativos</h3>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem', marginBottom: '1rem' }}>
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label">Sexo <span style={{ color: '#ef4444' }}>*</span></label>
                  <CustomSelect
                    value={sexo}
                    onChange={setSexo}
                    options={sexoOptions}
                  />
                </div>
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label">Fecha de Nacimiento</label>
                  <AppleDatePicker value={fechaNacimiento} onChange={setFechaNacimiento} disableFuture={true} />
                </div>
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label">Teléfono</label>
                  <input type="text" className="modal-input" style={{ width: '100%', padding: '0.6rem' }} value={telefono} onChange={e => handlePhoneChange(e, setTelefono)} placeholder="Ej. 5551234567" maxLength={10} />
                </div>
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label">{tarjetonStatus?.es_baja ? 'Fecha de Reingreso' : 'Fecha de Ingreso'}</label>
                  <AppleDatePicker value={fechaIngreso} onChange={setFechaIngreso} disableFuture={true} />
                </div>
              </div>

              <h3 style={{ marginTop: '1rem', marginBottom: '0.5rem', color: '#6A1B29', fontSize: '1.05rem', borderBottom: '1px solid #ddd', paddingBottom: '0.3rem' }}>Documentación (Tarjetón y Licencia)</h3>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem', marginBottom: '1rem' }}>
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <span className="form-label">Expedición de Tarjetón</span>
                  <AppleDatePicker value={expedicionTarjeton} onChange={setExpedicionTarjeton} disableFuture={false} disablePast={false} />
                </div>
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <span className="form-label">Vencimiento de Tarjetón</span>
                  <AppleDatePicker value={vencimientoTarjeton} onChange={setVencimientoTarjeton} disableFuture={false} disablePast={false} />
                </div>
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label htmlFor="add-numero-licencia" className="form-label">Número de Licencia</label>
                  <input
                    id="add-numero-licencia"
                    type="text"
                    className="modal-input"
                    style={{ width: '100%', padding: '0.6rem', textTransform: 'uppercase' }}
                    value={numeroLicencia}
                    onChange={handleNumeroLicenciaChange}
                    placeholder="Ej. HGO-1048-2024"
                    maxLength={50}
                  />
                </div>
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <span className="form-label">Vencimiento de Licencia</span>
                  <AppleDatePicker value={vigenciaLicencia} onChange={setVigenciaLicencia} disableFuture={false} disablePast={false} />
                </div>
              </div>

              <h3 style={{ marginTop: '1rem', marginBottom: '0.5rem', color: '#6A1B29', fontSize: '1.05rem', borderBottom: '1px solid #ddd', paddingBottom: '0.3rem' }}>Contratación y Validación (RH / DAF)</h3>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem', marginBottom: '0.85rem' }}>
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label htmlFor="add-numero-empleado" className="form-label">Número de Empleado</label>
                  <input
                    id="add-numero-empleado"
                    type="text"
                    className="modal-input"
                    style={{ width: '100%', padding: '0.6rem', textTransform: 'uppercase' }}
                    value={numeroEmpleado}
                    onChange={handleNumeroEmpleadoChange}
                    placeholder="Ej. 001234"
                    maxLength={50}
                  />
                </div>
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <span className="form-label">Fecha de Contrato</span>
                  <AppleDatePicker value={fechaContrato} onChange={setFechaContrato} disableFuture={false} disablePast={false} />
                </div>
              </div>
              <label
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.75rem',
                  padding: '0.75rem 1rem',
                  borderRadius: '8px',
                  border: `1.5px solid ${validacionRhDaf ? '#10b981' : '#d1d5db'}`,
                  backgroundColor: validacionRhDaf ? '#ecfdf5' : '#f9fafb',
                  cursor: 'pointer',
                  transition: 'all 0.15s ease',
                  marginBottom: '1rem',
                  userSelect: 'none'
                }}
              >
                <input
                  id="add-validacion-rh-daf"
                  type="checkbox"
                  checked={validacionRhDaf}
                  onChange={(e) => setValidacionRhDaf(e.target.checked)}
                  style={{ width: '18px', height: '18px', accentColor: '#059669', cursor: 'pointer', flexShrink: 0 }}
                />
                <div style={{ flex: 1 }}>
                  <div style={{ fontWeight: '700', fontSize: '0.9rem', color: validacionRhDaf ? '#065f46' : '#1f2937' }}>
                    Validación de RH / DAF (Contratado)
                  </div>
                  <div style={{ fontSize: '0.76rem', color: validacionRhDaf ? '#047857' : '#6b7280', marginTop: '2px' }}>
                    {validacionRhDaf
                      ? 'Validado: el operador cuenta con confirmación de contratación por RH / DAF.'
                      : 'Marca esta casilla si el operador ya está contratado y validado por RH / DAF.'}
                  </div>
                </div>
                <span style={{
                  fontSize: '0.72rem',
                  fontWeight: '700',
                  textTransform: 'uppercase',
                  padding: '0.2rem 0.55rem',
                  borderRadius: '9999px',
                  backgroundColor: validacionRhDaf ? '#d1fae5' : '#e5e7eb',
                  color: validacionRhDaf ? '#065f46' : '#4b5563',
                  whiteSpace: 'nowrap'
                }}>
                  {validacionRhDaf ? 'Validado' : 'Pendiente'}
                </span>
              </label>

              <h3 style={{ marginTop: '1rem', marginBottom: '0.5rem', color: '#6A1B29', fontSize: '1.05rem', borderBottom: '1px solid #ddd', paddingBottom: '0.3rem' }}>Referencias Personales</h3>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem', marginBottom: '1rem' }}>
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label">Referencia 1 - Teléfono</label>
                  <input type="text" inputMode="numeric" className="modal-input" style={{ width: '100%', padding: '0.6rem' }} value={ref1Telefono} onChange={e => handlePhoneChange(e, setRef1Telefono)} placeholder="Ej. 5551234567" maxLength={10} />
                </div>
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label">Referencia 2 - Teléfono</label>
                  <input type="text" inputMode="numeric" className="modal-input" style={{ width: '100%', padding: '0.6rem' }} value={ref2Telefono} onChange={e => handlePhoneChange(e, setRef2Telefono)} placeholder="Ej. 5551234567" maxLength={10} />
                </div>
              </div>

              <div className="form-info-box">
                <svg width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24" className="info-icon">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M11.25 11.25l.041-.02a.75.75 0 011.063.852l-.708 2.836a.75.75 0 001.063.853l.041-.021M21 12a9 9 0 11-18 0 9 9 0 0118 0zm-9-3.75h.008v.008H12V8.25z" />
                </svg>
                <span>
                  {tarjetonManual.trim() 
                    ? (tarjetonStatus?.es_baja 
                        ? `Se reactivará al operador con el Tarjetón ${tarjetonStatus.tarjeton || tarjetonManual}.`
                        : `Se asignará el Tarjetón manual: ${tarjetonManual}.`)
                    : 'Si deja el campo de tarjetón vacío, el sistema generará el siguiente número consecutivo automáticamente.'}
                </span>
              </div>

              <div className="modal-footer">
                <button
                  type="button"
                  className="btn-cancel"
                  onClick={() => setShowAddModal(false)}
                  disabled={submitting}
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="btn-save"
                  disabled={submitting}
                >
                  {submitting ? 'Guardando...' : 'Guardar T6'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Editar T6 */}
      {showEditModal && selectedConductor && (
        <div className="modal-backdrop">
          <div className="modal-content" style={{ position: 'relative', display: 'flex', flexDirection: 'column', maxHeight: '90vh' }}>
            <div className="modal-header" style={{ backgroundColor: '#6A1B29', borderBottom: 'none', flexShrink: 0 }}>
              <div className="modal-header-title">
                <h2 style={{ color: 'white', fontSize: '1.25rem', fontWeight: '600', margin: 0 }}>Editar T6</h2>
                <span style={{ color: 'rgba(255, 255, 255, 0.85)', fontSize: '0.78rem', display: 'block', marginTop: '3px' }}>
                  Los campos marcados con (<span style={{ color: '#fca5a5', fontWeight: 'bold' }}>*</span>) son obligatorios
                </span>
              </div>
              <button 
                className="close-btn" 
                onClick={() => setShowEditModal(false)} 
                aria-label="Cerrar"
                style={{ color: 'white', opacity: 0.8 }}
              >
                &times;
              </button>
            </div>
            <form onSubmit={handleEditSubmit} className="modal-form" style={{ padding: '2rem', overflowY: 'auto', flex: 1 }}>
              {/* Contenedor Flex para QR y Foto */}
              <div style={{ display: 'flex', justifyContent: 'center', gap: '2rem', marginBottom: '2rem' }}>
                
                {/* Campo para código QR (Izquierda) */}
                <div className="form-group" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', marginBottom: 0 }}>
                  <div 
                    style={{ 
                      width: '120px', 
                      height: '120px', 
                      borderRadius: '8px', 
                      backgroundColor: '#f3f4f6', 
                      display: 'flex', 
                      alignItems: 'center', 
                      justifyContent: 'center',
                      overflow: 'hidden',
                      marginBottom: '1rem',
                      border: '3px solid #e5e7eb',
                      position: 'relative'
                    }}
                  >
                    {(qrFile || (selectedConductor?.qr_documento && selectedConductor.qr_documento !== 'null')) ? (
                      <img
                        src={qrFile ? URL.createObjectURL(qrFile) : (selectedConductor.qr_documento.startsWith('data:image') ? selectedConductor.qr_documento : `${API_BASE}/storage/${selectedConductor.qr_documento}`)}
                        alt="Vista previa QR"
                        style={{
                          width: '100%',
                          height: '100%',
                          objectFit: 'cover',
                        }}
                        onError={(e) => {
                          if (e.target.src !== 'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="50" height="50" fill="none" stroke="%239ca3af" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="M3 4a1 1 0 011-1h4a1 1 0 011 1v4a1 1 0 01-1 1H4a1 1 0 01-1-1V4zm2 1v2h2V5H5zm10-1a1 1 0 011-1h4a1 1 0 011 1v4a1 1 0 01-1 1h-4a1 1 0 01-1-1V4zm2 1v2h2V5h-2zM3 16a1 1 0 011-1h4a1 1 0 011 1v4a1 1 0 01-1 1H4a1 1 0 01-1-1v-4zm2 1v2h2v-2H5zm10-1a1 1 0 011-1h4a1 1 0 011 1v4a1 1 0 01-1 1h-4a1 1 0 01-1-1v-4zm2 1v2h2v-2h-2z" /></svg>') {
                            e.target.onerror = null;
                            e.target.src = 'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="50" height="50" fill="none" stroke="%239ca3af" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="M3 4a1 1 0 011-1h4a1 1 0 011 1v4a1 1 0 01-1 1H4a1 1 0 01-1-1V4zm2 1v2h2V5H5zm10-1a1 1 0 011-1h4a1 1 0 011 1v4a1 1 0 01-1 1h-4a1 1 0 01-1-1V4zm2 1v2h2V5h-2zM3 16a1 1 0 011-1h4a1 1 0 011 1v4a1 1 0 01-1 1H4a1 1 0 01-1-1v-4zm2 1v2h2v-2H5zm10-1a1 1 0 011-1h4a1 1 0 011 1v4a1 1 0 01-1 1h-4a1 1 0 01-1-1v-4zm2 1v2h2v-2h-2z" /></svg>';
                          }
                        }}
                      />
                    ) : (
                      <svg style={{width: '50px', height: '50px', color: '#9ca3af'}} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M3 4a1 1 0 011-1h4a1 1 0 011 1v4a1 1 0 01-1 1H4a1 1 0 01-1-1V4zm2 1v2h2V5H5zm10-1a1 1 0 011-1h4a1 1 0 011 1v4a1 1 0 01-1 1h-4a1 1 0 01-1-1V4zm2 1v2h2V5h-2zM3 16a1 1 0 011-1h4a1 1 0 011 1v4a1 1 0 01-1 1H4a1 1 0 01-1-1v-4zm2 1v2h2v-2H5zm10-1a1 1 0 011-1h4a1 1 0 011 1v4a1 1 0 01-1 1h-4a1 1 0 01-1-1v-4zm2 1v2h2v-2h-2z" />
                      </svg>
                    )}
                  </div>
                  
                  <div style={{ position: 'relative', overflow: 'hidden', display: 'inline-block', width: '100%' }}>
                    <button type="button" className="custom-file-upload-btn">
                      <svg width="20" height="20" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12"/></svg>
                      {(qrFile || selectedConductor?.qr_documento) ? 'Cambiar código QR' : 'Subir código QR'}
                    </button>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={(e) => setQrFile(e.target.files[0])}
                      style={{
                        position: 'absolute',
                        left: 0,
                        top: 0,
                        opacity: 0,
                        width: '100%',
                        height: '100%',
                        cursor: 'pointer'
                      }}
                    />
                  </div>
                  <small style={{ color: '#6b7280', fontSize: '0.75rem', marginTop: '0.5rem' }}>
                    JPG, PNG, GIF, WEBP (máx. 2 MB)
                  </small>
                </div>

                {/* Campo para foto de perfil (Derecha) */}
                <div className="form-group" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', marginBottom: 0 }}>
                  <div 
                    style={{ 
                      width: '120px', 
                      height: '120px', 
                      borderRadius: '50%', 
                      backgroundColor: '#f3f4f6', 
                      display: 'flex', 
                      alignItems: 'center', 
                      justifyContent: 'center',
                      overflow: 'hidden',
                      marginBottom: '1rem',
                      border: '3px solid #e5e7eb',
                      position: 'relative'
                    }}
                  >
                    {(foto || (selectedConductor?.foto && selectedConductor.foto !== 'null')) ? (
                      <img
                        src={foto ? URL.createObjectURL(foto) : (selectedConductor.foto.startsWith('data:image') ? selectedConductor.foto : `${API_BASE}/storage/${selectedConductor.foto}`)}
                        alt="Vista previa"
                        style={{
                          width: '100%',
                          height: '100%',
                          objectFit: 'cover',
                        }}
                        onError={(e) => {
                          if (e.target.src !== 'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="60" height="60" fill="none" stroke="%239ca3af" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" /></svg>') {
                            e.target.onerror = null;
                            e.target.src = 'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="60" height="60" fill="none" stroke="%239ca3af" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" /></svg>';
                          }
                        }}
                      />
                    ) : (
                      <svg style={{width: '60px', height: '60px', color: '#9ca3af'}} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
                      </svg>
                    )}
                  </div>
                  
                  <div style={{ position: 'relative', overflow: 'hidden', display: 'inline-block', width: '100%' }}>
                    <button type="button" className="custom-file-upload-btn">
                      <svg width="20" height="20" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12"/></svg>
                      {(foto || selectedConductor?.foto) ? 'Cambiar foto' : 'Subir foto'}
                    </button>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={(e) => setFoto(e.target.files[0])}
                      style={{
                        position: 'absolute',
                        left: 0,
                        top: 0,
                        opacity: 0,
                        width: '100%',
                        height: '100%',
                        cursor: 'pointer'
                      }}
                    />
                  </div>
                  <small style={{ color: '#6b7280', fontSize: '0.75rem', marginTop: '0.5rem' }}>
                    JPG, PNG, GIF, WEBP (máx. 2 MB)
                  </small>
                </div>

              </div>

              <div style={{
                display: 'flex',
                alignItems: 'center',
                gap: '0.5rem',
                backgroundColor: '#fff5f5',
                border: '1px solid #fed7d7',
                borderLeft: '4px solid #ef4444',
                padding: '0.55rem 0.85rem',
                borderRadius: '6px',
                marginBottom: '1.25rem',
                fontSize: '0.8rem',
                color: '#742a2a'
              }}>
                <span style={{ color: '#ef4444', fontWeight: 'bold', fontSize: '1.1rem', lineHeight: 1 }}>*</span>
                <span>Los campos marcados con un asterisco rojo (<strong style={{ color: '#ef4444' }}>*</strong>) son obligatorios.</span>
              </div>

              <div className="form-group">
                <label className="form-label">Tarjetón Asignado (Automático)</label>
                <input
                  type="text"
                  disabled
                  value={selectedConductor.tarjeton}
                  className="modal-input disabled-input"
                />
              </div>

              <div className="form-group">
                <label htmlFor="add-apellidos" className="form-label">Apellidos del T6 <span style={{ color: '#ef4444' }}>*</span></label>
                <input
                  id="add-apellidos"
                  type="text"
                  required
                  placeholder="Ej. PÉREZ LÓPEZ"
                  value={apellidos}
                  onChange={handleApellidosChange}
                  maxLength={100}
                  className="modal-input"
                  style={{ textTransform: 'uppercase' }}
                />
              </div>

              <div className="form-group">
                <label htmlFor="add-nombres" className="form-label">Nombre(s) del T6 <span style={{ color: '#ef4444' }}>*</span></label>
                <input
                  id="add-nombres"
                  type="text"
                  required
                  placeholder="Ej. JUAN ARTURO"
                  value={nombres}
                  onChange={handleNombresChange}
                  maxLength={100}
                  className="modal-input"
                  style={{ textTransform: 'uppercase' }}
                />
              </div>

              <div className="form-group">
                <label className="form-label">Tipo de Tarjetón <span style={{ color: '#ef4444' }}>*</span></label>
                <CustomSelect
                  value={tipoTarjeton}
                  onChange={setTipoTarjeton}
                  options={tipoOptions}
                />
              </div>

              <h3 style={{ marginTop: '1rem', marginBottom: '0.5rem', color: '#6A1B29', fontSize: '1.1rem', borderBottom: '1px solid #ddd', paddingBottom: '0.3rem' }}>Datos Personales y Operativos</h3>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem', marginBottom: '1rem' }}>
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label">Sexo <span style={{ color: '#ef4444' }}>*</span></label>
                  <CustomSelect
                    value={sexo}
                    onChange={setSexo}
                    options={sexoOptions}
                  />
                </div>
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label">Fecha de Nacimiento</label>
                  <AppleDatePicker value={fechaNacimiento} onChange={setFechaNacimiento} disableFuture={true} />
                </div>
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label">Teléfono</label>
                  <input type="text" className="modal-input" style={{ width: '100%', padding: '0.6rem' }} value={telefono} onChange={e => handlePhoneChange(e, setTelefono)} placeholder="Ej. 5551234567" maxLength={10} />
                </div>
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label">Fecha de Ingreso</label>
                  <AppleDatePicker value={fechaIngreso} onChange={setFechaIngreso} disableFuture={true} />
                </div>
              </div>

              <h3 style={{ marginTop: '1rem', marginBottom: '0.5rem', color: '#6A1B29', fontSize: '1.05rem', borderBottom: '1px solid #ddd', paddingBottom: '0.3rem' }}>Documentación (Tarjetón y Licencia)</h3>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem', marginBottom: '1rem' }}>
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <span className="form-label">Expedición de Tarjetón</span>
                  <AppleDatePicker value={expedicionTarjeton} onChange={setExpedicionTarjeton} disableFuture={false} disablePast={false} />
                </div>
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <span className="form-label">Vencimiento de Tarjetón</span>
                  <AppleDatePicker value={vencimientoTarjeton} onChange={setVencimientoTarjeton} disableFuture={false} disablePast={false} />
                </div>
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label htmlFor="edit-numero-licencia" className="form-label">Número de Licencia</label>
                  <input
                    id="edit-numero-licencia"
                    type="text"
                    className="modal-input"
                    style={{ width: '100%', padding: '0.6rem', textTransform: 'uppercase' }}
                    value={numeroLicencia}
                    onChange={handleNumeroLicenciaChange}
                    placeholder="Ej. HGO-1048-2024"
                    maxLength={50}
                  />
                </div>
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <span className="form-label">Vencimiento de Licencia</span>
                  <AppleDatePicker value={vigenciaLicencia} onChange={setVigenciaLicencia} disableFuture={false} disablePast={false} />
                </div>
              </div>

              <h3 style={{ marginTop: '1rem', marginBottom: '0.5rem', color: '#6A1B29', fontSize: '1.05rem', borderBottom: '1px solid #ddd', paddingBottom: '0.3rem' }}>Contratación y Validación (RH / DAF)</h3>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem', marginBottom: '0.85rem' }}>
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label htmlFor="edit-numero-empleado" className="form-label">Número de Empleado</label>
                  <input
                    id="edit-numero-empleado"
                    type="text"
                    className="modal-input"
                    style={{ width: '100%', padding: '0.6rem', textTransform: 'uppercase' }}
                    value={numeroEmpleado}
                    onChange={handleNumeroEmpleadoChange}
                    placeholder="Ej. 001234"
                    maxLength={50}
                  />
                </div>
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <span className="form-label">Fecha de Contrato</span>
                  <AppleDatePicker value={fechaContrato} onChange={setFechaContrato} disableFuture={false} disablePast={false} />
                </div>
              </div>
              <label
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.75rem',
                  padding: '0.75rem 1rem',
                  borderRadius: '8px',
                  border: `1.5px solid ${validacionRhDaf ? '#10b981' : '#d1d5db'}`,
                  backgroundColor: validacionRhDaf ? '#ecfdf5' : '#f9fafb',
                  cursor: 'pointer',
                  transition: 'all 0.15s ease',
                  marginBottom: '1rem',
                  userSelect: 'none'
                }}
              >
                <input
                  id="edit-validacion-rh-daf"
                  type="checkbox"
                  checked={validacionRhDaf}
                  onChange={(e) => setValidacionRhDaf(e.target.checked)}
                  style={{ width: '18px', height: '18px', accentColor: '#059669', cursor: 'pointer', flexShrink: 0 }}
                />
                <div style={{ flex: 1 }}>
                  <div style={{ fontWeight: '700', fontSize: '0.9rem', color: validacionRhDaf ? '#065f46' : '#1f2937' }}>
                    Validación de RH / DAF (Contratado)
                  </div>
                  <div style={{ fontSize: '0.76rem', color: validacionRhDaf ? '#047857' : '#6b7280', marginTop: '2px' }}>
                    {validacionRhDaf
                      ? 'Validado: el operador cuenta con confirmación de contratación por RH / DAF.'
                      : 'Marca esta casilla si el operador ya está contratado y validado por RH / DAF.'}
                  </div>
                </div>
                <span style={{
                  fontSize: '0.72rem',
                  fontWeight: '700',
                  textTransform: 'uppercase',
                  padding: '0.2rem 0.55rem',
                  borderRadius: '9999px',
                  backgroundColor: validacionRhDaf ? '#d1fae5' : '#e5e7eb',
                  color: validacionRhDaf ? '#065f46' : '#4b5563',
                  whiteSpace: 'nowrap'
                }}>
                  {validacionRhDaf ? 'Validado' : 'Pendiente'}
                </span>
              </label>

              <h3 style={{ marginTop: '1rem', marginBottom: '0.5rem', color: '#6A1B29', fontSize: '1.05rem', borderBottom: '1px solid #ddd', paddingBottom: '0.3rem' }}>Referencias Personales</h3>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem', marginBottom: '1rem' }}>
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label">Referencia 1 - Teléfono</label>
                  <input type="text" inputMode="numeric" className="modal-input" style={{ width: '100%', padding: '0.6rem' }} value={ref1Telefono} onChange={e => handlePhoneChange(e, setRef1Telefono)} placeholder="Ej. 5551234567" maxLength={10} />
                </div>
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label">Referencia 2 - Teléfono</label>
                  <input type="text" inputMode="numeric" className="modal-input" style={{ width: '100%', padding: '0.6rem' }} value={ref2Telefono} onChange={e => handlePhoneChange(e, setRef2Telefono)} placeholder="Ej. 5551234567" maxLength={10} />
                </div>
              </div>

              <div className="modal-footer">
                <button
                  type="button"
                  className="btn-cancel"
                  onClick={() => setShowEditModal(false)}
                  disabled={submitting}
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="btn-save"
                  disabled={submitting}
                >
                  {submitting ? 'Guardando...' : 'Actualizar Datos'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Detalles Amonestaciones / Reconocimientos / Permisos / Permutas */}
      {showDetailsModal && detailsConductor && (
        <div className="modal-backdrop">
          <div className="modal-content" style={{ maxWidth: '500px' }}>
            <div className="modal-header">
              <div className="modal-header-title">
                <h2 style={{ textTransform: 'capitalize' }}>
                  Historial de {detailsType.replace(/_/g, ' y ')}
                </h2>
                <p>{detailsConductor.nombre}</p>
              </div>
              <button className="close-btn" onClick={() => setShowDetailsModal(false)} aria-label="Cerrar">&times;</button>
            </div>
            <div style={{ padding: '1.5rem', maxHeight: '60vh', overflowY: 'auto' }}>
              {/* Lista actual */}
              <ul style={{ listStyle: 'none', padding: 0, margin: '0 0 1.5rem 0' }}>
                {getDetailArray(detailsConductor, detailsType).map((d, index) => (
                  <li 
                    key={d.id || index} 
                    style={{ display: 'flex', justifyContent: 'space-between', padding: '0.8rem', background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '0.5rem', marginBottom: '0.5rem', cursor: (detailsType === 'faltas' || detailsType === 'retardos') ? 'pointer' : 'default' }}
                    onClick={(e) => {
                      if (e.target.closest('button')) return;
                      if (detailsType === 'faltas' || detailsType === 'retardos') {
                         setShowDetailsModal(false);
                         setBusquedaFaltas(detailsConductor.tarjeton);
                         setActiveTab('gestion_faltas');
                      }
                    }}
                  >
                    <div>
                      {detailsType === 'accidentes_siniestros' && (d.tipo_label || d.tipo || d.responsable || d.responsabilidad) && (
                        <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap', marginBottom: '0.25rem' }}>
                          {(d.tipo_label || d.tipo) && (
                            <span style={{ fontSize: '0.72rem', fontWeight: 700, padding: '0.1rem 0.5rem', borderRadius: '9999px', background: '#fce7f3', color: '#831843' }}>
                              {d.tipo_label || d.tipo}
                            </span>
                          )}
                          {(d.responsable && d.responsable !== 'Por definir') || (d.responsabilidad && String(d.responsabilidad).toUpperCase() !== 'PENDIENTE') ? (
                            <span style={{ fontSize: '0.72rem', fontWeight: 700, padding: '0.1rem 0.5rem', borderRadius: '9999px', background: '#e0f2fe', color: '#075985' }}>
                              Daños / Resp.: {
                                (d.responsable && d.responsable !== 'Por definir' ? d.responsable : null) ||
                                ({ CONDUCTOR: 'Conductor', TERCERO: 'Particular', CADA_QUIEN: 'Cada quien su daño', COMPARTIDA: 'Cada quien su daño' }[String(d.responsabilidad).toUpperCase()] || d.responsabilidad)
                              }
                            </span>
                          ) : null}
                        </div>
                      )}
                      <strong style={{ display: 'block', color: '#333' }}>{d.motivo || `Registro de ${detailsType}`}</strong>
                      <span style={{ fontSize: '0.8rem', color: '#888' }}>
                        {d.fecha ? new Date(d.fecha.includes('T') ? d.fecha : `${d.fecha}T00:00:00`).toLocaleDateString('es-MX', { year: 'numeric', month: 'long', day: 'numeric' }) : 'Fecha no disponible'}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleRemoveDetail(d.id)}
                      style={{ color: '#ef4444', background: 'none', border: 'none', cursor: 'pointer', fontSize: '1.2rem', padding: '0.5rem' }}
                      title="Eliminar"
                    >
                      &times;
                    </button>
                  </li>
                ))}
                {getDetailArray(detailsConductor, detailsType).length === 0 && (
                  <li style={{ textAlign: 'center', color: '#94a3b8', padding: '1rem', fontStyle: 'italic' }}>No hay registros.</li>
                )}
              </ul>

              {detailsType === 'faltas' ? (
                <button 
                  type="button"
                  className="btn-save" 
                  style={{ width: '100%', padding: '0.75rem', marginTop: '1rem', background: '#6b1d33' }}
                  onClick={() => {
                    setShowDetailsModal(false);
                    setSelectedConductorForFalta(detailsConductor.id);
                    setSelectedEstadoForAsignar('falta');
                    setModalFaltasOpen(true);
                  }}
                >
                  + Agendar Nueva Falta en Itinerario
                </button>
              ) : detailsType === 'retardos' ? (
                <button 
                  type="button"
                  className="btn-save" 
                  style={{ width: '100%', padding: '0.75rem', marginTop: '1rem', background: '#ea580c' }}
                  onClick={() => {
                    setShowDetailsModal(false);
                    setSelectedConductorForFalta(detailsConductor.id);
                    setSelectedEstadoForAsignar('retardo');
                    setModalFaltasOpen(true);
                  }}
                >
                  + Agendar Nuevo Retardo en Itinerario
                </button>
              ) : (
                <form onSubmit={handleAddDetail}>
                  {detailsType === 'accidentes_siniestros' && (
                    <>
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem', marginBottom: '0.75rem' }}>
                        <div className="form-group" style={{ marginBottom: 0 }}>
                          <label className="form-label">Fecha del siniestro</label>
                          <AppleDatePicker
                            value={newSiniestroFecha}
                            onChange={setNewSiniestroFecha}
                            disableFuture={true}
                          />
                        </div>
                        <div className="form-group" style={{ marginBottom: 0 }}>
                          <label className="form-label">Daños / Responsable</label>
                          <select
                            className="modal-input"
                            style={{ width: '100%', padding: '0.6rem' }}
                            value={newSiniestroResponsabilidad}
                            onChange={(e) => setNewSiniestroResponsabilidad(e.target.value)}
                          >
                            <option value="CONDUCTOR">Responsable (Conductor)</option>
                            <option value="TERCERO">Particular (Tercero)</option>
                            <option value="CADA_QUIEN">Cada quien su daño</option>
                          </select>
                        </div>
                      </div>

                      <div className="form-group" style={{ marginBottom: '0.75rem' }}>
                        <label className="form-label">Tipo de siniestro</label>
                        <select
                          className="modal-input"
                          style={{ width: '100%', padding: '0.6rem' }}
                          value={newSiniestroTipo}
                          onChange={(e) => setNewSiniestroTipo(e.target.value)}
                        >
                          <option value="Corte de circulación">Corte de circulación</option>
                          <option value="Alcance">Alcance</option>
                          <option value="Roce lateral">Roce lateral</option>
                          <option value="Choque">Choque</option>
                          <option value="Accidente Vial">Accidente Vial</option>
                          <option value="Atropellamiento">Atropellamiento</option>
                          <option value="Percance Operativo">Percance Operativo</option>
                          <option value="Otro">Otro (especificar)</option>
                        </select>
                      </div>

                      {newSiniestroTipo === 'Otro' && (
                        <div className="form-group" style={{ marginBottom: '0.75rem' }}>
                          <label htmlFor="detail-siniestro-tipo-custom" className="form-label">Especificar tipo</label>
                          <input
                            id="detail-siniestro-tipo-custom"
                            type="text"
                            className="modal-input"
                            style={{ width: '100%', padding: '0.6rem' }}
                            value={newSiniestroTipoCustom}
                            onChange={(e) => setNewSiniestroTipoCustom(e.target.value)}
                            placeholder="Ej. Impacto contra objeto fijo..."
                            required
                          />
                        </div>
                      )}
                    </>
                  )}
                  <div className="form-group" style={{ marginBottom: '1rem' }}>
                    <label htmlFor="detail-motivo" className="form-label">{detailsType === 'accidentes_siniestros' ? 'Descripción / Motivo' : 'Nuevo Motivo'}</label>
                    <input id="detail-motivo" type="text" className="modal-input" style={{ width: '100%', padding: '0.6rem' }} value={newDetailMotivo} onChange={(e) => setNewDetailMotivo(e.target.value.toUpperCase())} placeholder={detailsType === 'accidentes_siniestros' ? 'Ej. Detalle de hechos y daños...' : 'Ej. Motivo del registro...'} required />
                  </div>
                  <button type="submit" className="btn-save" style={{ width: '100%', padding: '0.75rem', opacity: savingDetail ? 0.7 : 1, cursor: savingDetail ? 'wait' : 'pointer' }} disabled={savingDetail}>
                    {savingDetail ? 'Guardando registro...' : 'Agregar Registro'}
                  </button>
                </form>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Modal de Asignación de Faltas/Retardos desde Kardex */}
      <ModalAsignarFechas 
        isOpen={modalFaltasOpen} 
        onClose={() => setModalFaltasOpen(false)} 
        conductores={conductores}
        getAuthHeaders={getAuthHeaders}
        initialConductorId={selectedConductorForFalta}
        initialEstado={selectedEstadoForAsignar || "falta"}
        lockEstado={true}
        origen="Kardex de T6"
        onSuccess={() => {
          setModalFaltasOpen(false);
          fetchConductores();
        }}
      />

      <ModalCapacitacionesConductor
        isOpen={capModalOpen}
        onClose={() => setCapModalOpen(false)}
        conductor={capModalConductor}
        initialFecha={capModalInitialFecha}
        getAuthHeaders={getAuthHeaders}
        canEdit={canEdit}
        onSaved={({ conductorId, capacitaciones_detalle, ultima_capacitacion }) => {
          setConductores((prev) =>
            prev.map((item) =>
              item.id === conductorId
                ? { ...item, capacitaciones_detalle, ultima_capacitacion }
                : item
            )
          );
          setCapModalConductor((prev) =>
            prev?.id === conductorId
              ? { ...prev, capacitaciones_detalle, ultima_capacitacion }
              : prev
          );
          setSelectedKardexConductor((prev) =>
            prev?.id === conductorId
              ? { ...prev, capacitaciones_detalle, ultima_capacitacion }
              : prev
          );
          fetchConductores(true);
        }}
      />
    </div>
  );
}
