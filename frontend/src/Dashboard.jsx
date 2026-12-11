import { useState } from 'react'
import { useOutletContext } from 'react-router-dom'
import { channels, demoReport, reportFromSummary } from './dashboard-data'
import { useLoad } from './use-load'

const format = new Intl.NumberFormat('id-ID')
const percent = new Intl.NumberFormat('id-ID', { style: 'percent', maximumFractionDigits: 2 })
const dayLabel = new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short', timeZone: 'UTC' })
const monthLabel = new Intl.DateTimeFormat('id-ID', { month: 'long', year: 'numeric', timeZone: 'UTC' })
const captionDate = new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Jakarta' })
const captionStyles = { promo: 'Promo', soft_selling: 'Soft selling', interaksi: 'Interaksi' }
const card = 'min-w-0 rounded-2xl border border-stone-200 bg-white p-4 sm:p-6'
const control = 'mt-1 min-h-11 w-full rounded-xl border border-stone-400 bg-white px-3'
const button = 'min-h-11 rounded-xl bg-ink px-4 text-sm font-bold text-white hover:bg-brand-dark'
const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Jakarta' }).format(new Date())
const defaults = { from: `${today.slice(0, 7)}-01`, to: today, source: '' }
const dateOf = value => new Date(`${value}T00:00:00Z`)

function Channels({ data, total }) {
  const slices = data.reduce((items, { color, sessions }) => {
    const start = items.at(-1)?.end ?? 0
    const end = start + sessions / total * 100
    return [...items, { end, stop: `${color} ${start}% ${end}%`, angle: (start + end) / 200 * Math.PI * 2, share: sessions / total }]
  }, [])
  return <section className={card}>
    <h2 className="text-lg font-bold tracking-tight">Kunjungan per kanal</h2>
    <p className="text-sm text-slate-600">Distribusi sesi unik per kanal</p>
    <div aria-hidden="true" className="relative mx-auto my-5 grid aspect-square w-full max-w-48 place-items-center rounded-full" style={{ background: `conic-gradient(${slices.map(slice => slice.stop).join(', ')})` }}>
      <div className="grid aspect-square w-[57%] content-center rounded-full bg-white text-center">
        <span className="text-xs font-semibold text-slate-600">TOTAL SESI</span><strong className="text-xl">{format.format(total)}</strong>
      </div>
      {slices.filter(slice => slice.share >= .07).map(slice => <span key={slice.stop} className="absolute -translate-x-1/2 -translate-y-1/2 text-xs font-black text-white" style={{ left: `${50 + Math.sin(slice.angle) * 39}%`, top: `${50 - Math.cos(slice.angle) * 39}%` }}>{percent.format(slice.share)}</span>)}
    </div>
    <ul className="grid grid-cols-1 gap-2 border-t border-slate-200 pt-4 min-[360px]:grid-cols-2">
      {data.map(row => <li key={row.id ?? row.name} className="wrap-anywhere rounded-lg bg-slate-100 px-2 py-2 text-sm">
        <span aria-hidden="true" className="mr-1 inline-block size-2 rounded-full" style={{ backgroundColor: row.color }} />
        {row.name} <strong>{format.format(row.sessions)}</strong> <span className="text-slate-600">({percent.format(row.sessions / total)})</span>
      </li>)}
    </ul>
  </section>
}

function Favorites({ menus }) {
  const [sort, setSort] = useState('views')
  const rows = [...menus].sort((a, b) => b[sort] - a[sort] || a.name.localeCompare(b.name))
  const max = Math.max(1, ...rows.flatMap(row => [row.views, row.clicks]))
  return <section className={card}>
    <h2 className="text-lg font-bold tracking-tight">Menu favorit</h2>
    <p className="text-sm text-slate-600">Perbandingan klik menu dan WhatsApp</p>
    <div className="my-3 flex flex-wrap gap-1 rounded-lg bg-slate-100 p-1" role="group" aria-label="Urutkan menu">
      {[['views', 'Klik Menu'], ['clicks', 'Klik WA']].map(([value, label]) =>
        <button key={value} type="button" aria-pressed={sort === value} className="min-h-11 rounded-lg px-3 text-sm aria-pressed:bg-white aria-pressed:font-bold" onClick={() => setSort(value)}>Urut: {label}</button>)}
    </div>
    <p className="mb-3 text-sm"><span className="font-bold text-ink">■ Klik Menu</span> <span className="ml-3 font-bold text-brand-dark">■ Klik WA</span></p>
    <ul className="grid gap-3">
      {rows.map(menu => <li className="grid grid-cols-[minmax(5rem,32%)_1fr] items-center gap-2 text-sm" key={menu.id ?? menu.name}>
        <strong className="wrap-anywhere">{menu.name}</strong>
        <div className="grid gap-1">
          {[['views', 'Klik menu', 'bg-ink'], ['clicks', 'Klik WhatsApp', 'bg-brand']].map(([key, label, color]) =>
            <div className="grid grid-cols-[1fr_3rem] items-center gap-2" key={key}>
              <span aria-hidden="true" className="h-3 rounded bg-slate-100"><span className={`block h-full rounded ${color}`} style={{ width: `${menu[key] / max * 100}%` }} /></span>
              <span><span className="sr-only">{label}: </span>{format.format(menu[key])}</span>
            </div>)}
        </div>
      </li>)}
    </ul>
  </section>
}

function Trend({ rows }) {
  const max = Math.max(1, ...rows.map(row => row.sessions))
  const step = Math.max(1, Math.ceil(rows.length / 7))
  const points = rows.map(({ sessions }, index) => [rows.length === 1 ? 180 : 22 + index * 316 / (rows.length - 1), 145 - sessions / max * 100])
  return <section className={card}>
    <h2 className="text-lg font-bold tracking-tight">Tren kunjungan</h2>
    <p className="text-sm text-slate-600">Jumlah sesi unik per hari</p>
    <svg aria-hidden="true" className="mt-4 w-full max-h-64" viewBox="0 0 360 175">
      {[45, 70, 95, 120, 145].map(y => <line key={y} x1="22" x2="338" y1={y} y2={y} stroke="#e7e5e4" strokeDasharray="3 4" />)}
      <polygon points={`${points[0][0]},145 ${points.join(' ')} ${points.at(-1)[0]},145`} fill="var(--color-brand-soft)" />
      <polyline points={points.join(' ')} fill="none" stroke="var(--color-brand-dark)" strokeWidth="2" strokeLinejoin="round" />
      {points.map(([x, y], index) => (index % step === 0 || index === rows.length - 1) && <g key={rows[index].date}>
        <circle cx={x} cy={y} r="3" fill="white" stroke="var(--color-brand-dark)" />
        <text x={x} y={y - 8} textAnchor="middle" fontSize="11" fill="#0f172a">{rows[index].sessions}</text>
        <text x={x} y="163" textAnchor="middle" fontSize="9" fill="#57534e">{dayLabel.format(dateOf(rows[index].date))}</text>
      </g>)}
    </svg>
    <details className="mt-3 text-sm">
      <summary className="min-h-11 cursor-pointer py-3">Lihat data harian</summary>
      <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">{rows.map(row => <div key={row.date}><dt>{dayLabel.format(dateOf(row.date))}</dt><dd className="font-bold">{row.sessions} sesi</dd></div>)}</dl>
    </details>
  </section>
}

function CaptionGroups({ groups }) {
  return <section className={card}>
    <h2 className="text-lg font-bold tracking-tight">Performa varian caption</h2>
    {groups.length === 0
      ? <p className="mt-2 text-sm text-stone-600">Belum ada data varian caption pada periode ini.</p>
      : <ul className="mt-3 divide-y divide-stone-200">
        {groups.map(group => <li key={group.id} className="py-3 first:pt-0 last:pb-0">
          {group.menuName && <>
            <h3 className="wrap-anywhere font-bold">{group.menuName}</h3>
            <p className="mt-1 text-sm text-stone-600">{group.channel} · {captionDate.format(new Date(group.createdAt))} WIB</p>
          </>}
          <ul className="mt-2 grid gap-2 sm:grid-cols-3">
            {group.variants.map(row => <li className="rounded-lg bg-slate-100 p-3 text-sm tabular-nums" key={row.name}>
              <strong>Varian {row.name}</strong>
              {row.style && <p className="text-stone-600">{captionStyles[row.style] ?? row.style}</p>}
              <p>{format.format(row.clicks)} klik WA · {format.format(row.sessions)} sesi</p>
              <p>{row.sessions ? percent.format(row.clicks / row.sessions) : '—'}</p>
            </li>)}
          </ul>
        </li>)}
      </ul>}
  </section>
}

export default function Dashboard() {
  const { token, logout } = useOutletContext()
  const [filters, setFilters] = useState(defaults)
  const [period, setPeriod] = useState('month')
  const [demo, setDemo] = useState(false)
  const [error, setError] = useState('')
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

  return <main className="mx-auto grid max-w-[88rem] gap-5 px-4 py-6 sm:px-8 sm:py-8">
    <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
      <div>
        <h1 className="text-3xl font-black tracking-tight sm:text-4xl">Analitik Promosi</h1>
        <p className="mt-2 text-sm text-stone-600">Pantau kunjungan, minat terhadap menu, dan klik WhatsApp.</p>
      </div>
      <label className="flex min-h-11 items-center gap-2 rounded-xl border border-stone-300 bg-white px-3 text-sm font-semibold">
        <input className="size-4 accent-brand-dark" type="checkbox" checked={demo} onChange={event => setDemo(event.target.checked)} /> Tampilkan data contoh
      </label>
    </div>
    <details className="rounded-2xl border border-stone-200 bg-white px-4 py-3 sm:px-6">
      <summary className="min-h-11 cursor-pointer">
        <span className="inline-flex flex-col align-middle"><span className="text-xs font-bold uppercase tracking-wide text-brand-dark">Periode laporan</span><strong>{title}</strong></span>
        <span className="ml-2 inline-block rounded-lg bg-brand-soft px-3 py-2 align-middle text-sm font-bold text-ink sm:float-right">Filter{demo && filters.source ? ' · 1' : ''}</span>
      </summary>
      <form className="mt-4 grid gap-3 border-t border-slate-200 pt-3" onSubmit={apply}>
        <label>Pilih bulan atau rentang waktu<select className={control} value={period} onChange={event => setPeriod(event.target.value)}><option value="month">Bulan ini</option><option value="custom">Rentang tanggal</option></select></label>
        {period === 'custom' && <div className="grid gap-3 sm:grid-cols-2">
          <label>Dari<input className={control} name="from" type="date" defaultValue={filters.from} required /></label>
          <label>Sampai<input className={control} name="to" type="date" defaultValue={filters.to} max={today} required /></label>
        </div>}
        {demo && <label>Sumber kunjungan<select className={control} name="source" defaultValue={filters.source}><option value="">Semua sumber</option>{channels.map(([name]) => <option key={name}>{name}</option>)}</select></label>}
        {error && <p role="alert" className="text-red-800">{error}</p>}
        <div className="flex flex-wrap justify-end gap-3">
          <button className="min-h-11 px-3 underline" type="reset" onClick={() => { setPeriod('month'); setFilters({ ...defaults }); setError('') }}>Reset</button>
          <button className={button}>Terapkan filter</button>
        </div>
      </form>
    </details>
    {live.loading && <p role="status">Memuat analitik…</p>}
    {live.error && <p role="alert" className={card}>{live.error.status === 404 ? 'Layanan analitik belum tersedia.' : live.error.message} <button className={button} onClick={live.retry}>Coba lagi</button></p>}
    {report && <>
      {demo && <p className="w-fit rounded-full bg-brand-soft px-3 py-1 text-xs font-bold text-brand-dark">Data contoh{filters.source && ` · ${filters.source}`}</p>}
      <dl className="grid gap-3 sm:grid-cols-3 sm:gap-5">
        {[['Total sesi', format.format(report.sessions), 'Sesi unik', 'border-brand-dark bg-brand-dark text-white'],
          ['Klik WA', format.format(report.clicks), 'Total klik', 'border-stone-200 bg-white'],
          ['Rasio klik WA', report.clickRate == null ? '—' : percent.format(report.clickRate), 'Klik per sesi', 'border-stone-200 bg-white']].map(([name, value, caption, surface]) =>
          <div className={`min-w-0 rounded-2xl border p-5 ${surface}`} key={name}>
            <dt className="text-sm font-semibold">{name}</dt>
            <dd className="mt-2 text-3xl font-black tracking-tight tabular-nums sm:text-4xl">{value}</dd>
            <dd className="mt-1 text-xs">{caption}</dd>
          </div>)}
      </dl>
      {report.sessions > 0
        ? <div className="grid items-start gap-5 lg:grid-cols-[1.5fr_1fr]"><Trend rows={report.trend} /><Channels data={report.channels} total={report.sessions} /></div>
        : <p className={card}>Belum ada kunjungan pada periode ini.</p>}
      {report.sessions > 0 && report.menus.length > 0 && <Favorites menus={report.menus} />}
      <CaptionGroups groups={report.captionGroups} />
    </>}
  </main>
}
