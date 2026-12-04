import { useCallback, useEffect, useState } from 'react'
import { BrowserRouter, Link, Route, Routes, useParams } from 'react-router-dom'
import { fetchMenu, fetchMenus, NotFoundError } from './api'
import { track } from './tracking'

// Project format is "Rp25.000" (no space); Intl's IDR currency style would print "Rp 25.000".
const rupiah = { format: amount => `Rp${amount.toLocaleString('id-ID')}` }
const whatsappNumber = import.meta.env.VITE_WA_NUMBER?.trim()
const hasWhatsappNumber = /^62\d{7,13}$/.test(whatsappNumber ?? '')
const INSTAGRAM_URL = 'https://www.instagram.com/djajan.idn/'

// Backend stores categories in lower case ("mac & cheese"); show them capitalized.
function formatCategory(category) {
  return category.replace(/(^|\s)\S/g, letter => letter.toUpperCase())
}

// Loads data once per `key`; `retry` reloads after an error. A result belongs to the request that produced it,
// so a new key or a retry shows "loading" until its own answer arrives.
function useLoad(load, key) {
  const [attempt, setAttempt] = useState(0)
  const [result, setResult] = useState(null)
  const requestKey = `${key}#${attempt}`

  useEffect(() => {
    let active = true
    load()
      .then(data => active && setResult({ requestKey, status: 'success', data }))
      .catch(error => active && setResult({ requestKey, status: 'error', error }))
    return () => { active = false }
  }, [load, requestKey])

  const state = result?.requestKey === requestKey ? result : { status: 'loading' }
  return { ...state, retry: () => setAttempt(n => n + 1) }
}

function OrderLink({ menu, compact = false }) {
  const message = menu
    ? `Halo DJAJAN! Aku mau pesan ${menu.name} (${rupiah.format(menu.price)}). Masih ada?`
    : 'Halo DJAJAN! Aku mau tanya soal menu.'

  if (!hasWhatsappNumber) return <p className="text-sm">Pemesanan via WhatsApp belum tersedia.</p>

  return (
    <a
      className={compact ? 'menu-order' : 'action justify-center text-center'}
      href={`https://wa.me/${whatsappNumber}?text=${encodeURIComponent(message)}`}
      onClick={() => track('wa_click', menu?.id ?? null)}
    >
      Pesan via WhatsApp{compact && <span aria-hidden="true"> →</span>}
    </a>
  )
}

function LoadError({ onRetry }) {
  return (
    <div className="rounded-2xl bg-white p-6" role="alert">
      <p className="font-bold">Menu belum bisa dimuat. Cek koneksi internet kamu, lalu coba lagi.</p>
      <button className="action mt-4" type="button" onClick={onRetry}>Coba lagi</button>
    </div>
  )
}

// TODO(FS-2): logo dan foto menu belum diizinkan owner untuk dipublikasikan. Selama itu, tampilkan kotak warna
// brand berisi nama menu. Setelah izin ada, foto diunggah lewat panel admin dan tampil dari image_url.
function MenuPhoto({ menu, large = false }) {
  if (menu.image_url) {
    return <img className="menu-photo" src={menu.image_url} alt={menu.name} loading="lazy" width="800" height="600" />
  }
  return (
    <div className={`menu-photo photo-placeholder ${large ? 'text-4xl' : 'text-2xl'}`} role="img" aria-label={`Foto ${menu.name} menyusul`}>
      <span aria-hidden="true">{menu.name}</span>
    </div>
  )
}

function MenuCard({ menu }) {
  return (
    <li className="min-w-0">
      <article className="menu-card">
        <Link className="menu-card-link" to={`/menu/${menu.slug}`}>
          <MenuPhoto menu={menu} />
          <h3 className="mt-4 text-lg font-black">{menu.name}</h3>
          <p className="mt-1 line-clamp-2 text-sm">{menu.description}</p>
          <p className="price mt-3">{rupiah.format(menu.price)}</p>
        </Link>
        <OrderLink menu={menu} compact />
      </article>
    </li>
  )
}

function MenuGridSkeleton() {
  return (
    <ul className="mt-6 grid grid-cols-2 gap-x-4 gap-y-8 lg:grid-cols-4 lg:gap-x-8" aria-busy="true" aria-label="Memuat menu">
      {[0, 1, 2, 3].map(i => (
        <li key={i} className="animate-pulse">
          <div className="aspect-4/3 rounded-2xl bg-accent/60" />
          <div className="mt-4 h-5 w-2/3 rounded bg-accent/60" />
          <div className="mt-3 h-4 w-1/3 rounded bg-accent/60" />
        </li>
      ))}
    </ul>
  )
}

function Home() {
  const menus = useLoad(fetchMenus, 'home')
  const [category, setCategory] = useState('')

  useEffect(() => { track('page_view') }, [])

  const list = menus.status === 'success' ? menus.data : []
  const categories = [...new Set(list.map(menu => menu.category))]
  const shown = list.filter(menu => !category || menu.category === category)
  const cheapest = list.length > 0 ? Math.min(...list.map(menu => menu.price)) : null

  return (
    <main>
      <section className="hero">
        <div className="frame hero-layout">
          <div>
            <p className="mb-3 font-bold uppercase tracking-widest">DJAJAN · Surabaya</p>
            <h1 className="text-5xl font-black leading-none tracking-tight sm:text-7xl">Mac &amp;<br />Cheese</h1>
            <p className="mt-4 text-lg font-semibold">
              Creamy, cheesy, bikin happy.{cheapest !== null && ` Mulai ${rupiah.format(cheapest)}.`}
            </p>
            <a className="action mt-6" href="#menu">Lihat menu</a>
          </div>
          {/* TODO(FS-2): ganti dengan foto menu setelah ada izin owner. */}
          <div className="hero-placeholder" role="img" aria-label="Foto Mac & Cheese menyusul">
            <span aria-hidden="true">🧀</span>
          </div>
        </div>
      </section>
      <section className="py-10 sm:py-14" id="menu" aria-labelledby="menu-title">
        <div className="frame">
          <h2 id="menu-title" className="text-3xl font-black sm:text-4xl">Pilih Mac favoritmu</h2>
          {menus.status === 'loading' && <MenuGridSkeleton />}
          {menus.status === 'error' && <div className="mt-6"><LoadError onRetry={menus.retry} /></div>}
          {menus.status === 'success' && list.length === 0 && (
            <p className="mt-6 font-semibold">Menu lagi disiapkan. Cek lagi sebentar ya!</p>
          )}
          {/* One category means nothing to filter; the chips come back when owner adds another. */}
          {categories.length > 1 && (
            <div className="mt-5 flex flex-wrap gap-2" role="group" aria-label="Filter kategori">
              {['', ...categories].map(value => (
                <button key={value} className="filter" type="button" aria-pressed={category === value} onClick={() => setCategory(value)}>
                  {value ? formatCategory(value) : 'Semua'}
                </button>
              ))}
            </div>
          )}
          {shown.length > 0 && (
            <ul className="mt-6 grid grid-cols-2 gap-x-4 gap-y-8 lg:grid-cols-4 lg:gap-x-8">
              {shown.map(menu => <MenuCard key={menu.id} menu={menu} />)}
            </ul>
          )}
          <p className="mt-8 text-sm font-semibold">Menu lain lagi dalam pengembangan. Pantau terus ya! 💛</p>
        </div>
      </section>
    </main>
  )
}

function MenuDetail() {
  const { slug } = useParams()
  const loadMenu = useCallback(() => fetchMenu(slug), [slug])
  const menu = useLoad(loadMenu, slug)

  const menuId = menu.status === 'success' ? menu.data.id : null
  useEffect(() => { if (menuId) track('menu_view', menuId) }, [menuId])

  if (menu.status === 'error' && menu.error instanceof NotFoundError) return <NotFound />

  return (
    <main className="frame py-8">
      <Link className="inline-flex min-h-11 items-center font-semibold underline underline-offset-4" to="/">Kembali ke katalog</Link>
      {menu.status === 'loading' && <div className="mt-4 h-80 animate-pulse rounded-2xl bg-white" aria-busy="true" aria-label="Memuat menu" />}
      {menu.status === 'error' && <div className="mt-4"><LoadError onRetry={menu.retry} /></div>}
      {menu.status === 'success' && (
        <article className="mt-4 grid gap-6 rounded-2xl bg-white p-6 md:grid-cols-2">
          <MenuPhoto menu={menu.data} large />
          <div>
            <p className="font-semibold">{formatCategory(menu.data.category)}</p>
            <h1 className="my-3 text-3xl font-black sm:text-4xl">{menu.data.name}</h1>
            <p className="price mb-4 text-2xl">{rupiah.format(menu.data.price)}</p>
            <p className="mb-6">{menu.data.description}</p>
            {menu.data.is_available
              ? <OrderLink menu={menu.data} />
              : <p className="font-bold">Menu ini lagi habis. Cek menu lain dulu ya!</p>}
          </div>
        </article>
      )}
    </main>
  )
}

function NotFound() {
  return (
    <main className="frame py-8">
      <h1 className="mb-5 text-3xl font-black">Menu atau halaman tidak ditemukan</h1>
      <Link className="action" to="/">Kembali ke katalog</Link>
    </main>
  )
}

function App() {
  return (
    <BrowserRouter>
      <header className="bg-accent">
        <div className="frame flex min-h-18 items-center justify-between">
          {/* TODO(FS-2): pakai logo resmi setelah ada izin owner; sementara wordmark teks. */}
          <Link className="flex min-h-11 items-center text-2xl font-black tracking-tight" to="/">
            DJAJAN
          </Link>
        </div>
      </header>
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/menu/:slug" element={<MenuDetail />} />
        <Route path="*" element={<NotFound />} />
      </Routes>
      <footer className="bg-ink py-8 text-white">
        <div className="frame flex flex-wrap items-center justify-between gap-4">
          <p className="font-black">DJAJAN · Surabaya</p>
          <a className="inline-flex min-h-11 items-center font-semibold underline underline-offset-4" href={INSTAGRAM_URL} target="_blank" rel="noopener noreferrer">
            Instagram @djajan.idn
          </a>
        </div>
      </footer>
    </BrowserRouter>
  )
}

export default App
