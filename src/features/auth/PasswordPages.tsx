import { useState, type FormEvent } from 'react'
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { authService } from '@/services/auth.service'
import { useAuth } from '@/stores/auth.store'
import { homeFor } from '@/components/RouteGuards'
import { AppError } from '@/lib/axios'
import { Button, Field, Input } from '@/components/ui'
import { LanguageSwitcher } from '@/components/LanguageSwitcher'

/** Small centered card used by both pages. */
function Shell({ title, hint, children }: { title: string; hint: string; children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col p-6">
      <div className="flex justify-end"><LanguageSwitcher /></div>
      <div className="m-auto w-full max-w-md">
        <h1 className="text-2xl font-bold">{title}</h1>
        <p className="mt-1 text-sm text-muted">{hint}</p>
        <div className="mt-6">{children}</div>
      </div>
    </div>
  )
}

/** /forgot-password  -  type the e-mail, the server sends a link (Laravel POST /auth/forgot-password). */
export function ForgotPasswordPage() {
  const { t } = useTranslation()
  const [email, setEmail] = useState('')
  const [sent, setSent] = useState(false)
  const [busy, setBusy] = useState(false)
  const submit = async (e: FormEvent) => {
    e.preventDefault(); setBusy(true)
    try { await authService.forgotPassword(email); setSent(true) } catch { toast.error(t('errors.generic')) } finally { setBusy(false) }
  }
  return (
    <Shell title={t('auth.forgotTitle')} hint={t('auth.forgotHint')}>
      {sent ? <p role="status" className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">{t('auth.forgotSent')}</p> : (
        <form onSubmit={submit} className="space-y-4">
          <Field label={t('auth.email')} required><Input type="email" autoCapitalize="none" autoCorrect="off" spellCheck={false} dir="ltr" value={email} onChange={(e) => setEmail(e.target.value)} required /></Field>
          <Button type="submit" loading={busy} className="w-full py-2.5">{t('auth.sendLink')}</Button>
        </form>)}
      <p className="mt-6 text-center text-sm"><Link to="/login" className="text-brand-600 hover:underline">{t('auth.backToLogin')}</Link></p>
    </Shell>
  )
}

/** /reset-password?token=...&email=...  -  the link from the e-mail. Used for "forgot password" and for a new owner's first password. */
export function ResetPasswordPage() {
  const { t } = useTranslation()
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const submit = async (e: FormEvent) => {
    e.preventDefault(); setError('')
    if (password.length < 8) return setError(t('auth.passwordShort'))
    if (password !== confirm) return setError(t('auth.passwordMismatch'))
    setBusy(true)
    try {
      await authService.resetPassword({ email: params.get('email') ?? '', token: params.get('token') ?? '', password, passwordConfirmation: confirm })
      toast.success(t('auth.resetDone')); navigate('/login', { replace: true })
    } catch (err) { setError(err instanceof AppError && err.code === 'validation' ? t('auth.resetInvalid') : t('errors.generic')) } finally { setBusy(false) }
  }
  return (
    <Shell title={t('auth.resetTitle')} hint={params.get('email') ?? ''}>
      <form onSubmit={submit} className="space-y-4">
        {error && <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</div>}
        <Field label={t('auth.newPassword')} required hint={t('staff.passwordHint')}><Input type="password" dir="ltr" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} /></Field>
        <Field label={t('auth.confirmPassword')} required><Input type="password" dir="ltr" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} /></Field>
        <Button type="submit" loading={busy} className="w-full py-2.5">{t('auth.resetButton')}</Button>
      </form>
    </Shell>
  )
}

/** /change-password  -  forced after a generated/reset password (server flag mustChangePassword). */
export function ChangePasswordPage() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const user = useAuth((s) => s.user)
  const setSession = useAuth((s) => s.setSession)
  const [current, setCurrent] = useState('')
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  if (!user) return <Navigate to="/login" replace />
  const submit = async (e: FormEvent) => {
    e.preventDefault(); setError('')
    if (password !== confirm) return setError(t('auth.passwordMismatch'))
    setBusy(true)
    try {
      await authService.changePassword({ currentPassword: current, password, passwordConfirmation: confirm })
      setSession({ ...user, mustChangePassword: false })
      toast.success(t('auth.resetDone')); navigate(homeFor(user.role), { replace: true })
    } catch (err) { setError(err instanceof AppError && err.code === 'validation' ? t('auth.changeInvalid') : t('errors.generic')) } finally { setBusy(false) }
  }
  return (
    <Shell title={t('auth.changeTitle')} hint={t('auth.changeHint')}>
      <form onSubmit={submit} className="space-y-4">
        {error && <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</div>}
        <Field label={t('auth.currentPassword')} required><Input type="password" dir="ltr" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} /></Field>
        <Field label={t('auth.newPassword')} required hint={t('staff.passwordHint')}><Input type="password" dir="ltr" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} /></Field>
        <Field label={t('auth.confirmPassword')} required><Input type="password" dir="ltr" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} /></Field>
        <Button type="submit" loading={busy} className="w-full py-2.5">{t('auth.resetButton')}</Button>
      </form>
      <p className="mt-6 text-center text-sm"><button type="button" className="text-brand-600 hover:underline" onClick={() => { void authService.logout().then(() => { useAuth.getState().logout(); navigate('/login', { replace: true }) }) }}>{t('auth.logout')}</button></p>
    </Shell>
  )
}
