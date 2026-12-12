import { useEffect, useRef, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { Star } from 'lucide-react'
import { readReviewPreview, saveReviewPreview } from './menu-review-preview'

const ratingFormat = new Intl.NumberFormat('id-ID', { minimumFractionDigits: 1, maximumFractionDigits: 1 })
const reviewDate = new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium', timeZone: 'Asia/Jakarta' })

export function ReviewScore({ summary }) {
  if (!summary.review_count) return null
  return <span className="inline-flex flex-wrap items-center gap-1.5 text-sm font-bold">
    <Star size={16} className="fill-accent text-ink" aria-hidden="true" />
    <span>{ratingFormat.format(summary.average_rating)}<span className="sr-only"> dari 5 bintang</span></span>
    <span className="font-normal text-ink/70">· {summary.review_count} ulasan</span>
  </span>
}

export default function MenuReviews({ menu }) {
  const [data, setData] = useState(() => readReviewPreview(menu.slug))
  const [rating, setRating] = useState(0)
  const [notice, setNotice] = useState(null)
  const { hash } = useLocation()
  const listHeading = useRef(null)
  const formHeading = useRef(null)

  useEffect(() => {
    const heading = hash === '#tulis-ulasan' ? formHeading.current : hash === '#ulasan' ? listHeading.current : null
    if (!heading) return
    const frame = requestAnimationFrame(() => {
      heading.focus({ preventScroll: true })
      heading.scrollIntoView({ block: 'start' })
    })
    return () => cancelAnimationFrame(frame)
  }, [hash])

  function submit(event) {
    event.preventDefault()
    const form = event.currentTarget
    const comment = new FormData(form).get('comment').trim()
    if (!rating || comment.length < 3) {
      setNotice({ error: true, text: 'Pilih bintang dan tulis minimal 3 karakter.' })
      return
    }
    setNotice(null)
    try {
      setData(saveReviewPreview(menu.slug, { rating, comment }))
      form.reset()
      setRating(0)
      setNotice({ text: 'Ulasanmu tersimpan di browser ini.' })
    } catch {
      setNotice({ error: true, text: 'Ulasan belum tersimpan. Pastikan penyimpanan browser diizinkan.' })
    }
  }

  return <section className="frame mt-12 sm:mt-16" aria-labelledby="ulasan">
    <div className="grid items-start gap-5 lg:grid-cols-[1.2fr_1fr]">
      <div className="review-panel min-w-0">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="ulasan" ref={listHeading} tabIndex={-1} className="review-heading">Ulasan pelanggan</h2>
          <span className="dash-badge">Pratinjau</span>
        </div>
        <p className="mt-2 text-sm text-ink/70">Data contoh dan ulasan yang tersimpan di browser ini.</p>
        {data.reviews.length === 0 && <p className="mt-4 text-sm text-ink/70">Belum ada ulasan di pratinjau ini.</p>}
        {data.reviews.length > 0 && <ul className="mt-3 divide-y divide-ink/15">
          {data.reviews.map(review => <li key={review.id} className="py-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
              <span className="inline-flex items-center gap-1 font-bold">
                <Star size={15} className="fill-accent text-ink" aria-hidden="true" /> {review.rating}/5
              </span>
              <span className="text-ink/70">{review.sample ? 'Ulasan contoh' : 'Ulasan lokal'}</span>
              {Number.isFinite(Date.parse(review.created_at)) &&
                <time className="text-ink/65" dateTime={review.created_at}>{reviewDate.format(new Date(review.created_at))}</time>}
            </div>
            <p className="mt-2 wrap-anywhere whitespace-pre-wrap text-sm leading-relaxed">{review.comment}</p>
          </li>)}
        </ul>}
      </div>
      <form className="review-panel min-w-0 bg-brand-soft" onSubmit={submit} aria-labelledby="tulis-ulasan">
        <h2 id="tulis-ulasan" ref={formHeading} tabIndex={-1} className="review-heading">Tulis ulasan</h2>
        <p className="mt-1 text-sm text-ink/70">Ceritakan pengalamanmu mencoba {menu.name}. Untuk pratinjau ini, ulasan disimpan di browser.</p>
        <div className="mt-4 grid gap-4">
          <fieldset>
            <legend className="text-sm font-bold">Penilaian</legend>
            <div className="mt-2 flex flex-wrap gap-1">
              {[1, 2, 3, 4, 5].map(value => <label key={value} className="review-star">
                <input className="sr-only" type="radio" name="rating" value={value} required
                  checked={rating === value} onChange={() => setRating(value)} />
                <span className="sr-only">{value} bintang</span>
                <Star size={21} aria-hidden="true" className={rating >= value ? 'fill-accent' : ''} />
              </label>)}
            </div>
          </fieldset>
          <label className="grid gap-1 text-sm font-bold">
            Ulasan
            <textarea name="comment" className="dash-input resize-y py-2" minLength={3} maxLength={500} rows={4}
              aria-describedby="review-note" required />
            <span id="review-note" className="font-normal text-ink/70">Maksimal 500 karakter. Hindari mencantumkan informasi pribadi.</span>
          </label>
          <button type="submit" className="action justify-self-start">
            Simpan ulasan
          </button>
        </div>
        {notice && <p className={notice.error ? 'dash-alert mt-3' : 'mt-3 text-sm font-bold'} role={notice.error ? 'alert' : 'status'}>
          {notice.text}
        </p>}
      </form>
    </div>
  </section>
}
