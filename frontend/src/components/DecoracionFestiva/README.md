# DecoracionFestiva (ACOTMA / SITRAC-H)

Componente React **100 % autocontenido** para mostrar decoraciones festivas flotantes (`0px` en el flujo del documento, `pointer-events: none`) sobre el banner superior sin alterar estilos ni tamaños del layout existente.

No tiene dependencias externas (solo `react`), incluye sus propios SVG, estilos CSS y el asset de la unidad Urbanuss en `assets/urbanu-lateral.webp`.

## Integración en SITRAC-H (u otra app React)

1. Copia la carpeta completa `DecoracionFestiva/` dentro de `src/components/` en el proyecto destino.
2. Móntalo en la vista principal (por ejemplo, el menú post-login o el layout principal) dentro de un contenedor con `position: relative`:

```jsx
import DecoracionFestiva from './components/DecoracionFestiva';

function PaginaPrincipal() {
  return (
    <div style={{ position: 'relative' }}>
      <Header />
      <DecoracionFestiva />
      {/* Contenido de la página */}
    </div>
  );
}
```

## Ajuste al banner de SITRAC-H (props opcionales)

Si el header de SITRAC-H tiene medidas o distribución distintas a ACOTMA, ajústalo con props sin tocar el CSS:

```jsx
<DecoracionFestiva
  anchoHeader={1280}           // Ancho máximo (px) del contenedor del header (default: 1200)
  margenLogos={600}            // Distancia (px) desde el centro donde paran las ramas laterales
  carrilTop={16}               // Posición vertical (px) del autobús sobre el banner (default: 22)
  zIndex={1100}                // Debe ser mayor al z-index del header destino (default: 1005)
  imagenVehiculo="/bus.webp"   // Opcional: cambia la unidad Urbanuss incluida por defecto
  duracionVehiculo={18}        // Segundos por recorrido completo (default: 15)
  mostrarAlas={true}           // Mostrar/ocultar ramas laterales
  mostrarColgantesCentrales={true} // Ocultar si el centro del header tiene menú de navegación
  mostrarVehiculo={true}       // Mostrar/ocultar la unidad animada
/>
```

## Cómo desactivar o activar por calendario

Edita una sola línea en `DecoracionFestiva/festividades.js`:

```js
export const FESTIVIDAD_ACTIVA = null;      // Desactiva la decoración por completo
export const FESTIVIDAD_ACTIVA = 'navidad'; // Fuerza el tema navideño
export const FESTIVIDAD_ACTIVA = 'auto';    // Se activa/desactiva sola según CALENDARIO_FESTIVIDADES
```

También puedes sobreescribirlo por instancia con `<DecoracionFestiva festividad="navidad" />` o `<DecoracionFestiva festividad={null} />`.

## Cómo agregar nuevas festividades (14 de febrero, Día de Muertos, etc.)

1. Crea `temas/TemaSanValentin.jsx` (o `temas/TemaDiaMuertos.jsx`) exportando sus componentes SVG:
   - `AlaLateral` (ramas o adornos laterales)
   - `ColgantesCentrales` (adornos centrales)
   - Accesorio superior del vehículo (ej. corazones, sombrero de catrín)
   - Partícula de la estela (ej. corazones, pétalos de cempasúchil)
2. Registra el tema en `temas/index.js` dentro de `TEMAS_FESTIVOS`.
3. Actívalo en `festividades.js` cambiando `FESTIVIDAD_ACTIVA` o habilitando su rango en `CALENDARIO_FESTIVIDADES` (`habilitada: true`).
