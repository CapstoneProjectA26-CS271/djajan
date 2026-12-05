import { insertEvent } from '../repositories/eventRepository.js';
import { ClientError } from '../utils/errors.js';

export async function recordEvent(event) {
  try {
    await insertEvent(event);
  } catch (err) {
    if (err.code === '23503' && err.constraint === 'events_menu_id_fkey') {
      throw new ClientError('Menu tidak ditemukan', 400);
    }
    throw err;
  }
}
