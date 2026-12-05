import { useEffect, useRef, useState } from 'react'
import { BrowserRouter, Link, Navigate, Outlet, Route, Routes, useParams } from 'react-router-dom'
import { useLoad } from './use-load'
import { track } from './tracking'
import { AdminLayout, AdminLogin, AdminMenus } from './Admin'
import Dashboard from './Dashboard'
import heroMacCheese from './hero-mac-cheese.webp'
import cheeseSplash from './cheese-splash.webp'

// Project format is "Rp25.000" (no space); Intl's IDR currency style would print "Rp 25.000".
const rupiah = { format: amount => `Rp${amount.toLocaleString('id-ID')}` }
const whatsappNumber = import.meta.env.VITE_WA_NUMBER?.trim()
const hasWhatsappNumber = /^62\d{7,13}$/.test(whatsappNumber ?? '')
const INSTAGRAM_URL = 'https://www.instagram.com/djajan.idn/'
const THREADS_URL = 'https://www.threads.com/@djajan.idn'
const BUSINESS_WHATSAPP_URL = 'https://wa.me/62895347347581'

const iconPaths = {
  whatsapp: 'M20.52 3.48A11.9 11.9 0 0 0 12.02 0C5.44 0 .08 5.35.08 11.94c0 2.1.55 4.16 1.59 5.97L0 24l6.23-1.63a11.9 11.9 0 0 0 5.78 1.47h.01c6.58 0 11.94-5.35 11.94-11.94a11.86 11.86 0 0 0-3.44-8.42ZM12.02 21.82a9.9 9.9 0 0 1-5.05-1.38l-.36-.21-3.7.97.99-3.6-.24-.37a9.87 9.87 0 0 1-1.52-5.29c0-5.47 4.45-9.92 9.93-9.92a9.85 9.85 0 0 1 7.01 2.91 9.83 9.83 0 0 1 2.89 7.02c0 5.47-4.45 9.87-9.95 9.87Zm5.45-7.42c-.3-.15-1.77-.87-2.04-.97-.27-.1-.47-.15-.67.15-.2.3-.77.97-.95 1.17-.17.2-.35.22-.65.07-.3-.15-1.26-.46-2.4-1.48-.89-.79-1.49-1.76-1.66-2.06-.17-.3-.02-.46.13-.61.13-.13.3-.35.45-.52.15-.18.2-.3.3-.5.1-.2.05-.37-.02-.52-.08-.15-.67-1.62-.92-2.22-.24-.58-.49-.5-.67-.51l-.57-.01c-.2 0-.52.07-.8.37-.27.3-1.04 1.02-1.04 2.49 0 1.47 1.07 2.89 1.22 3.09.15.2 2.11 3.22 5.11 4.51.71.31 1.27.49 1.7.63.72.23 1.37.2 1.89.12.58-.09 1.77-.72 2.02-1.42.25-.7.25-1.3.17-1.42-.07-.13-.27-.2-.57-.35Z',
  instagram: 'M12 2c3.26 0 3.65.01 4.93.07C20.33 2.23 21.77 3.67 21.93 7.07 21.99 8.35 22 8.74 22 12s-.01 3.65-.07 4.93c-.16 3.4-1.6 4.84-5 5C15.65 21.99 15.26 22 12 22s-3.65-.01-4.93-.07c-3.4-.16-4.84-1.6-5-5C2.01 15.65 2 15.26 2 12s.01-3.65.07-4.93c.16-3.4 1.6-4.84 5-5C8.35 2.01 8.74 2 12 2Zm0 1.8c-3.2 0-3.58.01-4.85.07-2.46.11-3.17.82-3.28 3.28-.06 1.27-.07 1.65-.07 4.85s.01 3.58.07 4.85c.11 2.46.82 3.17 3.28 3.28 1.27.06 1.65.07 4.85.07s3.58-.01 4.85-.07c2.46-.11 3.17-.82 3.28-3.28.06-1.27.07-1.65.07-4.85s-.01-3.58-.07-4.85c-.11-2.46-.82-3.17-3.28-3.28-1.27-.06-1.65-.07-4.85-.07Zm0 3.06a5.14 5.14 0 1 1 0 10.28 5.14 5.14 0 0 1 0-10.28Zm0 1.8a3.34 3.34 0 1 0 0 6.68 3.34 3.34 0 0 0 0-6.68Zm5.34-3.2a1.2 1.2 0 1 1 0 2.4 1.2 1.2 0 0 1 0-2.4Z',
  threads: 'M12 0C5.4 0 2 4.5 2 12s3.4 12 10 12c5 0 8.6-2.8 8.6-7 0-2.6-1.5-4.5-4-5.5-.4-3.5-2.2-5.3-5.1-5.3-2 0-3.6.8-4.6 2.3l1.7 1.2c.7-.9 1.6-1.4 2.9-1.4 1.8 0 2.8.9 3.1 2.6a13 13 0 0 0-2.8-.2c-3.1.2-5 1.7-5 4s1.9 3.8 4.6 3.8c3 0 4.9-1.8 5.2-5 1.3.8 1.9 2 1.9 3.5 0 2.9-2.6 4.9-6.5 4.9-5.2 0-7.8-3.6-7.8-9.9s2.6-9.9 7.8-9.9c4 0 6.2 1.8 7.3 5.5l2-.6C20 2.4 16.8 0 12 0Zm2.7 12.9c-.1 2.4-1.2 3.6-3.3 3.6-1.4 0-2.5-.7-2.5-1.8 0-1.2 1.1-1.9 3-2 1-.1 1.9 0 2.8.2Z',
  person: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm0-6a2 2 0 1 1 0 4 2 2 0 0 1 0-4Zm0 8c-4.4 0-8 2.2-8 5v1h16v-1c0-2.8-3.6-5-8-5Zm-5.6 4c.9-1.1 3-2 5.6-2s4.7.9 5.6 2H6.4Z',
}

function CatalogIcon({ name }) {
  return <svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20" fill="currentColor"><path d={iconPaths[name]} /></svg>
}

// Backend stores categories in lower case ("mac & cheese"); show them capitalized.
function formatCategory(category) {
  return category.replace(/(^|\s)\S/g, letter => letter.toUpperCase())
}

function OrderLink({ menu, compact = false }) {
  const message = menu
    ? `Halo DJAJAN! Aku mau pesan ${menu.name} (${rupiah.format(menu.price)}). Masih ada?`
    : 'Halo DJAJAN! Aku mau tanya soal menu.'

  if (menu?.is_available === false) return <p className="order-note">Menu sedang habis.</p>
  if (!hasWhatsappNumber) return <p className="order-note">Pemesanan via WhatsApp belum tersedia.</p>

  return (
    <a className={compact ? 'menu-order' : 'action gap-2 justify-center'} href={`https://wa.me/${whatsappNumber}?text=${encodeURIComponent(message)}`} onClick={() => track('wa_click', menu?.id)}>
      <CatalogIcon name="whatsapp" /> Pesan via WhatsApp
    </a>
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
          <div className="menu-card-copy">
            <h3 className="text-xl font-black tracking-tight">{menu.name}</h3>
            <p className="mt-1 line-clamp-2 text-sm/relaxed">{menu.description}</p>
            <p className="price mt-3">{rupiah.format(menu.price)}</p>
          </div>
        </Link>
        <OrderLink menu={menu} compact />
      </article>
    </li>
  )
}

function MenuRail({ menus }) {
  const railRef = useRef(null)
  const [edges, setEdges] = useState({ start: true, end: true })

  useEffect(() => {
    const rail = railRef.current
    function updateEdges() {
      const start = rail.scrollLeft <= 1
      const end = rail.scrollLeft + rail.clientWidth >= rail.scrollWidth - 1
      setEdges(current => current.start === start && current.end === end ? current : { start, end })
    }
    updateEdges()
    const observer = new ResizeObserver(updateEdges)
    observer.observe(rail)
    rail.addEventListener('scroll', updateEdges, { passive: true })
    return () => {
      observer.disconnect()
      rail.removeEventListener('scroll', updateEdges)
    }
  }, [menus.length])

  function move(direction) {
    const rail = railRef.current
    const [first, second] = rail.children
    if (second) rail.scrollBy({ left: direction * (second.offsetLeft - first.offsetLeft) })
  }

  return (
    <div className="mt-5">
      <ul ref={railRef} id="catalog-menu-rail" className="menu-grid menu-rail" aria-label="Daftar menu">
        {menus.map(menu => <MenuCard key={menu.slug} menu={menu} />)}
      </ul>
      {!(edges.start && edges.end) && (
        <div className="menu-rail-controls" role="group" aria-label="Geser daftar menu">
          {[[-1, 'Menu sebelumnya', edges.start], [1, 'Menu berikutnya', edges.end]].map(([direction, label, disabled]) => (
            <button key={direction} type="button" className="catalog-icon-link" aria-label={label} aria-controls="catalog-menu-rail" aria-disabled={disabled} onClick={() => { if (!disabled) move(direction) }}>
              <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d={direction < 0 ? 'm12 5-7 7 7 7M5 12h14' : 'm12 5 7 7-7 7m7-7H5'} />
              </svg>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

function Home() {
  const [category, setCategory] = useState('')
  const { data, loading, error, retry } = useLoad('/menus')
  const allMenus = data?.menus ?? []
  const categories = [...new Set(allMenus.map(menu => menu.category))]
  const menus = allMenus.filter(menu => !category || menu.category === category)
  useEffect(() => { track('page_view') }, [])

  return (
    <main className="catalog-home">
      <section className="hero" aria-labelledby="catalog-title">
        <span className="catalog-ingredient hero-ingredient-chip" aria-hidden="true" />
        <span className="catalog-ingredient hero-ingredient-cheddar" aria-hidden="true" />
        <div className="frame hero-layout">
          <div className="hero-copy">
            <h1 id="catalog-title">Mac &amp;<br />Cheese.</h1>
            <p className="mt-3 max-w-[42ch] text-base font-medium sm:mt-4 sm:text-lg">Creamy, cheesy, bikin happy.{allMenus.length > 0 && ` Mulai ${rupiah.format(Math.min(...allMenus.map(menu => menu.price)))}.`}</p>
          </div>
          <div className="hero-art" aria-hidden="true">
            <img className="hero-splash" src={cheeseSplash} alt="" width="2172" height="724" />
            <img className="hero-food" src={heroMacCheese} alt="" width="1448" height="1086" fetchPriority="high" />
          </div>
          <a className="action gap-2 justify-self-center sm:col-start-1 sm:row-start-2 sm:justify-self-start" href="#menu">
            Lihat menu
            <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M12 5v14m-6-6 6 6 6-6" />
            </svg>
          </a>
        </div>
      </section>
      <section className="py-8 sm:py-12" id="menu" aria-labelledby="menu-title">
        <span className="catalog-ingredient menu-ingredient-macaroni" aria-hidden="true" />
        <div className="frame">
          <h2 id="menu-title" className="text-2xl leading-tight font-extrabold tracking-tight sm:text-4xl">Pilih Mac favoritmu</h2>
          {loading && (
            <ul className="menu-grid mt-6" aria-busy="true" aria-label="Memuat menu">
              {[0, 1, 2, 3].map(index => (
                <li key={index} className="animate-pulse motion-reduce:animate-none">
                  <div className="aspect-4/3 rounded-2xl bg-accent/60" />
                  <div className="mt-4 h-5 w-2/3 rounded bg-accent/60" />
                  <div className="mt-3 h-4 w-1/3 rounded bg-accent/60" />
                </li>
              ))}
            </ul>
          )}
          {error && (
            <div className="mt-6 rounded-2xl bg-white p-6" role="alert">
              <p className="font-bold">Menu belum bisa dimuat. Cek koneksi internet kamu, lalu coba lagi.</p>
              <button className="action mt-4" type="button" onClick={retry}>Coba lagi</button>
            </div>
          )}
          {!loading && !error && !menus.length && <p className="mt-6 font-semibold">Menu lagi disiapkan. Cek lagi sebentar ya!</p>}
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
          {menus.length > 0 && <MenuRail key={category} menus={menus} />}
        </div>
      </section>
      <section className="catalog-contact" aria-labelledby="catalog-contact-title">
        <div className="frame catalog-banner">
          <h2 id="catalog-contact-title">Menu lainnya sedang disiapkan. Pantau terus, ya!</h2>
          <OrderLink />
        </div>
      </section>
    </main>
  )
}

function MenuDetail() {
  const { slug } = useParams()
  const { data, loading, error, retry } = useLoad(`/menus/${encodeURIComponent(slug)}`)
  const menu = data?.menu
  const menuId = menu?.id
  useEffect(() => { if (menuId) track('menu_view', menuId) }, [menuId])
  if (loading) return <main className="frame py-8" role="status">Memuat detail menu…</main>
  if (error && error.status !== 404) return <main className="frame py-8" role="alert">{error.message} <button className="filter" onClick={retry}>Coba lagi</button></main>
  if (!menu) return <NotFound />

  return (
    <main className="frame pt-4 pb-8 sm:pt-6 sm:pb-12">
      <Link className="catalog-back" to="/">
        <span className="catalog-back-arrow" aria-hidden="true">
          <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="m12 5-7 7 7 7M5 12h14" />
          </svg>
        </span>
        Kembali ke katalog
      </Link>
      <article className="menu-detail mt-4 grid items-center gap-5 rounded-2xl bg-white p-4 sm:p-6 md:grid-cols-2 md:gap-10">
        <MenuPhoto menu={menu} large />
        <div>
          <h1 className="text-3xl leading-tight font-extrabold tracking-tight sm:text-4xl">{menu.name}</h1>
          <p className="mt-1 text-sm font-medium">{formatCategory(menu.category)}</p>
          <p className="price mt-3 text-xl">{rupiah.format(menu.price)}</p>
          <p className="mt-3 mb-5 max-w-[65ch] leading-relaxed">{menu.description}</p>
          <OrderLink menu={menu} />
        </div>
      </article>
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

function PublicLayout() {
  return (
    <div className="catalog-layout">
      <header className="catalog-header">
        <div className="frame flex min-h-16 items-center justify-between">
          {/* TODO(FS-2): pakai logo resmi setelah ada izin owner; sementara wordmark teks. */}
          <Link className="catalog-wordmark" to="/">
            DJAJAN<span aria-hidden="true">.</span>
          </Link>
          <Link className="catalog-icon-link" to="/admin/login" aria-label="Login Admin" title="Login Admin">
            <CatalogIcon name="person" />
          </Link>
        </div>
      </header>
      <Outlet />
      <footer className="catalog-footer bg-ink text-white">
        <div className="frame catalog-footer-inner">
          <div className="catalog-footer-brand">
            <p className="text-xl font-black tracking-tight">DJAJAN<span className="text-accent" aria-hidden="true">.</span></p>
            <p className="mt-1 text-sm text-brand-soft">Surabaya · Sejak 2020</p>
          </div>
          <nav className="catalog-footer-social" aria-label="Media sosial DJAJAN">
            {[
              ['whatsapp', 'WhatsApp', BUSINESS_WHATSAPP_URL],
              ['instagram', 'Instagram', INSTAGRAM_URL],
              ['threads', 'Threads', THREADS_URL],
            ].map(([icon, label, href]) => (
              <a key={icon} className="catalog-icon-link" href={href} aria-label={label} title={label} target="_blank" rel="noopener noreferrer">
                <CatalogIcon name={icon} />
              </a>
            ))}
          </nav>
          <p className="catalog-footer-tagline">Njajanlah sebelum njajan itu dilarang.</p>
        </div>
      </footer>
    </div>
  )
}

function App() {
  return <BrowserRouter>
    <Routes>
      <Route element={<PublicLayout />}>
        <Route index element={<Home />} />
        <Route path="menu/:slug" element={<MenuDetail />} />
        <Route path="*" element={<NotFound />} />
      </Route>
      <Route path="admin" element={<AdminLayout />}>
        <Route index element={<Navigate to="/admin/menus" replace />} />
        <Route path="login" element={<AdminLogin />} />
        <Route path="menus" element={<AdminMenus />} />
        <Route path="dashboard" element={<Dashboard />} />
      </Route>
    </Routes>
  </BrowserRouter>
}

export default App
