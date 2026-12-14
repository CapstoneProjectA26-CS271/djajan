import { useState } from 'react'
import { useOutletContext } from 'react-router-dom'
import { request } from './api'

export default function AdminPassword() {
  const { token, logout } = useOutletContext()
  const [busy, setBusy] = useState(false)
  const [feedback, setFeedback] = useState(null)

  async function changePassword(event) {
    event.preventDefault()
    if (busy) return

    const form = event.currentTarget
    const values = new FormData(form)
    const currentPassword = values.get('current_password')
    const newPassword = values.get('new_password')

    if (newPassword !== values.get('confirm_password')) {
      setFeedback({ error: true, confirmation: true, message: 'Konfirmasi password baru tidak cocok.' })
      form.elements.namedItem('confirm_password').focus()
      return
    }

    setBusy(true)
    setFeedback(null)
    try {
      await request('/auth/password', {
        method: 'PATCH',
        token,
        body: { current_password: currentPassword, new_password: newPassword },
      })
      form.reset()
      setFeedback({ message: 'Password berhasil diubah.' })
    } catch (cause) {
      if (cause.status === 401) {
        logout(cause.message)
      } else {
        setFeedback({ error: true, message: cause.message })
      }
    } finally {
      setBusy(false)
    }
  }

  return <main className="mx-auto w-full max-w-xl px-4 py-6 sm:px-8 sm:py-8">
    <h1 className="mb-5 font-display text-3xl font-extrabold tracking-tight sm:text-4xl">Ganti password</h1>
    <form className="dash-card grid gap-4" onSubmit={changePassword} aria-busy={busy}
      onChange={() => setFeedback(null)}>
      <fieldset disabled={busy} className="grid min-w-0 gap-4">
        <label className="text-sm font-bold">Password lama
          <input className="login-input" type="password" name="current_password" autoComplete="current-password" required />
        </label>
        <label className="text-sm font-bold">Password baru
          <input className="login-input" type="password" name="new_password" autoComplete="new-password"
            aria-describedby="password-hint" required />
          <span id="password-hint" className="mt-1 block font-normal text-ink/70">Minimal 12 karakter.</span>
        </label>
        <label className="text-sm font-bold">Konfirmasi password baru
          <input className="login-input" type="password" name="confirm_password" autoComplete="new-password"
            aria-invalid={feedback?.confirmation || undefined}
            aria-describedby={feedback?.confirmation ? 'password-feedback' : undefined} required />
        </label>
        <button className="login-submit w-full sm:w-fit" type="submit" disabled={busy}>
          {busy ? 'Menyimpan…' : 'Simpan password baru'}
        </button>
      </fieldset>
      {feedback && <p id="password-feedback" role={feedback.error ? 'alert' : 'status'}
        className={feedback.error ? 'dash-alert' : 'rounded-lg bg-green-50 p-3 text-sm font-semibold text-green-900'}>
        {feedback.message}
      </p>}
    </form>
  </main>
}
