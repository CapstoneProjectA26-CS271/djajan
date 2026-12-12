import { useState } from 'react'
import { request } from './api'

const imageTypes = ['image/jpeg', 'image/png', 'image/webp']
const maxImageBytes = 10 * 1024 * 1024
const percent = new Intl.NumberFormat('id-ID', { style: 'percent' })
const rupiah = new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 })
const secondary = 'inline-flex min-h-11 items-center rounded-lg border border-stone-300 bg-white px-3 text-sm font-semibold disabled:opacity-60'

function readDrafts(data) {
  if (!Array.isArray(data?.items)) {
    throw new Error('Hasil pembacaan foto tidak valid. Coba lagi.')
  }

  return data.items.map((item, index) => {
    const name = typeof item?.name === 'string' ? item.name.trim() : ''
    const price = Number.isInteger(item?.price) && item.price >= 1 && item.price <= 10_000_000 ? item.price : null
    const confidence = Number.isFinite(item?.confidence) && item.confidence >= 0 && item.confidence <= 1
      ? item.confidence : null
    const priceText = typeof item?.price_text === 'string' ? item.price_text.trim() : ''
    return { id: index, name, price, priceText, confidence, needsReview: item?.needs_review === true }
  })
}

export default function VisionImport({ token, onUnauthorized, formOpen, onReview }) {
  const [result, setResult] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [retryImage, setRetryImage] = useState(null)

  function extract(event) {
    event.preventDefault()
    void extractImage(new FormData(event.currentTarget).get('image'))
  }

  async function extractImage(image) {
    if (busy || formOpen) return

    setError('')
    setRetryImage(null)
    if (!image?.size || (image.type && !imageTypes.includes(image.type))) {
      setError('Pilih foto JPG, PNG, atau WebP yang tidak kosong.')
      return
    }
    if (image.size > maxImageBytes) {
      setError('Ukuran foto maksimal 10 MB.')
      return
    }

    const body = new FormData()
    body.append('image', image)
    setBusy(true)
    try {
      const data = await request('/admin/ai/vision/extract', { token, method: 'POST', body })
      const warnings = Array.isArray(data?.warnings)
        ? data.warnings.filter(warning => typeof warning === 'string' && warning.trim())
        : []
      setResult({ items: readDrafts(data), warnings, saved: 0 })
    } catch (cause) {
      if (cause.status === 401) onUnauthorized()
      else {
        setError(cause.status === 404 ? 'Layanan pembacaan foto belum tersedia. Kamu bisa menambah menu secara manual.' : cause.message)
        if (cause.status === 503) setRetryImage(image)
      }
    } finally {
      setBusy(false)
    }
  }

  function review(item) {
    onReview(item, {
      key: `vision-${item.id}`,
      onSaved: () => setResult(current => ({
        ...current,
        items: current.items.filter(draft => draft.id !== item.id),
        saved: current.saved + 1,
      })),
    })
  }

  return <details className="rounded-xl border border-stone-200 bg-white p-4 sm:p-6">
    <summary className="min-h-11 cursor-pointer py-2 text-lg font-bold">Isi dari foto daftar menu</summary>
    <form onSubmit={extract} aria-busy={busy} className="mt-2">
      <fieldset disabled={busy || formOpen} className="flex flex-wrap items-end gap-3">
        <label className="grid min-w-0 flex-auto gap-1 text-sm font-semibold">
          Foto daftar menu (JPG, PNG, atau WebP · maks. 10 MB)
          <input className="w-full min-w-0 rounded-lg border border-stone-400 p-2" type="file" name="image"
            accept={imageTypes.join(',')} required onChange={() => {
              setError('')
              setRetryImage(null)
            }} />
        </label>
        <button className="action" type="submit">{busy ? 'Membaca foto…' : 'Baca foto'}</button>
      </fieldset>
    </form>
    {busy && <p role="status" className="mt-3 text-sm">Membaca foto… proses AI bisa memakan waktu sekitar 30 detik.</p>}
    {error && <div className="mt-3 flex flex-wrap items-center gap-3">
      <p role="alert" className="text-sm text-red-800">{error}</p>
      {retryImage && <button className={secondary} type="button" disabled={busy || formOpen}
        onClick={() => { void extractImage(retryImage) }}>Coba lagi</button>}
    </div>}
    {result && <section className="mt-4 border-t border-stone-200 pt-4" aria-labelledby="vision-drafts-title">
      <h2 id="vision-drafts-title" className="font-bold">Draf hasil pembacaan</h2>
      <p role="status" className="mt-1 text-sm text-stone-700">
        {result.items.length ? `${result.items.length} draf tersisa. Periksa setiap draf sebelum menyimpan.`
          : result.saved ? 'Semua draf dari foto ini sudah disimpan.'
          : 'Tidak ada menu yang terbaca. Coba foto yang lebih jelas.'}
      </p>
      {result.warnings.length > 0 && <ul aria-label="Peringatan pembacaan" className="mt-3 list-disc rounded-lg bg-amber-50 py-2 pr-3 pl-7 text-sm text-amber-900">
        {result.warnings.map((warning, index) => <li key={index} className="wrap-anywhere">{warning}</li>)}
      </ul>}
      <ul className="mt-3 grid gap-2">
        {result.items.map(item => {
          const needsReview = item.needsReview || !item.name || item.name.length > 100 || item.price === null
            || item.confidence === null || item.confidence < 0.6
          return <li key={item.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-stone-200 p-3">
            <div className="min-w-0 wrap-anywhere">
              <p className="font-semibold">{item.name || 'Nama belum terbaca'}</p>
              <p className="text-sm text-stone-700">
                {item.price === null ? 'Harga belum terbaca atau di luar batas' : rupiah.format(item.price)}
                {' · Keyakinan: '}{item.confidence === null ? 'tidak tersedia' : percent.format(item.confidence)}
              </p>
              {needsReview && <p className="mt-1 text-sm font-semibold text-amber-900">Perlu dicek</p>}
              {needsReview && item.priceText && <p className="text-sm text-stone-700">Teks harga di foto: {item.priceText}</p>}
            </div>
            <button className={secondary} type="button" disabled={busy || formOpen} onClick={() => review(item)}>
              Periksa draf<span className="sr-only"> {item.id + 1}</span>
            </button>
          </li>
        })}
      </ul>
    </section>}
  </details>
}
