/**
 * Shared text matching helpers.
 * Terms are matched case-insensitively on word boundaries, including ASCII
 * symbols used by tech stacks (c#, c++, .net, node.js) and Unicode text.
 */

export function escapeRegExp(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

const WORD_CHAR = /[\p{L}\p{N}_]/u;

function termPattern(term) {
  const clean = String(term ?? '').trim();
  if (!clean) return null;
  const body = clean
    .split(/\s+/)
    .map(escapeRegExp)
    .join('\\s+');
  const startsWord = WORD_CHAR.test(clean[0]);
  const endsWord = WORD_CHAR.test(clean[clean.length - 1]);
  const left = startsWord ? '(?<![\\p{L}\\p{N}_])' : '';
  const right = endsWord ? '(?![\\p{L}\\p{N}_])' : '';
  return `${left}${body}${right}`;
}

export function termMatches(text, term) {
  const pattern = termPattern(term);
  if (!pattern || text === undefined || text === null) return false;
  return new RegExp(pattern, 'iu').test(String(text));
}

export function findTerms(text, terms = []) {
  if (!Array.isArray(terms)) return [];
  return terms.filter((term) => typeof term === 'string' && termMatches(text, term));
}
