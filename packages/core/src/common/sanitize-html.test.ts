import { REVIEW_DISPLAY_MODE } from '@repo/contracts';
import { describe, expect, it } from 'vitest';
import {
  formatDisplayReviewerName,
  normalizeHighlights,
  sanitizePlainComment,
  sanitizeRichHtml,
} from './sanitize-html.js';

describe('sanitizeRichHtml', () => {
  it('returns null for empty or blank inputs', () => {
    expect(sanitizeRichHtml(null)).toBeNull();
    expect(sanitizeRichHtml(undefined)).toBeNull();
    expect(sanitizeRichHtml('   ')).toBeNull();
    expect(sanitizeRichHtml('<p><br></p>')).toBeNull();
  });

  it('preserves safe Tiptap formatting tags', () => {
    const html =
      '<h3>Spesifikasi Teknis</h3><p>Kandungan <strong>NPK 16-16-16</strong> untuk <em>sawit</em>.</p><ul><li>Berat 50 kg</li><li>Kemasan karung</li></ul>';
    const result = sanitizeRichHtml(html);
    expect(result).toContain('<h3>Spesifikasi Teknis</h3>');
    expect(result).toContain('<strong>NPK 16-16-16</strong>');
    expect(result).toContain('<em>sawit</em>');
    expect(result).toContain('<ul><li>Berat 50 kg</li><li>Kemasan karung</li></ul>');
  });

  it('strips script, iframe, inline event handlers, and javascript URLs', () => {
    const malicious =
      '<p onclick="alert(1)">Aman</p><script>alert("xss")</script><iframe src="https://evil.test"></iframe><a href="javascript:alert(1)">Klik</a><img src=x onerror=alert(1)>';
    const result = sanitizeRichHtml(malicious);
    expect(result).not.toBeNull();
    expect(result).not.toContain('<script');
    expect(result).not.toContain('alert(');
    expect(result).not.toContain('<iframe');
    expect(result).not.toContain('onclick');
    expect(result).not.toContain('onerror');
    expect(result).not.toContain('javascript:');
    expect(result).toContain('<p>Aman</p>');
  });

  it('keeps safe https links intact', () => {
    const html = '<p><a href="https://example.com/panduan">Panduan</a></p>';
    const result = sanitizeRichHtml(html);
    expect(result).toContain('href="https://example.com/panduan"');
  });
});

describe('normalizeHighlights', () => {
  it('trims entries, filters empty strings, and caps at 3 items', () => {
    expect(normalizeHighlights(null)).toEqual([]);
    expect(
      normalizeHighlights([
        '  Bibit Bersertifikat  ',
        '',
        '  ',
        'Garansi Asli',
        'Siap Kirim',
        'Keempat',
      ]),
    ).toEqual(['Bibit Bersertifikat', 'Garansi Asli', 'Siap Kirim']);
  });
});

describe('formatDisplayReviewerName', () => {
  it('returns full name when mode is FULL', () => {
    expect(formatDisplayReviewerName('H. Budi Santoso', REVIEW_DISPLAY_MODE.Full)).toBe(
      'H. Budi Santoso',
    );
  });

  it('masks last name to initial when mode is INITIAL', () => {
    expect(formatDisplayReviewerName('Budi Santoso', REVIEW_DISPLAY_MODE.Initial)).toBe('Budi S.');
    expect(formatDisplayReviewerName('Ahmad Fauzi Rahman', REVIEW_DISPLAY_MODE.Initial)).toBe(
      'Ahmad R.',
    );
  });

  it('handles single-word and blank names safely', () => {
    expect(formatDisplayReviewerName('Sudirman', REVIEW_DISPLAY_MODE.Initial)).toBe('S*******');
    expect(formatDisplayReviewerName('   ', REVIEW_DISPLAY_MODE.Initial)).toBe(
      'Pelanggan Terverifikasi',
    );
  });
});

describe('sanitizePlainComment', () => {
  it('preserves normal comparison symbols < and > while trimming whitespace', () => {
    const text = '  Bibit umur < 12 bulan, tinggi > 80cm & daun hijau segar!  ';
    expect(sanitizePlainComment(text)).toBe(
      'Bibit umur < 12 bulan, tinggi > 80cm & daun hijau segar!',
    );
  });

  it('strips invisible control characters and normalizes CRLF to LF', () => {
    expect(sanitizePlainComment('Bagus\r\nMantap\u0000\u0007!')).toBe('Bagus\nMantap!');
  });
});
