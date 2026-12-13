import { describe, expect, it } from 'vitest';

// U13: test ini sengaja gagal untuk membuktikan CI merah mengunci tombol merge. PR ini ditutup, tidak di-merge.
describe('U13 CI gate', () => {
  it('fails on purpose', () => {
    expect(1).toBe(2);
  });
});
