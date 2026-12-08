import { useEffect, useState } from 'react'
import { BrowserRouter, Link, Navigate, Outlet, Route, Routes, useParams } from 'react-router-dom'
import { MotionConfig, motion } from 'motion/react'
import { ArrowDown, ArrowLeft, ArrowUp, ArrowUpRight, Eye, MapPin, UserRound, X } from 'lucide-react'
import { Drawer } from 'vaul'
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

const RIBBON_ITEMS = ['DJAJAN.', 'MAC & CHEESE', 'SURABAYA', 'SEJAK 2020', 'CREAMY & CHEESY']

const brandIconPaths = {
  whatsapp: 'M20.52 3.48A11.9 11.9 0 0 0 12.02 0C5.44 0 .08 5.35.08 11.94c0 2.1.55 4.16 1.59 5.97L0 24l6.23-1.63a11.9 11.9 0 0 0 5.78 1.47h.01c6.58 0 11.94-5.35 11.94-11.94a11.86 11.86 0 0 0-3.44-8.42ZM12.02 21.82a9.9 9.9 0 0 1-5.05-1.38l-.36-.21-3.7.97.99-3.6-.24-.37a9.87 9.87 0 0 1-1.52-5.29c0-5.47 4.45-9.92 9.93-9.92a9.85 9.85 0 0 1 7.01 2.91 9.83 9.83 0 0 1 2.89 7.02c0 5.47-4.45 9.87-9.95 9.87Zm5.45-7.42c-.3-.15-1.77-.87-2.04-.97-.27-.1-.47-.15-.67.15-.2.3-.77.97-.95 1.17-.17.2-.35.22-.65.07-.3-.15-1.26-.46-2.4-1.48-.89-.79-1.49-1.76-1.66-2.06-.17-.3-.02-.46.13-.61.13-.13.3-.35.45-.52.15-.18.2-.3.3-.5.1-.2.05-.37-.02-.52-.08-.15-.67-1.62-.92-2.22-.24-.58-.49-.5-.67-.51l-.57-.01c-.2 0-.52.07-.8.37-.27.3-1.04 1.02-1.04 2.49 0 1.47 1.07 2.89 1.22 3.09.15.2 2.11 3.22 5.11 4.51.71.31 1.27.49 1.7.63.72.23 1.37.2 1.89.12.58-.09 1.77-.72 2.02-1.42.25-.7.25-1.3.17-1.42-.07-.13-.27-.2-.57-.35Z',
  instagram: 'M12 2c3.26 0 3.65.01 4.93.07C20.33 2.23 21.77 3.67 21.93 7.07 21.99 8.35 22 8.74 22 12s-.01 3.65-.07 4.93c-.16 3.4-1.6 4.84-5 5C15.65 21.99 15.26 22 12 22s-3.65-.01-4.93-.07c-3.4-.16-4.84-1.6-5-5C2.01 15.65 2 15.26 2 12s.01-3.65.07-4.93c.16-3.4 1.6-4.84 5-5C8.35 2.01 8.74 2 12 2Zm0 1.8c-3.2 0-3.58.01-4.85.07-2.46.11-3.17.82-3.28 3.28-.06 1.27-.07 1.65-.07 4.85s.01 3.58.07 4.85c.11 2.46.82 3.17 3.28 3.28 1.27.06 1.65.07 4.85.07s3.58-.01 4.85-.07c2.46-.11 3.17-.82 3.28-3.28.06-1.27.07-1.65.07-4.85s-.01-3.58-.07-4.85c-.11-2.46-.82-3.17-3.28-3.28-1.27-.06-1.65-.07-4.85-.07Zm0 3.06a5.14 5.14 0 1 1 0 10.28 5.14 5.14 0 0 1 0-10.28Zm0 1.8a3.34 3.34 0 1 0 0 6.68 3.34 3.34 0 0 0 0-6.68Zm5.34-3.2a1.2 1.2 0 1 1 0 2.4 1.2 1.2 0 0 1 0-2.4Z',
  threads: 'M12 0C5.4 0 2 4.5 2 12s3.4 12 10 12c5 0 8.6-2.8 8.6-7 0-2.6-1.5-4.5-4-5.5-.4-3.5-2.2-5.3-5.1-5.3-2 0-3.6.8-4.6 2.3l1.7 1.2c.7-.9 1.6-1.4 2.9-1.4 1.8 0 2.8.9 3.1 2.6a13 13 0 0 0-2.8-.2c-3.1.2-5 1.7-5 4s1.9 3.8 4.6 3.8c3 0 4.9-1.8 5.2-5 1.3.8 1.9 2 1.9 3.5 0 2.9-2.6 4.9-6.5 4.9-5.2 0-7.8-3.6-7.8-9.9s2.6-9.9 7.8-9.9c4 0 6.2 1.8 7.3 5.5l2-.6C20 2.4 16.8 0 12 0Zm2.7 12.9c-.1 2.4-1.2 3.6-3.3 3.6-1.4 0-2.5-.7-2.5-1.8 0-1.2 1.1-1.9 3-2 1-.1 1.9 0 2.8.2Z',
}

function BrandIcon({ name, size = 18 }) {
  return <svg aria-hidden="true" viewBox="0 0 24 24" width={size} height={size} fill="currentColor"><path d={brandIconPaths[name]} /></svg>
}

// Backend stores categories in lower case ("mac & cheese"); show them capitalized.
function formatCategory(category) {
  return category.replace(/(^|\s)\S/g, letter => letter.toUpperCase())
}

function OrderLink({ menu, compact = false, className = '' }) {
  const message = menu
    ? `Halo DJAJAN! Aku mau pesan ${menu.name} (${rupiah.format(menu.price)}). Masih ada?`
    : 'Halo DJAJAN! Aku mau tanya soal menu.'

  if (menu?.is_available === false) return <p className="order-note">Menu sedang habis.</p>
  if (!hasWhatsappNumber) return <p className="order-note">Pemesanan via WhatsApp belum tersedia.</p>

  const baseClass = className || (compact ? 'menu-order' : 'action gap-2 justify-center')
  return (
    <a className={baseClass} href={`https://wa.me/${whatsappNumber}?text=${encodeURIComponent(message)}`} onClick={() => track('wa_click', menu?.id)}>
      <BrandIcon name="whatsapp" size={18} /> Pesan via WhatsApp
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

function BrandRibbon() {
  const items = [...RIBBON_ITEMS, ...RIBBON_ITEMS, ...RIBBON_ITEMS, ...RIBBON_ITEMS]
  return (
    <div className="brand-ribbon" aria-hidden="true">
      <div className="brand-ribbon-track">
        {items.map((label, idx) => (
          <span key={idx} className="brand-ribbon-item">
            {label}
            <span className="brand-ribbon-dot" />
          </span>
        ))}
      </div>
    </div>
  )
}

function QuickViewDrawer({ menu, onClose }) {
  return (
    <Drawer.Root open={Boolean(menu)} onOpenChange={open => { if (!open) onClose() }}>
      <Drawer.Portal>
        <Drawer.Overlay className="vaul-overlay" />
        <Drawer.Content className="vaul-content">
          <div className="vaul-handle" aria-hidden="true" />
          {menu && (
            <div className="overflow-y-auto px-5 pt-2 pb-2">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <span className="menu-category-badge">{formatCategory(menu.category)}</span>
                  <Drawer.Title className="mt-2 font-display text-2xl leading-tight font-extrabold tracking-tight text-ink">
                    {menu.name}
                  </Drawer.Title>
                </div>
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Tutup pratinjau"
                  className="inline-flex size-10 shrink-0 cursor-pointer items-center justify-center rounded-full border-2 border-ink bg-white text-ink hover:bg-accent"
                >
                  <X size={18} strokeWidth={2.5} aria-hidden="true" />
                </button>
              </div>
              <div className="mt-4 overflow-hidden rounded-(--radius-media) border-2 border-ink">
                <MenuPhoto menu={menu} large />
              </div>
              <p className="price mt-4 text-2xl">{rupiah.format(menu.price)}</p>
              <Drawer.Description className="mt-2 text-sm leading-relaxed text-ink/90">
                {menu.description}
              </Drawer.Description>
              <div className="mt-5 flex flex-col gap-2.5">
                <OrderLink menu={menu} />
                <Link
                  to={`/menu/${menu.slug}`}
                  onClick={onClose}
                  className="menu-secondary-btn inline-flex w-full"
                >
                  Buka halaman detail <ArrowUpRight size={16} strokeWidth={2.5} aria-hidden="true" />
                </Link>
              </div>
            </div>
          )}
        </Drawer.Content>
      </Drawer.Portal>
    </Drawer.Root>
  )
}

function MenuCard({ menu, index, onQuickView }) {
  return (
    <motion.li
      className="min-w-0"
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.32, delay: Math.min(index * 0.05, 0.2), ease: [0.22, 1, 0.36, 1] }}
    >
      <motion.article
        className="menu-card"
        whileHover={{ y: -3 }}
        transition={{ type: 'spring', stiffness: 360, damping: 24 }}
      >
        <Link className="menu-card-media-wrap" to={`/menu/${menu.slug}`} aria-label={`Lihat detail ${menu.name}`}>
          <span className="menu-price-tag">{rupiah.format(menu.price)}</span>
          <MenuPhoto menu={menu} />
        </Link>
        <div className="menu-card-body">
          <div>
            <span className="menu-card-category">{formatCategory(menu.category)}</span>
            <Link className="menu-card-link mt-1" to={`/menu/${menu.slug}`}>
              <h3 className="text-2xl leading-tight font-extrabold tracking-tight">{menu.name}</h3>
            </Link>
            <p className="mt-2 text-sm/relaxed text-ink/85">{menu.description}</p>
          </div>
          <div className="menu-card-actions">
            <OrderLink menu={menu} compact />
            <button
              type="button"
              onClick={() => onQuickView(menu)}
              className="menu-secondary-btn inline-flex size-11 px-0 sm:hidden"
              aria-label={`Lihat cepat ${menu.name}`}
              title={`Lihat cepat ${menu.name}`}
            >
              <Eye size={18} strokeWidth={2.5} aria-hidden="true" />
            </button>
            <Link
              to={`/menu/${menu.slug}`}
              className="menu-secondary-btn hidden size-11 px-0 sm:inline-flex"
              aria-label={`Detail ${menu.name}`}
              title={`Detail ${menu.name}`}
            >
              <ArrowUpRight size={18} strokeWidth={2.5} aria-hidden="true" />
            </Link>
          </div>
        </div>
      </motion.article>
    </motion.li>
  )
}

function Home() {
  const [category, setCategory] = useState('')
  const [quickMenu, setQuickMenu] = useState(null)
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
          <motion.div
            className="hero-copy"
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
          >
            <h1 id="catalog-title">Mac &amp;<br />Cheese.</h1>
            <p className="mt-3 max-w-[42ch] text-base font-medium sm:mt-4 sm:text-lg">
              Creamy, cheesy, bikin happy.{allMenus.length > 0 && ` Mulai ${rupiah.format(Math.min(...allMenus.map(menu => menu.price)))}.`}
            </p>
          </motion.div>
          <motion.div
            className="hero-art"
            aria-hidden="true"
            initial={{ opacity: 0, scale: 0.94 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.45, delay: 0.08, ease: [0.22, 1, 0.36, 1] }}
          >
            <img className="hero-splash" src={cheeseSplash} alt="" width="2172" height="724" />
            <img className="hero-food" src={heroMacCheese} alt="" width="1448" height="1086" fetchPriority="high" />
          </motion.div>
          <a className="action w-full justify-center gap-2 sm:col-start-1 sm:row-start-2 sm:w-auto sm:justify-self-start" href="#menu">
            Lihat menu
            <ArrowDown size={18} strokeWidth={2.5} aria-hidden="true" />
          </a>
        </div>
      </section>
      <BrandRibbon />
      <section className="menu-section" id="menu" aria-labelledby="menu-title">
        <div className="frame">
          <div className="menu-header">
            <h2 id="menu-title" className="text-3xl leading-tight font-extrabold tracking-tight sm:text-5xl">
              Pilih Mac favoritmu
            </h2>
            {menus.length > 0 && (
              <span className="menu-count-pill">{menus.length} varian tersedia</span>
            )}
          </div>
          {loading && (
            <ul className="menu-grid mt-7" aria-busy="true" aria-label="Memuat menu">
              {[0, 1, 2, 3].map(index => (
                <li key={index} className="overflow-hidden rounded-(--radius-card) border-2 border-ink/20 bg-white animate-pulse motion-reduce:animate-none">
                  <div className="aspect-4/3 bg-accent/55" />
                  <div className="p-5">
                    <div className="h-4 w-24 rounded bg-brand-soft" />
                    <div className="mt-2 h-6 w-2/3 rounded bg-accent/60" />
                    <div className="mt-2.5 h-10 w-full rounded bg-brand-soft" />
                    <div className="mt-4 h-11 w-full rounded-(--radius-control) bg-accent/55" />
                  </div>
                </li>
              ))}
            </ul>
          )}
          {error && (
            <div className="mt-6 rounded-(--radius-card) border-2 border-ink bg-white p-6" role="alert">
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
          {menus.length > 0 && (
            <ul id="catalog-menu-grid" className="menu-grid mt-7" aria-label="Daftar menu">
              {menus.map((menu, index) => (
                <MenuCard key={menu.slug} menu={menu} index={index} onQuickView={setQuickMenu} />
              ))}
            </ul>
          )}
        </div>
      </section>
      <QuickViewDrawer menu={quickMenu} onClose={() => setQuickMenu(null)} />
    </main>
  )
}

function MenuDetail() {
  const { slug } = useParams()
  const { data, loading, error, retry } = useLoad(`/menus/${encodeURIComponent(slug)}`)
  const { data: listData } = useLoad('/menus')
  const menu = data?.menu
  const menuId = menu?.id
  const otherMenus = (listData?.menus ?? []).filter(item => item.slug !== slug).slice(0, 3)

  useEffect(() => { if (menuId) track('menu_view', menuId) }, [menuId])

  if (loading) {
    return (
      <main className="frame pt-4 pb-10 sm:pt-6 sm:pb-14" role="status" aria-label="Memuat detail menu…">
        <div className="h-11 w-48 rounded-(--radius-pill) bg-white/80 animate-pulse motion-reduce:animate-none" />
        <div className="menu-detail-card animate-pulse motion-reduce:animate-none">
          <div className="aspect-4/3 w-full rounded-(--radius-media) bg-accent/55" />
          <div className="space-y-3">
            <div className="h-6 w-28 rounded-(--radius-pill) bg-accent/60" />
            <div className="h-9 w-2/3 rounded bg-accent/60" />
            <div className="h-7 w-1/3 rounded bg-brand-soft" />
            <div className="h-16 w-full rounded bg-brand-soft" />
            <div className="h-12 w-52 rounded-(--radius-control) bg-accent/60" />
          </div>
        </div>
      </main>
    )
  }
  if (error && error.status !== 404) {
    return (
      <main className="frame py-8" role="alert">
        <div className="rounded-(--radius-card) border-2 border-ink bg-white p-6">
          <p className="font-bold">{error.message}</p>
          <button className="action mt-4" type="button" onClick={retry}>Coba lagi</button>
        </div>
      </main>
    )
  }
  if (!menu) return <NotFound />

  return (
    <main className="frame pt-4 pb-10 sm:pt-6 sm:pb-14">
      <Link className="catalog-back" to="/">
        <span className="catalog-back-arrow" aria-hidden="true">
          <ArrowLeft size={18} strokeWidth={2.5} />
        </span>
        Kembali ke katalog
      </Link>
      <motion.article
        className="menu-detail menu-detail-card"
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
      >
        <MenuPhoto menu={menu} large />
        <div>
          <span className="menu-category-badge">{formatCategory(menu.category)}</span>
          <h1 className="mt-3 text-3xl leading-tight font-extrabold tracking-tight sm:text-5xl">{menu.name}</h1>
          <p className="price mt-2.5 text-2xl sm:text-3xl">{rupiah.format(menu.price)}</p>
          <p className="mt-4 max-w-[60ch] text-base leading-relaxed text-ink/90">{menu.description}</p>
          <div className="mt-6 hidden md:block">
            <OrderLink menu={menu} />
          </div>
        </div>
      </motion.article>

      {otherMenus.length > 0 && (
        <section className="mt-10 sm:mt-14" aria-labelledby="other-menus-title">
          <h2 id="other-menus-title" className="text-2xl font-extrabold tracking-tight sm:text-3xl">Menu lainnya</h2>
          <ul className="other-menus-grid">
            {otherMenus.map(item => (
              <li key={item.slug}>
                <Link className="other-menu-card" to={`/menu/${item.slug}`}>
                  <div className="other-menu-thumb" aria-hidden="true">
                    <MenuPhoto menu={item} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-display text-base font-extrabold text-ink">{item.name}</p>
                    <p className="price text-sm">{rupiah.format(item.price)}</p>
                  </div>
                  <ArrowUpRight size={18} strokeWidth={2.5} className="shrink-0 text-ink/70" aria-hidden="true" />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="detail-sticky-bar">
        <div className="detail-sticky-inner">
          <div className="min-w-0">
            <p className="text-xs font-bold text-ink/75">Harga</p>
            <p className="price text-lg leading-tight">{rupiah.format(menu.price)}</p>
          </div>
          <OrderLink menu={menu} />
        </div>
      </div>
    </main>
  )
}

function NotFound() {
  return (
    <main className="frame py-12">
      <h1 className="mb-5 text-3xl font-extrabold">Menu atau halaman tidak ditemukan</h1>
      <Link className="action" to="/">Kembali ke katalog</Link>
    </main>
  )
}

function PublicLayout() {
  return (
    <MotionConfig reducedMotion="user">
      <div className="catalog-layout" id="top">
        <header className="catalog-header">
          <div className="frame flex min-h-16 items-center justify-between">
            {/* TODO(FS-2): pakai logo resmi setelah ada izin owner; sementara wordmark teks. */}
            <Link className="catalog-wordmark" to="/">
              DJAJAN<span aria-hidden="true">.</span>
            </Link>
            <Link className="catalog-icon-link" to="/admin/login" aria-label="Login Admin" title="Login Admin">
              <UserRound size={19} strokeWidth={2.25} aria-hidden="true" />
            </Link>
          </div>
        </header>
        <Outlet />
        <footer className="catalog-footer">
          <div className="frame">
            <div className="footer-top-grid">
              <div>
                <h2 className="footer-cta-title">
                  Menu lainnya sedang disiapkan. Pantau terus, ya!
                </h2>
                <OrderLink className="footer-cta-btn" />
              </div>
              <nav className="footer-social-list" aria-label="Media sosial DJAJAN">
                {[
                  ['instagram', 'Instagram', '@djajan.idn', INSTAGRAM_URL],
                  ['threads', 'Threads', '@djajan.idn', THREADS_URL],
                  ['whatsapp', 'WhatsApp', 'Chat langsung', BUSINESS_WHATSAPP_URL],
                ].map(([icon, label, handle, href]) => (
                  <a key={icon} className="footer-social-row" href={href} target="_blank" rel="noopener noreferrer">
                    <span className="inline-flex items-center gap-3">
                      <BrandIcon name={icon} size={18} />
                      <span>{label}</span>
                      <span className="font-normal opacity-75">{handle}</span>
                    </span>
                    <ArrowUpRight size={18} strokeWidth={2.25} aria-hidden="true" />
                  </a>
                ))}
              </nav>
            </div>
            <div className="footer-wordmark-wrap">
              <span className="footer-wordmark-giant" aria-hidden="true">
                DJAJAN<span>.</span>
              </span>
            </div>
            <div className="footer-bottom-bar">
              <p className="inline-flex items-center gap-1.5 font-semibold">
                <MapPin size={15} strokeWidth={2.5} className="text-accent" aria-hidden="true" />
                Surabaya · Sejak 2020
              </p>
              <p>Njajanlah sebelum njajan itu dilarang.</p>
              <a href="#top" className="inline-flex items-center gap-1 font-bold text-accent hover:underline underline-offset-4">
                Ke atas <ArrowUp size={15} strokeWidth={2.5} aria-hidden="true" />
              </a>
            </div>
          </div>
        </footer>
      </div>
    </MotionConfig>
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
