import '@fontsource-variable/gabarito'
import '@fontsource-variable/onest'
import './ui/base.css'
import { lazy, StrictMode, Suspense } from 'react'
import { createRoot } from 'react-dom/client'

const Page = location.pathname.replace(/\/$/, '') === '/admin' ? lazy(() => import('./admin/Admin')) : lazy(() => import('./shop/Shop'))

createRoot(document.getElementById('root')!).render(
  <StrictMode><Suspense><Page /></Suspense></StrictMode>,
)
