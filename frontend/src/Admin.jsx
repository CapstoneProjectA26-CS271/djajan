import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, NavLink, Navigate, Outlet, useLocation, useOutletContext } from 'react-router-dom'
import gsap from 'gsap'
import { useGSAP } from '@gsap/react'
import { ArrowLeft, Eye, EyeOff, LogOut } from 'lucide-react'
import { MOTION_OK } from './smooth-scroll'
import heroMacCheese from './hero-mac-cheese.webp'
import { request } from './api'
import { useLoad } from './use-load'
import VisionImport from './VisionImport'

const sessionKey = 'djajan-admin'
const menuPath = '/admin/menus'
const emptyMenu = { name: '', category: '', price: '', description: '', image_url: null, is_available: true }
const money = new Intl.NumberFormat('id-ID')
const field = 'min-h-11 w-full rounded-lg border border-slate-400 bg-white px-3 py-2'
const secondary = 'inline-flex min-h-11 items-center rounded-lg border border-slate-400 bg-white px-3 font-semibold'
const navItem = 'admin-nav-item'

function AdminBrand({ light = false }) {
  return <Link className={`admin-brand ${light ? 'text-accent' : ''}`} to="/">
    DJAJAN<span aria-hidden="true">.</span>
    <span className="admin-brand-tag">Admin</span>
  </Link>
}

export function AdminLayout() {
  const [token, setToken] = useState(() => sessionStorage.getItem(sessionKey))
  const [sessionError, setSessionError] = useState('')
  const { pathname } = useLocation()
  const setSession = useCallback(value => {
    if (value) sessionStorage.setItem(sessionKey, value)
    else sessionStorage.removeItem(sessionKey)
    setToken(value)
  }, [])
  const logout = useCallback((message = '') => {
    setSessionError(message)
    setSession(null)
  }, [setSession])
  const auth = useLoad(token ? '/auth/me' : null, token, logout)
  if (!token && pathname !== '/admin/login') return <Navigate to="/admin/login" replace state={{ from: pathname, error: sessionError }} />
  if (token && auth.loading) return <main className="frame py-8" role="status">Memeriksa sesi…</main>
  if (token && auth.error?.status === 401) return <Navigate to="/admin/login" replace state={{ from: pathname }} />
  if (token && auth.error) return <main className="frame py-8" role="alert">{auth.error.message} <button className={secondary} onClick={auth.retry}>Coba lagi</button> <button className={secondary} onClick={() => setSession(null)}>Keluar</button></main>
  return <div className="admin-shell min-h-screen text-ink">
    {token && <header className="px-4 pt-4 sm:px-8">
      <nav aria-label="Panel admin" className="admin-nav">
        <AdminBrand />
        <div className="admin-nav-links">
          <NavLink className={navItem} to="/admin/dashboard">Dashboard</NavLink>
          <NavLink className={navItem} to={menuPath}>Kelola menu</NavLink>
          <NavLink className={navItem} to="/admin/promo">Kalkulator promo</NavLink>
          <NavLink className={navItem} to="/admin/password">Ganti password</NavLink>
        </div>
        <button className="admin-logout" type="button" onClick={() => logout()}>
          <LogOut size={17} strokeWidth={2.5} aria-hidden="true" /> Keluar
        </button>
      </nav>
    </header>}
    <Outlet context={{ token, setSession, logout }} />
  </div>
}

export function AdminLogin() {
  const { token, setSession } = useOutletContext()
  const { state } = useLocation()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(() => state?.error ?? '')
  const [showPassword, setShowPassword] = useState(false)
  const loginRef = useRef(null)

  useGSAP(() => {
    gsap.matchMedia().add(MOTION_OK, () => {
      gsap.timeline()
        .from('.login-art', { xPercent: -6, autoAlpha: 0, duration: 1 })
        .from('.login-art-copy > *', { y: 24, autoAlpha: 0, stagger: 0.08 }, '<0.2')
        .from('.login-food', { y: 60, rotation: -8, autoAlpha: 0, duration: 1.2 }, '<0.1')
        .from('.login-form > *', { y: 18, autoAlpha: 0, stagger: 0.06 }, '<0.15')
      gsap.to('.login-food', { y: -10, duration: 2.8, ease: 'sine.inOut', yoyo: true, repeat: -1, delay: 1.4 })
    })
  }, { scope: loginRef })

  // A short shake points at the form after a wrong password without moving focus.
  useGSAP(() => {
    if (!error) return
    gsap.matchMedia().add(MOTION_OK, () => {
      gsap.fromTo('.login-card', { x: 0 }, { keyframes: { x: [-10, 9, -6, 4, 0] }, duration: 0.45, ease: 'power1.out' })
    })
  }, { scope: loginRef, dependencies: [error] })

  if (token) return <Navigate to={['/admin/dashboard', '/admin/promo', '/admin/password'].includes(state?.from) ? state.from : menuPath} replace />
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
  return <main ref={loginRef} className="login grid min-h-screen lg:grid-cols-[1.05fr_1fr]">
    <aside className="login-art">
      <AdminBrand light />
      <div className="login-art-copy">
        <p className="login-eyebrow">Panel owner</p>
        <p className="login-headline">Dapur promosi DJAJAN.</p>
        <p className="mt-4 max-w-sm leading-relaxed text-brand-soft/85">Kelola menu, buat caption dengan AI, dan lihat menu mana yang paling diminati.</p>
      </div>
      <img className="login-food" src={heroMacCheese} alt="" width="1448" height="1086" aria-hidden="true" />
      <Link className="login-back" to="/">
        <ArrowLeft size={18} strokeWidth={2.5} aria-hidden="true" /> Kembali ke katalog
      </Link>
    </aside>
    <div className="grid place-items-center px-4 py-10 sm:px-10">
      <div className="login-card">
        <form onSubmit={login} aria-busy={busy} className="login-form grid gap-5">
          <div>
            <h1 className="font-display text-3xl leading-tight font-extrabold tracking-tight sm:text-4xl">Masuk sebagai admin</h1>
            <p className="mt-2 text-sm leading-relaxed text-ink/70">Masukkan email dan kata sandi akun admin Anda.</p>
          </div>
          <label htmlFor="admin-email" className="text-sm font-bold">Email
            <input id="admin-email" className="login-input" type="email" name="email" autoComplete="username" required />
          </label>
          <div>
            <label htmlFor="admin-password" className="text-sm font-bold">Kata sandi</label>
            <div className="relative">
              <input id="admin-password" className="login-input pr-14" type={showPassword ? 'text' : 'password'} name="password" autoComplete="current-password" required />
              <button className="login-eye" type="button" aria-controls="admin-password" aria-pressed={showPassword}
                aria-label={showPassword ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi'} onClick={() => setShowPassword(value => !value)}>
                {showPassword ? <EyeOff size={19} strokeWidth={2.25} aria-hidden="true" /> : <Eye size={19} strokeWidth={2.25} aria-hidden="true" />}
              </button>
            </div>
          </div>
          {error && <p role="alert" className="dash-alert">{error}</p>}
          <button className="login-submit" disabled={busy}>
            {busy ? <><span className="login-spinner" aria-hidden="true" /> Sedang masuk…</> : 'Masuk'}
          </button>
        </form>
      </div>
    </div>
  </main>
}

function MenuForm({ menu, onSave, onCancel, busy, fromVision }) {
  const [available, setAvailable] = useState(menu.is_available)
  const nameInput = useRef(null)
  useEffect(() => {
    if (fromVision) nameInput.current?.focus()
  }, [fromVision])
  return <form className="grid gap-4 rounded-xl bg-white p-4 sm:p-6" onSubmit={onSave} aria-describedby={fromVision ? 'vision-review-note' : undefined}>
    <fieldset className="grid gap-4 sm:grid-cols-2" disabled={busy}>
      <legend className="mb-3 text-xl font-bold">{menu.id ? `Edit ${menu.name}` : 'Tambah menu'}</legend>
      <label>Nama menu<input ref={nameInput} className={field} name="name" maxLength={100} defaultValue={menu.name} required /></label>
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
  const [visionDraft, setVisionDraft] = useState(null)
  const [captionMenu, setCaptionMenu] = useState(null)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState(null)

  function openMenu(menu, draft = null) {
    setCaptionMenu(null)
    setSelected(menu)
    setVisionDraft(draft)
    setNotice(null)
  }

  function closeMenu() {
    setSelected(null)
    setVisionDraft(null)
  }

  async function mutate(action, success, onSuccess) {
    setBusy(true)
    setNotice(null)
    try {
      await action()
      retry()
      onSuccess?.()
      closeMenu()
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
      if (body.name.length > 100) throw new Error('Nama menu maksimal 100 karakter. Perpendek nama sebelum menyimpan.')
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
    }, 'Menu berhasil disimpan.', visionDraft?.onSaved)
  }
  return <main className="frame grid gap-5 py-8">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h1 className="text-3xl font-black">Kelola menu</h1>
      <button className="action" disabled={busy} onClick={() => openMenu(emptyMenu)}>Tambah menu</button>
    </div>
    {notice && <p role={notice.error ? 'alert' : 'status'} className={notice.error ? 'text-red-800' : 'text-green-800'}>{notice.text}</p>}
    <VisionImport token={token} onUnauthorized={logout} formOpen={Boolean(selected || captionMenu || busy)} onReview={(item, draft) => {
      openMenu({ ...emptyMenu, name: item.name, price: item.price ?? '' }, draft)
    }} />
    {selected && <>
      {visionDraft && <p id="vision-review-note" role="status" className="text-sm text-stone-700">
        Periksa nama dan harga dari foto, lalu isi kategori sebelum menyimpan.
      </p>}
      <MenuForm key={visionDraft?.key ?? selected.id ?? 'new'} menu={selected} onSave={save} busy={busy} onCancel={closeMenu} fromVision={Boolean(visionDraft)} />
    </>}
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
          <button className={secondary} disabled={busy} onClick={() => { closeMenu(); setCaptionMenu(menu) }}>Buat caption</button>
          <button className={secondary} disabled={busy} onClick={() => openMenu(menu)}>Edit</button>
          <button className={`${secondary} text-red-800`} disabled={busy} onClick={() => {
            if (window.confirm(`Hapus ${menu.name} dari katalog?`)) void mutate(() => request(`${menuPath}/${menu.id}`, { token, method: 'DELETE' }), 'Menu berhasil dihapus.')
          }}>Hapus</button>
        </div>
      </li>)}
    </ul>
  </main>
}
