import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { resolverFestividadActiva } from './festividades';
import { TEMAS_FESTIVOS } from './temas';
import VehiculoFestivo from './VehiculoFestivo';
import './DecoracionFestiva.css';

const MEDIA_ALAS_VISIBLES = '(min-width: 1221px)';
const SELECTOR_MODALES =
  '.modal-backdrop, .modal-overlay, .ajustes-modal-overlay, [role="dialog"], .fixed.inset-0.z-50:not(.pointer-events-none), .swal2-container';

function consultarAlasVisibles() {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return true;
  }
  return window.matchMedia(MEDIA_ALAS_VISIBLES).matches;
}

/**
 * Contenedor genérico de decoraciones de temporada (overlay flotante 0px en flujo).
 * Autocontenido y reutilizable entre plataformas React (ACOTMA, SITRAC-H, etc.).
 *
 * Optimizaciones de rendimiento:
 * - Solo monta las ramas laterales en viewports >= 1221px.
 * - Pausa automáticamente todas las animaciones al hacer scroll fuera de vista,
 *   cuando la pestaña está oculta o mientras hay un modal abierto.
 * - Detecta modales sin reglas globales costosas `body:has(...)` en CSS.
 */
const DecoracionFestiva = memo(function DecoracionFestiva({
  festividad,
  anchoHeader = 1200,
  margenLogos,
  carrilTop = 22,
  zIndex = 1005,
  imagenVehiculo,
  duracionVehiculo,
  mostrarAlas = true,
  mostrarColgantesCentrales = true,
  mostrarVehiculo = true,
  className = '',
  style,
} = {}) {
  const festividadId = resolverFestividadActiva(festividad);
  const tema = festividadId ? TEMAS_FESTIVOS[festividadId] : null;
  const contenedorRef = useRef(null);
  const [alasHabilitadasPorAncho, setAlasHabilitadasPorAncho] = useState(consultarAlasVisibles);

  useEffect(() => {
    if (!tema || !mostrarAlas || typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return undefined;
    }

    const mql = window.matchMedia(MEDIA_ALAS_VISIBLES);
    const actualizarAncho = (e) => setAlasHabilitadasPorAncho(e.matches);
    setAlasHabilitadasPorAncho(mql.matches);

    if (typeof mql.addEventListener === 'function') {
      mql.addEventListener('change', actualizarAncho);
      return () => mql.removeEventListener('change', actualizarAncho);
    }

    mql.addListener(actualizarAncho);
    return () => mql.removeListener(actualizarAncho);
  }, [tema, mostrarAlas]);

  useEffect(() => {
    const el = contenedorRef.current;
    if (!tema || !el || typeof document === 'undefined') {
      return undefined;
    }

    let enViewport = true;
    let paginaVisible = !document.hidden;
    let hayModal = false;
    let rafModalId = null;

    let mutationObserver = null;
    let observandoDom = false;

    const sincronizarObservadorModales = () => {
      if (!mutationObserver || !document.body) {
        return;
      }
      const debeObservar = enViewport && paginaVisible;
      if (debeObservar && !observandoDom) {
        mutationObserver.observe(document.body, { childList: true, subtree: true });
        observandoDom = true;
      } else if (!debeObservar && observandoDom) {
        mutationObserver.disconnect();
        observandoDom = false;
      }
    };

    const aplicarEstado = () => {
      const debePausar = !enViewport || !paginaVisible || hayModal;
      el.classList.toggle('deco-festiva--pausada', debePausar);
      el.classList.toggle('deco-festiva--detras-modal', hayModal);
      sincronizarObservadorModales();
    };

    const verificarModalesAhora = () => {
      rafModalId = null;
      if (!enViewport) {
        return;
      }
      const existe = Boolean(document.querySelector(SELECTOR_MODALES));
      if (existe !== hayModal) {
        hayModal = existe;
        aplicarEstado();
      }
    };

    const programarVerificacionModales = () => {
      if (!enViewport || rafModalId !== null) {
        return;
      }
      rafModalId = window.requestAnimationFrame(verificarModalesAhora);
    };

    if (typeof window.MutationObserver === 'function') {
      mutationObserver = new window.MutationObserver(programarVerificacionModales);
    }

    // Estado inicial
    hayModal = Boolean(document.querySelector(SELECTOR_MODALES));
    aplicarEstado();

    let intersectionObserver = null;
    if (typeof window.IntersectionObserver === 'function') {
      intersectionObserver = new window.IntersectionObserver(
        (entries) => {
          const visible = entries.some((entry) => entry.isIntersecting);
          if (visible !== enViewport) {
            enViewport = visible;
            if (visible) {
              hayModal = Boolean(document.querySelector(SELECTOR_MODALES));
            }
            aplicarEstado();
          }
        },
        { rootMargin: '40px 0px', threshold: 0 }
      );
      intersectionObserver.observe(el);
    }

    const onVisibilityChange = () => {
      paginaVisible = !document.hidden;
      if (paginaVisible && enViewport) {
        hayModal = Boolean(document.querySelector(SELECTOR_MODALES));
      }
      aplicarEstado();
    };
    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      if (rafModalId !== null) {
        window.cancelAnimationFrame(rafModalId);
      }
      if (intersectionObserver) {
        intersectionObserver.disconnect();
      }
      if (mutationObserver) {
        mutationObserver.disconnect();
      }
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [tema]);

  const estilosContenedor = useMemo(() => {
    const margenCalculado =
      typeof margenLogos === 'number'
        ? Math.max(0, margenLogos)
        : Math.max(0, Math.round(anchoHeader / 2) - 35);

    return {
      '--deco-header-ancho': `${anchoHeader}px`,
      '--deco-ala-margen': `${margenCalculado}px`,
      '--deco-carril-top': `${carrilTop}px`,
      '--deco-z-index': zIndex,
      ...style,
    };
  }, [anchoHeader, margenLogos, carrilTop, zIndex, style]);

  if (!tema) {
    return null;
  }

  const { AlaLateral, ColgantesCentrales, vehiculo } = tema;
  const vehiculoConfig = vehiculo
    ? {
        ...vehiculo,
        ...(imagenVehiculo ? { imagenSrc: imagenVehiculo } : null),
        ...(typeof duracionVehiculo === 'number' ? { duracionSegundos: duracionVehiculo } : null),
      }
    : null;

  const clases = `deco-festiva deco-festiva--${tema.id}${className ? ` ${className}` : ''}`;

  return (
    <div
      ref={contenedorRef}
      className={clases}
      style={estilosContenedor}
      aria-hidden="true"
      data-festividad={tema.id}
    >
      {mostrarAlas && alasHabilitadasPorAncho && AlaLateral && (
        <>
          <div className="deco-festiva__ala deco-festiva__ala--izq">
            <AlaLateral lado="izq" />
          </div>
          <div className="deco-festiva__ala deco-festiva__ala--der">
            <AlaLateral lado="der" />
          </div>
        </>
      )}

      {mostrarColgantesCentrales && ColgantesCentrales && (
        <div className="deco-festiva__centro">
          <ColgantesCentrales />
        </div>
      )}

      {mostrarVehiculo && vehiculoConfig && <VehiculoFestivo {...vehiculoConfig} />}
    </div>
  );
});

export default DecoracionFestiva;
