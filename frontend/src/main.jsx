import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { SettingsProvider } from './context/SettingsContext.jsx'

import { setupFetchInterceptor } from './utils/setupFetchInterceptor'
import { initGrayscaleCanvasInterceptor } from './utils/setupGrayscaleReports'

// Inicializar interceptor global de fetch para manejo de sesiones expiradas / revocadas
setupFetchInterceptor()
// Inicializar interceptor liviano de escala de grises para imágenes en reportes (solo actúa si el modo está activo)
initGrayscaleCanvasInterceptor()

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      refetchOnWindowFocus: false,
      retry: 1,
    },
  },
})

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <SettingsProvider>
        <App />
      </SettingsProvider>
    </QueryClientProvider>
  </StrictMode>,
)
