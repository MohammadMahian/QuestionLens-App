import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import { App } from './App.tsx'
import { applyTheme, useUi } from './store/ui.ts'
import { isAdminPath } from './App.tsx'

applyTheme(useUi.getState().theme)
document.documentElement.lang = useUi.getState().lang
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => applyTheme(useUi.getState().theme))

// Both the teacher site and the admin panel can be installed on a phone as apps.
{
  const admin = isAdminPath()
  const add = (tag: string, attrs: Record<string, string>) => document.head.append(Object.assign(document.createElement(tag), attrs))
  add('link', { rel: 'manifest', href: admin ? '/admin.webmanifest' : '/app.webmanifest' })
  add('link', { rel: 'apple-touch-icon', href: admin ? '/admin-icon-192.png' : '/app-icon-192.png' })
  add('meta', { name: 'apple-mobile-web-app-capable', content: 'yes' })
  add('meta', { name: 'mobile-web-app-capable', content: 'yes' })
  add('meta', { name: 'apple-mobile-web-app-title', content: admin ? 'QL অ্যাডমিন' : 'QuestionLens' })
  if (admin) {
    add('meta', { name: 'apple-mobile-web-app-status-bar-style', content: 'black-translucent' })
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', '#0f172a')
  }
  // no caching: every page and API call still goes to the server; offline shows a short notice
  if ('serviceWorker' in navigator && import.meta.env.PROD) navigator.serviceWorker.register('/admin-sw.js', { scope: admin ? '/admin' : '/' }).catch(() => {})
}

createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>)
