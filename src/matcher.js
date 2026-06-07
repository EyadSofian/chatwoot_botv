// Normalize Arabic for robust keyword matching (strip diacritics, unify alef/ya/ta-marbuta).
export function normalizeArabic(s = '') {
  return s
    .toString()
    .trim()
    .toLowerCase()
    .replace(/[\u064B-\u0652\u0670]/g, '') // tashkeel
    .replace(/[\u0623\u0625\u0622\u0627]/g, '\u0627') // أ إ آ ا -> ا
    .replace(/\u0649/g, '\u064A') // ى -> ي
    .replace(/\u0629/g, '\u0647') // ة -> ه
    .replace(/\u0624/g, '\u0648') // ؤ -> و
    .replace(/\u0626/g, '\u064A') // ئ -> ي
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

// Hybrid resolution: button payload -> number -> exact title -> keyword alias -> title contains.
export function matchOption(input, items) {
  const raw = (input ?? '').toString().trim();
  if (!raw) return null;
  const norm = normalizeArabic(raw);

  // 1) exact value (button/list payload)
  let hit = items.find((it) => it.value && raw === it.value);
  if (hit) return hit;

  // 2) numeric selection (1-based)
  if (/^\d+$/.test(raw)) {
    const idx = parseInt(raw, 10) - 1;
    if (idx >= 0 && idx < items.length) return items[idx];
  }

  // 3) exact normalized title
  hit = items.find((it) => normalizeArabic(it.title) === norm);
  if (hit) return hit;

  // 4) keyword aliases (free text contains any alias)
  hit = items.find((it) => (it.keywords || []).some((k) => norm.includes(normalizeArabic(k))));
  if (hit) return hit;

  // 5) title contained in input
  hit = items.find((it) => normalizeArabic(it.title).length && norm.includes(normalizeArabic(it.title)));
  return hit || null;
}

const EG_PHONE = /^(20)?0?1[0125]\d{8}$/;
export function isValidPhone(s) {
  const d = (s || '').replace(/\D/g, '');
  return EG_PHONE.test(d) || (d.length >= 10 && d.length <= 15);
}

export function toE164(s) {
  let d = (s || '').replace(/\D/g, '');
  if (d.startsWith('00')) d = d.slice(2);
  if (d.startsWith('20')) return `+${d}`;
  if (d.startsWith('0')) return `+20${d.slice(1)}`;
  if (d.startsWith('1') && d.length === 10) return `+20${d}`;
  return `+${d}`;
}
