import { useState } from 'react'
import { demoForecast, demoPostingTime } from './dashboard-outlook-data'
import { useLoad } from './use-load'

const format = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 1 })
const dateTime = new Intl.DateTimeFormat('id-ID', {
  dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Jakarta',
})
const channelLabels = {
  instagram: 'Instagram', threads: 'Threads', whatsapp: 'WhatsApp', facebook: 'Facebook', direct: 'Langsung',
}
const formatHour = hour => `${String(hour).padStart(2, '0')}.00`

function ReportPanel({ id, title, description, report, remote, empty, children }) {
  const run = report?.run

  return <section aria-labelledby={id} className="dash-card">
    <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
      <div>
        <h2 id={id} className="dash-title">{title}</h2>
        <p className="dash-sub">{description}</p>
      </div>
      {run?.used_synthetic && <span className="dash-badge">Data sintetis</span>}
    </div>
    {run && <p className="mt-3 text-xs text-ink/70">
      Diperbarui {dateTime.format(new Date(run.finished_at))} WIB · Data {format.format(run.data_days)} hari
    </p>}
    {remote.loading && <div className="mt-4" role="status">
      <span className="sr-only">Memuat {title.toLowerCase()}…</span>
      <div aria-hidden="true" className="h-28 animate-pulse rounded-(--radius-control) bg-brand-soft motion-reduce:animate-none" />
    </div>}
    {remote.error && remote.error.status !== 404 && <div className="mt-4 flex flex-wrap items-center gap-3">
      <p className="dash-alert" role="alert">{remote.error.message}</p>
      <button type="button" className="dash-btn" onClick={remote.retry}>Coba lagi</button>
    </div>}
    {!remote.loading && (!remote.error || remote.error.status === 404) &&
      (children || <p className="mt-4 border-t-2 border-ink/10 pt-4 text-sm text-ink/70">{empty}</p>)}
  </section>
}

function PostingTime({ report, remote }) {
  const [selected, setSelected] = useState('')
  const channels = report?.run ? report.channels : []
  const channel = channels.find(row => row.channel === selected) ?? channels[0]
  const max = Math.max(0, ...(channel?.hours.map(row => row.clicks) ?? []))
  const peakHours = max > 0 ? channel.hours.filter(row => row.clicks === max).map(row => row.hour) : []
  const recommended = new Set(channel?.recommended_hours ?? [])
  const axis = [0, 6, 12, 18, 23]

  return <ReportPanel id="posting-title" title="Jam tersibuk" description="Klik per jam berdasarkan kanal · WIB"
    report={report} remote={remote} empty="Belum ada data jam posting">
    {channel && <>
      <label className="mt-4 block text-sm font-bold sm:w-48">
        Kanal
        <select className="dash-input mt-1 block"
          value={channel.channel} onChange={event => setSelected(event.target.value)}>
          {channels.map(row => <option key={row.channel} value={row.channel}>{channelLabels[row.channel] ?? row.channel}</option>)}
        </select>
      </label>
      <dl className="mt-4 grid gap-2 text-sm min-[420px]:grid-cols-2">
        <div className="dash-variant min-w-0">
          <dt className="text-ink/70">Puncak klik</dt>
          <dd className="mt-1 wrap-anywhere font-bold tabular-nums">{peakHours.length
            ? `${peakHours.map(formatHour).join(', ')} · ${format.format(max)} klik` : 'Belum ada klik'}</dd>
        </div>
        <div className="dash-variant min-w-0 border-ink/25 bg-accent/30">
          <dt className="text-ink/70">Jam posting yang disarankan</dt>
          <dd className="mt-1 wrap-anywhere font-bold text-ink tabular-nums">{recommended.size
            ? [...recommended].map(formatHour).join(', ') : 'Belum ada rekomendasi'}</dd>
        </div>
      </dl>
      <div className="mt-5" aria-hidden="true">
        <div className="mb-2 flex flex-wrap gap-x-4 gap-y-1 text-xs font-bold text-ink/70">
          <span><span className="dash-key bg-ink/40" />Klik per jam</span>
          <span><span className="dash-key bg-brand-dark" />Jam disarankan</span>
        </div>
        <div className="grid h-28 grid-cols-[repeat(24,minmax(0,1fr))] items-end gap-0.5 border-b-2 border-ink/20 sm:gap-1">
          {channel.hours.map(({ hour, clicks }) => <div key={hour} title={`${formatHour(hour)} · ${format.format(clicks)} klik`}
            className={`rounded-t-sm ${recommended.has(hour) ? 'bg-brand-dark' : 'bg-ink/40'}`}
            style={{ height: clicks > 0 ? `max(2px, ${clicks / max * 100}%)` : '0%' }} />)}
        </div>
        <div className="grid grid-cols-[repeat(24,minmax(0,1fr))] pt-1 text-xs text-ink/70 tabular-nums">
          {axis.map(hour => <span key={hour} style={{ gridColumn: hour + 1 }} className={hour === 23 ? 'justify-self-end' : ''}>
            {String(hour).padStart(2, '0')}
          </span>)}
        </div>
      </div>
      <details className="mt-2 text-sm">
        <summary className="min-h-11 cursor-pointer py-3 font-bold">Lihat jumlah klik per jam</summary>
        <dl className="grid grid-cols-2 gap-x-4 gap-y-2 border-t-2 border-ink/10 pt-3 sm:grid-cols-4">
          {channel.hours.map(({ hour, clicks }) => <div key={hour} className="tabular-nums">
            <dt className="text-ink/70">{formatHour(hour)} WIB</dt>
            <dd className="font-semibold">{format.format(clicks)} klik</dd>
          </div>)}
        </dl>
      </details>
    </>}
  </ReportPanel>
}

function Forecast({ report, remote }) {
  const menus = report?.run ? report.menus : []

  return <ReportPanel id="forecast-title" title="Prediksi tren menu"
    description={`Menu yang diperkirakan naik daun dalam ${report?.horizon_days ?? 7} hari`}
    report={report} remote={remote} empty="Prediksi belum tersedia">
    {menus.length > 0 && <ol className="mt-4 grid gap-2">
      {menus.map(menu => {
        const showEstimate = report.show_numbers && menu.display_mode === 'number' && Number.isFinite(menu.predicted_clicks_7d)
        return <li key={menu.menu_id} value={menu.rank}
          className={`dash-variant grid grid-cols-[2rem_minmax(0,1fr)] items-start gap-x-3 ${menu.rank === 1 ? 'dash-variant-best' : ''}`}>
          <span className="grid size-8 place-items-center rounded-lg bg-ink font-display font-extrabold text-accent tabular-nums">
            <span className="sr-only">Peringkat </span>{menu.rank}
          </span>
          <div className="min-w-0">
            <p className="wrap-anywhere font-bold">{menu.name}</p>
            {showEstimate && <p className="mt-0.5 text-sm text-ink/70 tabular-nums">
              Perkiraan dilihat <strong className="text-ink">{format.format(menu.predicted_clicks_7d)} kali</strong>
            </p>}
          </div>
        </li>
      })}
    </ol>}
  </ReportPanel>
}

export default function DashboardOutlook({ demo, token, logout }) {
  const posting = useLoad(demo ? null : '/admin/analytics/posting-time', token, logout)
  const forecast = useLoad(demo ? null : '/admin/analytics/forecast', token, logout)

  return <div className="grid items-start gap-5 lg:grid-cols-[1.5fr_1fr]">
    <PostingTime report={demo ? demoPostingTime : posting.data} remote={posting} />
    <Forecast report={demo ? demoForecast : forecast.data} remote={forecast} />
  </div>
}
