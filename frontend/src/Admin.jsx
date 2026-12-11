import { useCallback, useState } from 'react'
import { Link, NavLink, Navigate, Outlet, useLocation, useOutletContext } from 'react-router-dom'
import { request } from './api'
import { useLoad } from './use-load'

const sessionKey = 'djajan-admin'
const menuPath = '/admin/menus'
const emptyMenu = { name: '', category: '', price: '', description: '', image_url: null, is_available: true }
const money = new Intl.NumberFormat('id-ID')
const field = 'min-h-11 w-full rounded-lg border border-slate-400 bg-white px-3 py-2'
const secondary = 'inline-flex min-h-11 items-center rounded-lg border border-slate-400 bg-white px-3 font-semibold'
const navItem = 'inline-flex min-h-11 items-center rounded-xl px-3 text-sm font-semibold text-stone-700 hover:bg-stone-100 aria-[current=page]:bg-ink aria-[current=page]:text-white'
const loginField = 'mt-2 min-h-12 w-full rounded-xl border border-stone-400 bg-white px-4 text-ink outline-offset-2 focus-visible:outline-2 focus-visible:outline-brand-dark'

function AdminBrand() {
  return <Link className="inline-flex min-h-11 items-center gap-3 font-black tracking-tight" to="/">
    <span aria-hidden="true" className="grid size-9 place-items-center rounded-xl bg-brand-dark text-lg text-white">D</span>
    DJAJAN
  </Link>
}

export function AdminLayout() {
  const [token, setToken] = useState(() => sessionStorage.getItem(sessionKey))
  const { pathname } = useLocation()
  const setSession = useCallback(value => {
    if (value) sessionStorage.setItem(sessionKey, value)
    else sessionStorage.removeItem(sessionKey)
    setToken(value)
  }, [])
  const logout = useCallback(() => setSession(null), [setSession])
  const auth = useLoad(token ? '/auth/me' : null, token, logout)
  if (!token && pathname !== '/admin/login') return <Navigate to="/admin/login" replace state={{ from: pathname }} />
  if (token && auth.loading) return <main className="frame py-8" role="status">Memeriksa sesi…</main>
  if (token && auth.error?.status === 401) return <Navigate to="/admin/login" replace state={{ from: pathname }} />
  if (token && auth.error) return <main className="frame py-8" role="alert">{auth.error.message} <button className={secondary} onClick={auth.retry}>Coba lagi</button> <button className={secondary} onClick={() => setSession(null)}>Keluar</button></main>
  return <div className="min-h-screen bg-stone-100 text-ink">
    {token && <header className="px-4 pt-4 sm:px-8">
      <nav aria-label="Panel admin" className="mx-auto flex max-w-[88rem] flex-wrap items-center justify-between gap-3 rounded-2xl border border-stone-200 bg-white px-3 py-2 sm:px-5">
        <AdminBrand />
        <div className="order-last flex w-full flex-wrap gap-1 border-t border-stone-200 pt-2 sm:order-none sm:w-auto sm:border-0 sm:pt-0">
          <NavLink className={navItem} to="/admin/dashboard">Dashboard</NavLink>
          <NavLink className={navItem} to={menuPath}>Kelola menu</NavLink>
        </div>
        <button className="min-h-11 rounded-xl border border-stone-300 px-4 text-sm font-semibold hover:bg-stone-100" type="button" onClick={logout}>Keluar</button>
      </nav>
    </header>}
    <Outlet context={{ token, setSession, logout }} />
  </div>
}

export function AdminLogin() {
  const { token, setSession } = useOutletContext()
  const { state } = useLocation()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  if (token) return <Navigate to={state?.from === '/admin/dashboard' ? state.from : menuPath} replace />
  async function login(event) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    setBusy(true)
    setError('')
    try {
      const { token } = await request('/auth/login', {
        method: 'POST', body: { email: form.get('email').trim(), password: form.get('password') },
      })
      setSession(token)
    } catch (cause) {
      setError(cause.message)
    } finally {
      setBusy(false)
    }
  }
  return <main className="mx-auto grid min-h-screen max-w-7xl items-center px-4 py-6 sm:px-8">
    <div className="grid overflow-hidden rounded-3xl border border-stone-200 bg-white md:grid-cols-[.85fr_1fr]">
      <aside className="flex flex-col justify-between gap-8 bg-ink p-6 text-white sm:p-10 md:min-h-[35rem]">
        <AdminBrand />
        <div className="max-w-sm">
          <p className="text-xs font-bold tracking-[.2em] text-accent uppercase">Panel admin</p>
          <p className="mt-3 text-3xl font-black leading-tight tracking-tight sm:text-5xl">Operasional Djajan</p>
          <p className="mt-4 leading-relaxed text-orange-100">Kelola katalog dan pantau kinerja promosi Djajan.</p>
        </div>
        <Link className="inline-flex min-h-11 w-fit items-center gap-2 text-sm font-semibold text-white underline-offset-4 hover:underline" to="/">
          <span aria-hidden="true">←</span> Kembali ke katalog
        </Link>
      </aside>
      <div className="grid content-center p-6 sm:p-10 lg:p-16">
        <form onSubmit={login} aria-busy={busy} className="mx-auto grid w-full max-w-sm gap-5">
          <div>
            <h1 className="text-3xl font-black tracking-tight sm:text-4xl">Masuk sebagai admin</h1>
            <p className="mt-2 text-sm leading-relaxed text-stone-600">Masukkan email dan kata sandi akun admin Anda.</p>
          </div>
          <label htmlFor="admin-email" className="text-sm font-semibold">Email
            <input id="admin-email" className={loginField} type="email" name="email" autoComplete="username" required />
          </label>
          <div>
            <label htmlFor="admin-password" className="text-sm font-semibold">Kata sandi</label>
            <div className="relative">
              <input id="admin-password" className={`${loginField} pr-28`} type={showPassword ? 'text' : 'password'} name="password" autoComplete="current-password" required />
              <button className="absolute right-2 bottom-0.5 min-h-11 rounded-lg px-2 text-sm font-bold text-brand-dark hover:bg-brand-soft" type="button" aria-controls="admin-password" onClick={() => setShowPassword(value => !value)}>
                {showPassword ? 'Sembunyikan' : 'Tampilkan'}
              </button>
            </div>
          </div>
          {error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</p>}
          <button className="min-h-12 rounded-xl bg-brand-dark px-4 font-bold text-white hover:bg-ink disabled:opacity-70" disabled={busy}>{busy ? 'Sedang masuk…' : 'Masuk'}</button>
        </form>
      </div>
    </div>
  </main>
}

function MenuForm({ menu, onSave, onCancel, busy }) {
  const [available, setAvailable] = useState(menu.is_available)
  return <form className="grid gap-4 rounded-xl bg-white p-4 sm:p-6" onSubmit={onSave}>
    <fieldset className="grid gap-4 sm:grid-cols-2" disabled={busy}>
      <legend className="mb-3 text-xl font-bold">{menu.id ? `Edit ${menu.name}` : 'Tambah menu'}</legend>
      <label>Nama menu<input className={field} name="name" maxLength={100} defaultValue={menu.name} required /></label>
      <label>Kategori<input className={field} name="category" maxLength={50} defaultValue={menu.category} required /></label>
      <label>Harga (Rp)<input className={field} name="price" type="number" min="1" max="10000000" step="1" defaultValue={menu.price} required /></label>
      <label>Foto menu (JPG, PNG, WebP · maks. 2 MB)<input className={field} name="image" type="file" accept="image/jpeg,image/png,image/webp" /></label>
      <label className="sm:col-span-2">Deskripsi<textarea className={field} name="description" maxLength={500} defaultValue={menu.description || ''} rows={3} /></label>
      <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={available} onChange={event => setAvailable(event.target.checked)} name="available" /> Tersedia di katalog</label>
      {menu.image_url && <label className="flex min-h-11 items-center gap-2"><input type="checkbox" name="removePhoto" /> Hapus foto saat ini</label>}
    </fieldset>
    <div className="flex flex-wrap gap-3">
      <button className="action" disabled={busy}>{busy ? 'Menyimpan…' : 'Simpan menu'}</button>
      <button className={secondary} type="button" disabled={busy} onClick={onCancel}>Batal</button>
    </div>
  </form>
}

const captionChannels = [['instagram', 'Instagram'], ['threads', 'Threads'], ['whatsapp', 'WhatsApp'], ['facebook', 'Facebook']]
const captionStyles = { promo: 'Promo', soft_selling: 'Soft selling', interaksi: 'Interaksi' }
const captionProviders = { gemini: 'Gemini', groq: 'Groq', template: 'Template' }

function CaptionVariant({ variant }) {
  const [copied, setCopied] = useState('')
  async function copy() {
    try {
      await navigator.clipboard.writeText(`${variant.content}\n\n${variant.utm_url}`)
      setCopied('Tersalin.')
    } catch {
      setCopied('Gagal menyalin. Pilih teks lalu salin manual.')
    }
  }
  return <li className="grid gap-3 rounded-xl border border-stone-200 p-4">
    <p className="flex flex-wrap gap-2 text-sm font-semibold">
      <span>Varian {variant.variant.toUpperCase()}</span>
      <span className="text-stone-600">{captionStyles[variant.style] ?? variant.style}</span>
      <span className="rounded-full bg-stone-100 px-2 text-stone-700">{captionProviders[variant.provider] ?? variant.provider}</span>
    </p>
    <p className="whitespace-pre-line">{variant.content}</p>
    <p className="text-sm break-all text-stone-600">{variant.utm_url}</p>
    <div className="flex flex-wrap items-center gap-3">
      <button className={secondary} type="button" onClick={copy}>Salin caption + link</button>
      <span role="status" className="text-sm">{copied}</span>
    </div>
  </li>
}

function CaptionPanel({ menu, token, onUnauthorized, onClose }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [result, setResult] = useState(null)
  async function generate(event) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const body = { menu_id: menu.id, channel: form.get('channel') }
    if (form.get('style')) body.style = form.get('style')
    if (form.get('promo_price')) body.promo_price = Number(form.get('promo_price'))
    const note = form.get('extra_note').trim()
    if (note) body.extra_note = note
    setBusy(true)
    setError('')
    setResult(null)
    try {
      setResult(await request('/admin/ai/captions', { token, method: 'POST', body }))
    } catch (cause) {
      if (cause.status === 401) onUnauthorized()
      else setError(cause.message)
    } finally {
      setBusy(false)
    }
  }
  return <section aria-labelledby="caption-title" className="grid gap-4 rounded-xl bg-white p-4 sm:p-6">
    <form className="grid gap-4" onSubmit={generate}>
      <fieldset className="grid gap-4 sm:grid-cols-2" disabled={busy}>
        <legend id="caption-title" className="mb-3 text-xl font-bold">Caption untuk {menu.name} (Rp{money.format(menu.price)})</legend>
        <label>Kanal<select className={field} name="channel" defaultValue="instagram">
          {captionChannels.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select></label>
        <label>Gaya<select className={field} name="style" defaultValue="">
          <option value="">Campuran (3 gaya berbeda)</option>
          {Object.entries(captionStyles).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select></label>
        <label>Harga promo (opsional, Rp)<input className={field} name="promo_price" type="number" min="1" max={menu.price - 1} step="1" /></label>
        <label>Catatan (opsional)<input className={field} name="extra_note" maxLength={200} placeholder="mis. promo akhir pekan" /></label>
      </fieldset>
      <div className="flex flex-wrap gap-3">
        <button className="action" disabled={busy}>{busy ? 'Membuat caption…' : result ? 'Buat ulang' : 'Buat caption'}</button>
        <button className={secondary} type="button" disabled={busy} onClick={onClose}>Tutup</button>
      </div>
    </form>
    {busy && <p role="status">AI sedang menulis 3 varian. Bisa sampai 25 detik.</p>}
    {error && <p role="alert" className="text-red-800">{error}</p>}
    {result && <>
      <p className="text-sm text-stone-600">Cek nama, harga, dan isi sebelum diunggah. Link di tiap varian sudah berisi penanda UTM untuk dashboard.</p>
      <ul className="grid gap-3 lg:grid-cols-3">
        {result.variants.map(variant => <CaptionVariant key={variant.id} variant={variant} />)}
      </ul>
    </>}
  </section>
}

export function AdminMenus() {
  const { token, logout } = useOutletContext()
  const { data, error, loading, retry } = useLoad(menuPath, token, logout)
  const [selected, setSelected] = useState(null)
  const [captionMenu, setCaptionMenu] = useState(null)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState(null)

  async function mutate(action, success) {
    setBusy(true)
    setNotice(null)
    try {
      await action()
      retry()
      setSelected(null)
      setNotice({ text: success })
    } catch (cause) {
      if (cause.status === 401) logout()
      else setNotice({ text: cause.message, error: true })
    } finally {
      setBusy(false)
    }
  }

  function save(event) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    void mutate(async () => {
      const body = {
        name: form.get('name').trim(), category: form.get('category').trim().toLowerCase(),
        price: Number(form.get('price')), description: form.get('description').trim() || null,
        is_available: form.has('available'), image_url: form.has('removePhoto') ? null : selected.image_url,
      }
      if (!body.name || !body.category) throw new Error('Nama dan kategori wajib diisi.')
      if (!Number.isInteger(body.price) || body.price < 1 || body.price > 10000000) throw new Error('Harga harus Rp1–Rp10.000.000.')
      const image = form.get('image')
      if (image?.name) {
        if (!['image/jpeg', 'image/png', 'image/webp'].includes(image.type)) throw new Error('Format foto harus JPG, PNG, atau WebP.')
        if (image.size > 2 * 1024 * 1024) throw new Error('Ukuran foto maksimal 2 MB.')
        if (form.has('removePhoto')) throw new Error('Pilih unggah foto baru atau hapus foto.')
        const upload = new FormData()
        upload.append('image', image)
        body.image_url = (await request('/admin/uploads', { token, method: 'POST', body: upload })).url
      }
      if (selected.id) {
        const changes = Object.fromEntries(Object.entries(body).filter(([key, value]) => selected[key] !== value))
        if (Object.keys(changes).length) await request(`${menuPath}/${selected.id}`, { token, method: 'PUT', body: changes })
      } else {
        await request(menuPath, { token, method: 'POST', body })
      }
    }, 'Menu berhasil disimpan.')
  }
  return <main className="frame grid gap-5 py-8">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h1 className="text-3xl font-black">Kelola menu</h1>
      <button className="action" disabled={busy} onClick={() => { setSelected(emptyMenu); setNotice(null) }}>Tambah menu</button>
    </div>
    {notice && <p role={notice.error ? 'alert' : 'status'} className={notice.error ? 'text-red-800' : 'text-green-800'}>{notice.text}</p>}
    {selected && <MenuForm key={selected.id || 'new'} menu={selected} onSave={save} busy={busy} onCancel={() => setSelected(null)} />}
    {captionMenu && <CaptionPanel key={captionMenu.id} menu={captionMenu} token={token} onUnauthorized={logout} onClose={() => setCaptionMenu(null)} />}
    {loading && <p role="status">Memuat daftar menu…</p>}
    {error && <p role="alert">{error.message} <button className={secondary} onClick={retry}>Coba lagi</button></p>}
    {data?.menus.length === 0 && <p>Belum ada menu. Pilih Tambah menu untuk memulai.</p>}
    <ul className="grid gap-3">
      {data?.menus.map(menu => <li key={menu.id} className="flex flex-wrap items-center justify-between gap-4 rounded-xl bg-white p-4">
        <div>
          <h2 className="font-bold">{menu.name}</h2>
          <p>{menu.category} · Rp{money.format(menu.price)}</p>
          <p className="text-sm">{menu.is_available ? 'Tersedia' : 'Tidak tersedia'}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button className={secondary} disabled={busy} onClick={() => { setSelected(null); setCaptionMenu(menu) }}>Buat caption</button>
          <button className={secondary} disabled={busy} onClick={() => { setCaptionMenu(null); setSelected(menu); setNotice(null) }}>Edit</button>
          <button className={`${secondary} text-red-800`} disabled={busy} onClick={() => {
            if (window.confirm(`Hapus ${menu.name} dari katalog?`)) void mutate(() => request(`${menuPath}/${menu.id}`, { token, method: 'DELETE' }), 'Menu berhasil dihapus.')
          }}>Hapus</button>
        </div>
      </li>)}
    </ul>
  </main>
}
