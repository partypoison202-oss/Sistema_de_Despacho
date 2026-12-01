// config/patioRoutes.js
// Rutas calibradas según las calles y pasillos reales de circulación del patio (ACOTMA).
// Trazados optimizados con tramos rectos matemáticamente colineales (sin zigzag ni desvíos) y curvas continuas.
// Las unidades circulan exclusivamente por los pasillos entre islas y calzadas perimetrales,
// convergiendo en la calzada asfaltada hacia la salida a Carretera Téllez sin pasar encima de otros autobuses.

const toNum = (v) => (typeof v === 'string' ? Number.parseFloat(v) : v);

// ---------------------------------------------------------------------------
// Trazados calibrados oficiales (salida recta hacia Carretera Téllez)
// ---------------------------------------------------------------------------

// Isla 1 Sección A (55 puntos): Curva perimetral norte hacia la salida (suavizada sin zigzag)
const RUTA_ISLA1_SECCION_A = [
  { x: '50.10%', y: '18.80%' },
  { x: '49.07%', y: '18.72%' },
  { x: '48.43%', y: '18.85%' },
  { x: '47.89%', y: '19.18%' },
  { x: '47.55%', y: '19.74%' },
  { x: '47.38%', y: '20.47%' },
  { x: '47.35%', y: '21.31%' },
  { x: '47.40%', y: '22.19%' },
  { x: '47.47%', y: '23.08%' },
  { x: '47.53%', y: '23.97%' },
  { x: '47.55%', y: '24.85%' },
  { x: '47.51%', y: '25.73%' },
  { x: '47.37%', y: '26.60%' },
  { x: '47.15%', y: '27.47%' },
  { x: '46.83%', y: '28.33%' },
  { x: '46.43%', y: '29.16%' },
  { x: '45.96%', y: '29.98%' },
  { x: '45.43%', y: '30.78%' },
  { x: '44.87%', y: '31.60%' },
  { x: '44.28%', y: '32.42%' },
  { x: '43.70%', y: '33.23%' },
  { x: '43.11%', y: '34.02%' },
  { x: '42.51%', y: '34.72%' },
  { x: '41.89%', y: '35.27%' },
  { x: '41.22%', y: '35.62%' },
  { x: '40.50%', y: '35.71%' },
  { x: '39.75%', y: '35.53%' },
  { x: '38.97%', y: '35.13%' },
  { x: '38.17%', y: '34.54%' },
  { x: '37.46%', y: '33.92%' },
  { x: '36.50%', y: '33.00%' },
  { x: '35.81%', y: '32.08%' },
  { x: '35.12%', y: '31.17%' },
  { x: '34.44%', y: '30.25%' },
  { x: '33.75%', y: '29.33%' },
  { x: '33.06%', y: '28.42%' },
  { x: '32.38%', y: '27.50%' },
  { x: '31.69%', y: '26.58%' },
  { x: '31.00%', y: '25.67%' },
  { x: '30.31%', y: '24.75%' },
  { x: '29.62%', y: '23.83%' },
  { x: '28.94%', y: '22.92%' },
  { x: '28.25%', y: '22.00%' },
  { x: '27.56%', y: '21.08%' },
  { x: '26.88%', y: '20.17%' },
  { x: '26.19%', y: '19.25%' },
  { x: '25.50%', y: '18.33%' },
  { x: '24.81%', y: '17.42%' },
  { x: '24.12%', y: '16.50%' },
  { x: '23.44%', y: '15.58%' },
  { x: '22.75%', y: '14.67%' },
  { x: '22.06%', y: '13.75%' },
  { x: '21.38%', y: '12.83%' },
  { x: '20.69%', y: '11.92%' },
  { x: '20.00%', y: '11.00%' },
];

// Isla 1 Sección B (49 puntos): Salida por pasillo intermedio Isla 1-2 hacia la calzada (tramos rectos alineados)
const RUTA_ISLA1_SECCION_B = [
  { x: '51.30%', y: '24.40%' },
  { x: '50.59%', y: '26.16%' },
  { x: '50.05%', y: '27.28%' },
  { x: '49.43%', y: '28.33%' },
  { x: '48.82%', y: '29.15%' },
  { x: '48.19%', y: '29.85%' },
  { x: '47.56%', y: '30.46%' },
  { x: '46.94%', y: '31.02%' },
  { x: '46.31%', y: '31.55%' },
  { x: '45.68%', y: '32.06%' },
  { x: '45.05%', y: '32.55%' },
  { x: '44.44%', y: '33.05%' },
  { x: '43.86%', y: '33.57%' },
  { x: '43.30%', y: '34.11%' },
  { x: '42.77%', y: '34.65%' },
  { x: '42.25%', y: '35.16%' },
  { x: '41.70%', y: '35.57%' },
  { x: '41.12%', y: '35.84%' },
  { x: '40.49%', y: '35.92%' },
  { x: '39.82%', y: '35.79%' },
  { x: '39.14%', y: '35.47%' },
  { x: '38.48%', y: '35.01%' },
  { x: '37.82%', y: '34.42%' },
  { x: '37.25%', y: '33.84%' },
  { x: '36.50%', y: '33.00%' },
  { x: '35.81%', y: '32.08%' },
  { x: '35.12%', y: '31.17%' },
  { x: '34.44%', y: '30.25%' },
  { x: '33.75%', y: '29.33%' },
  { x: '33.06%', y: '28.42%' },
  { x: '32.38%', y: '27.50%' },
  { x: '31.69%', y: '26.58%' },
  { x: '31.00%', y: '25.67%' },
  { x: '30.31%', y: '24.75%' },
  { x: '29.62%', y: '23.83%' },
  { x: '28.94%', y: '22.92%' },
  { x: '28.25%', y: '22.00%' },
  { x: '27.56%', y: '21.08%' },
  { x: '26.88%', y: '20.17%' },
  { x: '26.19%', y: '19.25%' },
  { x: '25.50%', y: '18.33%' },
  { x: '24.81%', y: '17.42%' },
  { x: '24.12%', y: '16.50%' },
  { x: '23.44%', y: '15.58%' },
  { x: '22.75%', y: '14.67%' },
  { x: '22.06%', y: '13.75%' },
  { x: '21.38%', y: '12.83%' },
  { x: '20.69%', y: '11.92%' },
  { x: '20.00%', y: '11.00%' },
];

// Isla 2 Sección A (39 puntos): Pasillo norte Isla 2 hacia la calzada asfaltada (tramos rectos alineados)
const RUTA_ISLA2_SECCION_A = [
  { x: '45.80%', y: '35.80%' },
  { x: '44.83%', y: '35.26%' },
  { x: '44.18%', y: '35.07%' },
  { x: '43.53%', y: '35.07%' },
  { x: '42.95%', y: '35.30%' },
  { x: '42.39%', y: '35.63%' },
  { x: '41.81%', y: '35.95%' },
  { x: '41.21%', y: '36.16%' },
  { x: '40.58%', y: '36.19%' },
  { x: '39.92%', y: '36.03%' },
  { x: '39.26%', y: '35.68%' },
  { x: '38.60%', y: '35.19%' },
  { x: '37.93%', y: '34.56%' },
  { x: '37.33%', y: '33.93%' },
  { x: '36.50%', y: '33.00%' },
  { x: '35.81%', y: '32.08%' },
  { x: '35.12%', y: '31.17%' },
  { x: '34.44%', y: '30.25%' },
  { x: '33.75%', y: '29.33%' },
  { x: '33.06%', y: '28.42%' },
  { x: '32.38%', y: '27.50%' },
  { x: '31.69%', y: '26.58%' },
  { x: '31.00%', y: '25.67%' },
  { x: '30.31%', y: '24.75%' },
  { x: '29.62%', y: '23.83%' },
  { x: '28.94%', y: '22.92%' },
  { x: '28.25%', y: '22.00%' },
  { x: '27.56%', y: '21.08%' },
  { x: '26.88%', y: '20.17%' },
  { x: '26.19%', y: '19.25%' },
  { x: '25.50%', y: '18.33%' },
  { x: '24.81%', y: '17.42%' },
  { x: '24.12%', y: '16.50%' },
  { x: '23.44%', y: '15.58%' },
  { x: '22.75%', y: '14.67%' },
  { x: '22.06%', y: '13.75%' },
  { x: '21.38%', y: '12.83%' },
  { x: '20.69%', y: '11.92%' },
  { x: '20.00%', y: '11.00%' },
];

// Isla 2 Sección B (43 puntos): Pasillo intermedio Isla 2-3 hacia la calzada (tramos rectos alineados)
const RUTA_ISLA2_SECCION_B = [
  { x: '47.40%', y: '41.20%' },
  { x: '46.49%', y: '42.66%' },
  { x: '45.83%', y: '43.42%' },
  { x: '45.11%', y: '43.91%' },
  { x: '44.43%', y: '43.96%' },
  { x: '43.78%', y: '43.68%' },
  { x: '43.15%', y: '43.15%' },
  { x: '42.55%', y: '42.46%' },
  { x: '41.97%', y: '41.68%' },
  { x: '41.41%', y: '40.86%' },
  { x: '40.86%', y: '40.00%' },
  { x: '40.33%', y: '39.12%' },
  { x: '39.80%', y: '38.24%' },
  { x: '39.27%', y: '37.36%' },
  { x: '38.74%', y: '36.50%' },
  { x: '38.21%', y: '35.66%' },
  { x: '37.67%', y: '34.82%' },
  { x: '37.17%', y: '34.05%' },
  { x: '36.50%', y: '33.00%' },
  { x: '35.81%', y: '32.08%' },
  { x: '35.12%', y: '31.17%' },
  { x: '34.44%', y: '30.25%' },
  { x: '33.75%', y: '29.33%' },
  { x: '33.06%', y: '28.42%' },
  { x: '32.38%', y: '27.50%' },
  { x: '31.69%', y: '26.58%' },
  { x: '31.00%', y: '25.67%' },
  { x: '30.31%', y: '24.75%' },
  { x: '29.62%', y: '23.83%' },
  { x: '28.94%', y: '22.92%' },
  { x: '28.25%', y: '22.00%' },
  { x: '27.56%', y: '21.08%' },
  { x: '26.88%', y: '20.17%' },
  { x: '26.19%', y: '19.25%' },
  { x: '25.50%', y: '18.33%' },
  { x: '24.81%', y: '17.42%' },
  { x: '24.12%', y: '16.50%' },
  { x: '23.44%', y: '15.58%' },
  { x: '22.75%', y: '14.67%' },
  { x: '22.06%', y: '13.75%' },
  { x: '21.38%', y: '12.83%' },
  { x: '20.69%', y: '11.92%' },
  { x: '20.00%', y: '11.00%' },
];

// Isla 3 Sección A (45 puntos): Pasillo norte Isla 3 hacia la curva principal (tramos rectos alineados)
const RUTA_ISLA3_SECCION_A = [
  { x: '50.90%', y: '47.20%' },
  { x: '49.20%', y: '46.66%' },
  { x: '48.09%', y: '46.30%' },
  { x: '46.99%', y: '45.92%' },
  { x: '46.08%', y: '45.53%' },
  { x: '45.27%', y: '45.10%' },
  { x: '44.55%', y: '44.58%' },
  { x: '43.88%', y: '43.96%' },
  { x: '43.24%', y: '43.27%' },
  { x: '42.63%', y: '42.50%' },
  { x: '42.04%', y: '41.69%' },
  { x: '41.49%', y: '40.86%' },
  { x: '40.95%', y: '40.00%' },
  { x: '40.43%', y: '39.14%' },
  { x: '39.91%', y: '38.28%' },
  { x: '39.39%', y: '37.42%' },
  { x: '38.85%', y: '36.56%' },
  { x: '38.31%', y: '35.71%' },
  { x: '37.74%', y: '34.85%' },
  { x: '37.22%', y: '34.06%' },
  { x: '36.50%', y: '33.00%' },
  { x: '35.81%', y: '32.08%' },
  { x: '35.12%', y: '31.17%' },
  { x: '34.44%', y: '30.25%' },
  { x: '33.75%', y: '29.33%' },
  { x: '33.06%', y: '28.42%' },
  { x: '32.38%', y: '27.50%' },
  { x: '31.69%', y: '26.58%' },
  { x: '31.00%', y: '25.67%' },
  { x: '30.31%', y: '24.75%' },
  { x: '29.62%', y: '23.83%' },
  { x: '28.94%', y: '22.92%' },
  { x: '28.25%', y: '22.00%' },
  { x: '27.56%', y: '21.08%' },
  { x: '26.88%', y: '20.17%' },
  { x: '26.19%', y: '19.25%' },
  { x: '25.50%', y: '18.33%' },
  { x: '24.81%', y: '17.42%' },
  { x: '24.12%', y: '16.50%' },
  { x: '23.44%', y: '15.58%' },
  { x: '22.75%', y: '14.67%' },
  { x: '22.06%', y: '13.75%' },
  { x: '21.38%', y: '12.83%' },
  { x: '20.69%', y: '11.92%' },
  { x: '20.00%', y: '11.00%' },
];

// Isla 3 Sección B (52 puntos): Curva sur Isla 3 por la calzada principal (tramos rectos alineados)
const RUTA_ISLA3_SECCION_B = [
  { x: '52.20%', y: '52.50%' },
  { x: '51.45%', y: '54.07%' },
  { x: '50.89%', y: '54.87%' },
  { x: '50.27%', y: '55.36%' },
  { x: '49.66%', y: '55.36%' },
  { x: '49.05%', y: '54.98%' },
  { x: '48.47%', y: '54.33%' },
  { x: '47.91%', y: '53.50%' },
  { x: '47.39%', y: '52.58%' },
  { x: '46.89%', y: '51.59%' },
  { x: '46.42%', y: '50.55%' },
  { x: '45.96%', y: '49.47%' },
  { x: '45.50%', y: '48.36%' },
  { x: '45.03%', y: '47.23%' },
  { x: '44.54%', y: '46.12%' },
  { x: '44.02%', y: '45.03%' },
  { x: '43.45%', y: '43.99%' },
  { x: '42.86%', y: '42.98%' },
  { x: '42.24%', y: '41.99%' },
  { x: '41.62%', y: '41.00%' },
  { x: '40.99%', y: '40.02%' },
  { x: '40.38%', y: '39.04%' },
  { x: '39.76%', y: '38.05%' },
  { x: '39.15%', y: '37.06%' },
  { x: '38.54%', y: '36.09%' },
  { x: '37.90%', y: '35.10%' },
  { x: '37.31%', y: '34.21%' },
  { x: '36.50%', y: '33.00%' },
  { x: '35.81%', y: '32.08%' },
  { x: '35.12%', y: '31.17%' },
  { x: '34.44%', y: '30.25%' },
  { x: '33.75%', y: '29.33%' },
  { x: '33.06%', y: '28.42%' },
  { x: '32.38%', y: '27.50%' },
  { x: '31.69%', y: '26.58%' },
  { x: '31.00%', y: '25.67%' },
  { x: '30.31%', y: '24.75%' },
  { x: '29.62%', y: '23.83%' },
  { x: '28.94%', y: '22.92%' },
  { x: '28.25%', y: '22.00%' },
  { x: '27.56%', y: '21.08%' },
  { x: '26.88%', y: '20.17%' },
  { x: '26.19%', y: '19.25%' },
  { x: '25.50%', y: '18.33%' },
  { x: '24.81%', y: '17.42%' },
  { x: '24.12%', y: '16.50%' },
  { x: '23.44%', y: '15.58%' },
  { x: '22.75%', y: '14.67%' },
  { x: '22.06%', y: '13.75%' },
  { x: '21.38%', y: '12.83%' },
  { x: '20.69%', y: '11.92%' },
  { x: '20.00%', y: '11.00%' },
];

// Isla 4 - Lateral Este (90 puntos): Salida por calle perimetral este/sur recta hacia la calzada (tramos rectos alineados)
const RUTA_ISLA4 = [
  { x: '86.00%', y: '40.00%' },
  { x: '86.03%', y: '41.16%' },
  { x: '86.06%', y: '42.32%' },
  { x: '86.10%', y: '43.48%' },
  { x: '86.13%', y: '44.64%' },
  { x: '85.09%', y: '45.08%' },
  { x: '84.05%', y: '45.53%' },
  { x: '83.01%', y: '45.97%' },
  { x: '81.97%', y: '46.41%' },
  { x: '80.94%', y: '46.86%' },
  { x: '79.90%', y: '47.30%' },
  { x: '78.86%', y: '47.74%' },
  { x: '77.82%', y: '48.19%' },
  { x: '76.78%', y: '48.63%' },
  { x: '75.74%', y: '49.07%' },
  { x: '74.70%', y: '49.52%' },
  { x: '73.66%', y: '49.96%' },
  { x: '72.62%', y: '50.40%' },
  { x: '71.58%', y: '50.85%' },
  { x: '70.55%', y: '51.29%' },
  { x: '69.51%', y: '51.74%' },
  { x: '68.47%', y: '52.18%' },
  { x: '67.43%', y: '52.62%' },
  { x: '66.39%', y: '53.07%' },
  { x: '65.35%', y: '53.51%' },
  { x: '64.31%', y: '53.95%' },
  { x: '63.27%', y: '54.40%' },
  { x: '62.23%', y: '54.84%' },
  { x: '61.19%', y: '55.28%' },
  { x: '60.16%', y: '55.73%' },
  { x: '59.12%', y: '56.17%' },
  { x: '58.08%', y: '56.61%' },
  { x: '57.04%', y: '57.06%' },
  { x: '56.00%', y: '57.50%' },
  { x: '55.27%', y: '57.67%' },
  { x: '54.68%', y: '57.77%' },
  { x: '53.97%', y: '57.83%' },
  { x: '53.20%', y: '57.81%' },
  { x: '52.39%', y: '57.67%' },
  { x: '51.58%', y: '57.38%' },
  { x: '50.78%', y: '56.92%' },
  { x: '50.02%', y: '56.30%' },
  { x: '49.30%', y: '55.55%' },
  { x: '48.63%', y: '54.69%' },
  { x: '48.00%', y: '53.76%' },
  { x: '47.42%', y: '52.77%' },
  { x: '46.88%', y: '51.74%' },
  { x: '46.37%', y: '50.67%' },
  { x: '45.89%', y: '49.57%' },
  { x: '45.43%', y: '48.45%' },
  { x: '44.98%', y: '47.33%' },
  { x: '44.51%', y: '46.22%' },
  { x: '44.01%', y: '45.14%' },
  { x: '43.46%', y: '44.09%' },
  { x: '42.89%', y: '43.08%' },
  { x: '42.28%', y: '42.12%' },
  { x: '41.67%', y: '41.18%' },
  { x: '41.06%', y: '40.25%' },
  { x: '40.47%', y: '39.33%' },
  { x: '39.90%', y: '38.40%' },
  { x: '39.34%', y: '37.46%' },
  { x: '38.78%', y: '36.52%' },
  { x: '38.23%', y: '35.62%' },
  { x: '37.67%', y: '34.75%' },
  { x: '37.17%', y: '33.99%' },
  { x: '36.50%', y: '33.00%' },
  { x: '35.81%', y: '32.08%' },
  { x: '35.12%', y: '31.17%' },
  { x: '34.44%', y: '30.25%' },
  { x: '33.75%', y: '29.33%' },
  { x: '33.06%', y: '28.42%' },
  { x: '32.38%', y: '27.50%' },
  { x: '31.69%', y: '26.58%' },
  { x: '31.00%', y: '25.67%' },
  { x: '30.31%', y: '24.75%' },
  { x: '29.62%', y: '23.83%' },
  { x: '28.94%', y: '22.92%' },
  { x: '28.25%', y: '22.00%' },
  { x: '27.56%', y: '21.08%' },
  { x: '26.88%', y: '20.17%' },
  { x: '26.19%', y: '19.25%' },
  { x: '25.50%', y: '18.33%' },
  { x: '24.81%', y: '17.42%' },
  { x: '24.12%', y: '16.50%' },
  { x: '23.44%', y: '15.58%' },
  { x: '22.75%', y: '14.67%' },
  { x: '22.06%', y: '13.75%' },
  { x: '21.38%', y: '12.83%' },
  { x: '20.69%', y: '11.92%' },
  { x: '20.00%', y: '11.00%' },
];

// Isla 5 - Taller / Mantenimiento (53 puntos): Salida recta por la calzada central hacia la salida (tramos rectos alineados)
const RUTA_ISLA5 = [
  { x: '59.57%', y: '62.24%' },
  { x: '58.60%', y: '61.92%' },
  { x: '57.86%', y: '61.70%' },
  { x: '57.02%', y: '61.44%' },
  { x: '56.18%', y: '61.19%' },
  { x: '55.33%', y: '60.92%' },
  { x: '54.49%', y: '60.61%' },
  { x: '53.67%', y: '60.22%' },
  { x: '52.95%', y: '59.82%' },
  { x: '52.00%', y: '59.19%' },
  { x: '51.18%', y: '57.81%' },
  { x: '50.37%', y: '56.43%' },
  { x: '49.55%', y: '55.05%' },
  { x: '48.74%', y: '53.68%' },
  { x: '47.92%', y: '52.30%' },
  { x: '47.11%', y: '50.92%' },
  { x: '46.29%', y: '49.54%' },
  { x: '45.47%', y: '48.16%' },
  { x: '44.66%', y: '46.78%' },
  { x: '43.84%', y: '45.41%' },
  { x: '43.03%', y: '44.03%' },
  { x: '42.21%', y: '42.65%' },
  { x: '41.39%', y: '41.27%' },
  { x: '40.58%', y: '39.89%' },
  { x: '39.76%', y: '38.51%' },
  { x: '38.95%', y: '37.14%' },
  { x: '38.13%', y: '35.76%' },
  { x: '37.32%', y: '34.38%' },
  { x: '36.50%', y: '33.00%' },
  { x: '35.81%', y: '32.08%' },
  { x: '35.12%', y: '31.17%' },
  { x: '34.44%', y: '30.25%' },
  { x: '33.75%', y: '29.33%' },
  { x: '33.06%', y: '28.42%' },
  { x: '32.38%', y: '27.50%' },
  { x: '31.69%', y: '26.58%' },
  { x: '31.00%', y: '25.67%' },
  { x: '30.31%', y: '24.75%' },
  { x: '29.62%', y: '23.83%' },
  { x: '28.94%', y: '22.92%' },
  { x: '28.25%', y: '22.00%' },
  { x: '27.56%', y: '21.08%' },
  { x: '26.88%', y: '20.17%' },
  { x: '26.19%', y: '19.25%' },
  { x: '25.50%', y: '18.33%' },
  { x: '24.81%', y: '17.42%' },
  { x: '24.12%', y: '16.50%' },
  { x: '23.44%', y: '15.58%' },
  { x: '22.75%', y: '14.67%' },
  { x: '22.06%', y: '13.75%' },
  { x: '21.38%', y: '12.83%' },
  { x: '20.69%', y: '11.92%' },
  { x: '20.00%', y: '11.00%' },
];

// ---------------------------------------------------------------------------
// Definición geométrica de pasillos de circulación y zonas de salida
// Cada fila de cajones tiene asignado su pasillo despejado (sin unidades estacionadas),
// evitando que los vehículos circulen encima de otros autobuses al salir de su lugar.
// ---------------------------------------------------------------------------
const SECTIONS_DEF = {
  isla1A_norte: {
    slotStart: { x: 73.60, y: 5.90 }, slotEnd: { x: 50.10, y: 18.80 },
    aisleStart: { x: 72.80, y: 3.60 }, aisleEnd: { x: 48.50, y: 16.50 },
    connector: [],
    curveSlice: 3,
    curveKey: 'RUTA_ISLA1_SECCION_A',
  },
  isla1B_pasillo: {
    slotStart: { x: 75.30, y: 10.80 }, slotEnd: { x: 51.30, y: 24.40 },
    aisleStart: { x: 76.00, y: 14.50 }, aisleEnd: { x: 49.40, y: 28.30 },
    connector: [],
    curveSlice: 3,
    curveKey: 'RUTA_ISLA1_SECCION_B',
  },
  isla2A_norte: {
    slotStart: { x: 77.20, y: 18.20 }, slotEnd: { x: 45.80, y: 35.80 },
    aisleStart: { x: 76.00, y: 14.50 }, aisleEnd: { x: 47.50, y: 29.50 },
    connector: [{ x: '45.80%', y: '32.50%' }],
    curveSlice: 1,
    curveKey: 'RUTA_ISLA2_SECCION_A',
  },
  isla2B_sur: {
    slotStart: { x: 78.80, y: 23.60 }, slotEnd: { x: 47.40, y: 41.20 },
    aisleStart: { x: 79.50, y: 27.20 }, aisleEnd: { x: 47.40, y: 41.20 },
    connector: [],
    curveSlice: 0,
    curveKey: 'RUTA_ISLA2_SECCION_B',
  },
  isla3A_norte: {
    slotStart: { x: 80.80, y: 30.80 }, slotEnd: { x: 50.90, y: 47.20 },
    aisleStart: { x: 79.50, y: 27.20 }, aisleEnd: { x: 48.00, y: 44.00 },
    connector: [],
    curveSlice: 2,
    curveKey: 'RUTA_ISLA3_SECCION_A',
  },
  isla3B_sur: {
    slotStart: { x: 82.50, y: 36.30 }, slotEnd: { x: 52.20, y: 52.50 },
    aisleStart: { x: 83.50, y: 40.00 }, aisleEnd: { x: 52.00, y: 53.50 },
    connector: [],
    curveSlice: 1,
    curveKey: 'RUTA_ISLA3_SECCION_B',
  },
  lateral: {
    slotStart: { x: 82.80, y: 12.10 }, slotEnd: { x: 89.60, y: 46.20 },
    aisleStart: { x: 80.00, y: 12.00 }, aisleEnd: { x: 85.50, y: 40.00 },
    connector: [],
    curveSlice: 0,
    curveKey: 'RUTA_ISLA4',
  },
};

const buildAisleFullPoints = (sec) => {
  const aisleDist = Math.hypot(sec.aisleEnd.x - sec.aisleStart.x, sec.aisleEnd.y - sec.aisleStart.y);
  const steps = Math.max(2, Math.round(aisleDist / 1.5));
  const pts = [];
  for (let i = 0; i <= steps; i++) {
    const u = i / steps;
    pts.push({
      x: `${(sec.aisleStart.x + u * (sec.aisleEnd.x - sec.aisleStart.x)).toFixed(2)}%`,
      y: `${(sec.aisleStart.y + u * (sec.aisleEnd.y - sec.aisleStart.y)).toFixed(2)}%`,
    });
  }
  return pts;
};

export const CORREDORES = {
  // Isla 1 Fila A (con_0..con_18): Pasillo norte despejado + Curva RUTA_ISLA1_SECCION_A
  isla1A_norte: [
    ...buildAisleFullPoints(SECTIONS_DEF.isla1A_norte),
    ...RUTA_ISLA1_SECCION_A.slice(SECTIONS_DEF.isla1A_norte.curveSlice),
  ],

  // Isla 1 Fila B (con_19..con_37): Pasillo intermedio Isla 1-2 + Curva RUTA_ISLA1_SECCION_B
  isla1B_pasillo: [
    ...buildAisleFullPoints(SECTIONS_DEF.isla1B_pasillo),
    ...RUTA_ISLA1_SECCION_B.slice(SECTIONS_DEF.isla1B_pasillo.curveSlice),
  ],

  // Isla 2 Fila A (con_38..con_62): Pasillo intermedio Isla 1-2 + Conector + Curva RUTA_ISLA2_SECCION_A
  isla2A_norte: [
    ...buildAisleFullPoints(SECTIONS_DEF.isla2A_norte),
    ...(SECTIONS_DEF.isla2A_norte.connector || []),
    ...RUTA_ISLA2_SECCION_A.slice(SECTIONS_DEF.isla2A_norte.curveSlice),
  ],

  // Isla 2 Fila B (con_63..con_87): Pasillo intermedio Isla 2-3 + Curva RUTA_ISLA2_SECCION_B
  isla2B_sur: [
    ...buildAisleFullPoints(SECTIONS_DEF.isla2B_sur),
    ...RUTA_ISLA2_SECCION_B.slice(SECTIONS_DEF.isla2B_sur.curveSlice),
  ],

  // Isla 3 Fila A (con_88..con_111): Pasillo intermedio Isla 2-3 + Curva RUTA_ISLA3_SECCION_A
  isla3A_norte: [
    ...buildAisleFullPoints(SECTIONS_DEF.isla3A_norte),
    ...RUTA_ISLA3_SECCION_A.slice(SECTIONS_DEF.isla3A_norte.curveSlice),
  ],

  // Isla 3 Fila B (con_112..con_135): Pasillo perimetral sur + Curva RUTA_ISLA3_SECCION_B
  isla3B_sur: [
    ...buildAisleFullPoints(SECTIONS_DEF.isla3B_sur),
    ...RUTA_ISLA3_SECCION_B.slice(SECTIONS_DEF.isla3B_sur.curveSlice),
  ],

  // Lateral derecho (sin_0..sin_17): Pasillo este despejado + Curva RUTA_ISLA4
  lateral: [
    ...buildAisleFullPoints(SECTIONS_DEF.lateral),
    ...RUTA_ISLA4.slice(SECTIONS_DEF.lateral.curveSlice),
  ],

  // Mantenimiento (Taller zona verde): Sube por la calzada central vía RUTA_ISLA5
  mantenimiento: [
    ...RUTA_ISLA5,
  ],
};

// ---------------------------------------------------------------------------
// Identificar el corredor correspondiente para un cajón de estacionamiento
// ---------------------------------------------------------------------------
export const getCorridorKeyForSlot = (slot) => {
  if (!slot) return 'isla2B_sur';
  const slotId = slot.slotId || '';

  if (slotId.startsWith('con_')) {
    const idx = Number.parseInt(slotId.replace('con_', ''), 10);
    if (Number.isNaN(idx)) return 'isla2B_sur';
    if (idx <= 18) return 'isla1A_norte';
    if (idx <= 37) return 'isla1B_pasillo';
    if (idx <= 62) return 'isla2A_norte';
    if (idx <= 87) return 'isla2B_sur';
    if (idx <= 111) return 'isla3A_norte';
    return 'isla3B_sur';
  }

  if (slotId.startsWith('sin_')) return 'lateral';
  if (slotId.startsWith('maint_')) return 'mantenimiento';
  if (slotId.startsWith('overflow_')) return 'isla3B_sur';

  if (slot.category === 'mantenimiento') return 'mantenimiento';
  if (slot.category === 'reserveSin') return 'lateral';
  return 'isla2B_sur';
};

// ---------------------------------------------------------------------------
// Constructor dinámico de rutas ajustadas a la posición exacta de cada cajón
// Maniobra limpia: sale del cajón directo a su pasillo de circulación libre,
// recorre el pasillo sin invadir cajones vecinos y enlaza a la curva de salida.
// ---------------------------------------------------------------------------
export const buildRouteForUnit = (slot, direction = 'exit', unitEco = 'temp') => {
  const corridorKey = getCorridorKeyForSlot(slot);
  const sec = SECTIONS_DEF[corridorKey];
  const isManto = corridorKey === 'mantenimiento';

  const slotPt = slot ? { x: `${toNum(slot.left).toFixed(2)}%`, y: `${toNum(slot.top).toFixed(2)}%` } : null;
  const slotSuffix = slot && slot.slotId ? slot.slotId : 'slot';
  let routeId = '';
  let finalPoints = [];

  const CURVES_REGISTRY = {
    RUTA_ISLA1_SECCION_A,
    RUTA_ISLA1_SECCION_B,
    RUTA_ISLA2_SECCION_A,
    RUTA_ISLA2_SECCION_B,
    RUTA_ISLA3_SECCION_A,
    RUTA_ISLA3_SECCION_B,
    RUTA_ISLA4,
    RUTA_ISLA5,
  };

  if (isManto || !sec) {
    // Mantenimiento (o fallback general)
    if (direction === 'exit') {
      routeId = `exit_${unitEco}_${slotSuffix}`;
      finalPoints = slotPt ? [slotPt, ...RUTA_ISLA5] : [...RUTA_ISLA5];
    } else if (direction === 'enter') {
      routeId = `enter_${unitEco}_${slotSuffix}`;
      const rev = [...RUTA_ISLA5].reverse();
      finalPoints = slotPt ? [...rev, slotPt] : rev;
    } else {
      routeId = `manto_${unitEco}_${slotSuffix}`;
      finalPoints = slotPt ? [slotPt, ...RUTA_ISLA5] : [...RUTA_ISLA5];
    }
  } else {
    // Calcular parámetro t [0, 1] a lo largo de la fila de cajones
    let t = 0.5;
    if (slot) {
      const slotX = toNum(slot.left);
      const slotY = toNum(slot.top);
      const dx = sec.slotEnd.x - sec.slotStart.x;
      const dy = sec.slotEnd.y - sec.slotStart.y;
      const len2 = dx * dx + dy * dy;
      if (len2 > 0) {
        t = Math.min(Math.max(((slotX - sec.slotStart.x) * dx + (slotY - sec.slotStart.y) * dy) / len2, 0), 1);
      }
    }

    // Punto en el pasillo de circulación directamente frente al cajón
    const aislePt = {
      x: `${(sec.aisleStart.x + t * (sec.aisleEnd.x - sec.aisleStart.x)).toFixed(2)}%`,
      y: `${(sec.aisleStart.y + t * (sec.aisleEnd.y - sec.aisleStart.y)).toFixed(2)}%`,
    };

    // Puntos por el pasillo despejado desde aislePt hacia aisleEnd (oeste)
    const aisleDist = Math.hypot(
      (1 - t) * (sec.aisleEnd.x - sec.aisleStart.x),
      (1 - t) * (sec.aisleEnd.y - sec.aisleStart.y)
    );
    const steps = Math.max(1, Math.round(aisleDist / 1.5));
    const aisleWaypoints = [];
    for (let i = 0; i <= steps; i++) {
      const u = t + (i / steps) * (1 - t);
      aisleWaypoints.push({
        x: `${(sec.aisleStart.x + u * (sec.aisleEnd.x - sec.aisleStart.x)).toFixed(2)}%`,
        y: `${(sec.aisleStart.y + u * (sec.aisleEnd.y - sec.aisleStart.y)).toFixed(2)}%`,
      });
    }

    // Suavizado de despegue: punto intermedio entre cajón y pasillo si hay distancia
    const pullOutSteps = [];
    if (slotPt) {
      const pullDist = Math.hypot(toNum(aislePt.x) - toNum(slotPt.x), toNum(aislePt.y) - toNum(slotPt.y));
      if (pullDist > 2.0) {
        pullOutSteps.push({
          x: `${((toNum(slotPt.x) + toNum(aislePt.x)) / 2).toFixed(2)}%`,
          y: `${((toNum(slotPt.y) + toNum(aislePt.y)) / 2).toFixed(2)}%`,
        });
      }
    }

    const curveBase = CURVES_REGISTRY[sec.curveKey] || RUTA_ISLA2_SECCION_B;
    const curvePoints = curveBase.slice(sec.curveSlice);
    const connector = sec.connector || [];

    // Trazado completo de salida: Slot -> Despegue al pasillo -> Pasillo libre -> Curva -> Salida
    const exitPath = [
      ...(slotPt ? [slotPt] : []),
      ...pullOutSteps,
      ...aisleWaypoints,
      ...connector,
      ...curvePoints,
    ];

    if (direction === 'exit') {
      routeId = `exit_${unitEco}_${slotSuffix}`;
      finalPoints = exitPath;
    } else if (direction === 'enter') {
      routeId = `enter_${unitEco}_${slotSuffix}`;
      finalPoints = [...exitPath].reverse();
    } else if (direction === 'to_mantenimiento') {
      routeId = `toManto_${unitEco}_${slotSuffix}`;
      // De reserva hacia mantenimiento vía pasillo y calzada central
      finalPoints = [
        ...(slotPt ? [slotPt] : []),
        ...pullOutSteps,
        ...aisleWaypoints,
        { x: '36.50%', y: '33.00%' },
        { x: '48.15%', y: '55.64%' },
        { x: '51.66%', y: '60.38%' },
        { x: '60.02%', y: '64.61%' },
      ];
    } else if (direction === 'from_mantenimiento') {
      routeId = `fromManto_${unitEco}_${slotSuffix}`;
      finalPoints = [
        { x: '60.02%', y: '64.61%' },
        { x: '51.66%', y: '60.38%' },
        { x: '48.15%', y: '55.64%' },
        { x: '36.50%', y: '33.00%' },
        ...[...aisleWaypoints].reverse(),
        ...[...pullOutSteps].reverse(),
        ...(slotPt ? [slotPt] : []),
      ];
    }
  }

  const calculated = getRouteDistances(finalPoints);
  const routeObj = {
    id: routeId,
    points: finalPoints,
    _cumDists: calculated.cumDists,
    _totalDist: calculated.totalDist,
  };
  ROUTES[routeId] = routeObj;
  return routeObj;
};

// ---------------------------------------------------------------------------
// Rutas estáticas de reserva / fallback
// ---------------------------------------------------------------------------
const reservaConductorToOperacionPoints = CORREDORES.isla2A_norte;
const operacionToReservaConductorPoints = [...reservaConductorToOperacionPoints].reverse();

const reservaSinConductorToOperacionPoints = CORREDORES.lateral;
const operacionToReservaSinConductorPoints = [...reservaSinConductorToOperacionPoints].reverse();

const mantenimientoToOperacionPoints = CORREDORES.mantenimiento;
const operacionToMantenimientoPoints = [...mantenimientoToOperacionPoints].reverse();

const reservaConductorToMantenimientoPoints = [
  { x: '53.80%', y: '36.00%' },
  { x: '48.60%', y: '39.50%' },
  { x: '44.10%', y: '41.50%' },
  { x: '48.15%', y: '55.64%' },
  { x: '51.66%', y: '60.38%' },
  { x: '60.02%', y: '64.61%' },
];
const mantenimientoToReservaConductorPoints = [...reservaConductorToMantenimientoPoints].reverse();

const reservaSinConductorToMantenimientoPoints = [
  { x: '86.02%', y: '43.62%' },
  { x: '81.73%', y: '45.15%' },
  { x: '60.02%', y: '64.61%' },
];
const mantenimientoToReservaSinConductorPoints = [...reservaSinConductorToMantenimientoPoints].reverse();

// ---------------------------------------------------------------------------
// CATÁLOGO DE RUTAS GLOBALES (exportable y dinámicamente extensible)
// ---------------------------------------------------------------------------
export const ROUTES = {
  // Salidas generales
  reservaConductorToOperacion: { id: 'reservaConductorToOperacion', points: reservaConductorToOperacionPoints },
  reservaSinConductorToOperacion: { id: 'reservaSinConductorToOperacion', points: reservaSinConductorToOperacionPoints },
  mantenimientoToOperacion: { id: 'mantenimientoToOperacion', points: mantenimientoToOperacionPoints },

  // Entradas generales
  operacionToReservaConductor: { id: 'operacionToReservaConductor', points: operacionToReservaConductorPoints },
  operacionToReservaSinConductor: { id: 'operacionToReservaSinConductor', points: operacionToReservaSinConductorPoints },
  operacionToMantenimiento: { id: 'operacionToMantenimiento', points: operacionToMantenimientoPoints },

  // Movimientos internos
  reservaConductorToMantenimiento: { id: 'reservaConductorToMantenimiento', points: reservaConductorToMantenimientoPoints },
  mantenimientoToReservaConductor: { id: 'mantenimientoToReservaConductor', points: mantenimientoToReservaConductorPoints },
  reservaSinConductorToMantenimiento: { id: 'reservaSinConductorToMantenimiento', points: reservaSinConductorToMantenimientoPoints },
  mantenimientoToReservaSinConductor: { id: 'mantenimientoToReservaSinConductor', points: mantenimientoToReservaSinConductorPoints },
};

// ---------------------------------------------------------------------------
// Helpers de interpolación y endpoints basados en distancia física (arc-length)
// Garantiza velocidad 100% uniforme sin aceleraciones bruscas entre puntos
// ---------------------------------------------------------------------------
export const getRouteDistances = (points) => {
  if (!points || points.length < 2) return { cumDists: [0], totalDist: 0 };
  const cumDists = [0];
  for (let i = 0; i < points.length - 1; i++) {
    const x1 = toNum(points[i].x);
    const y1 = toNum(points[i].y);
    const x2 = toNum(points[i + 1].x);
    const y2 = toNum(points[i + 1].y);
    const d = Math.hypot(x2 - x1, y2 - y1);
    cumDists.push(cumDists[cumDists.length - 1] + d);
  }
  return { cumDists, totalDist: cumDists[cumDists.length - 1] };
};

export const getPositionOnRoute = (route, progress) => {
  if (!route) return null;
  const routeObj = typeof route === 'object' ? route : ROUTES[route];
  if (!routeObj) return null;
  const points = routeObj.points;
  if (!points || points.length < 2) return null;

  let cumDists = routeObj._cumDists;
  let totalDist = routeObj._totalDist;

  if (!cumDists || totalDist === undefined) {
    const calculated = getRouteDistances(points);
    cumDists = calculated.cumDists;
    totalDist = calculated.totalDist;
    routeObj._cumDists = cumDists;
    routeObj._totalDist = totalDist;
  }

  if (totalDist === 0) {
    return { top: `${points[0].y}`, left: `${points[0].x}` };
  }

  const clampedProgress = Math.min(Math.max(progress, 0), 1);
  const targetDist = clampedProgress * totalDist;

  // Búsqueda binaria del segmento correspondiente
  let low = 0;
  let high = cumDists.length - 1;
  while (low <= high) {
    const mid = Math.floor((low + high) / 2);
    if (cumDists[mid] <= targetDist) {
      low = mid + 1;
    } else {
      high = mid - 1;
    }
  }
  const segIndex = Math.min(Math.max(high, 0), points.length - 2);

  const segStartDist = cumDists[segIndex];
  const segEndDist = cumDists[segIndex + 1];
  const segLength = segEndDist - segStartDist;

  const segProgress = segLength > 0 ? (targetDist - segStartDist) / segLength : 0;
  const p1 = points[segIndex];
  const p2 = points[segIndex + 1];

  const x = toNum(p1.x) + (toNum(p2.x) - toNum(p1.x)) * segProgress;
  const y = toNum(p1.y) + (toNum(p2.y) - toNum(p1.y)) * segProgress;

  return { top: y.toFixed(3) + '%', left: x.toFixed(3) + '%' };
};

export const getRouteEndpoints = (routeId) => {
  const route = typeof routeId === 'object' ? routeId : ROUTES[routeId];
  if (!route || !route.points || route.points.length < 2) return null;
  const first = route.points[0];
  const last = route.points[route.points.length - 1];
  return {
    start: { top: first.y, left: first.x },
    end: { top: last.y, left: last.x },
  };
};
