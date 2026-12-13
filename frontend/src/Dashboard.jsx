import { useRef, useState } from 'react'
import { useOutletContext } from 'react-router-dom'
import gsap from 'gsap'
import { useGSAP } from '@gsap/react'
import { MOTION_OK } from './smooth-scroll'
import { channels, demoReport, reportFromSummary } from './dashboard-data'
import { useLoad } from './use-load'
import DashboardOutlook from './DashboardOutlook'

const format = new Intl.NumberFormat('id-ID')
const percent = new Intl.NumberFormat('id-ID', { style: 'percent', maximumFractionDigits: 2 })
const dayLabel = new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short', timeZone: 'UTC' })
const monthLabel = new Intl.DateTimeFormat('id-ID', { month: 'long', year: 'numeric', timeZone: 'UTC' })
const captionDate = new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Jakarta' })
const captionStyles = { promo: 'Promo', soft_selling: 'Soft selling', interaksi: 'Interaksi' }
const card = 'dash-card'
const control = 'dash-input mt-1'
const button = 'dash-btn'
const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Jakarta' }).format(new Date())
const defaults = { from: `${today.slice(0, 7)}-01`, to: today, source: '' }
const dateOf = value => new Date(`${value}T00:00:00Z`)

// Writes into React's own text node so React keeps ownership of it after the count finishes.
function CountUp({ value, formatValue }) {
  const ref = useRef(null)
  useGSAP(() => {
    if (value == null) return
    gsap.matchMedia().add(MOTION_OK, () => {
      const counter = { current: 0 }
      gsap.to(counter, {
        current: value,
        duration: 1.4,
        onUpdate: () => { if (ref.current?.firstChild) ref.current.firstChild.nodeValue = formatValue(counter.current) },
      })
    })
  }, { dependencies: [value] })
  return <span ref={ref}>{value == null ? '—' : formatValue(value)}</span>
}

// Plain-language summary for the owner, built from the same numbers as the charts (no LLM).
function Insights({ report }) {
  const topChannel = [...report.channels].sort((a, b) => b.sessions - a.sessions)[0]
  const topMenu = report.menus.filter(menu => menu.views > 0).sort((a, b) => b.views - a.views)[0]
  return <section className="dash-insight" aria-labelledby="insight-title">
    <h2 id="insight-title" className="dash-eyebrow">Ringkasan</h2>
    <ul className="mt-2 grid gap-1.5 text-base leading-snug sm:text-lg">
      {topChannel && <li><strong>{topChannel.name}</strong> membawa {percent.format(topChannel.sessions / report.sessions)} kunjungan.</li>}
      {topMenu && <li><strong>{topMenu.name}</strong> paling sering dilihat ({format.format(topMenu.views)} kali).</li>}
      {report.clickRate != null && <li>Dari {format.format(report.sessions)} sesi, <strong>{percent.format(report.clickRate)}</strong> lanjut klik WhatsApp.</li>}
    </ul>
  </section>
}

function BarRow({ label, value, max, extra, tone = 'brand' }) {
  return <li className="grid gap-1.5">
    <div className="flex items-baseline justify-between gap-3 text-sm">
      <span className="wrap-anywhere font-bold">{label}</span>
      <span className="shrink-0 tabular-nums"><strong>{format.format(value)}</strong>{extra && <span className="text-ink/60"> {extra}</span>}</span>
    </div>
    <span aria-hidden="true" className="dash-track"><span className={`dash-bar dash-bar-${tone}`} style={{ width: `${value / max * 100}%` }} /></span>
  </li>
}

function Channels({ data, total }) {
  const rows = [...data].sort((a, b) => b.sessions - a.sessions)
  return <section className={card}>
    <h2 className="dash-title">Kunjungan per kanal</h2>
    <p className="dash-sub">Sesi unik menurut sumber kunjungan pertama</p>
    <ul className="mt-5 grid gap-4">
      {rows.map((row, index) => <BarRow key={row.id ?? row.name} label={row.name} value={row.sessions} max={rows[0].sessions}
        extra={`· ${percent.format(row.sessions / total)}`} tone={index === 0 ? 'top' : 'brand'} />)}
    </ul>
  </section>
}

function Favorites({ menus }) {
  const [sort, setSort] = useState('views')
  const rows = [...menus].sort((a, b) => b[sort] - a[sort] || a.name.localeCompare(b.name))
  const max = Math.max(1, ...rows.flatMap(row => [row.views, row.clicks]))
  return <section className={card}>
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div>
        <h2 className="dash-title">Menu favorit</h2>
        <p className="dash-sub">Berapa kali menu dilihat dan dipesan lewat WhatsApp</p>
      </div>
      <div className="dash-segment" role="group" aria-label="Urutkan menu">
        {[['views', 'Dilihat'], ['clicks', 'Klik WA']].map(([value, label]) =>
          <button key={value} type="button" aria-pressed={sort === value} onClick={() => setSort(value)}>{label}</button>)}
      </div>
    </div>
    <p className="mt-4 flex gap-4 text-xs font-bold"><span><span aria-hidden="true" className="dash-key bg-ink" /> Dilihat</span><span><span aria-hidden="true" className="dash-key bg-brand" /> Klik WA</span></p>
    <ul className="mt-3 grid gap-4">
      {rows.map(menu => <li className="grid gap-1.5 text-sm sm:grid-cols-[minmax(8rem,30%)_1fr] sm:items-center sm:gap-4" key={menu.id ?? menu.name}>
        <strong className="wrap-anywhere">{menu.name}</strong>
        <div className="grid gap-1">
          {[['views', 'Dilihat', 'ink'], ['clicks', 'Klik WhatsApp', 'brand']].map(([key, label, tone]) =>
            <div className="grid grid-cols-[1fr_3rem] items-center gap-2" key={key}>
              <span aria-hidden="true" className="dash-track"><span className={`dash-bar dash-bar-${tone}`} style={{ width: `${menu[key] / max * 100}%` }} /></span>
              <span className="text-right tabular-nums"><span className="sr-only">{label}: </span>{format.format(menu[key])}</span>
            </div>)}
        </div>
      </li>)}
    </ul>
  </section>
}

function Trend({ rows }) {
  const max = Math.max(1, ...rows.map(row => row.sessions))
  const peak = rows.reduce((best, row, index) => (row.sessions > rows[best].sessions ? index : best), 0)
  const step = Math.max(1, Math.ceil(rows.length / 6))
  const points = rows.map(({ sessions }, index) => [rows.length === 1 ? 50 : 4 + index * 92 / (rows.length - 1), 92 - sessions / max * 80])
  const labelled = index => index % step === 0 || index === rows.length - 1
  return <section className={card}>
    <div className="flex flex-wrap items-end justify-between gap-2">
      <div>
        <h2 className="dash-title">Tren kunjungan</h2>
        <p className="dash-sub">Sesi unik per hari</p>
      </div>
      <p className="dash-chip">Puncak {dayLabel.format(dateOf(rows[peak].date))}: <strong>{format.format(rows[peak].sessions)}</strong></p>
    </div>
    <div aria-hidden="true" className="relative mt-5 h-44 sm:h-52">
      {/* Stretched to the card width; strokes stay crisp via non-scaling-stroke, dots and labels are HTML so they never scale. */}
      <svg className="trend-plot absolute inset-0 size-full overflow-visible" viewBox="0 0 100 100" preserveAspectRatio="none">
        {[12, 39, 65, 92].map(y => <line key={y} x1="0" x2="100" y1={y} y2={y} stroke="rgb(58 26 6 / 12%)" strokeDasharray="3 5" vectorEffect="non-scaling-stroke" />)}
        <polygon className="trend-area" points={`${points[0][0]},92 ${points.join(' ')} ${points.at(-1)[0]},92`} fill="var(--color-accent)" fillOpacity=".35" />
        <polyline points={points.join(' ')} fill="none" stroke="var(--color-brand-dark)" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
      </svg>
      {points.map(([x, y], index) => (labelled(index) || index === peak) && <span key={rows[index].date}
        className={`trend-dot ${index === peak ? 'trend-dot-peak' : ''}`} style={{ left: `${x}%`, top: `${y}%` }} />)}
    </div>
    <div aria-hidden="true" className="relative mt-2 h-5 text-xs text-ink/65">
      {points.map(([x], index) => labelled(index) && <span key={rows[index].date} className="absolute -translate-x-1/2 whitespace-nowrap tabular-nums" style={{ left: `${x}%` }}>{dayLabel.format(dateOf(rows[index].date))}</span>)}
    </div>
    <details className="mt-2 text-sm">
      <summary className="min-h-11 cursor-pointer py-3 font-bold">Lihat data harian</summary>
      <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">{rows.map(row => <div key={row.date}><dt className="text-ink/60">{dayLabel.format(dateOf(row.date))}</dt><dd className="font-bold tabular-nums">{row.sessions} sesi</dd></div>)}</dl>
    </details>
  </section>
}

function CaptionGroups({ groups }) {
  return <section className={card}>
    <h2 className="dash-title">Performa varian caption</h2>
    <p className="dash-sub">Varian dengan rasio klik WA tertinggi ditandai</p>
    {groups.length === 0
      ? <p className="mt-3 text-sm text-ink/70">Belum ada data varian caption pada periode ini.</p>
      : <ul className="mt-4 grid gap-5">
        {groups.map(group => {
          const rate = row => (row.sessions ? row.clicks / row.sessions : -1)
          const best = group.variants.reduce((top, row) => (rate(row) > rate(top) ? row : top), group.variants[0])
          return <li key={group.id}>
            {group.menuName && <p className="text-sm"><strong>{group.menuName}</strong> <span className="text-ink/60">· {group.channel} · {captionDate.format(new Date(group.createdAt))} WIB</span></p>}
            <ul className="mt-2 grid gap-2 sm:grid-cols-3">
              {group.variants.map(row => {
                const isBest = row === best && rate(row) > 0
                return <li className={`dash-variant ${isBest ? 'dash-variant-best' : ''}`} key={row.name}>
                  <div className="flex items-center justify-between gap-2">
                    <strong>Varian {row.name}</strong>
                    {isBest && <span className="dash-badge">Terbaik</span>}
                  </div>
                  {row.style && <p className="text-xs text-ink/60">{captionStyles[row.style] ?? row.style}</p>}
                  <p className="mt-2 font-display text-2xl font-extrabold tabular-nums">{row.sessions ? percent.format(row.clicks / row.sessions) : '—'}</p>
                  <p className="text-xs tabular-nums text-ink/70">{format.format(row.clicks)} klik WA · {format.format(row.sessions)} sesi</p>
                </li>
              })}
            </ul>
          </li>
        })}
      </ul>}
  </section>
}

export default function Dashboard() {
  const { token, logout } = useOutletContext()
  const [filters, setFilters] = useState(defaults)
  const [period, setPeriod] = useState('month')
  const [demo, setDemo] = useState(false)
  const [error, setError] = useState('')
  const pageRef = useRef(null)
  const query = new URLSearchParams({ from: filters.from, to: filters.to, include_synthetic: 'false' })
  const live = useLoad(demo ? null : `/admin/analytics/summary?${query}`, token, logout)
  const report = demo ? demoReport(filters) : live.data ? reportFromSummary(live.data) : null
  const title = filters.from === defaults.from && filters.to === defaults.to
    ? monthLabel.format(dateOf(filters.from))
    : `${dayLabel.format(dateOf(filters.from))} – ${dayLabel.format(dateOf(filters.to))} ${filters.to.slice(0, 4)}`

  function apply(event) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const from = period === 'custom' ? form.get('from') : defaults.from
    const to = period === 'custom' ? form.get('to') : defaults.to
    if (from < '2000-01-01' || from > to || dateOf(to) - dateOf(from) > 365 * 86400000) {
      setError('Pilih tanggal mulai dari tahun 2000 dengan rentang maksimal 366 hari.')
      return
    }
    setError('')
    setFilters({ from, to, source: demo ? form.get('source') || '' : '' })
  }

  const reportKey = report ? `${demo}|${filters.from}|${filters.to}|${filters.source}|${report.sessions}` : ''
  useGSAP(() => {
    if (!reportKey) return
    gsap.matchMedia().add(MOTION_OK, () => {
      gsap.from('.dash-reveal', { y: 22, autoAlpha: 0, stagger: 0.07, duration: 0.7 })
      gsap.fromTo('.trend-plot', { clipPath: 'inset(0 100% 0 0)' }, { clipPath: 'inset(0 0% 0 0)', duration: 1.6, ease: 'power2.inOut', delay: 0.2 })
      gsap.from('.trend-area', { autoAlpha: 0, duration: 1, delay: 0.8 })
      gsap.from('.trend-dot', { scale: 0, transformOrigin: 'center', stagger: 0.05, ease: 'back.out(2)', duration: 0.5, delay: 0.9 })
      gsap.from('.dash-bar', { scaleX: 0, transformOrigin: 'left center', stagger: 0.03, duration: 1, delay: 0.3 })
    })
  }, { scope: pageRef, dependencies: [reportKey], revertOnUpdate: true })

  return <main ref={pageRef} className="dash mx-auto grid max-w-[88rem] gap-5 px-4 py-6 sm:px-8 sm:py-8">
    <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
      <div>
        <p className="dash-eyebrow">Dashboard</p>
        <h1 className="mt-1 font-display text-4xl leading-none font-extrabold tracking-tight sm:text-5xl">Analitik promosi</h1>
        <p className="mt-2 text-sm text-ink/70">Pantau kunjungan, menu yang diminati, dan klik WhatsApp.</p>
      </div>
      <label className="dash-switch">
        <input type="checkbox" checked={demo} onChange={event => setDemo(event.target.checked)} />
        <span aria-hidden="true" className="dash-switch-track"><span /></span>
        Tampilkan data contoh
      </label>
    </div>
    <details className="dash-card dash-filter">
      <summary className="flex min-h-11 cursor-pointer flex-wrap items-center justify-between gap-3">
        <span className="inline-flex flex-col"><span className="dash-eyebrow">Periode laporan</span><strong className="font-display text-lg">{title}</strong></span>
        <span className="dash-chip">Ubah filter{demo && filters.source ? ' · 1' : ''}</span>
      </summary>
      <form className="mt-4 grid gap-3 border-t-2 border-dashed border-ink/15 pt-4" onSubmit={apply}>
        <label className="text-sm font-bold">Pilih bulan atau rentang waktu<select className={control} value={period} onChange={event => setPeriod(event.target.value)}><option value="month">Bulan ini</option><option value="custom">Rentang tanggal</option></select></label>
        {period === 'custom' && <div className="grid gap-3 sm:grid-cols-2">
          <label className="text-sm font-bold">Dari<input className={control} name="from" type="date" defaultValue={filters.from} required /></label>
          <label className="text-sm font-bold">Sampai<input className={control} name="to" type="date" defaultValue={filters.to} max={today} required /></label>
        </div>}
        {demo && <label className="text-sm font-bold">Sumber kunjungan<select className={control} name="source" defaultValue={filters.source}><option value="">Semua sumber</option>{channels.map(([name]) => <option key={name}>{name}</option>)}</select></label>}
        {error && <p role="alert" className="dash-alert">{error}</p>}
        <div className="flex flex-wrap justify-end gap-3">
          <button className="min-h-11 px-3 font-bold underline underline-offset-4" type="reset" onClick={() => { setPeriod('month'); setFilters({ ...defaults }); setError('') }}>Reset</button>
          <button className={button}>Terapkan filter</button>
        </div>
      </form>
    </details>
    {live.loading && <div className="grid gap-3 sm:grid-cols-3" role="status" aria-label="Memuat analitik…">
      {[0, 1, 2].map(index => <div key={index} className="dash-card h-32 animate-pulse bg-white/60 motion-reduce:animate-none" />)}
    </div>}
    {live.error && <div role="alert" className="dash-card flex flex-wrap items-center justify-between gap-3">
      <p className="font-bold">{live.error.status === 404 ? 'Layanan analitik belum tersedia.' : live.error.message}</p>
      <button className={button} onClick={live.retry}>Coba lagi</button>
    </div>}
    {report && <>
      {demo && <p className="dash-badge w-fit">Data contoh{filters.source && ` · ${filters.source}`}</p>}
      {report.sessions > 0 && <div className="dash-reveal"><Insights report={report} /></div>}
      <dl className="dash-reveal grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-5">
        {[['Total sesi', report.sessions, value => format.format(Math.round(value)), 'Sesi unik', 'dash-kpi-main col-span-2 sm:col-span-1'],
          ['Klik WA', report.clicks, value => format.format(Math.round(value)), 'Total klik', ''],
          ['Rasio klik WA', report.clickRate, value => percent.format(value), 'Klik per sesi', '']].map(([name, value, formatValue, caption, extra]) =>
          <div className={`dash-kpi ${extra}`} key={name}>
            <dt className="text-sm font-bold">{name}</dt>
            <dd className="mt-2 font-display text-3xl leading-none font-extrabold tracking-tight tabular-nums sm:text-5xl"><CountUp value={value} formatValue={formatValue} /></dd>
            <dd className="mt-2 text-xs opacity-75">{caption}</dd>
          </div>)}
      </dl>
      {report.sessions > 0
        ? <div className="dash-reveal grid items-start gap-5 lg:grid-cols-[1.5fr_1fr]"><Trend rows={report.trend} /><Channels data={report.channels} total={report.sessions} /></div>
        : <p className="dash-card dash-reveal">Belum ada kunjungan pada periode ini.</p>}
      {report.sessions > 0 && report.menus.length > 0 && <div className="dash-reveal"><Favorites menus={report.menus} /></div>}
      <div className="dash-reveal"><CaptionGroups groups={report.captionGroups} /></div>
    </>}
    <DashboardOutlook demo={demo} token={token} logout={logout} />
  </main>
}
