import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'

async function bootstrap() {
  // In the GitHub Pages demo build (VITE_DEMO=true) there is no backend, so we
  // patch window.fetch to serve every /api/* call from in-browser mock data.
  // Installing before the first render guarantees App's mount-time fetches are
  // intercepted. This branch is dropped from the normal server build.
  if (import.meta.env.VITE_DEMO === 'true') {
    const { installMockApi } = await import('./mock/mockApi.ts')
    installMockApi()
  }

  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  )
}

void bootstrap()
