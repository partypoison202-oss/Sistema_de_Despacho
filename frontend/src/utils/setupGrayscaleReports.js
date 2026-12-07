/**
 * Interceptor global de Escala de Grises para reportes generados en ACOTMA.
 *
 * Cuando el modo global `html.escala-grises` está activo (controlado por Administradores):
 * - PDFs generados con `jsPDF` y `jspdf-autotable`: convierte automáticamente colores vectoriales
 *   (rellenos, textos y bordes) e imágenes (logos, gráficas y capturas `html2canvas`) a escala de grises.
 * - Excel generado con `ExcelJS` y `xlsx-js-style`: convierte rellenos, fuentes, bordes,
 *   color de pestaña e imágenes embebidas a escala de grises.
 * - Impresión directa (`window.print()`): cubierta vía `@media print` en `src/index.css`.
 *
 * Cuando la escala de grises está desactivada, todos los hooks actúan como pass-through
 * sin alterar ningún reporte ni el diseño original.
 * Las capturas de cámara / fotos de perfil devuelven siempre su imagen original a color;
 * solo los reportes que insertan imágenes (`addImage`) reciben la versión en escala de grises.
 */

const MAX_CACHE_ENTRIES = 40;
const grayscaleDataUrlCache = new Map();
const grayscaleRawBase64Cache = new Map();

let canvasHookInstalled = false;
let jsPdfPatched = false;
let excelJsPatched = false;
let xlsxStylePatched = false;
let patchPromise = null;
let origToDataURL = null;

export function isGrayscaleActive() {
  return (
    typeof document !== 'undefined' &&
    document.documentElement.classList.contains('escala-grises')
  );
}

/**
 * Luminancia perceptual estándar (Rec. 601) para conversión fiel a escala de grises.
 */
export function rgbToGray(r, g, b) {
  const rn = Math.max(0, Math.min(255, Number(r) || 0));
  const gn = Math.max(0, Math.min(255, Number(g) || 0));
  const bn = Math.max(0, Math.min(255, Number(b) || 0));
  return Math.round(0.299 * rn + 0.587 * gn + 0.114 * bn);
}

function byteToHex(n) {
  return Math.max(0, Math.min(255, Math.round(n)))
    .toString(16)
    .padStart(2, '0');
}

/**
 * Convierte un color hexadecimal (#RGB, #RRGGBB, RRGGBB o AARRGGBB) a escala de grises
 * preservando prefijo `#` y canal alfa si existen.
 */
export function hexToGrayHex(input) {
  if (typeof input !== 'string') return input;
  const trimmed = input.trim();
  const hasHash = trimmed.startsWith('#');
  const hex = hasHash ? trimmed.slice(1) : trimmed;

  if (/^[0-9a-fA-F]{3}$/.test(hex)) {
    const r = parseInt(hex[0] + hex[0], 16);
    const g = parseInt(hex[1] + hex[1], 16);
    const b = parseInt(hex[2] + hex[2], 16);
    const gHex = byteToHex(rgbToGray(r, g, b));
    return `${hasHash ? '#' : ''}${gHex}${gHex}${gHex}`;
  }

  if (/^[0-9a-fA-F]{6}$/.test(hex)) {
    const r = parseInt(hex.slice(0, 2), 16);
    const g = parseInt(hex.slice(2, 4), 16);
    const b = parseInt(hex.slice(4, 6), 16);
    const gHex = byteToHex(rgbToGray(r, g, b));
    return `${hasHash ? '#' : ''}${gHex}${gHex}${gHex}`.toUpperCase();
  }

  if (/^[0-9a-fA-F]{8}$/.test(hex)) {
    const a = hex.slice(0, 2);
    const r = parseInt(hex.slice(2, 4), 16);
    const g = parseInt(hex.slice(4, 6), 16);
    const b = parseInt(hex.slice(6, 8), 16);
    const gHex = byteToHex(rgbToGray(r, g, b));
    return `${hasHash ? '#' : ''}${a}${gHex}${gHex}${gHex}`.toUpperCase();
  }

  return input;
}

/**
 * Resuelve cualquier cadena CSS de color (hex, rgb(), rgba(), o color nombrado) a `#GGGGGG`.
 */
export function cssColorToGrayHex(colorStr) {
  if (typeof colorStr !== 'string') return colorStr;
  const trimmed = colorStr.trim();
  if (!trimmed) return colorStr;

  if (/^#?[0-9a-fA-F]{3}([0-9a-fA-F]{3})?([0-9a-fA-F]{2})?$/.test(trimmed)) {
    return hexToGrayHex(trimmed);
  }

  const rgbMatch = trimmed.match(/^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)/i);
  if (rgbMatch) {
    const gHex = byteToHex(rgbToGray(rgbMatch[1], rgbMatch[2], rgbMatch[3]));
    return `#${gHex}${gHex}${gHex}`;
  }

  // Fallback para colores nombrados CSS (ej. 'red', 'navy', 'maroon') usando canvas 1x1
  if (typeof document !== 'undefined') {
    try {
      const c = document.createElement('canvas');
      c.width = 1;
      c.height = 1;
      const ctx = c.getContext('2d');
      if (ctx) {
        ctx.fillStyle = '#000000';
        ctx.fillStyle = trimmed;
        const normalized = ctx.fillStyle;
        if (normalized.startsWith('#')) {
          return hexToGrayHex(normalized);
        }
        const m = normalized.match(/^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)/i);
        if (m) {
          const gHex = byteToHex(rgbToGray(m[1], m[2], m[3]));
          return `#${gHex}${gHex}${gHex}`;
        }
      }
    } catch {
      // Devolver original si falla
    }
  }

  return colorStr;
}

/**
 * Convierte los argumentos de `jsPDF.setFillColor` / `setTextColor` / `setDrawColor` a escala de grises.
 */
export function convertJsPdfColorArgs(args) {
  if (!args || args.length === 0) return args;

  if (args.length === 1) {
    const val = args[0];
    if (typeof val === 'number') {
      return args; // Ya es escala de grises (0..255)
    }
    if (typeof val === 'string') {
      return [cssColorToGrayHex(val)];
    }
    if (Array.isArray(val)) {
      if (val.length >= 3) {
        const lum = rgbToGray(val[0], val[1], val[2]);
        return [[lum, lum, lum]];
      }
      return args;
    }
    return args;
  }

  if (args.length === 3 && typeof args[0] === 'number' && typeof args[1] === 'number' && typeof args[2] === 'number') {
    const lum = rgbToGray(args[0], args[1], args[2]);
    return [lum, lum, lum];
  }

  if (args.length === 4 && args.every((n) => typeof n === 'number')) {
    const [c, m, y, k] = args;
    // CMYK normalizado (0..1) o porcentual (0..100)
    const scale = Math.max(c, m, y, k) > 1 ? 100 : 1;
    const cn = c / scale;
    const mn = m / scale;
    const yn = y / scale;
    const kn = k / scale;
    const r = 255 * (1 - cn) * (1 - kn);
    const g = 255 * (1 - mn) * (1 - kn);
    const b = 255 * (1 - yn) * (1 - kn);
    const lum = rgbToGray(r, g, b);
    return [lum, lum, lum];
  }

  return args;
}

/**
 * Crea un canvas offscreen en escala de grises a partir de un HTMLCanvasElement o HTMLImageElement.
 */
function toGrayscaleCanvas(source) {
  if (typeof document === 'undefined' || !source) return null;
  const width = source.naturalWidth || source.width;
  const height = source.naturalHeight || source.height;
  if (!width || !height) return null;

  const off = document.createElement('canvas');
  off.width = width;
  off.height = height;
  const ctx = off.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;

  if ('filter' in ctx) {
    ctx.filter = 'grayscale(100%)';
    ctx.drawImage(source, 0, 0, width, height);
    ctx.filter = 'none';
    return off;
  }

  ctx.drawImage(source, 0, 0, width, height);
  const imgData = ctx.getImageData(0, 0, width, height);
  const data = imgData.data;
  for (let i = 0; i < data.length; i += 4) {
    const lum = Math.round(0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]);
    data[i] = lum;
    data[i + 1] = lum;
    data[i + 2] = lum;
  }
  ctx.putImageData(imgData, 0, 0);
  return off;
}

function storeInBoundedMap(map, key, value) {
  if (map.size >= MAX_CACHE_ENTRIES) {
    const firstKey = map.keys().next().value;
    if (firstKey !== undefined) {
      map.delete(firstKey);
    }
  }
  map.set(key, value);
}

/**
 * Instala un interceptor liviano en `HTMLCanvasElement.prototype.toDataURL`.
 * Siempre devuelve la imagen original a color al llamador (protegiendo fotos de cámara/perfil),
 * y guarda en caché su versión en escala de grises para que `jsPDF.addImage` y `ExcelJS.addImage`
 * la utilicen automáticamente al generar reportes cuando el modo escala de grises está activo.
 */
export function initGrayscaleCanvasInterceptor() {
  if (canvasHookInstalled || typeof HTMLCanvasElement === 'undefined') return;
  canvasHookInstalled = true;

  origToDataURL = HTMLCanvasElement.prototype.toDataURL;

  HTMLCanvasElement.prototype.toDataURL = function patchedToDataURL(...args) {
    const originalUrl = origToDataURL.apply(this, args);

    if (!isGrayscaleActive() || !originalUrl || this.width === 0 || this.height === 0) {
      return originalUrl;
    }

    try {
      const grayCanvas = toGrayscaleCanvas(this);
      if (grayCanvas) {
        const grayUrl = origToDataURL.apply(grayCanvas, args);
        if (grayUrl) {
          storeInBoundedMap(grayscaleDataUrlCache, originalUrl, grayUrl);
          const commaOrig = originalUrl.indexOf(',');
          const commaGray = grayUrl.indexOf(',');
          if (commaOrig !== -1 && commaGray !== -1) {
            storeInBoundedMap(
              grayscaleRawBase64Cache,
              originalUrl.slice(commaOrig + 1),
              grayUrl.slice(commaGray + 1)
            );
          }
        }
      }
    } catch {
      // Canvas tainted o sin soporte: mantener original sin interrumpir flujo
    }

    return originalUrl;
  };
}

function resolveGrayscaleImageData(imageData) {
  if (!imageData) return imageData;

  if (typeof imageData === 'string') {
    const cachedFull = grayscaleDataUrlCache.get(imageData);
    if (cachedFull) return cachedFull;

    const cachedRaw = grayscaleRawBase64Cache.get(imageData);
    if (cachedRaw) return cachedRaw;

    const commaIdx = imageData.indexOf(',');
    if (commaIdx !== -1) {
      const raw = imageData.slice(commaIdx + 1);
      const cachedRawFromPrefix = grayscaleRawBase64Cache.get(raw);
      if (cachedRawFromPrefix) {
        return `${imageData.slice(0, commaIdx + 1)}${cachedRawFromPrefix}`;
      }
    }
    return imageData;
  }

  if (
    (typeof HTMLCanvasElement !== 'undefined' && imageData instanceof HTMLCanvasElement) ||
    (typeof HTMLImageElement !== 'undefined' && imageData instanceof HTMLImageElement)
  ) {
    try {
      const grayCanvas = toGrayscaleCanvas(imageData);
      if (grayCanvas) return grayCanvas;
    } catch {
      return imageData;
    }
  }

  return imageData;
}

function patchJsPdfModule(jsPdfMod) {
  if (jsPdfPatched) return;
  const jsPDF = jsPdfMod?.jsPDF || jsPdfMod?.default;
  if (!jsPDF?.API?.events) return;
  jsPdfPatched = true;

  jsPDF.API.events.push([
    'initialized',
    function applyGrayscaleHooksToDoc() {
      const doc = this;
      if (doc.__acotmaGrayscalePatched) return;
      doc.__acotmaGrayscalePatched = true;

      for (const fnName of ['setFillColor', 'setTextColor', 'setDrawColor']) {
        if (typeof doc[fnName] === 'function') {
          const origFn = doc[fnName].bind(doc);
          doc[fnName] = function patchedColorFn(...args) {
            if (!isGrayscaleActive()) {
              return origFn(...args);
            }
            return origFn(...convertJsPdfColorArgs(args));
          };
        }
      }

      if (typeof doc.addImage === 'function') {
        const origAddImage = doc.addImage.bind(doc);
        doc.addImage = function patchedAddImage(imageData, ...rest) {
          if (!isGrayscaleActive()) {
            return origAddImage(imageData, ...rest);
          }

          // jsPDF admite addImage({ imageData, format, ... }) o addImage(imageData, format, ...)
          if (imageData && typeof imageData === 'object' && 'imageData' in imageData) {
            const convertedObj = {
              ...imageData,
              imageData: resolveGrayscaleImageData(imageData.imageData),
            };
            return origAddImage(convertedObj, ...rest);
          }

          return origAddImage(resolveGrayscaleImageData(imageData), ...rest);
        };
      }
    },
  ]);
}

function convertExcelJsColorObj(colorObj) {
  if (!colorObj || typeof colorObj !== 'object') return colorObj;
  if (typeof colorObj.argb === 'string') {
    return { ...colorObj, argb: hexToGrayHex(colorObj.argb) };
  }
  return colorObj;
}

export function applyGrayscaleToExcelJsWorkbook(workbook) {
  if (!workbook || !Array.isArray(workbook.worksheets)) return;

  for (const ws of workbook.worksheets) {
    if (ws?.properties?.tabColor?.argb) {
      ws.properties.tabColor = convertExcelJsColorObj(ws.properties.tabColor);
    }

    if (typeof ws.eachRow === 'function') {
      ws.eachRow({ includeEmpty: true }, (row) => {
        row.eachCell({ includeEmpty: true }, (cell) => {
          if (cell.fill && typeof cell.fill === 'object') {
            const fill = { ...cell.fill };
            let changed = false;
            if (fill.fgColor?.argb) {
              fill.fgColor = convertExcelJsColorObj(fill.fgColor);
              changed = true;
            }
            if (fill.bgColor?.argb) {
              fill.bgColor = convertExcelJsColorObj(fill.bgColor);
              changed = true;
            }
            if (Array.isArray(fill.stops)) {
              fill.stops = fill.stops.map((stop) =>
                stop?.color?.argb ? { ...stop, color: convertExcelJsColorObj(stop.color) } : stop
              );
              changed = true;
            }
            if (changed) cell.fill = fill;
          }

          if (cell.font?.color?.argb) {
            cell.font = {
              ...cell.font,
              color: convertExcelJsColorObj(cell.font.color),
            };
          }

          if (cell.border && typeof cell.border === 'object') {
            const border = { ...cell.border };
            let borderChanged = false;
            for (const side of ['top', 'bottom', 'left', 'right', 'diagonal']) {
              if (border[side]?.color?.argb) {
                border[side] = {
                  ...border[side],
                  color: convertExcelJsColorObj(border[side].color),
                };
                borderChanged = true;
              }
            }
            if (borderChanged) cell.border = border;
          }
        });
      });
    }
  }
}

function patchExcelJsModule(excelJsMod) {
  if (excelJsPatched) return;
  const ExcelJS = excelJsMod?.default || excelJsMod;
  const Workbook = ExcelJS?.Workbook;
  if (!Workbook?.prototype) return;
  excelJsPatched = true;

  if (typeof Workbook.prototype.addImage === 'function') {
    const origAddImage = Workbook.prototype.addImage;
    Workbook.prototype.addImage = function patchedExcelAddImage(image) {
      if (isGrayscaleActive() && image && typeof image === 'object' && typeof image.base64 === 'string') {
        const grayBase64 = resolveGrayscaleImageData(image.base64);
        if (grayBase64 !== image.base64) {
          return origAddImage.call(this, { ...image, base64: grayBase64 });
        }
      }
      return origAddImage.call(this, image);
    };
  }

  try {
    const sampleWb = new Workbook();
    const xlsxProto = Object.getPrototypeOf(sampleWb.xlsx);
    if (xlsxProto && typeof xlsxProto.writeBuffer === 'function') {
      const origWriteBuffer = xlsxProto.writeBuffer;
      xlsxProto.writeBuffer = function patchedWriteBuffer(...args) {
        if (isGrayscaleActive() && this.workbook) {
          applyGrayscaleToExcelJsWorkbook(this.workbook);
        }
        return origWriteBuffer.apply(this, args);
      };
    }
  } catch {
    // Silencioso si el prototipo no es extensible
  }
}

export function applyGrayscaleToSheetJsWorkbook(wb) {
  if (!wb || !wb.Sheets || !Array.isArray(wb.SheetNames)) return;

  for (const sheetName of wb.SheetNames) {
    const sheet = wb.Sheets[sheetName];
    if (!sheet || typeof sheet !== 'object') continue;

    for (const key of Object.keys(sheet)) {
      if (key.startsWith('!')) continue;
      const cell = sheet[key];
      if (!cell || typeof cell !== 'object' || !cell.s) continue;

      const style = cell.s;
      if (style.fill) {
        if (typeof style.fill.fgColor?.rgb === 'string') {
          style.fill.fgColor.rgb = hexToGrayHex(style.fill.fgColor.rgb);
        }
        if (typeof style.fill.bgColor?.rgb === 'string') {
          style.fill.bgColor.rgb = hexToGrayHex(style.fill.bgColor.rgb);
        }
      }
      if (typeof style.font?.color?.rgb === 'string') {
        style.font.color.rgb = hexToGrayHex(style.font.color.rgb);
      }
      if (style.border && typeof style.border === 'object') {
        for (const side of ['top', 'bottom', 'left', 'right', 'diagonal']) {
          if (typeof style.border[side]?.color?.rgb === 'string') {
            style.border[side].color.rgb = hexToGrayHex(style.border[side].color.rgb);
          }
        }
      }
    }
  }
}

function patchXlsxStyleModule(xlsxMod) {
  if (xlsxStylePatched) return;
  const XLSX = xlsxMod?.default || xlsxMod;
  if (!XLSX || typeof XLSX.writeFile !== 'function') return;
  xlsxStylePatched = true;

  const origWriteFile = XLSX.writeFile;
  XLSX.writeFile = function patchedWriteFile(wb, ...rest) {
    if (isGrayscaleActive()) {
      applyGrayscaleToSheetJsWorkbook(wb);
    }
    return origWriteFile.call(this, wb, ...rest);
  };

  if (typeof XLSX.write === 'function') {
    const origWrite = XLSX.write;
    XLSX.write = function patchedWrite(wb, ...rest) {
      if (isGrayscaleActive()) {
        applyGrayscaleToSheetJsWorkbook(wb);
      }
      return origWrite.call(this, wb, ...rest);
    };
  }
}

/**
 * Carga bajo demanda y conecta los hooks de escala de grises para las librerías de reportes.
 * Solo se invoca cuando el modo escala de grises está activo, evitando cargar librerías
 * pesadas en el arranque normal del sistema.
 */
export function ensureGrayscaleReportHooks() {
  initGrayscaleCanvasInterceptor();

  if (jsPdfPatched && excelJsPatched && xlsxStylePatched) {
    return Promise.resolve();
  }

  if (!patchPromise) {
    patchPromise = Promise.allSettled([
      import('jspdf').then(patchJsPdfModule),
      import('exceljs').then(patchExcelJsModule),
      import('xlsx-js-style').then(patchXlsxStyleModule),
    ]).finally(() => {
      if (!(jsPdfPatched && excelJsPatched && xlsxStylePatched)) {
        patchPromise = null;
      }
    });
  }

  return patchPromise;
}
