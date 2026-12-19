import { ShieldAlert } from 'lucide-react'
import { useAuth } from './store/auth.ts'
import { useT } from './store/ui.ts'
import { Button } from './components/ui.tsx'
import { LoginPage } from './pages/Login.tsx'
import { AdminPage } from './pages/Admin.tsx'

type Status = ReturnType<typeof useAuth.getState>['status']

// Entry for /admin. Teachers who log in here are turned away.
export function AdminApp({ status }: { status: Status }) {
  const t = useT()
  const user = useAuth((s) => s.user)
  if (status === 'setup' || status === 'login') return <LoginPage setup={status === 'setup'} admin />
  if (user?.role === 'admin') return <AdminPage />
  return (
    <div className="grid min-h-screen place-items-center bg-slate-900 px-4 text-center text-slate-200">
      <div className="max-w-sm space-y-4">
        <ShieldAlert className="mx-auto size-10 text-amber-400" />
        <h1 className="text-xl font-semibold text-white">{t('শুধু অ্যাডমিনের জন্য', 'Admins only')}</h1>
        <p className="text-sm text-slate-400">{t('এই অ্যাকাউন্টে অ্যাডমিন প্যানেল খোলা যায় না। অ্যাডমিন অ্যাকাউন্ট দিয়ে লগইন করুন।', 'This account cannot open the admin panel. Log in with an admin account.')}</p>
        <div className="flex justify-center gap-2">
          <Button variant="primary" onClick={() => useAuth.getState().logout()}>{t('অন্য অ্যাকাউন্টে লগইন', 'Log in as someone else')}</Button>
          <Button onClick={() => { location.href = '/' }}>{t('ওয়েবসাইটে যান', 'Go to website')}</Button>
        </div>
      </div>
    </div>
  )
}
