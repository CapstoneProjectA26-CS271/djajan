import { useState } from 'react'
import { Link, useOutletContext } from 'react-router-dom'
import { calculatePromo } from './promo-calculation'
import { useLoad } from './use-load'

const field = 'dash-input'
const money = new Intl.NumberFormat('id-ID')
const percent = new Intl.NumberFormat('id-ID', { style: 'percent', maximumFractionDigits: 2 })
const rupiah = value => `Rp${money.format(value)}`

export default function PromoCalculator() {
  const { token, logout } = useOutletContext()
  const { data, error, loading, retry } = useLoad('/admin/menus', token, logout)
  const [menuId, setMenuId] = useState('')
  const [cost, setCost] = useState('')
  const [result, setResult] = useState(null)
  const [validation, setValidation] = useState('')
  const menus = data?.menus ?? []
  const menu = menus.find(item => item.id === menuId)

  function calculate(event) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    try {
      setResult(calculatePromo({ price: Number(menu?.price), cost, discount: form.get('discount') }))
      setValidation('')
    } catch (cause) {
      setResult(null)
      setValidation(cause.message)
    }
  }

  return <main className="mx-auto grid max-w-[88rem] gap-5 px-4 py-6 sm:px-8 sm:py-8">
    <header>
      <h1 className="font-display text-4xl leading-none font-extrabold tracking-tight sm:text-5xl">Kalkulator harga promo</h1>
      <p className="mt-2 max-w-xl text-sm text-ink/70">Coba skenario diskon untuk menu. Hasil simulasi tidak mengubah harga di katalog.</p>
    </header>
    {loading && <p role="status" className="dash-card">Memuat daftar menu…</p>}
    {error && <div role="alert" className="dash-card flex flex-wrap items-center justify-between gap-3">
      <p>{error.message}</p>
      <button type="button" className="dash-btn" onClick={retry}>Coba lagi</button>
    </div>}
    {data && !menus.length && <div className="dash-card grid justify-items-start gap-3">
      <p>Tambahkan menu terlebih dahulu untuk mencoba simulasi.</p>
      <Link className="dash-btn" to="/admin/menus">Kelola menu</Link>
    </div>}
    {menus.length > 0 && <div className="grid items-start gap-5 md:grid-cols-2">
      <form className="dash-card grid gap-4" onSubmit={calculate} onChange={() => {
        setResult(null)
        setValidation('')
      }}>
        <h2 className="dash-title">Pengaturan diskon</h2>
        <label className="grid gap-1 text-sm font-bold">Menu
          <select className={field} value={menuId} required onChange={event => {
            const nextId = event.target.value
            setMenuId(nextId)
            setCost(menus.find(item => item.id === nextId)?.cost_price ?? '')
          }}>
            <option value="">Pilih menu</option>
            {menus.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select>
        </label>
        {menu && <div className="dash-variant flex flex-wrap justify-between gap-2 text-sm"><span>Harga normal</span><strong className="tabular-nums">{rupiah(menu.price)}</strong></div>}
        <label className="grid gap-1 text-sm font-bold">Diskon (%)
          <input className={field} name="discount" type="number" min="0.01" max="99.99" step="0.01" required />
        </label>
        <label className="grid gap-1 text-sm font-bold">Modal per porsi (Rp, opsional)
          <input className={field} name="cost" type="number" min="0" max="10000000" step="1" value={cost} onChange={event => setCost(event.target.value)} />
          <span className="text-sm font-normal text-ink/65">Isi modal untuk melihat laba dan margin kotor.</span>
        </label>
        {validation && <p role="alert" className="dash-alert">{validation}</p>}
        <button className="dash-btn justify-self-start" type="submit">Hitung simulasi</button>
      </form>
      <section className="dash-card" aria-labelledby="promo-result-heading">
        <h2 id="promo-result-heading" className="dash-title">Hasil simulasi</h2>
        <div role="status" className="mt-3">
          {result ? <>
            <dl className="grid gap-3 text-sm tabular-nums">
              <div className="dash-kpi dash-kpi-main"><dt className="font-bold">Harga promo</dt><dd className="mt-1 wrap-anywhere font-display text-3xl font-extrabold">{rupiah(result.promoPrice)}</dd></div>
              <div className="flex flex-wrap justify-between gap-2"><dt>Potongan harga</dt><dd className="font-bold">{rupiah(result.discountAmount)}</dd></div>
              {result.grossProfit !== null && <>
                <div className="flex flex-wrap justify-between gap-2"><dt>Laba kotor per porsi</dt><dd className="font-bold">{rupiah(result.grossProfit)}</dd></div>
                <div className="flex flex-wrap justify-between gap-2"><dt>Margin kotor</dt><dd className="font-bold">{percent.format(result.grossMargin)}</dd></div>
              </>}
            </dl>
            {result.grossProfit !== null && result.grossProfit <= 0 && <p className="dash-alert mt-3">
              {result.grossProfit < 0 ? 'Harga promo di bawah modal.' : 'Harga promo sama dengan modal (impas).'}
            </p>}
          </> : <p className="dash-sub">Pilih menu dan masukkan persentase diskon untuk melihat hasilnya.</p>}
        </div>
        <details className="mt-4 border-t border-ink/15 pt-2 text-sm">
          <summary className="min-h-11 cursor-pointer py-2 font-bold">Cara menghitung</summary>
          <ul className="list-disc space-y-1 pl-5">
            <li>Harga promo = harga normal × (1 − diskon ÷ 100), dibulatkan ke rupiah terdekat.</li>
            <li>Potongan harga = harga normal − harga promo.</li>
            <li>Laba kotor = harga promo − modal.</li>
            <li>Margin kotor = laba kotor ÷ harga promo × 100%.</li>
          </ul>
        </details>
      </section>
    </div>}
  </main>
}
