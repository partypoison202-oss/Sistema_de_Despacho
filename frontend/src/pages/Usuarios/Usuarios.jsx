import { useState, useEffect, useContext, useMemo } from 'react';
import { AuthContext } from '../../context/AuthContext';
import Swal from 'sweetalert2';
import Header from '../../components/Header/Header';
import UserAvatar from '../../components/UserAvatar/UserAvatar';
import LoaderBusAcotma from '../../components/PantallaCarga/LoaderBusAcotma';
import PantallaCargaAcotma from '../../components/PantallaCarga/PantallaCargaAcotma';
import './Usuarios.css';
import API_BASE from '../../config/api';

export default function Usuarios() {
  const { token, user: currentUser, setUser, activarPantallaCarga } = useContext(AuthContext);

  // Prueba de la pantalla de carga institucional (botón visible para Enrique_Hernandez y Luis_Vargas)
  const esUsuarioPruebaCarga =
    String(currentUser?.usuario || '').trim().toLowerCase() === 'enrique_hernandez' ||
    String(currentUser?.usuario || '').trim().toLowerCase() === 'luis_vargas' ||
    currentUser?.nombre_completo === 'Enrique Hernandez Hernandez' ||
    currentUser?.nombre_completo === 'Luis Ángel Vargas Gutiérrez';
  const [users, setUsers] = useState([]);
  const [roles, setRoles] = useState([]);
  const [loading, setLoading] = useState(true);
  const [moduloInicializado, setModuloInicializado] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [filterActivity, setFilterActivity] = useState('TODOS'); // 'TODOS' | 'EN_LINEA' | 'SIN_CONEXION'

  // Form state
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [formData, setFormData] = useState({
    id: null,
    nombres: '',
    apellidos: '',
    usuario: '',
    contrasena: '',
    rol_id: '',
    foto_url: null, // URL de la foto actual (para edición)
  });

  // Estado para la imagen seleccionada (archivo y previsualización)
  const [selectedFile, setSelectedFile] = useState(null);
  const [previewUrl, setPreviewUrl] = useState(null);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [togglingUserId, setTogglingUserId] = useState(null);
  const [closingSessionUserId, setClosingSessionUserId] = useState(null);
  const [showPassword, setShowPassword] = useState(false);
  const [isOtroRol, setIsOtroRol] = useState(false);
  const [nuevoRolNombre, setNuevoRolNombre] = useState('');

  // Módulos seleccionados y sus permisos de solo lectura
  const [modulosSeleccionados, setModulosSeleccionados] = useState([]);
  const [modulosSoloLectura, setModulosSoloLectura] = useState([]);

  // Catálogo completo de módulos del sistema (nombres idénticos al menú)
  const TODOS_LOS_MODULOS = [
    { codigo: 'despacho',             label: 'Despacho de unidades' },
    { codigo: 'encierro',             label: 'Encierro de unidades' },
    { codigo: 'capturista',           label: 'Programación y Logística' },
    { codigo: 'programacion_pasteles',label: 'Programación y Logística (Pasteles)' },
    { codigo: 'relevos',              label: 'Relevos de t6' },
    { codigo: 'mantenimiento',        label: 'Mantenimiento parque vehicular' },
    { codigo: 'centro_control',       label: 'Monitoreo de la operación' },
    { codigo: 'historial',            label: 'Histórico de la operación' },
    { codigo: 'titan',                label: 'Inspección de operación' },
    { codigo: 'siniestros',           label: 'Siniestros' },
    { codigo: 'atencion_medica',      label: 'Atención Médica' },
    { codigo: 'infraccion',           label: 'Infracción' },
    { codigo: 'mesa_control',         label: 'Mesa de control' },
    { codigo: 'operadores',           label: 'Control de personas conductoras' },
    { codigo: 'maniobristas',         label: 'Gestión de maniobristas' },
    { codigo: 'carga_combustible',    label: 'Control de combustible' },
    { codigo: 'general',              label: 'Monitoreo operativo' },
    { codigo: 'asistencias_t6',       label: 'Asistencias de T6' },
  ];

  // Módulos predeterminados por rol
  const MODULOS_POR_ROL = {
    ADMINISTRADOR:        TODOS_LOS_MODULOS.map(m => m.codigo),
    LECTURA:              TODOS_LOS_MODULOS.map(m => m.codigo),
    DESPACHO:             ['despacho', 'historial'],
    MESA_CONTROL:         ['mesa_control', 'relevos', 'centro_control', 'historial'],
    PROGRAMACION:         ['capturista', 'relevos', 'historial'],
    PASTELES:             ['centro_control', 'mesa_control', 'programacion_pasteles', 'encierro', 'historial'],
    GESTOR_OPERADORES:    ['operadores', 'historial'],
    ENCIERRO:             ['encierro', 'historial'],
    CENTRO_CONTROL:       ['centro_control', 'historial'],
    TITAN:                ['titan'],
    INFRACCION:           ['infraccion'],
    GENERAL:              ['general'],
    MANTENIMIENTO:        ['mantenimiento', 'carga_combustible', 'historial'],
    CARGA_DE_COMBUSTIBLE: ['carga_combustible'],
    RECURSOS_HUMANOS:     ['asistencias_t6'],
  };

  const formatRoleName = (name) => {
    if (!name) return '';
    return name.charAt(0).toUpperCase() + name.slice(1).toLowerCase();
  };

  const getRoleBadgeClass = (roleName) => {
    if (!roleName) return 'role-default';
    const lower = roleName.toLowerCase();
    if (lower === 'administrador') return 'role-admin';
    if (lower === 'lectura') return 'role-lectura';
    if (lower === 'despacho') return 'role-despacho';
    if (lower === 'mantenimiento') return 'role-mantenimiento';
    if (lower === 'centro_control' || lower === 'centro de control') return 'role-centro';
    if (lower === 'programacion' || lower === 'programación') return 'role-programacion';
    if (lower === 'pasteles') return 'role-pasteles';
    if (lower === 'gestor_operadores' || lower.includes('gestor')) return 'role-gestor';
    return 'role-default';
  };

  const fetchData = async () => {
    try {
      const [usersRes, rolesRes] = await Promise.all([
        fetch(`${API_BASE}/api/users`, { headers: { Authorization: `Bearer ${token}` } }),
        fetch(`${API_BASE}/api/users/roles`, { headers: { Authorization: `Bearer ${token}` } }),
      ]);

      if (usersRes.status === 401 || rolesRes.status === 401) {
        window.dispatchEvent(new CustomEvent('auth:session_expired'));
        return;
      }

      const usersData = await usersRes.json();
      const rolesData = await rolesRes.json();

      setUsers(Array.isArray(usersData) ? usersData : []);
      setRoles(Array.isArray(rolesData) ? rolesData : []);
    } catch (_err) {
      console.error('Error fetching data:', _err);
      setUsers([]);
      setRoles([]);
    } finally {
      setLoading(false);
      setModuloInicializado(true);
    }
  };

  const fetchOnlineStatuses = async () => {
    try {
      const res = await fetch(`${API_BASE}/api/users/status-online`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) return;
      const statuses = await res.json();
      setUsers((prevUsers) =>
        prevUsers.map((u) => {
          const info = statuses[u.id];
          if (!info) return u;
          return {
            ...u,
            is_online: Boolean(info.is_online),
            last_seen: info.last_seen,
            last_seen_text: info.last_seen_text || 'Sin conexión',
          };
        })
      );
    } catch (_err) {
      // Silencioso
    }
  };

  useEffect(() => {
    fetchData();
    const interval = setInterval(() => {
      if (document.visibilityState === 'visible' && !isModalOpen) {
        fetchOnlineStatuses();
      }
    }, 20000);
    return () => clearInterval(interval);
  }, [isModalOpen, token]);

  // Prevenir scroll de fondo cuando el modal está abierto
  useEffect(() => {
    if (isModalOpen) {
      const scrollY = window.scrollY;
      document.body.style.position = 'fixed';
      document.body.style.top = `-${scrollY}px`;
      document.body.style.width = '100%';
      document.body.style.overflow = 'hidden';
    } else {
      const scrollY = document.body.style.top;
      document.body.style.position = '';
      document.body.style.top = '';
      document.body.style.width = '';
      document.body.style.overflow = '';
      if (scrollY) {
        window.scrollTo(0, parseInt(scrollY || '0') * -1);
      }
    }
    return () => {
      document.body.style.position = '';
      document.body.style.top = '';
      document.body.style.width = '';
      document.body.style.overflow = '';
    };
  }, [isModalOpen]);

  // Manejar apertura del modal (edición o creación)
  const handleOpenModal = (user = null) => {
    if (user) {
      let rawName = (user.nombre_completo || user.usuario || '').trim();
      if (rawName.toLowerCase() === 'undefined') {
        rawName = user.usuario || '';
      }
      const parts = rawName.split(/\s+/).filter(Boolean);
      let n;
      let a = '';
      if (parts.length >= 4) {
        n = parts[0] + ' ' + parts[1];
        a = parts.slice(2).join(' ');
      } else if (parts.length === 3) {
        n = parts[0];
        a = parts[1] + ' ' + parts[2];
      } else if (parts.length === 2) {
        n = parts[0];
        a = parts[1];
      } else {
        n = parts[0] || '';
      }

      setFormData({
        id: user.id,
        nombres: n,
        apellidos: a,
        usuario: user.usuario,
        contrasena: '', // No mostrar contraseña
        rol_id: user.rol_id,
        foto_url: user.foto_url || null, // Cargar foto existente
      });

      // Si hay foto, mostrarla como previsualización (opcional)
      if (user.foto_url) {
        setPreviewUrl(user.foto_url);
      } else {
        setPreviewUrl(null);
      }

      // Cargar módulos existentes desde la base de datos (y nada más que eso)
      if (user.modulos && Array.isArray(user.modulos)) {
        const seleccionados = user.modulos.map(m => m.modulo_codigo);
        // Ahora sí la BD devolverá solo_lectura (1 o true) si corresponde
        const soloLectura = user.modulos
          .filter(m => m.solo_lectura === true || m.solo_lectura === 1)
          .map(m => m.modulo_codigo);
        
        setModulosSeleccionados(seleccionados);
        setModulosSoloLectura(soloLectura);
      } else {
        setModulosSeleccionados([]);
        setModulosSoloLectura([]);
      }
    } else {
      setFormData({
        id: null,
        nombres: '',
        apellidos: '',
        usuario: '',
        contrasena: '',
        rol_id: '',
        foto_url: null,
      });
      setPreviewUrl(null);
      setModulosSeleccionados([]);
      setModulosSoloLectura([]);
    }
    setSelectedFile(null); // Limpiar archivo seleccionado
    setShowPassword(false);
    setIsOtroRol(false);
    setNuevoRolNombre('');
    setIsModalOpen(true);
  };

  // Manejar cierre del modal (limpieza)
  const handleCloseModal = () => {
    setIsModalOpen(false);
    setSelectedFile(null);
    // Liberar la URL de previsualización si fue creada con createObjectURL
    if (previewUrl && previewUrl.startsWith('blob:')) {
      URL.revokeObjectURL(previewUrl);
    }
    setPreviewUrl(null);
  };

  // Manejar cambio de archivo (input file)
  const handleFileChange = (e) => {
    const file = e.target.files[0];
    if (file) {
      // Validar tipo y tamaño (opcional, puedes hacerlo también en el backend)
      const validTypes = ['image/jpeg', 'image/png', 'image/gif', 'image/webp'];
      if (!validTypes.includes(file.type)) {
        Swal.fire({
          icon: 'warning',
          title: 'Formato no soportado',
          text: 'Solo se permiten imágenes JPG, PNG, GIF o WEBP.',
          confirmButtonColor: '#c5a059',
        });
        e.target.value = ''; // Limpiar input
        return;
      }
      if (file.size > 2 * 1024 * 1024) {
        Swal.fire({
          icon: 'warning',
          title: 'Archivo demasiado grande',
          text: 'El tamaño máximo permitido es 2 MB.',
          confirmButtonColor: '#c5a059',
        });
        e.target.value = '';
        return;
      }

      setSelectedFile(file);
      // Crear URL para previsualización
      const objectUrl = URL.createObjectURL(file);
      // Si ya había una previsualización de blob, revocarla
      if (previewUrl && previewUrl.startsWith('blob:')) {
        URL.revokeObjectURL(previewUrl);
      }
      setPreviewUrl(objectUrl);
    } else {
      setSelectedFile(null);
      if (previewUrl && previewUrl.startsWith('blob:')) {
        URL.revokeObjectURL(previewUrl);
      }
      // Si estábamos editando y teníamos foto guardada, mantenerla
      if (formData.foto_url) {
        setPreviewUrl(formData.foto_url);
      } else {
        setPreviewUrl(null);
      }
    }
  };

  const handleUsernameChange = (e) => {
    // Permitir letras (incluyendo ñ), números, puntos y guiones bajos. Filtrar caracteres especiales.
    const val = e.target.value.replace(/[^a-zA-Z0-9_.ñÑ]/g, '');
    setFormData({ ...formData, usuario: val });
  };

  // Auto-generar usuario y contraseña al crear
  useEffect(() => {
    if (!formData.id) {
      if (!formData.nombres && !formData.apellidos) {
        setFormData(prev => ({
          ...prev,
          usuario: '',
          contrasena: ''
        }));
        return;
      }

      const nom = formData.nombres.trim().split(/\s+/)[0] || '';
      const ape = formData.apellidos.trim().split(/\s+/)[0] || '';
      
      if (nom || ape) {
        // 1. Generar Usuario: Nombre_Apellido
        let autoUser = nom;
        if (ape) autoUser += `_${ape}`;
        
        // Quitar acentos pero conservar la ñ/Ñ
        autoUser = autoUser.replace(/[áäâà]/gi, 'a')
                           .replace(/[éëêè]/gi, 'e')
                           .replace(/[íïîì]/gi, 'i')
                           .replace(/[óöôò]/gi, 'o')
                           .replace(/[úüûù]/gi, 'u')
                           .replace(/[^a-zA-Z0-9_.ñÑ]/g, '');
                           
        // 2. Generar Contraseña: Iniciales_Sufijo26
        let initials = '';
        const apellidosArr = formData.apellidos.trim().split(/\s+/).filter(w => w.length > 0);
        const nombresArr = formData.nombres.trim().split(/\s+/).filter(w => w.length > 0);
        
        if (apellidosArr.length > 1 && nombresArr.length > 0) {
          initials = (apellidosArr[0].charAt(0) + apellidosArr[1].charAt(0) + nombresArr[0].charAt(0)).toUpperCase();
        } else if (apellidosArr.length === 1 && nombresArr.length > 0) {
          initials = (apellidosArr[0].charAt(0) + nombresArr[0].charAt(0)).toUpperCase();
        } else if (nombresArr.length > 0) {
          initials = (nombresArr[0].charAt(0)).toUpperCase();
        } else if (apellidosArr.length > 0) {
          initials = (apellidosArr[0].charAt(0)).toUpperCase();
        }
        
        initials = initials.replace(/[ÁÄÂÀ]/g, 'A')
                           .replace(/[ÉËÊÈ]/g, 'E')
                           .replace(/[ÍÏÎÌ]/g, 'I')
                           .replace(/[ÓÖÔÒ]/g, 'O')
                           .replace(/[ÚÜÛÙ]/g, 'U');

        let suffix = 'GN';
        if (formData.rol_id) {
          const role = roles.find(r => r.id.toString() === formData.rol_id.toString());
          if (role) {
            const lower = role.nombre.toLowerCase();
            if (lower === 'administrador') suffix = 'A';
            else if (lower.includes('programaci')) suffix = 'PY';
            else if (lower === 'centro de control') suffix = 'ME';
            else if (lower === 'despacho') suffix = 'DD';
            else if (lower === 'encierro') suffix = 'EN';
            else if (lower.includes('gestor')) suffix = 'CD';
            else if (lower === 'lectura') suffix = 'L';
            else if (lower === 'mantenimiento') suffix = 'ME';
            else if (lower === 'mesa de control') suffix = 'MC';
            else if (lower.includes('infracci')) suffix = 'IN';
            else if (lower === 'titan') suffix = 'T';
            else if (lower.includes('combustible')) suffix = 'CC';
          }
        }

        const autoPass = `${initials}_${suffix}26`;

        setFormData(prev => ({
          ...prev,
          usuario: autoUser,
          contrasena: autoPass
        }));
      }
    }
  }, [formData.nombres, formData.apellidos, formData.rol_id, formData.id, roles]);

  // Los módulos NO se pre-asignan por rol; el administrador los selecciona libremente.

  // Envío del formulario (con FormData)
  const handleSubmit = async (e) => {
    e.preventDefault();
    setIsSubmitting(true);

    const url = formData.id
      ? `${API_BASE}/api/users/${formData.id}`
      : `${API_BASE}/api/users`;
    
    // PHP/Laravel no procesa multipart/form-data nativamente en solicitudes PUT.
    // Usamos el método POST real y agregamos '_method=PUT' para spoofing en Laravel.
    const method = 'POST';

    // Construir FormData
    const formDataToSend = new FormData();
    const nombreCompleto = `${(formData.nombres || '').trim()} ${(formData.apellidos || '').trim()}`.trim();
    formDataToSend.append('nombre_completo', nombreCompleto);
    formDataToSend.append('usuario', formData.usuario);
    if (formData.contrasena) {
      formDataToSend.append('contrasena', formData.contrasena);
    }
    if (isOtroRol) {
      formDataToSend.append('nuevo_rol_nombre', nuevoRolNombre);
    } else {
      formDataToSend.append('rol_id', formData.rol_id);
    }

    // Siempre enviamos los módulos al backend para que los actualice.
    // Si la lista está vacía, el backend borrará todos los módulos del usuario.
    formDataToSend.append('sync_modulos', '1');
    modulosSeleccionados.forEach(m => formDataToSend.append('modulos[]', m));
    modulosSoloLectura.forEach(m => formDataToSend.append('modulos_solo_lectura[]', m));

    // Si se seleccionó un archivo, lo agregamos
    if (selectedFile) {
      formDataToSend.append('foto', selectedFile); // Nombre del campo esperado en el backend
    }

    if (formData.id) {
      formDataToSend.append('_method', 'PUT'); // Emulación de PUT en Laravel
    }

    try {
      const res = await fetch(url, {
        method: method,
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: 'application/json',
          // No incluir 'Content-Type' para que el navegador lo ponga con el boundary
        },
        body: formDataToSend,
      });

      const data = await res.json();

      if (!res.ok) {
        let errorMessage = data.message || 'Error al guardar el usuario';
        // Si hay errores de validación (Laravel HTTP 422)
        if (data.errors) {
          const firstError = Object.values(data.errors)[0][0];
          errorMessage = firstError;
        } else if (errorMessage.includes('SQLSTATE') || errorMessage.includes('Datatype mismatch')) {
          errorMessage =
            'Ocurrió un error interno en el servidor al intentar guardar. Contacte al soporte técnico.';
        }
        Swal.fire({
          icon: 'error',
          title: 'Datos inválidos',
          text: errorMessage,
          confirmButtonColor: '#c5a059',
        });
        setIsSubmitting(false);
        return;
      }

      // Si el usuario editado es el mismo que tiene la sesión abierta, actualizar contexto
      if (currentUser && data && data.id === currentUser.id && setUser) {
        setUser((prev) => ({ ...prev, ...data }));
      }

      Swal.fire({
        icon: 'success',
        title: 'Usuario guardado',
        html: !formData.id
          ? `El usuario <b>${formData.usuario}</b> ha sido creado.<br/><br/>Contraseña de acceso: <b>${formData.contrasena}</b><br/><br/><small style="color: #666;">Copia estas credenciales y envíalas al empleado.</small>`
          : 'Los datos del usuario han sido actualizados.',
        confirmButtonColor: '#c5a059',
      });

      // Cerrar modal y limpiar estados
      handleCloseModal();
      fetchData(); // Refrescar la tabla
    } catch (_err) {
      Swal.fire('Error', 'Error de conexión', 'error');
    } finally {
      setIsSubmitting(false);
    }
  };

  const downloadAdminUsersCSV = async () => {
    const xlsxMod = await import('xlsx-js-style');
    const XLSX = xlsxMod.default || xlsxMod;

    // Lista completa de todos los usuarios (extraída del Seeder oficial para incluir contraseñas legibles)
    const adminUsers = [
      ['Enrique Hernandez Hernandez', 'Enrique_Hernandez', 'ADMINISTRADOR', 'HHE_A26', 'ACCESO TOTAL'],
      ['Erik William Espinoza Francisco', 'Erik_Espinoza', 'ADMINISTRADOR', 'EFE_A26', 'ACCESO TOTAL'],
      ['Israel Moreno Gómez', 'Israel_Moreno', 'ADMINISTRADOR', 'MGI_A26', 'ACCESO TOTAL'],
      ['Jeanet García Chávez', 'Jeanet_Garcia', 'ADMINISTRADOR', 'GCJ_A26', 'ACCESO TOTAL'],
      ['Jesus Demetrio Peña Vargas', 'Jesus_Pena', 'ADMINISTRADOR', 'PVJ_A26', 'ACCESO TOTAL'],
      ['Luis Ángel Vargas Gutiérrez', 'Luis_Vargas', 'ADMINISTRADOR', 'VGL_A26', 'ACCESO TOTAL'],
      ['José Miguel Trejo Casablanca', 'Jose_Trejo', 'ADMINISTRADOR', 'TCJ_A26', 'ACCESO TOTAL'],
      ['José Alberto Montiel Balderrama', 'Jose_Montiel', 'DIRECCION_OPERACION', 'MBJ_L26', 'ACCESO TOTAL'],
      ['María Del Carmen Lima Villanueva', 'Maria_Lima', 'RECURSOS_HUMANOS', 'LVM_RH26', "['operadores', 'asistencias_t6']"],
      ['Manuel Aguirre Téllez', 'Manuel_Aguirre', 'RECURSOS_HUMANOS', 'ATM_RH26', "['asistencias_t6']"],
      ['Humberto Cabrera Román', 'Humberto_Cabrera', 'LECTURA', 'CRH_L26', 'ACCESO TOTAL'],
      ['Miguel Ángel Monzalvo Muñoz', 'Miguel_Monzalvo', 'LECTURA', 'MMM_L26', 'ACCESO TOTAL'],
      ['Daniel Luna Cortez', 'Daniel_Luna', 'PROGRAMACION', 'LCD_PY26', "['capturista']"],
      ['Jorge Leal Ramírez', 'Jorge_Leal', 'PROGRAMACION', 'LRJ_PY26', "['capturista', 'relevos']"],
      ['Mario Alejandro Lazcano Aguilar', 'Mario_Lazcano', 'PROGRAMACION', 'LAM_PY26', "['capturista', 'relevos']"],
      ['Aracely Sánchez Sánchez', 'Aracely_Sanchez', 'PROGRAMACION', 'SSA_A26', "['capturista', 'relevos']"],
      ['Iván Martínez Acosta', 'Ivan_Martinez', 'GESTOR_OPERADORES', 'MAI_DD26', "['maniobristas', 'operadores']"],
      ['Omar Avilés Lugo', 'Omar_Aviles', 'GESTOR_OPERADORES', 'ALO_CD26', 'ACCESO TOTAL'],
      ['Bacilio Tapia Padilla', 'Bacilio_Tapia', 'DESPACHO', 'TPB_DD26', "['despacho']"],
      ['César Jiménez', 'Cesar_Jimenez', 'DESPACHO', 'JC_DD26', "['despacho']"],
      ['Fausto Valdez Téllez', 'Fausto_Valdez', 'DESPACHO', 'VTF_DD26', "['despacho']"],
      ['Fernando Ramos Lira', 'Fernando_Ramos', 'DESPACHO', 'RLF_DD26', "['despacho']"],
      ['Guadalupe Santos Callejas', 'Guadalupe_Santos', 'DESPACHO', 'SCG_DD26', "['despacho']"],
      ['Jairo Jared Jiménez Ramírez', 'Jairo_Jimenez', 'DESPACHO', 'JRJ_DD26', "['despacho']"],
      ['Marino Román Velázquez', 'Marino_Roman', 'DESPACHO', 'RVM_DD26', "['despacho']"],
      ['Miguel Odón', 'Miguel_Odon', 'DESPACHO', 'OM_DD26', "['despacho', 'operadores']"],
      ['Ángel David Pérez Rueda', 'Angel_Perez', 'DESPACHO', 'RPA_DD26', "['despacho']"],
      ['Erick Herrera Chávez', 'Erick_Herrera', 'MANTENIMIENTO', 'HCE_ME26', 'ACCESO TOTAL'],
      ['Adrián Isidro Lopéz', 'Adrian_Isidro', 'MANTENIMIENTO', 'ILA_ME26', "['mantenimiento', 'encierro', 'carga_combustible']"],
      ['Edgar Gomez García', 'Edgar_Gomez', 'MANTENIMIENTO', 'GGE_ME26', "['mantenimiento', 'encierro', 'carga_combustible']"],
      ['Gabriel García Vázquez', 'Gabriel_Garcia', 'MANTENIMIENTO', 'GGV_ME26', "['mantenimiento', 'encierro', 'carga_combustible']"],
      ['Jorge Nava Vinte', 'Jorge_Nava', 'MANTENIMIENTO', 'NVJ_ME26', "['mantenimiento', 'encierro', 'carga_combustible']"],
      ['Karen Guadalupe Rodríguez Blanco', 'Karen_Rodriguez', 'MANTENIMIENTO', 'RBK_ME26', "['mantenimiento', 'encierro', 'carga_combustible']"],
      ['Otoniel Pérez Moreno', 'Otoniel_Perez', 'MANTENIMIENTO', 'PMO_ME26', "['mantenimiento', 'encierro', 'carga_combustible']"],
      ['Ramón Bautista Rodríguez', 'Ramon_Bautista', 'MANTENIMIENTO', 'BRR_ME26', "['mantenimiento', 'encierro', 'carga_combustible']"],
      ['Raquel Aguilar Rodríguez', 'Raquel_Aguilar', 'MANTENIMIENTO', 'ARR_ME26', "['mantenimiento', 'encierro', 'carga_combustible']"],
      ['Bonifacio Alpizar López', 'Bonifacio_Alpizar', 'CENTRO_CONTROL', 'ALB_ME26', 'ACCESO TOTAL'],
      ['Diana Karina Vázquez García', 'Diana_Vazquez', 'CENTRO_CONTROL', 'VGD_ME26', "['centro_control', 'mesa_control', 'maniobristas', 'relevos', 'encierro', 'capturista']"],
      ['Emilio Corona Montufar', 'Emilio_Corona', 'CENTRO_CONTROL', 'CME_ME26', "['centro_control', 'mesa_control', 'maniobristas', 'relevos', 'encierro', 'capturista']"],
      ['Adriana Diaz', 'Adriana_Diaz', 'CENTRO_CONTROL', 'DA_ME26', "['centro_control', 'mesa_control', 'maniobristas', 'relevos', 'encierro', 'capturista']"],
      ['Abigail Rodriguez Perez', 'Abigail_Rodriguez', 'CENTRO_CONTROL', 'RPA_ME26', "['centro_control', 'mesa_control', 'maniobristas', 'relevos', 'encierro', 'capturista']"],
      ['Fabian Oliver Chuio Garcia', 'Fabian_Chuio', 'CENTRO_CONTROL', 'CGF_ME26', "['centro_control', 'mesa_control', 'maniobristas', 'relevos', 'encierro', 'capturista']"],
      ['David Fragoso Martínez', 'David_Fragoso', 'CENTRO_CONTROL', 'FMD_ME26', "['centro_control', 'mesa_control', 'maniobristas', 'relevos', 'encierro', 'capturista']"],
      ['Rubicel Olvera Medina', 'Rubicel_Olvera', 'CENTRO_CONTROL', 'OMR_ME26', "['centro_control', 'mesa_control', 'maniobristas', 'relevos', 'encierro', 'capturista']"],
      ['Osmaret Vazquez Garcia', 'Osmaret_Vazquez', 'CENTRO_CONTROL', 'VGO_ME26', "['centro_control', 'mesa_control', 'maniobristas', 'relevos', 'encierro', 'capturista']"],
      ['Angélica Gonzalez Santos', 'Angelica_Gonzalez', 'MESA_CONTROL', 'GSA_MC26', "['centro_control', 'mesa_control', 'relevos']"],
      ['Alejandra Guadalupe Monroy Campos', 'Alejandra_Monroy', 'MESA_CONTROL', 'MCA_MC26', "['centro_control', 'mesa_control', 'relevos']"],
      ['Mireidy Yañez Reyes', 'Mireidy_Yanez', 'MESA_CONTROL', 'YRM_MC26', "['centro_control', 'mesa_control', 'relevos']"],
      ['Canales Hernández Tania Irán', 'Tania_Canales', 'MESA_CONTROL', 'CHT_MC26', "['centro_control', 'mesa_control', 'relevos']"],
      ['Rolando Castillejos Fernández', 'Rolando_Castillejos', 'MESA_CONTROL', 'CFR_MC26', "['centro_control', 'mesa_control', 'relevos']"],
      ['Ximena Montserrath Rosas Cruz', 'Ximena_Rosas', 'MESA_CONTROL', 'RCX_MC26', "['centro_control', 'mesa_control', 'relevos']"],
      ['Ramírez Cerón Daniel Bigvai', 'Daniel_Ramirez', 'MESA_CONTROL', 'RCD_MC26', "['centro_control', 'mesa_control', 'relevos']"],
      ['Jose Gabriel Angeles Martinez', 'Jose_Angeles', 'ENCIERRO', 'AMJ_EN26', "['encierro']"],
      ['Ricardo Macías Vargas', 'Ricardo_Macias', 'PASTELES', 'MVR_PL26', "['centro_control', 'mesa_control', 'programacion_pasteles', 'encierro']"],
      ['Victor Esteban Alonso Garcia', 'Victor_Alonso', 'PASTELES', 'AGV_PL26', "['centro_control', 'mesa_control', 'programacion_pasteles', 'encierro']"],
      ['Miguel Ángel Pérez Rodríguez', 'Miguel_Perez', 'PASTELES', 'RPM_PL26', "['centro_control', 'mesa_control', 'programacion_pasteles', 'encierro']"]
    ];

    const processedData = adminUsers.map(row => {
      let modulosStr = row[4];
      if (modulosStr === 'ACCESO TOTAL') {
        if (row[2] === 'LECTURA') {
          modulosStr = 'ACCESO TOTAL (VISTA)';
        }
      } else if (modulosStr.startsWith('[')) {
        try {
          const codigos = JSON.parse(modulosStr.replace(/'/g, '"'));
          modulosStr = codigos.map(c => {
            const found = TODOS_LOS_MODULOS.find(m => m.codigo === c);
            return found ? found.label : c;
          }).join(', ');
        } catch(e) {}
      }
      return [row[0], row[1], row[2], row[3], modulosStr];
    });

    // Añadir headers
    const wsData = [
      ['Nombre Completo', 'Usuario', 'Rol', 'Contraseña', 'Modulos que puede acceder'],
      ...processedData
    ];

    const ws = XLSX.utils.aoa_to_sheet(wsData);

    // Ajustar anchos de columnas
    ws['!cols'] = [
      { wch: 35 }, // Nombre
      { wch: 20 }, // Usuario
      { wch: 25 }, // Rol
      { wch: 15 }, // Contraseña
      { wch: 70 }  // Módulos
    ];

    // Estilos generales (bordes) y de encabezado (verde + negrita)
    const borderStyle = {
      top: { style: 'thin', color: { rgb: '000000' } },
      bottom: { style: 'thin', color: { rgb: '000000' } },
      left: { style: 'thin', color: { rgb: '000000' } },
      right: { style: 'thin', color: { rgb: '000000' } }
    };

    const range = XLSX.utils.decode_range(ws['!ref']);
    for (let R = range.s.r; R <= range.e.r; ++R) {
      for (let C = range.s.c; C <= range.e.c; ++C) {
        const cell_address = { c: C, r: R };
        const cell_ref = XLSX.utils.encode_cell(cell_address);
        
        if (!ws[cell_ref]) continue;

        // Si es la fila 0 (Header)
        if (R === 0) {
          ws[cell_ref].s = {
            font: { bold: true, color: { rgb: "000000" } },
            fill: { fgColor: { rgb: "c6e0b4" } },
            border: borderStyle,
            alignment: { vertical: "center", horizontal: "left" }
          };
        } else {
          // Filas normales
          ws[cell_ref].s = {
            border: borderStyle,
            alignment: { vertical: "center", horizontal: "left" }
          };
        }
      }
    }

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Usuarios");
    XLSX.writeFile(wb, "Usuarios_Admin.xlsx");
  };

  // Cambiar estado activo/inactivo
  const handleToggleActive = async (user) => {
    if (user.role?.nombre?.toLowerCase() === 'administrador') {
      Swal.fire({
        icon: 'warning',
        title: 'Acción no permitida',
        text: 'El usuario administrador no puede ser desactivado.',
        confirmButtonColor: '#c5a059',
      });
      return;
    }

    if (user.activo) {
      const result = await Swal.fire({
        title: '¿Dar de baja a este usuario?',
        text: `¿Estás seguro que deseas poner inactivo a ${user.nombre_completo || user.usuario}?`,
        icon: 'warning',
        showCancelButton: true,
        confirmButtonColor: '#d33',
        cancelButtonColor: '#c5a059',
        confirmButtonText: 'Sí, dar de baja',
        cancelButtonText: 'Cancelar',
      });
      if (!result.isConfirmed) return;
    } else {
      const result = await Swal.fire({
        title: '¿Reactivar a este usuario?',
        text: `¿Estás seguro que deseas poner activo nuevamente a ${user.nombre_completo || user.usuario}?`,
        icon: 'question',
        showCancelButton: true,
        confirmButtonColor: '#c5a059',
        cancelButtonColor: '#d33',
        confirmButtonText: 'Sí, reactivar',
        cancelButtonText: 'Cancelar',
      });
      if (!result.isConfirmed) return;
    }

    try {
      const res = await fetch(`${API_BASE}/api/users/${user.id}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
          Accept: 'application/json',
        },
        body: JSON.stringify({ activo: !user.activo }),
      });

      if (res.ok) {
        await fetchData();
      } else {
        const err = await res.json();
        Swal.fire('Error', err.message || 'No se pudo cambiar el estado', 'error');
      }
    } catch (_err) {
      Swal.fire('Error', 'No se pudo cambiar el estado', 'error');
    }
  };

  // Eliminar usuario
  const handleDelete = async (id) => {
    const result = await Swal.fire({
      title: '¿Estás seguro?',
      text: 'Esta acción no se puede deshacer',
      icon: 'warning',
      showCancelButton: true,
      confirmButtonColor: '#d33',
      cancelButtonColor: '#3085d6',
      confirmButtonText: 'Sí, eliminar',
      cancelButtonText: 'Cancelar',
    });

    if (result.isConfirmed) {
      try {
        const res = await fetch(`${API_BASE}/api/users/${id}`, {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${token}` },
        });

        if (res.ok) {
          Swal.fire('Eliminado', 'El usuario ha sido eliminado.', 'success');
          fetchData();
        } else {
          const data = await res.json();
          Swal.fire('No se pudo eliminar', data.message || 'Error desconocido', 'error');
        }
      } catch (_err) {
        Swal.fire('Error', 'No se pudo eliminar el usuario', 'error');
      }
    }
  };

  // Expulsar / cerrar sesión forzada de un usuario
  const handleCerrarSesion = async (userToKick) => {
    if (!userToKick) return;

    if (currentUser && userToKick.id === currentUser.id) {
      Swal.fire({
        icon: 'info',
        title: 'Tu propia sesión',
        text: 'Para cerrar tu propia sesión utiliza la opción "Cerrar Sesión" en el menú principal.',
        confirmButtonColor: '#6b1d33',
      });
      return;
    }

    const userName = userToKick.nombre_completo || userToKick.usuario;
    const result = await Swal.fire({
      title: '¿Cerrar sesión del usuario?',
      html: `
        <div style="text-align: left; font-size: 14px; color: #475569; line-height: 1.5;">
          <p>Estás a punto de cerrar la sesión activa de <strong>${userName}</strong>.</p>
          <p style="margin-top: 8px; font-size: 13px; color: #64748b;">En su pantalla se mostrará una notificación amigable de <em>"Sesión expirada"</em> y deberá iniciar sesión nuevamente.</p>
        </div>
      `,
      icon: 'warning',
      showCancelButton: true,
      confirmButtonColor: '#ea580c',
      cancelButtonColor: '#94a3b8',
      confirmButtonText: 'Sí, cerrar sesión',
      cancelButtonText: 'Cancelar',
    });

    if (!result.isConfirmed) return;

    setClosingSessionUserId(userToKick.id);
    try {
      const res = await fetch(`${API_BASE}/api/users/${userToKick.id}/cerrar-sesion`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
      });

      const data = await res.json();
      if (res.ok) {
        Swal.fire({
          icon: 'success',
          title: 'Sesión finalizada',
          text: data.message || `La sesión de ${userName} se cerró correctamente.`,
          confirmButtonColor: '#c5a059',
          timer: 2500,
        });

        // Actualizar el estado local inmediatamente a Sin conexión
        setUsers((prev) =>
          prev.map((u) =>
            u.id === userToKick.id
              ? { ...u, is_online: false, last_seen_text: 'Sin conexión' }
              : u
          )
        );
      } else {
        Swal.fire('No se pudo cerrar sesión', data.message || 'Error desconocido', 'error');
      }
    } catch (_err) {
      Swal.fire('Error', 'No se pudo comunicar con el servidor para cerrar la sesión', 'error');
    } finally {
      setClosingSessionUserId(null);
    }
  };

  // Conteo de usuarios por actividad para las píldoras de filtro
  const userActivityCounts = useMemo(() => {
    let enLinea = 0;
    let sinConexion = 0;
    const list = Array.isArray(users) ? users : [];

    list.forEach((u) => {
      const isOnline = Boolean(u.is_online);
      const hasActivity = isOnline || (u.last_seen && u.last_seen_text && u.last_seen_text !== 'Desconectado' && u.last_seen_text !== 'Sin conexión');

      if (isOnline) enLinea++;
      else if (!hasActivity) sinConexion++;
    });

    return {
      todos: list.length,
      enLinea,
      sinConexion,
    };
  }, [users]);

  // Filtrado y ordenamiento de usuarios
  const filteredUsers = useMemo(() => {
    const list = Array.isArray(users) ? users : [];
    return list
      .filter((user) => {
        // 1. Filtro por texto de búsqueda
        const term = searchTerm.toLowerCase();
        const matchesSearch =
          (user.nombre_completo || user.usuario || '').toLowerCase().includes(term) ||
          (user.usuario || '').toLowerCase().includes(term) ||
          (user.role?.nombre || '').toLowerCase().includes(term);

        if (!matchesSearch) return false;

        // 2. Filtro por actividad de conexión
        const isOnline = Boolean(user.is_online);
        const hasActivity = isOnline || (user.last_seen && user.last_seen_text && user.last_seen_text !== 'Desconectado' && user.last_seen_text !== 'Sin conexión');

        if (filterActivity === 'EN_LINEA') {
          return isOnline;
        }
        if (filterActivity === 'SIN_CONEXION') {
          return !hasActivity;
        }

        return true;
      })
      .sort((a, b) => {
        const roleA = (a.role?.nombre || '').toLowerCase();
        const roleB = (b.role?.nombre || '').toLowerCase();

        const isAdminA = roleA === 'administrador';
        const isAdminB = roleB === 'administrador';

        // 1. Administradores siempre arriba
        if (isAdminA && !isAdminB) return -1;
        if (!isAdminA && isAdminB) return 1;

        // 2. Ordenar alfabéticamente por Rol (Jerarquía estándar)
        if (roleA < roleB) return -1;
        if (roleA > roleB) return 1;

        // 4. Activos primero (estado de cuenta)
        if (a.activo && !b.activo) return -1;
        if (!a.activo && b.activo) return 1;

        // 5. Ordenar alfabéticamente por Nombre
        const nameA = (a.nombre_completo || '').toLowerCase();
        const nameB = (b.nombre_completo || '').toLowerCase();
        if (nameA < nameB) return -1;
        if (nameA > nameB) return 1;

        return a.id - b.id;
      });
  }, [users, searchTerm, filterActivity]);

  // Validación del formulario
  const isFormValid =
    formData.nombres.trim() !== '' &&
    formData.apellidos.trim() !== '' &&
    formData.usuario.trim() !== '' &&
    formData.rol_id !== '' &&
    (formData.id || formData.contrasena.length >= 6);

  return (
    <div className="usuarios-page">
      <Header title="Gestión de Usuarios" eyebrow="Administración del Sistema" hideLogos={true} />

      <main className="usuarios-container">
        <div className="usuarios-header-actions">
          <div className="search-container">
            <svg
              className="search-icon"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
              xmlns="http://www.w3.org/2000/svg"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"
              />
            </svg>
            <input
              type="text"
              className="search-input"
              placeholder="Buscar por nombre, usuario o rol..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
            />
          </div>

          {/* Filtro de actividad de usuarios */}
          <div className="usuarios-filter-chips">
            <button
              type="button"
              className={`filter-chip-btn ${filterActivity === 'TODOS' ? 'active' : ''}`}
              onClick={() => setFilterActivity('TODOS')}
            >
              Todos <span className="filter-chip-count">{userActivityCounts.todos}</span>
            </button>
            <button
              type="button"
              className={`filter-chip-btn ${filterActivity === 'EN_LINEA' ? 'active' : ''}`}
              onClick={() => setFilterActivity('EN_LINEA')}
              title="Usuarios actualmente conectados"
            >
              <span className="chip-dot-online"></span>
              En línea <span className="filter-chip-count">{userActivityCounts.enLinea}</span>
            </button>
            <button
              type="button"
              className={`filter-chip-btn ${filterActivity === 'SIN_CONEXION' ? 'active' : ''}`}
              onClick={() => setFilterActivity('SIN_CONEXION')}
              title="Usuarios sin registro de conexión"
            >
              <span className="chip-dot-offline"></span>
              Sin conexión <span className="filter-chip-count">{userActivityCounts.sinConexion}</span>
            </button>
          </div>

          <div className="usuarios-actions" style={{ display: 'flex', gap: '0.75rem' }}>
            {esUsuarioPruebaCarga && (
              <button
                type="button"
                className="btn-primary"
                onClick={activarPantallaCarga}
                style={{ backgroundColor: '#6b1d33', color: '#fff' }}
                title="Probar la pantalla de carga institucional"
              >
                Cargando...
              </button>
            )}
            {currentUser && ['Jeanet García Chávez', 'Israel Moreno Gómez', 'Enrique Hernandez Hernandez'].includes(currentUser.nombre_completo) && (
              <button
                className="btn-primary"
                onClick={downloadAdminUsersCSV}
                style={{ backgroundColor: '#10b981', color: '#fff' }}
              >
                <svg style={{ width: '1rem', height: '1rem', marginRight: '0.4rem', display: 'inline' }} fill="none" stroke="currentColor" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" /></svg>
                Descargar Usuarios
              </button>
            )}
            <button
              className="btn-primary"
              onClick={() => handleOpenModal()}
              style={{ backgroundColor: '#c29b53', color: '#fff' }}
            >
              + Nuevo Usuario
            </button>
          </div>
        </div>

        <PantallaCargaAcotma
          visible={Boolean(!moduloInicializado && loading && (!users || users.length === 0))}
          debajoHeader={true}
          mensaje="Cargando Gestión de usuarios..."
          subtitulo="APLICACIÓN DE CONTROL DE TRANSPORTE MASIVO"
        />

        {loading ? (
          <div className="loading-state flex items-center justify-center p-8 min-h-[320px]">
            <LoaderBusAcotma />
          </div>
        ) : (
          <div className="table-responsive">
            <table className="usuarios-table">
              <thead>
                <tr>
                  <th>Foto {/* Nueva columna */}</th>
                  <th>Nombre</th>
                  <th>Usuario</th>
                  <th>Rol</th>
                  <th>Estado</th>
                  <th>Acciones</th>
                </tr>
              </thead>
              <tbody>
                {filteredUsers.length > 0 ? (
                  filteredUsers.map((user) => (
                    <tr key={user.id}>
                      <td>
                        <UserAvatar
                          fotoUrl={user.foto_url}
                          nombre={user.nombre_completo || user.usuario}
                          size={42}
                          isOnline={Boolean(user.is_online)}
                          showStatus={true}
                        />
                      </td>
                      <td>
                        <div style={{ display: 'flex', flexDirection: 'column' }}>
                          <span style={{ fontWeight: '600', color: '#1e293b' }}>
                            {user.nombre_completo || user.usuario || 'Sin nombre'}
                          </span>
                          {user.is_online ? (
                            <span style={{ fontSize: '0.75rem', color: '#16a34a', fontWeight: '600', display: 'flex', alignItems: 'center', gap: '4px', marginTop: '2px' }}>
                              <span style={{ width: '6px', height: '6px', borderRadius: '50%', backgroundColor: '#22c55e', display: 'inline-block' }}></span> En línea
                            </span>
                          ) : (
                            <span style={{ fontSize: '0.75rem', color: '#64748b', display: 'flex', alignItems: 'center', gap: '4px', marginTop: '2px' }}>
                              <span style={{ width: '6px', height: '6px', borderRadius: '50%', backgroundColor: '#cbd5e1', display: 'inline-block' }}></span> {user.last_seen_text && user.last_seen_text !== 'Desconectado' && user.last_seen_text !== 'Sin conexión' ? `Últ. vez: ${user.last_seen_text}` : 'Sin conexión'}
                            </span>
                          )}
                        </div>
                      </td>
                      <td>{user.usuario}</td>
                      <td>
                        <span className={`role-badge ${getRoleBadgeClass(user.role?.nombre)}`}>
                          {formatRoleName(user.role?.nombre)}
                        </span>
                      </td>
                      <td>
                        <button
                          className={`status-badge ${user.activo ? 'active' : 'inactive'}`}
                          disabled={togglingUserId === user.id}
                          onClick={() => {
                            setTogglingUserId(user.id);
                            handleToggleActive(user).finally(() => setTogglingUserId(null));
                          }}
                        >
                          {togglingUserId === user.id ? (
                            <>
                              <span
                                className="spinner"
                                style={{ width: '1rem', height: '1rem', borderWidth: '2px' }}
                              ></span>{' '}
                              Cambiando...
                            </>
                          ) : user.activo ? (
                            'Activo'
                          ) : (
                            'Inactivo'
                          )}
                        </button>
                      </td>
                      <td>
                        <div className="actions-container">
                          {/* Botón Expulsar / Cerrar sesión activa */}
                          <button
                            className="btn-icon-action btn-icon-kick"
                            onClick={() => handleCerrarSesion(user)}
                            title={user.is_online ? `Cerrar sesión activa de ${user.nombre_completo || user.usuario} (En línea)` : `Cerrar sesión activa de ${user.nombre_completo || user.usuario}`}
                            disabled={closingSessionUserId === user.id || (currentUser && user.id === currentUser.id)}
                          >
                            {closingSessionUserId === user.id ? (
                              <span
                                className="spinner"
                                style={{ width: '1rem', height: '1rem', borderWidth: '2px' }}
                              ></span>
                            ) : (
                              <svg
                                fill="none"
                                stroke="currentColor"
                                viewBox="0 0 24 24"
                                xmlns="http://www.w3.org/2000/svg"
                              >
                                <path
                                  strokeLinecap="round"
                                  strokeLinejoin="round"
                                  strokeWidth={2}
                                  d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1"
                                />
                              </svg>
                            )}
                          </button>
                          <button
                            className="btn-icon-action btn-icon-edit"
                            onClick={() => handleOpenModal(user)}
                            title="Editar"
                          >
                            <svg
                              fill="none"
                              stroke="currentColor"
                              viewBox="0 0 24 24"
                              xmlns="http://www.w3.org/2000/svg"
                            >
                              <path
                                strokeLinecap="round"
                                strokeLinejoin="round"
                                strokeWidth={2}
                                d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z"
                              />
                            </svg>
                          </button>
                          <button
                            className="btn-icon-action btn-icon-delete"
                            onClick={() => handleDelete(user.id)}
                            title="Eliminar"
                          >
                            <svg
                              fill="none"
                              stroke="currentColor"
                              viewBox="0 0 24 24"
                              xmlns="http://www.w3.org/2000/svg"
                            >
                              <path
                                strokeLinecap="round"
                                strokeLinejoin="round"
                                strokeWidth={2}
                                d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"
                              />
                            </svg>
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan="6" style={{ textAlign: 'center', color: '#666', padding: '2rem' }}>
                      No se encontraron usuarios.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}
      </main>

      {/* Modal de creación/edición */}
      {isModalOpen && (
        <div className="modal-overlay">
          <div className="modal-content">
            <h2>{formData.id ? 'Editar Usuario' : 'Crear Usuario'}</h2>
            <form onSubmit={handleSubmit}>
              {/* Campo para foto de perfil centrado y arriba */}
              <div className="form-group" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', marginBottom: '2rem' }}>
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
                  {previewUrl ? (
                    <img
                      src={previewUrl}
                      alt="Vista previa"
                      style={{
                        width: '100%',
                        height: '100%',
                        objectFit: 'cover',
                      }}
                    />
                  ) : (
                    <svg style={{width: '60px', height: '60px', color: '#9ca3af'}} fill="none" stroke="currentColor" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
                    </svg>
                  )}
                </div>
                
                <div style={{ position: 'relative', overflow: 'hidden', display: 'inline-block' }}>
                  <button type="button" style={{ 
                    backgroundColor: 'white', 
                    border: '1px solid #d1d5db', 
                    padding: '0.5rem 1rem', 
                    borderRadius: '0.5rem', 
                    cursor: 'pointer',
                    fontSize: '0.875rem',
                    color: '#374151',
                    fontWeight: '500'
                  }}>
                    Subir foto de perfil
                  </button>
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/gif,image/webp"
                    onChange={handleFileChange}
                    disabled={isSubmitting}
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
                <span className="form-hint" style={{marginTop: '0.5rem', textAlign: 'center'}}>JPG, PNG, GIF, WEBP (máx. 2 MB)</span>
              </div>
              <div className="form-group">
                <label>Rol</label>
                <select
                  value={isOtroRol ? 'otro' : formData.rol_id}
                  onChange={(e) => {
                    if (e.target.value === 'otro') {
                      setIsOtroRol(true);
                      setFormData({ ...formData, rol_id: '' });
                    } else {
                      setIsOtroRol(false);
                      setFormData({ ...formData, rol_id: e.target.value });
                    }
                  }}
                  required={!isOtroRol}
                  disabled={isSubmitting}
                >
                  <option value="">Seleccione un rol</option>
                  {roles.map((role) => (
                    <option key={role.id} value={role.id}>
                      {formatRoleName(role.nombre)}
                    </option>
                  ))}
                  <option value="otro">Otro (Crear nuevo rol)</option>
                </select>
                {isOtroRol && (
                  <div style={{ marginTop: '0.75rem' }}>
                    <input
                      type="text"
                      placeholder="Ingrese el nombre del nuevo rol"
                      value={nuevoRolNombre}
                      onChange={(e) => {
                        const val = e.target.value;
                        const formatted = val.split(' ').map(word => {
                          if (word.length === 0) return '';
                          return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
                        }).join(' ');
                        setNuevoRolNombre(formatted);
                      }}
                      required
                      disabled={isSubmitting}
                    />
                  </div>
                )}
              </div>

              <div className="form-group-row" style={{ display: 'flex', gap: '1rem', marginBottom: '0.2rem' }}>
                <div className="form-group" style={{ flex: 1, marginBottom: 0 }}>
                  <label>Nombre(s)</label>
                  <input
                    type="text"
                    value={formData.nombres}
                    onChange={(e) =>
                      setFormData({ ...formData, nombres: e.target.value })
                    }
                    required
                    disabled={isSubmitting}
                    placeholder="Ej. Juan"
                  />
                </div>
                <div className="form-group" style={{ flex: 1, marginBottom: 0 }}>
                  <label>Apellido(s)</label>
                  <input
                    type="text"
                    value={formData.apellidos}
                    onChange={(e) =>
                      setFormData({ ...formData, apellidos: e.target.value })
                    }
                    required
                    disabled={isSubmitting}
                    placeholder="Ej. Pérez Gómez"
                  />
                </div>
              </div>
              <span className="form-hint" style={{display: 'block', marginBottom: '1.5rem', marginTop: '0.5rem'}}>Nombre real del empleado.</span>

              <div className="form-group">
                <label>Nombre de Usuario</label>
                <input
                  type="text"
                  value={formData.usuario}
                  onChange={handleUsernameChange}
                  required
                  disabled={!formData.id || isSubmitting}
                  readOnly={!formData.id}
                  placeholder="Ej. juan_perez"
                  autoComplete="username"
                  style={!formData.id ? { backgroundColor: '#f3f4f6', cursor: 'not-allowed', color: '#666' } : {}}
                />
                <span className="form-hint">
                  {!formData.id 
                    ? "Generado automáticamente (Bloqueado)." 
                    : "Se usará para iniciar sesión. Sin espacios."}
                </span>
              </div>

              <div className="form-group">
                <label>Contraseña {formData.id && '(Opcional para mantener la actual)'}</label>
                <div className="password-input-wrapper">
                  <input
                    type={showPassword || !formData.id ? 'text' : 'password'}
                    value={formData.contrasena}
                    onChange={(e) =>
                      setFormData({ ...formData, contrasena: e.target.value })
                    }
                    required={!formData.id}
                    disabled={!formData.id || isSubmitting}
                    readOnly={!formData.id}
                    placeholder={
                      formData.id ? 'Nueva contraseña (opcional)' : 'Generando contraseña...'
                    }
                    autoComplete="new-password"
                    minLength={6}
                    style={!formData.id ? { backgroundColor: '#f3f4f6', cursor: 'not-allowed', color: '#666' } : {}}
                  />
                  <button
                    type="button"
                    className="password-toggle-btn"
                    onClick={() => setShowPassword(!showPassword)}
                    title={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                  >
                    {showPassword ? (
                      <svg
                        fill="none"
                        stroke="currentColor"
                        viewBox="0 0 24 24"
                        xmlns="http://www.w3.org/2000/svg"
                      >
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          strokeWidth={2}
                          d="M13.875 18.825A10.05 10.05 0 0112 19c-4.478 0-8.268-2.943-9.543-7a9.97 9.97 0 011.563-3.029m5.858.908a3 3 0 114.243 4.243M9.878 9.878l4.242 4.242M9.88 9.88l-3.29-3.29m7.532 7.532l3.29 3.29M3 3l3.59 3.59m0 0A9.953 9.953 0 0112 5c4.478 0 8.268 2.943 9.543 7a10.025 10.025 0 01-4.132 5.411m0 0L21 21"
                        />
                      </svg>
                    ) : (
                      <svg
                        fill="none"
                        stroke="currentColor"
                        viewBox="0 0 24 24"
                        xmlns="http://www.w3.org/2000/svg"
                      >
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          strokeWidth={2}
                          d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"
                        />
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          strokeWidth={2}
                          d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z"
                        />
                      </svg>
                    )}
                  </button>
                </div>
                <span
                  className="form-hint"
                  style={{
                    color:
                      formData.contrasena && formData.contrasena.length < 6 ? 'red' : 'inherit',
                  }}
                >
                  Debe contener al menos 6 caracteres.
                </span>
              </div>

              {/* ── Sección de Módulos ── */}
              <div className="form-group" style={{ marginTop: '1.5rem' }}>
                <label style={{ fontWeight: '600', marginBottom: '0.5rem', display: 'block' }}>
                  Módulos de Acceso
                  <span style={{ fontWeight: '400', fontSize: '0.8rem', color: '#888', marginLeft: '0.5rem' }}>
                    (selecciona los módulos que tendrá este usuario)
                  </span>
                </label>

                <div style={{ display: 'flex', gap: '0.5rem', marginBottom: '0.75rem' }}>
                  <button type="button"
                    onClick={() => setModulosSeleccionados(TODOS_LOS_MODULOS.map(m => m.codigo))}
                    style={{ fontSize: '0.75rem', padding: '0.25rem 0.6rem', borderRadius: '0.375rem', border: '1px solid #c5a059', background: '#fdf8f0', color: '#7a5c1e', cursor: 'pointer', fontWeight: '500' }}
                  >Todos</button>
                  <button type="button"
                    onClick={() => { setModulosSeleccionados([]); setModulosSoloLectura([]); }}
                    style={{ fontSize: '0.75rem', padding: '0.25rem 0.6rem', borderRadius: '0.375rem', border: '1px solid #d1d5db', background: '#f9fafb', color: '#374151', cursor: 'pointer', fontWeight: '500' }}
                  >Limpiar</button>
                </div>

                <div style={{ border: '1px solid #e5e7eb', borderRadius: '0.5rem', overflow: 'hidden' }}>
                  {/* Encabezado */}
                  <div style={{
                    display: 'grid', gridTemplateColumns: '1fr 80px 80px',
                    backgroundColor: '#f3f4f6', padding: '0.45rem 0.75rem',
                    borderBottom: '1px solid #e5e7eb', fontSize: '0.72rem',
                    fontWeight: '600', color: '#6b7280', textTransform: 'uppercase', letterSpacing: '0.05em'
                  }}>
                    <span>Módulo</span>
                    <span style={{ textAlign: 'center' }}>Acceso</span>
                    <span style={{ textAlign: 'center' }}>Solo Vista</span>
                  </div>

                  {/* Filas */}
                  {TODOS_LOS_MODULOS.map((mod, idx) => {
                    const isSelected = modulosSeleccionados.includes(mod.codigo);
                    const isSoloLectura = modulosSoloLectura.includes(mod.codigo);
                    return (
                      <div key={mod.codigo} style={{
                        display: 'grid', gridTemplateColumns: '1fr 80px 80px',
                        padding: '0.45rem 0.75rem', alignItems: 'center',
                        backgroundColor: idx % 2 === 0 ? '#fff' : '#f9fafb',
                        borderBottom: '1px solid #f3f4f6',
                      }}>
                        <span style={{ fontSize: '0.85rem', color: isSelected ? '#111' : '#aaa', fontWeight: isSelected ? '500' : '400' }}>
                          {mod.label}
                        </span>
                        <div style={{ display: 'flex', justifyContent: 'center' }}>
                          <input type="checkbox"
                            checked={isSelected}
                            disabled={isSubmitting}
                            onChange={(e) => {
                              if (e.target.checked) {
                                setModulosSeleccionados(prev => [...prev, mod.codigo]);
                              } else {
                                setModulosSeleccionados(prev => prev.filter(m => m !== mod.codigo));
                                setModulosSoloLectura(prev => prev.filter(m => m !== mod.codigo));
                              }
                            }}
                            style={{ width: '1.1rem', height: '1.1rem', cursor: 'pointer', accentColor: '#601a2a' }}
                          />
                        </div>
                        <div style={{ display: 'flex', justifyContent: 'center' }}>
                          <input type="checkbox"
                            checked={isSelected && isSoloLectura}
                            disabled={!isSelected || isSubmitting}
                            title={!isSelected ? 'Habilita el acceso primero' : 'Solo puede ver y descargar PDFs'}
                            onChange={(e) => {
                              if (e.target.checked) setModulosSoloLectura(prev => [...prev, mod.codigo]);
                              else setModulosSoloLectura(prev => prev.filter(m => m !== mod.codigo));
                            }}
                            style={{ width: '1.1rem', height: '1.1rem', cursor: isSelected ? 'pointer' : 'not-allowed', opacity: isSelected ? 1 : 0.3, accentColor: '#c5a059' }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
                <span className="form-hint" style={{ marginTop: '0.4rem', display: 'block' }}>
                  <b>Acceso</b> = puede usar el módulo. &nbsp;<b>Solo Vista</b> = solo ver y descargar PDFs, sin editar.
                </span>
              </div>

              <div className="modal-actions">

                <button
                  type="button"
                  className="btn-cancel"
                  onClick={handleCloseModal}
                  disabled={isSubmitting}
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="btn-save"
                  disabled={isSubmitting || !isFormValid}
                  style={{ opacity: !isFormValid || isSubmitting ? 0.6 : 1 }}
                >
                  {isSubmitting ? (
                    <>
                      <span
                        className="spinner"
                        style={{ width: '1.2rem', height: '1.2rem', borderWidth: '3px' }}
                      ></span>{' '}
                      Guardando...
                    </>
                  ) : (
                    'Guardar Usuario'
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}