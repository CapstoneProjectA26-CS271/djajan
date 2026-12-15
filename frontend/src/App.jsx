import { useEffect, useRef, useState } from 'react'
import { BrowserRouter, Link, Navigate, Outlet, Route, Routes, useLocation, useParams } from 'react-router-dom'
import gsap from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import { useGSAP } from '@gsap/react'
import { ArrowDown, ArrowLeft, ArrowUp, ArrowUpRight, MapPin, UserRound } from 'lucide-react'
import { MOTION_OK, SmoothScroll } from './smooth-scroll'
import { useLoad } from './use-load'
import { track } from './tracking'
import { AdminLayout, AdminLogin, AdminMenus } from './Admin'
import AdminPassword from './AdminPassword'
import Dashboard from './Dashboard'
import djajanLogo from './djajan-hero-logo.webp'
import PromoCalculator from './PromoCalculator'
import cheeseSplash from './cheese-splash.webp'

// Project format is "Rp25.000" (no space); Intl's IDR currency style would print "Rp 25.000".
const rupiah = { format: amount => `Rp${amount.toLocaleString('id-ID')}` }
const whatsappNumber = import.meta.env.VITE_WA_NUMBER?.trim()
const hasWhatsappNumber = /^62\d{7,13}$/.test(whatsappNumber ?? '')
const INSTAGRAM_URL = 'https://www.instagram.com/djajan.idn/'
const THREADS_URL = 'https://www.threads.com/@djajan.idn'
const LOCATION_ADDRESS = ['Jl. Bumiarjo No.24, RT.009/RW.05', 'Darmo, Kec. Wonokromo, Surabaya', 'Jawa Timur 60241']
const LOCATION_MAP_QUERY = encodeURIComponent('Jl. Bumiarjo No.24, Darmo, Wonokromo, Surabaya, Jawa Timur 60241')
const LOCATION_MAP_URL = `https://www.google.com/maps/search/?api=1&query=${LOCATION_MAP_QUERY}`
const LOCATION_MAP_EMBED_URL = `https://www.google.com/maps?q=${LOCATION_MAP_QUERY}&z=17&output=embed`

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

// WhatsApp can take a second or two to open on some phones; the toast tells the visitor the tap worked.
const WA_OPENING_EVENT = 'djajan:wa-opening'

function WhatsappToast() {
  const [visible, setVisible] = useState(false)
  useEffect(() => {
    let timer
    function show() {
      setVisible(true)
      clearTimeout(timer)
      timer = setTimeout(() => setVisible(false), 2600)
    }
    // Coming back from WhatsApp restores the page from the back/forward cache with the toast still up.
    function hide() { setVisible(false) }
    window.addEventListener(WA_OPENING_EVENT, show)
    window.addEventListener('pageshow', hide)
    return () => {
      clearTimeout(timer)
      window.removeEventListener(WA_OPENING_EVENT, show)
      window.removeEventListener('pageshow', hide)
    }
  }, [])
  return (
    <div className="wa-toast" data-visible={visible} role="status" aria-live="polite">
      {visible && <><BrandIcon name="whatsapp" size={18} /> Membuka WhatsApp…</>}
    </div>
  )
}

function OrderLink({ menu, compact = false, className = '' }) {
  const message = menu
    ? `Halo DJAJAN! Aku mau pesan ${menu.name} (${rupiah.format(menu.price)}). Masih ada?`
    : 'Halo DJAJAN! Aku mau tanya soal menu.'

  if (menu?.is_available === false) return <p className="order-note">Menu sedang habis.</p>
  if (!hasWhatsappNumber) return <p className="order-note">Pemesanan via WhatsApp belum tersedia.</p>

  const baseClass = className || (compact ? 'menu-order' : 'action gap-2 justify-center')
  return (
    <a
      className={baseClass}
      href={`https://wa.me/${whatsappNumber}?text=${encodeURIComponent(message)}`}
      onClick={() => {
        track('wa_click', menu?.id)
        window.dispatchEvent(new Event(WA_OPENING_EVENT))
      }}
    >
      <BrandIcon name="whatsapp" size={18} />
      {compact ? <>Pesan<span className="sr-only"> {menu?.name} via WhatsApp</span></> : 'Pesan via WhatsApp'}
    </a>
  )
}

// Without photos every menu looked the same, so each gets one of four brand colour pairs by its place in the
// catalog list. The detail page loads the same list, so a menu keeps its colour there.
const MENU_TONES = 4
function menuTone(menu, menus) {
  const index = menus.findIndex(item => item.slug === menu.slug)
  return Math.max(index, 0) % MENU_TONES
}

// TODO(FS-2): foto menu belum diizinkan owner untuk dipublikasikan. Selama itu, tampilkan kotak warna
// brand berisi nama menu. Setelah izin ada, foto diunggah lewat panel admin dan tampil dari image_url.
function MenuPhoto({ menu, tone }) {
  if (menu.image_url) {
    return <img className="menu-photo" src={menu.image_url} alt={menu.name} loading="lazy" width="800" height="600" />
  }
  return (
    <div className="menu-photo menu-mono menu-mono-lg" data-tone={tone} role="img" aria-label={`Foto ${menu.name} menyusul`}>
      <span className="menu-mono-letter" aria-hidden="true">{menu.name.charAt(0)}</span>
      <span className="menu-mono-word" aria-hidden="true">{menu.name}</span>
    </div>
  )
}

// Square thumbnail for lists; without a photo it shows the menu's initial on its own colour.
function MenuThumb({ menu, tone }) {
  if (menu.image_url) {
    return <img className="menu-thumb" src={menu.image_url} alt="" loading="lazy" width="192" height="192" />
  }
  return (
    <span className="menu-thumb menu-mono" data-tone={tone}>
      <span className="menu-mono-letter">{menu.name.charAt(0)}</span>
    </span>
  )
}

const HOW_TO_ORDER = [
  ['Pilih Mac-mu', 'Lihat harga dan isi tiap menu di atas.'],
  ['Tekan Pesan', 'WhatsApp terbuka, pesannya sudah terisi otomatis.'],
  ['Kirim & tunggu', 'DJAJAN membalas untuk konfirmasi pesananmu.'],
]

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

function MenuCard({ menu, tone }) {
  const detailPath = `/menu/${menu.slug}`
  return (
    <li className="min-w-0">
      <article className="menu-card">
        <span className="menu-card-thumb" aria-hidden="true">
          <MenuThumb menu={menu} tone={tone} />
        </span>
        <div className="menu-card-info">
          <h3 className="menu-card-title">
            {/* Stretched over the whole card (::after), so a tap anywhere opens the detail page. */}
            <Link className="menu-card-link" to={detailPath}>{menu.name}</Link>
          </h3>
          <p className="menu-card-desc">{menu.description}</p>
        </div>
        <ArrowUpRight className="menu-card-go" size={20} strokeWidth={2.5} aria-hidden="true" />
        <div className="menu-card-foot">
          <p className="price menu-card-price">{rupiah.format(menu.price)}</p>
          <OrderLink menu={menu} compact />
        </div>
      </article>
    </li>
  )
}

function Home() {
  const [category, setCategory] = useState('')
  const homeRef = useRef(null)
  const { data, loading, error, retry } = useLoad('/menus')
  const allMenus = data?.menus ?? []
  const categories = [...new Set(allMenus.map(menu => menu.category))]
  const menus = allMenus.filter(menu => !category || menu.category === category)
  const menuKey = menus.map(menu => menu.slug).join()
  const minPrice = allMenus.length ? Math.min(...allMenus.map(menu => menu.price)) : null
  useEffect(() => { track('page_view') }, [])

  useGSAP(() => {
    gsap.matchMedia().add(MOTION_OK, () => {
      // Headline lines rise out of their own clipped row; the logo lands a beat later.
      gsap.timeline()
        .from('.hero-line > span', { yPercent: 110, duration: 1, stagger: 0.1 })
        .from('.hero-sub', { y: 18, autoAlpha: 0 }, '<0.3')
        .from('.hero-art', { y: 48, rotation: -5, scale: 0.88, autoAlpha: 0, duration: 1.2 }, 0.1)
        .from('.hero-cta', { y: 18, autoAlpha: 0 }, '<0.35')
      gsap.to('.hero-art', {
        yPercent: -10,
        ease: 'none',
        scrollTrigger: { trigger: '.hero', start: 'top top', end: 'bottom top', scrub: true },
      })
      gsap.from('.howto-step', {
        y: 28,
        autoAlpha: 0,
        stagger: 0.12,
        scrollTrigger: { trigger: '.howto-steps', start: 'top 85%', once: true },
      })
    })
  }, { scope: homeRef })

  useGSAP(() => {
    if (!menuKey) return
    gsap.matchMedia().add(MOTION_OK, () => {
      gsap.from('.menu-count-pill', { scale: 0.4, autoAlpha: 0, ease: 'back.out(2.2)', duration: 0.6 })
      gsap.from('.hero-sticker', { scale: 0, rotation: -60, ease: 'back.out(1.8)', duration: 0.9, delay: 0.7 })
      gsap.set('.menu-card', { autoAlpha: 0, y: 36, scale: 0.97 })
      ScrollTrigger.batch('.menu-card', {
        start: 'top 92%',
        once: true,
        onEnter: cards => gsap.to(cards, { autoAlpha: 1, y: 0, scale: 1, stagger: 0.09, clearProps: 'transform' }),
      })
    })
  }, { scope: homeRef, dependencies: [menuKey], revertOnUpdate: true })

  return (
    <main className="catalog-home" ref={homeRef}>
      <section className="hero" aria-labelledby="catalog-title">
        <span className="catalog-ingredient hero-ingredient-chip" aria-hidden="true" />
        <span className="catalog-ingredient hero-ingredient-cheddar" aria-hidden="true" />
        <div className="frame hero-layout">
          <div className="hero-copy">
            <h1 id="catalog-title" aria-label="Table & Treats">
              <span className="hero-line" aria-hidden="true"><span>Table &amp;</span></span>
              <span className="hero-line" aria-hidden="true"><span>Treats</span></span>
            </h1>
            <p className="hero-sub mt-3 max-w-[42ch] text-base font-medium sm:mt-4 sm:text-lg">
              Njajanlah sebelum njajan itu dilarang.
              {minPrice !== null && <span className="sr-only"> Mulai {rupiah.format(minPrice)}.</span>}
            </p>
          </div>
          <div className="hero-art">
            <img className="hero-splash" src={cheeseSplash} alt="" width="2172" height="724" />
            <img className="hero-logo" src={djajanLogo} alt="Logo DJAJAN" width="800" height="800" fetchPriority="high" />
            {minPrice !== null && (
              <span className="hero-sticker" aria-hidden="true"><span>Mulai</span><strong>{rupiah.format(minPrice)}</strong></span>
            )}
          </div>
          <a className="hero-cta action w-full justify-center gap-2 sm:col-start-1 sm:row-start-2 sm:w-auto sm:justify-self-start" href="#menu">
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
                <li key={index} className="menu-card border-ink/20 shadow-none animate-pulse motion-reduce:animate-none">
                  <span className="menu-card-thumb border-0 bg-accent/55" />
                  <div className="menu-card-info">
                    <div className="h-5 w-2/3 rounded bg-accent/60" />
                    <div className="mt-2 h-8 w-full rounded bg-brand-soft" />
                  </div>
                  <div className="menu-card-foot">
                    <div className="h-6 w-20 rounded bg-accent/60" />
                    <div className="h-10 w-24 rounded-(--radius-pill) bg-accent/55" />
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
              {menus.map(menu => <MenuCard key={menu.slug} menu={menu} tone={menuTone(menu, allMenus)} />)}
            </ul>
          )}
        </div>
      </section>
      <section className="howto" aria-labelledby="howto-title">
        <div className="frame">
          <h2 id="howto-title" className="howto-title">Cara pesan</h2>
          <ol className="howto-steps">
            {HOW_TO_ORDER.map(([title, text], index) => (
              <li key={title} className="howto-step">
                <span className="howto-num" aria-hidden="true">{index + 1}</span>
                <p className="howto-step-title">{title}</p>
                <p className="howto-step-text">{text}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>
      <section id="lokasi" className="frame pb-12 sm:pb-20" aria-labelledby="location-title">
        <div className="business-location">
          <div className="business-location-info">
            <span className="business-location-pin" aria-hidden="true"><MapPin size={25} strokeWidth={2.5} /></span>
            <h2 id="location-title" className="font-display text-2xl font-extrabold tracking-tight sm:text-4xl">Lokasi DJAJAN</h2>
            <address className="text-sm leading-relaxed not-italic text-ink/85 sm:text-base">
              {LOCATION_ADDRESS.map(line => <span className="block" key={line}>{line}</span>)}
            </address>
            <a className="action mt-2 w-fit" href={LOCATION_MAP_URL} target="_blank" rel="noopener noreferrer">
              Buka Google Maps <ArrowUpRight size={18} strokeWidth={2.5} aria-hidden="true" />
            </a>
          </div>
          <iframe
            className="business-location-map"
            title="Peta lokasi DJAJAN di Google Maps"
            src={LOCATION_MAP_EMBED_URL}
            loading="lazy"
            referrerPolicy="strict-origin-when-cross-origin"
            allowFullScreen
          />
        </div>
      </section>
    </main>
  )
}

function MenuDetail() {
  const { slug } = useParams()
  const { data, loading, error, retry } = useLoad(`/menus/${encodeURIComponent(slug)}`)
  const { data: listData } = useLoad('/menus')
  const menu = data?.menu
  const menuId = menu?.id
  const allMenus = listData?.menus ?? []
  const otherMenus = allMenus.filter(item => item.slug !== slug).slice(0, 6)

  const detailRef = useRef(null)

  useEffect(() => { if (menuId) track('menu_view', menuId) }, [menuId])

  useGSAP(() => {
    if (!menuId) return
    gsap.matchMedia().add(MOTION_OK, () => {
      gsap.timeline()
        .from('.detail-media', { scale: 0.94, autoAlpha: 0, duration: 0.9 })
        .from('.detail-info > *', { y: 24, autoAlpha: 0, stagger: 0.07 }, '<0.15')
        .from('.detail-sticky-bar', { yPercent: 110, ease: 'back.out(1.4)', duration: 0.7 }, '<0.2')
    })
  }, { scope: detailRef, dependencies: [menuId], revertOnUpdate: true })

  useGSAP(() => {
    if (!otherMenus.length) return
    gsap.matchMedia().add(MOTION_OK, () => {
      gsap.from('.others-card', {
        x: 40,
        autoAlpha: 0,
        stagger: 0.08,
        scrollTrigger: { trigger: '.others-rail', start: 'top 90%', once: true },
      })
    })
  }, { scope: detailRef, dependencies: [otherMenus.length, menuId], revertOnUpdate: true })

  if (loading) {
    return (
      <main className="detail" role="status" aria-label="Memuat detail menu…">
        <div className="frame detail-layout animate-pulse motion-reduce:animate-none">
          <div className="detail-media aspect-4/3 rounded-(--radius-card) bg-accent/55" />
          <div className="detail-info space-y-3">
            <div className="h-6 w-28 rounded-(--radius-pill) bg-accent/60" />
            <div className="h-9 w-2/3 rounded bg-accent/60" />
            <div className="h-7 w-1/3 rounded bg-brand-soft" />
            <div className="h-16 w-full rounded bg-brand-soft" />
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
    <main className="detail" ref={detailRef}>
      <div className="frame detail-layout">
        <div className="detail-media">
          <MenuPhoto menu={menu} tone={menuTone(menu, allMenus)} />
          <Link className="detail-back" to="/" aria-label="Kembali ke katalog" title="Kembali ke katalog">
            <ArrowLeft size={20} strokeWidth={2.5} aria-hidden="true" />
          </Link>
        </div>
        <article className="detail-info">
          <span className="menu-category-badge">{formatCategory(menu.category)}</span>
          <h1 className="detail-title">{menu.name}</h1>
          <p className="price detail-price">{rupiah.format(menu.price)}</p>
          <p className="detail-desc">{menu.description}</p>
          <div className="mt-7 hidden md:block">
            <OrderLink menu={menu} />
          </div>
        </article>
      </div>

      {otherMenus.length > 0 && (
        <section className="detail-others" aria-labelledby="other-menus-title">
          <div className="frame flex items-end justify-between gap-3">
            <h2 id="other-menus-title" className="text-2xl font-extrabold tracking-tight sm:text-3xl">Menu lainnya</h2>
            <Link className="others-all" to="/">Semua menu</Link>
          </div>
          <ul className="others-rail">
            {otherMenus.map(item => (
              <li key={item.slug} className="others-card">
                <Link className="others-link" to={`/menu/${item.slug}`}>
                  <span className="others-thumb" aria-hidden="true">
                    <MenuThumb menu={item} tone={menuTone(item, allMenus)} />
                  </span>
                  <span className="others-name">{item.name}</span>
                  <span className="price others-price">{rupiah.format(item.price)}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="detail-sticky-bar">
        <div className="detail-sticky-inner">
          <div className="min-w-0">
            <p className="truncate text-xs font-bold text-ink/75">{menu.name}</p>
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
  const { pathname } = useLocation()
  const layoutRef = useRef(null)
  const footerRef = useRef(null)
  // Enter-only page transition: BrowserRouter cannot hold the old page back for an exit animation.
  useGSAP(() => {
    gsap.matchMedia().add(MOTION_OK, () => {
      gsap.from('.catalog-layout > main', { autoAlpha: 0, y: 14, duration: 0.5 })
    })
  }, { scope: layoutRef, dependencies: [pathname], revertOnUpdate: true })
  useGSAP(() => {
    gsap.matchMedia().add(MOTION_OK, () => {
      gsap.from('.footer-letter', {
        yPercent: 100,
        stagger: 0.05,
        duration: 0.9,
        scrollTrigger: { trigger: footerRef.current, start: 'top 90%', once: true },
      })
    })
  }, { scope: footerRef })

  return (
    <SmoothScroll>
      <div className="catalog-layout" id="top" ref={layoutRef}>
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
        <WhatsappToast />
        <footer className="catalog-footer" ref={footerRef}>
          <div className="frame footer-main">
            <div>
              <p className="footer-wordmark" aria-label="DJAJAN.">
                {'DJAJAN.'.split('').map((letter, index) => (
                  <span key={index} className="footer-letter" aria-hidden="true">{letter}</span>
                ))}
              </p>
              <p className="footer-tagline">Njajanlah sebelum njajan itu dilarang.</p>
            </div>
            <div className="footer-actions">
              <OrderLink className="footer-cta-btn" />
              <nav className="footer-social" aria-label="Media sosial DJAJAN">
                {[
                  ['instagram', 'Instagram', INSTAGRAM_URL],
                  ['threads', 'Threads', THREADS_URL],
                ].map(([icon, label, href]) => (
                  <a key={icon} className="footer-social-link" href={href} target="_blank" rel="noopener noreferrer" aria-label={`${label} @djajan.idn`}>
                    <BrandIcon name={icon} size={18} />
                    <span>@djajan.idn</span>
                  </a>
                ))}
              </nav>
            </div>
          </div>
          <div className="frame footer-bottom-bar">
            <p className="inline-flex items-center gap-1.5 font-semibold">
              <MapPin size={15} strokeWidth={2.5} className="text-accent" aria-hidden="true" />
              Surabaya · Sejak 2020
            </p>
            <a href="#top" className="inline-flex items-center gap-1 font-bold text-accent hover:underline underline-offset-4">
              Ke atas <ArrowUp size={15} strokeWidth={2.5} aria-hidden="true" />
            </a>
          </div>
        </footer>
      </div>
    </SmoothScroll>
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
        <Route path="password" element={<AdminPassword />} />
        <Route path="promo" element={<PromoCalculator />} />
        <Route path="dashboard" element={<Dashboard />} />
      </Route>
    </Routes>
  </BrowserRouter>
}

export default App
