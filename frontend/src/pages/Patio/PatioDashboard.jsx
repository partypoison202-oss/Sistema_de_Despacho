import React, { useState, useEffect, useLayoutEffect, useRef, useMemo, useCallback } from 'react';
import Header from '../../components/Header/Header';
import API_BASE from '../../config/api';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ROUTES, getPositionOnRoute, getRouteEndpoints, buildRouteForUnit, getCorridorKeyForSlot } from './config/patioRoutes';
import UnitPin from './components/UnitPin';
import PantallaCargaAcotma from '../../components/PantallaCarga/PantallaCargaAcotma';
import './PatioDashboard.css';

// --- Conversión segura a número en coordenadas porcentuales ----------------
const toNum = (v) => (typeof v === 'number' ? v : Number.parseFloat(v) || 0);

// --- Interpolación lineal entre dos puntos {top, left} --------------------
const lerpPoint = (p1, p2, t) => ({
  top: `${toNum(p1.top) + (toNum(p2.top) - toNum(p1.top)) * t}%`,
  left: `${toNum(p1.left) + (toNum(p2.left) - toNum(p1.left)) * t}%`,
});

// --- CONFIGURACIÓN DE ZONAS ------------------------------------------------
const buildSlotsFromLines = (lines, n, angle, endAngle = angle) => {
  const slots = [];
  lines.forEach((c) => {
    for (let i = 0; i < n; i++) {
      const t = n > 1 ? i / (n - 1) : 0;
      slots.push({
        top: `${c.sTop + t * (c.eTop - c.sTop)}%`,
        left: `${c.sLeft + t * (c.eLeft - c.sLeft)}%`,
        angle: angle + t * (endAngle - angle),
      });
    }
  });
  return slots;
};

// 3 islas dobles del centro (Isla 1: 19×2=38, Isla 2: 25×2=50, Isla 3: 24×2=48 -> 136 cajones): Reserva CON conductor
const slotsReservaConConductor = [
  ...buildSlotsFromLines(
    [
      { sTop: 5.9, sLeft: 73.6, eTop: 18.8, eLeft: 50.1 },
      { sTop: 10.8, sLeft: 75.3, eTop: 24.4, eLeft: 51.3 },
    ],
    19,
    -23.0
  ),
  ...buildSlotsFromLines(
    [
      { sTop: 18.2, sLeft: 77.2, eTop: 35.8, eLeft: 45.8 },
      { sTop: 23.6, sLeft: 78.8, eTop: 41.2, eLeft: 47.4 },
    ],
    25,
    -23.0
  ),
  ...buildSlotsFromLines(
    [
      { sTop: 30.8, sLeft: 80.8, eTop: 47.2, eLeft: 50.9 },
      { sTop: 36.3, sLeft: 82.5, eTop: 52.5, eLeft: 52.2 },
    ],
    24,
    -23.0
  ),
].map((slot, index) => ({ ...slot, slotId: `con_${index}` }));

// Isla simple en el lateral derecho (18 cajones reales): Reserva SIN conductor
const slotsReservaSinConductor = buildSlotsFromLines(
  [{ sTop: 12.1, sLeft: 82.8, eTop: 46.2, eLeft: 89.6 }],
  18,
  -110.5,
  -112.5
).map((slot, index) => ({ ...slot, slotId: `sin_${index}` }));

// Respaldo dinámico sobre explanada de asfalto si se llenaran los 154 cajones reales
const getDynamicOverflowSlot = (index) => {
  const cols = 4;
  const row = Math.floor(index / cols);
  const col = index % cols;
  return {
    slotId: `overflow_${index}`,
    top: `${53.0 + row * 4.2}%`,
    left: `${49.0 + col * 2.2}%`,
    angle: -23.0,
  };
};

// Zona Verde (mantenimiento)
const ZONA_VERDE_FILA_BASE = { sTop: 61.0, sLeft: 87.0, eTop: 75.5, eLeft: 62.0 };
const ZONA_VERDE_ANGLE = -20.3;
const ZONA_VERDE_CAJONES_POR_FILA = 10;
const ZONA_VERDE_SEPARACION_FILA = { top: 5, left: 1 };
const ZONA_VERDE_INSET = 0.08;

const buildZonaVerdeSlots = (totalUnidades) => {
  const filasNecesarias = Math.max(1, Math.ceil(totalUnidades / ZONA_VERDE_CAJONES_POR_FILA));
  const slots = [];
  for (let fila = 0; fila < filasNecesarias; fila++) {
    const linea = {
      sTop: ZONA_VERDE_FILA_BASE.sTop - fila * ZONA_VERDE_SEPARACION_FILA.top,
      sLeft: ZONA_VERDE_FILA_BASE.sLeft - fila * ZONA_VERDE_SEPARACION_FILA.left,
      eTop: ZONA_VERDE_FILA_BASE.eTop - fila * ZONA_VERDE_SEPARACION_FILA.top,
      eLeft: ZONA_VERDE_FILA_BASE.eLeft - fila * ZONA_VERDE_SEPARACION_FILA.left,
    };
    for (let i = 0; i < ZONA_VERDE_CAJONES_POR_FILA; i++) {
      const t =
        ZONA_VERDE_INSET +
        (1 - 2 * ZONA_VERDE_INSET) * (i / (ZONA_VERDE_CAJONES_POR_FILA - 1));
      slots.push({
        top: `${linea.sTop + t * (linea.eTop - linea.sTop)}%`,
        left: `${linea.sLeft + t * (linea.eLeft - linea.sLeft)}%`,
        angle: ZONA_VERDE_ANGLE,
      });
    }
  }
  return slots;
};

// 30 cajones base para mantenimiento
const slotsMantenimientoBase = buildZonaVerdeSlots(30).map((slot, index) => ({
  ...slot,
  slotId: `maint_${index}`,
}));

// --- Contornos de zona (reemplazan a los antiguos labels de texto) --------
// Cada zona ahora se marca con un polígono de contorno (outline) dibujado
// sobre el plano, en vez de una etiqueta de texto. Los puntos están en
// porcentaje (top/left) relativos al contenedor del plano.
// Coordenadas exactas de cada zona (x=left, y=top, en %).
const ZONE_OUTLINES = [
  {
    id: 'reserva-conductor',
    label: 'Reserva (Con conductor)',
    color: '#1a76e0',
    // [top, left] — 3 islas dobles del centro
    points: [
      [17.5, 47.4],
      [3.2, 74.8],
      [38.6, 85.2],
      [55.5, 50.5],
      [36.2, 42.0],
      [26.2, 47.4],
      [17.5, 47.4],
    ],
  },
  {
    id: 'reserva-sin-conductor',
    label: 'Reserva (Sin conductor)',
    color: '#e0c400',
    // [top, left] — Lateral derecho (18 cajones)
    points: [
      [11.3, 80.9],
      [10.2, 83.8],
      [47.3, 91.0],
      [48.5, 87.9],
      [11.3, 80.9],
    ],
  },
  {
    id: 'mantenimiento',
    label: 'Mantenimiento',
    color: '#d32f2f',
    points: [
      [78.97, 61.94],
      [64.43, 58.55],
      [50.56, 83.42],
      [64.94, 87.72],
      [78.80, 61.94],
    ],
  },
].map((zone) => ({
  ...zone,
  pointsString: zone.points.map(([top, left]) => `${left},${top}`).join(' '),
}));

// --- Detectar si una unidad pertenece a Patio Norte ----------------------
const isPatioNorte = (u) =>
  u?.patio_norte === true ||
  u?.patio_norte === 'true' ||
  u?.patio_norte === 1 ||
  u?.patio_norte === '1';

// --- Detectar si una unidad ya fue despachada (salió de patio) ----------
const isDispatched = (u) =>
  Boolean(u?.hora_real_salida_patio && String(u.hora_real_salida_patio).trim() !== '');

// --- Detectar si una unidad debe mostrarse estacionada en el plano -------
const isUnitInBase = (u) =>
  !isPatioNorte(u) &&
  (u?.estatus === 'reserva' ||
    u?.estatus === 'mantenimiento' ||
    (u?.estatus === 'operacion' && !isDispatched(u)));

// --- Función para detectar si una unidad tiene conductor ------------------
const unitHasConductor = (u) => {
  const conductorValue = u.nombre_conductor ?? u.conductor ?? u.conductor_nombre ?? u.conductorNombre;
  if (!conductorValue) return false;
  if (typeof conductorValue === 'string') {
    const trimmed = conductorValue.trim();
    return trimmed.length > 0 && trimmed !== 'No asignado' && trimmed !== 'Sin asignar' && trimmed !== 'N/A';
  }
  if (typeof conductorValue === 'object') return true;
  if (typeof conductorValue === 'boolean') return conductorValue;
  if (typeof conductorValue === 'number') return conductorValue > 0;
  return false;
};

// --- Helper para identificar la categoría de zona en patio de una unidad ---
const getUnitCategory = (u) => {
  if (u.estatus === 'mantenimiento') return 'mantenimiento';
  return unitHasConductor(u) ? 'reserveCon' : 'reserveSin';
};

// --- Función para fusionar datos de incoming y prev, preservando campos ---
const mergeUnitData = (incoming, prev, { preserveConductorIfMissing = true } = {}) => {
  const merged = { ...incoming };
  if (prev) {
    const incomingTieneConductor = unitHasConductor(incoming);
    const prevTieneConductor = unitHasConductor(prev);

    if (incomingTieneConductor) {
      merged.nombre_conductor = incoming.nombre_conductor ?? incoming.conductor ?? incoming.conductor_nombre;
      merged.conductor = incoming.conductor ?? merged.conductor;
      merged.conductor_nombre = incoming.conductor_nombre ?? merged.conductor_nombre;
    } else if (preserveConductorIfMissing && prevTieneConductor) {
      merged.nombre_conductor = prev.nombre_conductor ?? prev.conductor ?? prev.conductor_nombre;
      merged.conductor = prev.conductor ?? merged.conductor;
      merged.conductor_nombre = prev.conductor_nombre ?? merged.conductor_nombre;
    }

    merged.tarjeton = incoming.tarjeton ?? prev.tarjeton;
    merged.ruta = incoming.ruta ?? prev.ruta;
    merged.hora_real_salida_patio = incoming.hora_real_salida_patio ?? null;
    for (const key of Object.keys(prev)) {
      if (key === 'hora_real_salida_patio') continue;
      if (!(key in merged) || merged[key] === undefined || merged[key] === null) {
        merged[key] = prev[key];
      }
    }
  }
  return merged;
};

// --- Flotas oficiales (ACOTMA) -------------------------------------------
const FLEETS = [
  { id: 'all', label: 'TODAS' },
  { id: 'urbanuss', label: 'URBANUSS' },
  { id: 'vagoneta', label: 'VAGONETA' },
  { id: 'zafiro', label: 'ZAFIRO' },
  { id: 'orion', label: 'ORION' },
];
const fleets = FLEETS;

// --- Carga inicial segura de cajones persistentes de patio ---
const getInitialPersistentSlots = () => {
  try {
    const saved = sessionStorage.getItem('acotma_patio_slots');
    if (saved) {
      const parsed = JSON.parse(saved);
      const map = new Map();
      for (const [eco, data] of Object.entries(parsed)) {
        map.set(eco, data);
      }
      return map;
    }
  } catch (_) {}
  return new Map();
};

// --- Cálculo de oscuridad ambiental según horario del día ---
// - 18:00 a 19:00: oscurece gradualmente de 0.0 a 1.0 (atardecer)
// - 19:00 a 06:00: noche plena (1.0)
// - 06:00 a 07:00: aclara gradualmente de 1.0 a 0.0 (amanecer)
// - 07:00 a 18:00: iluminación diurna estándar (0.0)
const calculateAmbientDarkness = () => {
  const now = new Date();
  const hours = now.getHours() + now.getMinutes() / 60 + now.getSeconds() / 3600;

  if (hours >= 18 && hours < 19) {
    return Math.max(0, Math.min(1, hours - 18));
  }
  if (hours >= 19 || hours < 6) {
    return 1.0;
  }
  if (hours >= 6 && hours < 7) {
    return Math.max(0, Math.min(1, 7 - hours));
  }
  return 0.0;
};

// --- Componente principal -----------------------------------------------
const PatioDashboard = () => {
  const [selectedFleet, setSelectedFleet] = useState('all');
  const [displayUnits, setDisplayUnits] = useState([]);
  const [unitSlots, setUnitSlots] = useState(new Map());
  const persistentSlotsRef = useRef(null);
  if (!persistentSlotsRef.current) {
    persistentSlotsRef.current = getInitialPersistentSlots();
  }
  const [unitDetailsCache, setUnitDetailsCache] = useState({});
  const [hoveredUnitEco, setHoveredUnitEco] = useState(null);
  const isMountedRef = useRef(true);

  const [isFullscreen, setIsFullscreen] = useState(false);
  const [controlsVisible, setControlsVisible] = useState(true);
  const hideControlsTimerRef = useRef(null);

  const planoRef = useRef(null);

  // --- Iluminación ambiental automática según hora del día ---
  const [autoDarkness, setAutoDarkness] = useState(() => calculateAmbientDarkness());

  useEffect(() => {
    isMountedRef.current = true;
    const updateAmbient = () => {
      setAutoDarkness(calculateAmbientDarkness());
    };
    updateAmbient();
    const timer = setInterval(updateAmbient, 15000);
    return () => {
      isMountedRef.current = false;
      clearInterval(timer);
      if (hideControlsTimerRef.current) clearTimeout(hideControlsTimerRef.current);
    };
  }, []);

  const effectiveDarkness = autoDarkness;
  const isNightActive = effectiveDarkness > 0.05;

  // --- Fullscreen handlers ---------------------------------------------
  useEffect(() => {
    const handleFullscreenChange = () => {
      const isFull = !!document.fullscreenElement;
      setIsFullscreen(isFull);
      if (!isFull) {
        setControlsVisible(true);
        if (hideControlsTimerRef.current) clearTimeout(hideControlsTimerRef.current);
      }
    };
    document.addEventListener('fullscreenchange', handleFullscreenChange);
    return () => document.removeEventListener('fullscreenchange', handleFullscreenChange);
  }, []);

  const handleUserActivity = () => {
    if (!isFullscreen) return;
    setControlsVisible(true);
    if (hideControlsTimerRef.current) clearTimeout(hideControlsTimerRef.current);
    hideControlsTimerRef.current = setTimeout(() => {
      setControlsVisible(false);
    }, 2500);
  };

  const toggleFullscreen = () => {
    if (!isFullscreen) {
      const el = planoRef.current;
      if (el) {
        const req = el.requestFullscreen || el.webkitRequestFullscreen || el.mozRequestFullScreen || el.msRequestFullscreen;
        if (req) {
          req.call(el).catch(() => setIsFullscreen(true));
        } else {
          setIsFullscreen(true);
        }
      }
    } else {
      const exit = document.exitFullscreen || document.webkitExitFullscreen || document.mozCancelFullScreen || document.msExitFullscreen;
      if (exit && (document.fullscreenElement || document.webkitFullscreenElement)) {
        exit.call(document).catch(() => setIsFullscreen(false));
      } else {
        setIsFullscreen(false);
      }
    }
  };

  // --- Data fetching ----------------------------------------------------
  const fetchAllUnitsData = useCallback(async () => {
    const token = localStorage.getItem('token') || sessionStorage.getItem('token');
    const fleetIds = ['urbanuss', 'vagoneta', 'zafiro', 'orion'];

    const promises = fleetIds.map(async (id) => {
      try {
        const response = await fetch(`${API_BASE}/api/unidades/listar/${id}`, {
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
        });
        if (response.ok) {
          const data = await response.json();
          return Array.isArray(data) ? data.map((u) => ({ ...u, fleetId: id })) : [];
        }
      } catch (err) {
        console.warn(`Error al obtener unidades de flota ${id}:`, err);
      }
      return [];
    });

    const results = await Promise.all(promises);
    return results.flat();
  }, []);

  const { data: allApiUnits = [], isLoading: loading, isFetchedAfterMount, refetch: forceFetchUnits } = useQuery({
    queryKey: ['unidades-patio-all'],
    queryFn: fetchAllUnitsData,
    staleTime: 0,
    refetchOnMount: 'always',
    refetchInterval: 5000,
    refetchOnWindowFocus: true,
  });

  const apiUnits = useMemo(() => {
    if (selectedFleet === 'all') return allApiUnits;
    return allApiUnits.filter((u) => u.fleetId === selectedFleet);
  }, [allApiUnits, selectedFleet]);

  const fetchUnits = () => forceFetchUnits();

  // --- Cache de detalles ----------------------------------------------
  useEffect(() => {
    if (apiUnits && apiUnits.length > 0) {
      setUnitDetailsCache((prev) => {
        const newCache = { ...prev };
        apiUnits.forEach((u) => {
          newCache[u.numero_eco] = {
            ruta: u.ruta,
            nombre_conductor: u.nombre_conductor || u.conductor || u.conductor_nombre,
            numero_tarjeton: u.tarjeton,
            estatus: u.estatus,
            falla: u.falla,
          };
        });
        return newCache;
      });
    }
  }, [apiUnits]);

  // --- Función para asignar slots 100% persistentes e inamovibles a unidades en base ---
  // Una vez que una unidad tiene cajón asignado, NUNCA se mueve de ahí mientras esté en patio.
  // Ninguna unidad cambia de lugar para dar espacio a otra.
  // Cuando una unidad sale (despachada), su cajón queda libre.
  // Cuando una unidad entra, toma un cajón libre disponible sin desplazar a nadie.
  const assignSlotsToUnits = (idleUnits) => {
    const visibleUnits = idleUnits.filter((u) => isUnitInBase(u));
    const activeEcos = new Set(visibleUnits.map((u) => u.numero_eco));

    const currentAssignments = persistentSlotsRef.current;

    // 1) Liberar únicamente cajones de unidades que ya salieron de patio
    for (const [eco] of currentAssignments) {
      if (!activeEcos.has(eco)) {
        currentAssignments.delete(eco);
      }
    }

    // 2) Identificar cajones ocupados por unidades ya estacionadas
    const occupiedSlotIds = new Set();
    const unitsNeedingSlot = [];

    for (const u of visibleUnits) {
      const eco = u.numero_eco;
      const existing = currentAssignments.get(eco);
      const isManto = u.estatus === 'mantenimiento';
      const wasManto = existing?.category === 'mantenimiento';
      const changedManto = isManto !== wasManto;

      // Si la unidad ya está estacionada y no cambió de o hacia taller:
      // MANTIENE EXACTAMENTE SU CAJÓN. No se reacomoda bajo ninguna circunstancia.
      if (existing && !changedManto) {
        occupiedSlotIds.add(existing.slotId);
      } else {
        if (existing) currentAssignments.delete(eco);
        unitsNeedingSlot.push(u);
      }
    }

    // 3) Asignar únicamente a las unidades nuevas o recién ingresadas
    // Buscan en los cajones disponibles sin desplazar a ninguna unidad ya estacionada
    unitsNeedingSlot.sort((a, b) =>
      a.numero_eco.localeCompare(b.numero_eco, undefined, { numeric: true })
    );

    let overflowIndexCounter = 0;

    for (const u of unitsNeedingSlot) {
      const isManto = u.estatus === 'mantenimiento';
      const tieneConductor = unitHasConductor(u);
      let assignedSlot = null;
      const category = isManto ? 'mantenimiento' : tieneConductor ? 'reserveCon' : 'reserveSin';

      if (isManto) {
        // Taller (zona verde)
        assignedSlot = slotsMantenimientoBase.find((s) => !occupiedSlotIds.has(s.slotId));
        if (!assignedSlot) {
          const idx = slotsMantenimientoBase.length + overflowIndexCounter;
          const extraSlots = buildZonaVerdeSlots(idx + 1);
          assignedSlot = {
            slotId: `maint_${idx}`,
            ...(extraSlots[extraSlots.length - 1] || extraSlots[0]),
          };
          overflowIndexCounter++;
        }
      } else if (tieneConductor) {
        // Con conductor: busca en las 3 islas dobles del centro
        assignedSlot = slotsReservaConConductor.find((s) => !occupiedSlotIds.has(s.slotId));
        if (!assignedSlot) {
          assignedSlot = slotsReservaSinConductor.find((s) => !occupiedSlotIds.has(s.slotId));
        }
        if (!assignedSlot) {
          while (occupiedSlotIds.has(`overflow_${overflowIndexCounter}`)) {
            overflowIndexCounter++;
          }
          assignedSlot = getDynamicOverflowSlot(overflowIndexCounter);
          overflowIndexCounter++;
        }
      } else {
        // Sin conductor: busca en la lateral derecha
        assignedSlot = slotsReservaSinConductor.find((s) => !occupiedSlotIds.has(s.slotId));
        if (!assignedSlot) {
          // Si la lateral está llena, busca en las 3 islas del centro (de abajo hacia arriba)
          assignedSlot = [...slotsReservaConConductor].reverse().find((s) => !occupiedSlotIds.has(s.slotId));
        }
        if (!assignedSlot) {
          while (occupiedSlotIds.has(`overflow_${overflowIndexCounter}`)) {
            overflowIndexCounter++;
          }
          assignedSlot = getDynamicOverflowSlot(overflowIndexCounter);
          overflowIndexCounter++;
        }
      }

      if (assignedSlot) {
        occupiedSlotIds.add(assignedSlot.slotId);
        currentAssignments.set(u.numero_eco, {
          slotId: assignedSlot.slotId,
          top: assignedSlot.top,
          left: assignedSlot.left,
          angle: assignedSlot.angle,
          category: category,
        });
      }
    }

    // Persistir en sessionStorage para que no se reacomoden ni al recargar
    try {
      const serialized = {};
      for (const [eco, data] of currentAssignments) {
        serialized[eco] = data;
      }
      sessionStorage.setItem('acotma_patio_slots', JSON.stringify(serialized));
    } catch (_) {}

    const coordsMap = new Map();
    for (const [eco, data] of currentAssignments) {
      coordsMap.set(eco, data);
    }
    return coordsMap;
  };

  // --- Memoizar clave de unidades en base para evitar recalcular slots en cada frame de animación ---
  const baseUnitsKey = useMemo(() => {
    return displayUnits
      .filter(
        (u) =>
          isUnitInBase(u) &&
          (u.transitionState === 'idle' ||
            u.transitionState === 'entering' ||
            u.transitionState === 'moving-within-base')
      )
      .map((u) => `${u.numero_eco}:${u.estatus === 'mantenimiento' ? 'maint' : 'base'}`)
      .sort()
      .join('|');
  }, [displayUnits]);

  // --- Asignar slots ANTES del paint solo cuando cambian unidades o estados en base ---
  useLayoutEffect(() => {
    const baseUnits = displayUnits.filter(
      (u) =>
        isUnitInBase(u) &&
        (u.transitionState === 'idle' ||
          u.transitionState === 'entering' ||
          u.transitionState === 'moving-within-base')
    );
    const coordsMap = assignSlotsToUnits(baseUnits);
    setUnitSlots(coordsMap);
  }, [baseUnitsKey]);

  // --- Lógica de transiciones (con preservación de campos) --------------
  const lastFleetRef = useRef(selectedFleet);
  const isFirstLoadRef = useRef(true);

  useEffect(() => {
    if (!apiUnits || apiUnits.length === 0) return;

    const isFleetChange = lastFleetRef.current !== selectedFleet;
    // Mientras no se haya recibido la primera respuesta fresca al entrar a la página,
    // tratar cualquier render previo (caché de React Query) como carga inicial sin animar saltos viejos.
    const isInitial = isFirstLoadRef.current || isFleetChange || !isFetchedAfterMount;

    if (isFetchedAfterMount && isFirstLoadRef.current) {
      isFirstLoadRef.current = false;
    }
    if (isFleetChange) {
      lastFleetRef.current = selectedFleet;
    }

    // Capturar los cajones previos (antes del cambio) y pre-asignar los cajones destino
    // de forma síncrona desde persistentSlotsRef para evitar closures desactualizados
    // y garantizar que entradas, salidas y cambios a taller usen siempre el corredor exacto del cajón.
    const prevSlotsMap = new Map(persistentSlotsRef.current);
    const incomingBaseUnits = apiUnits.filter((u) => isUnitInBase(u));
    const nextSlotsMap = assignSlotsToUnits(incomingBaseUnits);
    setUnitSlots(nextSlotsMap);

    // En carga inicial o cambio de pestaña de flota, posicionar de inmediato sin animaciones fantasma
    if (isInitial) {
      setDisplayUnits(
        incomingBaseUnits.map((incoming) => ({
          ...incoming,
          transitionState: 'idle',
          opacity: 1,
        }))
      );
      return;
    }

    setDisplayUnits((prevUnits) => {
      const nextDisplay = [];
      const incomingMap = new Map(apiUnits.map((u) => [u.numero_eco, u]));
      const prevMap = new Map(prevUnits.map((u) => [u.numero_eco, u]));

      apiUnits.forEach((incoming) => {
        const prev = prevMap.get(incoming.numero_eco);
        const inBase = isUnitInBase(incoming);

        if (!prev) {
          // Unidad nueva
          if (inBase) {
            if (isInitial) {
              nextDisplay.push({
                ...incoming,
                transitionState: 'idle',
                opacity: 1,
              });
            } else {
              const targetSlot = nextSlotsMap.get(incoming.numero_eco);
              const route = buildRouteForUnit(targetSlot, 'enter', incoming.numero_eco);
              nextDisplay.push({
                ...incoming,
                transitionState: 'entering',
                phase: 'on-route',
                opacity: 1,
                routeId: route.id,
                progress: 0,
              });
            }
          }
        } else {
          // Si ya está ejecutando animación de salida y sigue sin estar en base, preservarla para no cortarla
          if (prev.transitionState === 'exiting' && !inBase) {
            nextDisplay.push(prev);
            return;
          }

          const prevInBase = isUnitInBase(prev);

          if (prevInBase && !inBase) {
            const currentSlot = prevSlotsMap.get(prev.numero_eco) || nextSlotsMap.get(prev.numero_eco);
            const route = buildRouteForUnit(currentSlot, 'exit', prev.numero_eco);
            const endpoints = getRouteEndpoints(route.id);
            if (!endpoints) return;
            const merged = mergeUnitData(incoming, prev, { preserveConductorIfMissing: true });
            nextDisplay.push({
              ...merged,
              estatus: 'operacion',
              transitionState: 'exiting',
              phase: 'on-route',
              opacity: 1,
              routeId: route.id,
              progress: 0,
            });
          } else if (!prevInBase && inBase) {
            const merged = mergeUnitData(incoming, prev);
            const targetSlot = nextSlotsMap.get(merged.numero_eco);
            const route = buildRouteForUnit(targetSlot, 'enter', merged.numero_eco);
            nextDisplay.push({
              ...merged,
              transitionState: 'entering',
              phase: 'on-route',
              opacity: 1,
              routeId: route.id,
              progress: 0,
            });
          } else if (inBase) {
            const changedToOrFromMaintenance = (prev.estatus === 'mantenimiento') !== (incoming.estatus === 'mantenimiento');
            if (changedToOrFromMaintenance) {
              const merged = mergeUnitData(incoming, prev);
              const isMantenimiento = incoming.estatus === 'mantenimiento';
              const reserveSlot = isMantenimiento
                ? (prevSlotsMap.get(prev.numero_eco) || nextSlotsMap.get(prev.numero_eco))
                : (nextSlotsMap.get(merged.numero_eco) || prevSlotsMap.get(prev.numero_eco));
              const mantoSlot = isMantenimiento
                ? nextSlotsMap.get(merged.numero_eco)
                : prevSlotsMap.get(prev.numero_eco);
              const route = buildRouteForUnit(
                reserveSlot,
                isMantenimiento ? 'to_mantenimiento' : 'from_mantenimiento',
                prev.numero_eco,
                mantoSlot
              );
              const endpoints = getRouteEndpoints(route.id);
              if (!endpoints) return;
              nextDisplay.push({
                ...merged,
                transitionState: 'moving-within-base',
                phase: 'on-route',
                opacity: 1,
                routeId: route.id,
                progress: 0,
              });
            } else {
              let newState = prev.transitionState;
              let newPhase = prev.phase;
              let newProgress = prev.progress;
              if (prev.transitionState === 'moving-within-base' && prev.phase === 'on-route' && prev.progress >= 1) {
                newState = 'idle';
                newPhase = null;
                newProgress = undefined;
              } else if (prev.transitionState === 'entering' && prev.phase === 'on-route' && prev.progress >= 1) {
                newState = 'idle';
                newPhase = null;
                newProgress = undefined;
              }
              const merged = mergeUnitData(incoming, prev);
              nextDisplay.push({
                ...merged,
                transitionState: newState,
                phase: newPhase,
                opacity: 1,
                routeId: prev.routeId,
                progress: newProgress,
                startPos: prev.startPos,
                endPos: prev.endPos,
              });
            }
          }
        }
      });

      prevUnits.forEach((prev) => {
        if (prev.transitionState === 'exiting' && !incomingMap.has(prev.numero_eco)) {
          nextDisplay.push(prev);
        }
      });

      return nextDisplay;
    });
  }, [apiUnits, isFetchedAfterMount]);

  // --- Detección booleana de unidades activas en animación ---
  const isAnimating = useMemo(() => {
    return displayUnits.some((u) => u.phase && u.progress !== undefined && u.progress < 1);
  }, [displayUnits]);

  // --- Bucle de animación continuo a 60fps/120fps sin cancelaciones intermedias ni pausas ---
  useEffect(() => {
    if (!isAnimating) return;

    let frameId;
    let lastTime = performance.now();

    const step = (now) => {
      const dt = Math.min((now - lastTime) / 1000, 0.1);
      lastTime = now;
      // Suavidad en flujo normal (~6.0s por recorrido de salida/entrada)
      const progressDelta = dt * 0.165;

      setDisplayUnits((prev) => {
        let hasActive = false;
        const next = prev.map((u) => {
          if (!u.phase || u.progress === undefined || u.progress >= 1) return u;
          hasActive = true;
          const newProgress = Math.min(u.progress + progressDelta, 1);
          return { ...u, progress: newProgress };
        });
        return hasActive ? next : prev;
      });

      frameId = requestAnimationFrame(step);
    };

    frameId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frameId);
  }, [isAnimating]);

  // --- Cambios de fase al completar una etapa --------------------------
  useEffect(() => {
    const toProcess = displayUnits.filter((u) => u.progress >= 1 && u.phase);
    if (toProcess.length === 0) return;

    setDisplayUnits((prev) =>
      prev
        .map((u) => {
          if (u.progress < 1 || !u.phase) return u;

          if (u.phase === 'moving-to-start') {
            return {
              ...u,
              phase: 'on-route',
              progress: 0,
              startPos: null,
              endPos: null,
            };
          }

          if (u.phase === 'on-route') {
            if (u.transitionState === 'exiting') {
              return null;
            } else if (u.transitionState === 'entering' || u.transitionState === 'moving-within-base') {
              const targetSlot = unitSlots.get(u.numero_eco);
              const route = ROUTES[u.routeId];
              const lastPoint =
                route && route.points && route.points.length > 0
                  ? route.points[route.points.length - 1]
                  : null;
              const routeEnd = lastPoint ? { top: lastPoint.y, left: lastPoint.x } : null;

              if (targetSlot && routeEnd) {
                const distToEnd = Math.hypot(
                  toNum(targetSlot.left) - toNum(routeEnd.left),
                  toNum(targetSlot.top) - toNum(routeEnd.top)
                );
                if (distToEnd > 0.5) {
                  return {
                    ...u,
                    phase: 'moving-to-end',
                    progress: 0,
                    startPos: routeEnd,
                    endPos: { top: targetSlot.top, left: targetSlot.left },
                  };
                }
              }
              return {
                ...u,
                transitionState: 'idle',
                phase: null,
                progress: undefined,
                routeId: null,
                startPos: null,
                endPos: null,
              };
            }
          }

          if (u.phase === 'moving-to-end') {
            return {
              ...u,
              transitionState: 'idle',
              phase: null,
              progress: undefined,
              routeId: null,
              startPos: null,
              endPos: null,
            };
          }

          return u;
        })
        .filter(Boolean)
    );
  }, [displayUnits, unitSlots]);

  // --- Handlers de hover optimizados con useCallback --------------------
  const handleMouseEnterUnit = useCallback(
    async (eco, status) => {
      setHoveredUnitEco(eco);

      // Precarga inmediata desde los datos ya disponibles en displayUnits
      // para que el tooltip aparezca al instante sin esperar el fetch.
      const unitData = displayUnits.find((u) => u.numero_eco === eco);
      if (!unitDetailsCache[eco] && unitData) {
        setUnitDetailsCache((prev) => ({
          ...prev,
          [eco]: {
            nombre_conductor: unitData.nombre_conductor || unitData.conductor || null,
            numero_tarjeton: unitData.numero_tarjeton || unitData.tarjeton || null,
            ruta: unitData.ruta || null,
            falla: unitData.falla || unitData.motivo_estatus || null,
          },
        }));
      }

      // Fetch en background para refrescar con datos más completos si es necesario
      if (unitDetailsCache[eco] && unitDetailsCache[eco]._fetched) return;

      const token = localStorage.getItem('token') || sessionStorage.getItem('token');
      try {
        const fleetToUse = unitData?.fleetId || (selectedFleet !== 'all' ? selectedFleet : 'urbanuss');
        const response = await fetch(`${API_BASE}/api/unidades/detalle/${fleetToUse}/${eco}`, {
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
        });
        if (response.ok) {
          const data = await response.json();
          if (!isMountedRef.current) return;
          setUnitDetailsCache((prev) => ({
            ...prev,
            [eco]: {
              ...prev[eco],
              ...data,
              nombre_conductor: data.conductor || data.nombre_conductor,
              numero_tarjeton: data.tarjeton,
              _fetched: true,
            },
          }));
        }
      } catch (error) {
        console.warn('Error fetching unit details:', error);
      }
    },
    [displayUnits, unitDetailsCache, selectedFleet]
  );

  const handleMouseLeaveUnit = useCallback(() => {
    setHoveredUnitEco(null);
  }, []);

  // --- Render de una unidad usando el componente memoizado UnitPin ---
  const renderUnit = useCallback(
    (u) => {
      let coords = null;
      let angle = 0;

      if (
        (u.phase === 'moving-to-start' || u.phase === 'moving-to-end') &&
        u.startPos &&
        u.endPos
      ) {
        const pos = lerpPoint(u.startPos, u.endPos, u.progress);
        coords = { top: pos.top, left: pos.left };
        const dx = toNum(u.endPos.left) - toNum(u.startPos.left);
        const dy = toNum(u.endPos.top) - toNum(u.startPos.top);
        angle = (Math.atan2(dx, -dy) * 180) / Math.PI;
      } else if (u.phase === 'on-route' && u.routeId) {
        const route = ROUTES[u.routeId];
        if (route) {
          const pos = getPositionOnRoute(route, u.progress);
          if (pos) {
            coords = { top: pos.top, left: pos.left };
            const lookSpan = 0.025;
            let pForward = null;
            let pBackward = null;
            if (u.progress + lookSpan <= 1.0) {
              pForward = getPositionOnRoute(route, u.progress + lookSpan);
              pBackward = pos;
            } else {
              pForward = pos;
              pBackward = getPositionOnRoute(route, Math.max(0, u.progress - lookSpan));
            }
            if (pForward && pBackward) {
              const dx = toNum(pForward.left) - toNum(pBackward.left);
              const dy = toNum(pForward.top) - toNum(pBackward.top);
              if (Math.hypot(dx, dy) > 0.0001) {
                angle = (Math.atan2(dx, -dy) * 180) / Math.PI;
              }
            }
          }
        }
      } else if (u.transitionState === 'idle') {
        const slot = unitSlots.get(u.numero_eco);
        if (slot) {
          coords = slot;
          angle = slot.angle || 0;
        }
      }

      if (!coords) return null;

      return (
        <UnitPin
          key={u.numero_eco}
          unit={u}
          coords={coords}
          angle={angle}
          details={unitDetailsCache[u.numero_eco]}
          isHovered={hoveredUnitEco === u.numero_eco}
          onMouseEnter={handleMouseEnterUnit}
          onMouseLeave={handleMouseLeaveUnit}
        />
      );
    },
    [unitSlots, unitDetailsCache, hoveredUnitEco, handleMouseEnterUnit, handleMouseLeaveUnit]
  );

  // --- Estadísticas ----------------------------------------------------
  const totalFleetCount = apiUnits.length;
  const activeCount = apiUnits.filter((u) => u.estatus === 'operacion' && isDispatched(u)).length;
  const maintenanceCount = apiUnits.filter((u) => !isPatioNorte(u) && u.estatus === 'mantenimiento').length;
  const reserveCount = apiUnits.filter(
    (u) => !isPatioNorte(u) && (u.estatus === 'reserva' || (u.estatus === 'operacion' && !isDispatched(u)))
  ).length;

  return (
    <div className="patio-dashboard light-theme-base">
      <Header />
      <main className="patio-main-container">
        <section className="patio-info-banner">
          <div className="patio-title-block">
            <span className="patio-breadcrumb">Monitoreo de Patio</span>
            <h1 className="patio-heading">Monitoreo General de Unidades</h1>
            <p className="patio-subheading">
              Consulta en tiempo real de cajones de resguardo y mantenimiento.
            </p>
          </div>
          <div className="patio-stats-row">
            <div className="stat-box shadow-sm border-left-total">
              <span className="stat-label">Flota</span>
              <span className="stat-number">{totalFleetCount}</span>
            </div>
            <div className="stat-box shadow-sm border-left-operacion">
              <span className="stat-label">Operación</span>
              <span className="stat-number text-green">{activeCount}</span>
            </div>
            <div className="stat-box shadow-sm border-left-mantenimiento">
              <span className="stat-label">Mantenimiento</span>
              <span className="stat-number text-orange">{maintenanceCount}</span>
            </div>
            <div className="stat-box shadow-sm border-left-reserva">
              <span className="stat-label">Reserva</span>
              <span className="stat-number text-blue">{reserveCount}</span>
            </div>
          </div>
        </section>

        <div className="patio-viewport-centered">
          <div
            className={`plano-map-wrapper shadow-md ${isFullscreen && typeof document !== 'undefined' && !document.fullscreenElement && !document.webkitFullscreenElement ? 'ios-fullscreen' : ''} ${isNightActive ? 'is-night' : ''}`}
            ref={planoRef}
            onMouseMove={handleUserActivity}
            onTouchStart={handleUserActivity}
          >
            <PantallaCargaAcotma
              visible={loading}
              debajoHeader={true}
              mensaje="Cargando información del patio..."
              subtitulo="APLICACIÓN DE CONTROL DE TRANSPORTE MASIVO"
            />

            <div className="floating-fleet-tabs">
              {FLEETS.map((f) => (
                <button
                  key={f.id}
                  className={`fleet-tab fleet-${f.id} ${selectedFleet === f.id ? 'active' : ''}`}
                  onClick={() => setSelectedFleet(f.id)}
                >
                  {f.label}
                </button>
              ))}
            </div>

            <div className="floating-status-badge">
              <span className="online-badge pulse-green-dot" title="Patio en tiempo real"></span>

              <button className="sync-btn-icon" onClick={fetchUnits} disabled={loading} title="Actualizar patio">
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  width="20"
                  height="20"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M23 4v6h-6" />
                  <path d="M1 20v-6h6" />
                  <path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15" />
                </svg>
              </button>
            </div>

            <button
              className={`fullscreen-btn ${isFullscreen && !controlsVisible ? 'hide-in-fullscreen' : ''}`}
              onClick={toggleFullscreen}
              aria-label="Pantalla completa"
            >
              {isFullscreen ? (
                <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M8 3v3a2 2 0 0 1-2 2H3" />
                  <path d="M21 8h-3a2 2 0 0 1-2-2V3" />
                  <path d="M3 16h3a2 2 0 0 1 2 2v3" />
                  <path d="M16 21v-3a2 2 0 0 1 2-2h3" />
                </svg>
              ) : (
                <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M8 3H5a2 2 0 0 0-2 2v3" />
                  <path d="M21 8V5a2 2 0 0 0-2-2h-3" />
                  <path d="M16 21h3a2 2 0 0 0 2-2v-3" />
                  <path d="M3 16v3a2 2 0 0 0 2 2h3" />
                </svg>
              )}
            </button>

            <div className="map-scroll-area">
              <div className={`floorplan-canvas ${isNightActive ? 'ambient-night-active' : ''}`}>
                <img
                  src="/images/BOCETO PATIO.png?v=3"
                  alt="Plano del Patio"
                  className="floorplan-image"
                  style={{
                    filter: effectiveDarkness > 0
                      ? `brightness(${(1 - effectiveDarkness * 0.42).toFixed(3)}) contrast(${(1 + effectiveDarkness * 0.15).toFixed(3)}) saturate(${(1 - effectiveDarkness * 0.28).toFixed(3)}) hue-rotate(${(-effectiveDarkness * 8).toFixed(1)}deg)`
                      : undefined,
                    transition: 'filter 2s ease',
                  }}
                />

                {/* Capa de atmósfera nocturna gradual */}
                {effectiveDarkness > 0 && (
                  <div
                    className="patio-night-atmosphere"
                    style={{
                      opacity: (effectiveDarkness * 0.72).toFixed(3),
                    }}
                  />
                )}

                {/* Contornos de zona (sustituyen a los labels de texto) */}
                <svg
                  className="zone-outlines-svg"
                  viewBox="0 0 100 100"
                  preserveAspectRatio="none"
                  style={{
                    position: 'absolute',
                    top: 0,
                    left: 0,
                    width: '100%',
                    height: '100%',
                    pointerEvents: 'none',
                    overflow: 'visible',
                    opacity: 0.5,
                  }}
                >
                  {ZONE_OUTLINES.map((zone) => {
                    const pts = zone.pointsString;
                    return (
                      <g key={zone.id}>
                        {/* Contorno blanco de fondo para dar contraste sobre el plano */}
                        <polygon
                          points={pts}
                          fill="none"
                          stroke="#ffffff"
                          strokeWidth="6"
                          strokeLinejoin="round"
                          vectorEffect="non-scaling-stroke"
                          opacity="0.9"
                        />
                        {/* Contorno de color, más grueso y visible */}
                        <polygon
                          points={pts}
                          fill="none"
                          stroke={zone.color}
                          strokeWidth="3"
                          strokeLinejoin="round"
                          vectorEffect="non-scaling-stroke"
                        />
                      </g>
                    );
                  })}
                </svg>

                {displayUnits.map(renderUnit)}
              </div>
            </div>

            {/* Leyenda de colores por flota y por zona (Movida fuera del canvas para que no se oculte al hacer scroll) */}
            <div
              className="legend-box"
              style={
                isFullscreen
                  ? {
                      position: 'fixed',
                      bottom: '28px',
                      left: '28px',
                      top: 'auto',
                      right: 'auto',
                      zIndex: 2147483647,
                    }
                  : undefined
              }
            >
              <div className="legend-box-title">Tecnologias</div>
              <div className="legend-item"><span className="legend-color fleet-urbanuss"></span> Urbanuss</div>
              <div className="legend-item"><span className="legend-color fleet-zafiro"></span> Zafiro</div>
              <div className="legend-item"><span className="legend-color fleet-vagoneta"></span> Vagoneta</div>
              <div className="legend-item"><span className="legend-color fleet-orion"></span> Orion</div>

              <div className="legend-box-title" style={{ marginTop: '10px' }}>Zonas</div>
              {ZONE_OUTLINES.map((zone) => (
                <div className="legend-item" key={zone.id}>
                  <span
                    className="legend-color"
                    style={{ backgroundColor: 'transparent', border: `2px solid ${zone.color}` }}
                  ></span>
                  {zone.label}
                </div>
              ))}
            </div>
          </div>
        </div>
      </main>
    </div>
  );
};

export default PatioDashboard;