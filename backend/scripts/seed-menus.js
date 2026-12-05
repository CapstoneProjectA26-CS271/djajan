// Usage: npm run seed:menus
//        node --env-file=.env.prod scripts/seed-menus.js --production   (asks to type the project ref)
// Inserts the official DJAJAN menus. Idempotent: an existing slug is left unchanged.
import { pool } from '../src/db/pool.js';
import { dbEnv } from '../src/config/dbEnv.js';
import { confirmProduction } from './lib/confirmProduction.js';
import { runCli } from './lib/runCli.js';

// Data menu resmi dari owner DJAJAN (Nov 2026). Menu lain masih dalam pengembangan owner; tambahkan di sini
// atau lewat panel admin saat sudah siap. cost_price belum diberikan owner, jadi dibiarkan null.
const MENUS = [
  {
    slug: 'classic-mac',
    name: 'Classic Mac',
    category: 'mac & cheese',
    price: 15000,
    description:
      'Mac & cheese dengan saus keju creamy dan macaroni, cocok untuk pencinta keju yang ingin menikmati menu simpel dan nikmat.',
  },
  {
    slug: 'royale-mac',
    name: 'Royale Mac',
    category: 'mac & cheese',
    price: 15000,
    description: 'Mac & cheese creamy dengan tambahan chicken, memberikan rasa gurih dan lebih mengenyangkan.',
  },
  {
    slug: 'signature-mac',
    name: 'Signature Mac',
    category: 'mac & cheese',
    price: 25000,
    description:
      'Mac & cheese ukuran medium dengan chicken dan saus keju yang creamy, cocok untuk menu makan yang lebih puas.',
  },
  {
    slug: 'deluxe-mac',
    name: 'Deluxe Mac',
    category: 'mac & cheese',
    price: 30000,
    description: 'Mac & cheese dengan chicken dan lettuce, perpaduan creamy, gurih, dan segar dalam satu sajian.',
  },
];

await runCli(async () => {
  if (dbEnv.NODE_ENV === 'production') {
    await confirmProduction(dbEnv.DATABASE_URL);
  }

  let inserted = 0;
  for (const menu of MENUS) {
    const { rowCount } = await pool.query(
      `INSERT INTO menus (slug, name, category, price, description)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (slug) DO NOTHING`,
      [menu.slug, menu.name, menu.category, menu.price, menu.description],
    );
    inserted += rowCount;
  }

  console.log(`${inserted} menu ditambahkan, ${MENUS.length - inserted} sudah ada.`);
});
