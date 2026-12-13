const maxPrice = 10_000_000

export function calculatePromo({ price, cost, discount }) {
  if (!Number.isInteger(price) || price < 1 || price > maxPrice) {
    throw new Error('Harga normal harus berupa rupiah bulat antara Rp1 dan Rp10.000.000.')
  }
  const unitCost = String(cost ?? '').trim() === '' ? null : Number(cost)
  if (unitCost !== null && (!Number.isInteger(unitCost) || unitCost < 0 || unitCost > maxPrice)) {
    throw new Error('Isi modal dengan rupiah bulat antara Rp0 dan Rp10.000.000.')
  }
  const discountText = String(discount).replace(',', '.')
  if (!/^\d{1,2}(\.\d{1,2})?$/.test(discountText) || Number(discountText) <= 0) {
    throw new Error('Masukkan diskon lebih dari 0% dan kurang dari 100%, maksimal dua angka desimal.')
  }

  const discountBasisPoints = Math.round(Number(discountText) * 100)
  const promoPrice = Math.round(price * (10_000 - discountBasisPoints) / 10_000)
  if (promoPrice < 1 || promoPrice >= price) {
    throw new Error('Setelah pembulatan, harga promo harus minimal Rp1 dan lebih rendah dari harga normal.')
  }
  const grossProfit = unitCost === null ? null : promoPrice - unitCost
  const grossMargin = grossProfit === null ? null : grossProfit / promoPrice
  return { promoPrice, discountAmount: price - promoPrice, grossProfit, grossMargin }
}
