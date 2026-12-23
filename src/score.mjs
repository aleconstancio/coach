import { findTerms, termMatches } from './text.mjs';

/**
 * Honest job-description scorer against a Candidate Ledger.
 * Separates hard blockers, strong matches, and transferable gaps without
 * inventing unverified skills.
 */

const HARD_BLOCKER_PATTERNS = [
  { key: 'c#/.net mandatory', re: /(c#|dotnet|\.net).{0,40}(obrigat|required|must|sólida|experiência)|(obrigat|required|must|sólida|experiência).{0,40}(c#|dotnet|\.net)/i },
  { key: 'php/laravel mandatory', re: /\b(php|laravel)\b.{0,40}(obrigat|required|must|sólida|experiência)|(obrigat|required|must|sólida|experiência).{0,40}\b(php|laravel)\b/i },
  { key: 'java/spring mandatory', re: /\b(java|spring\s*boot)\b.{0,40}(obrigat|required|must|sólida|experiência)|(obrigat|required|must|sólida|experiência).{0,40}\b(java|spring\s*boot)\b/i },
];

const NEGATION_PREFIX = /(?<![\p{L}\p{N}_])(?:sem|isent[ao](?:\s+de)?|isen[cç][aã]o\s+de|n[aã]o\s+h[aá]|n[aã]o\s+cobramos|n[aã]o\s+cobra|nunca|jamais)(?![\p{L}\p{N}_])(?:(?!\b(?:pague|pagar|envie|informe|solicite|clique|acesse)\b)[^.,;:!?\n]){0,30}$/iu;

const COLLECTION_ACTION = /\b(?:informe|informar|envie|enviar|forne[cç]a|fornecer|solicitamos|solicitar|pedimos|pe[cç]a|obrigat[oó]ri[ao]|necess[aá]ri[ao]|confirme|digite|compartilhe|passe|preencha|required|provide|send|share|enter)\b|para\s+(?:se\s+candidatar|continuar|participar|concluir)/i;

const SCAM_PATTERNS = [
  {
    key: 'cobranca_taxa',
    re: /\b(?:taxa|tarifa|custo|valor)\s+(?:de\s+|para\s+)?(?:inscri[cç][aã]o|cadastro|admiss[aã]o|participa[cç][aã]o|candidatura)\b|\b(?:cobran[cç]a|pagamento)\s+de\s+taxa\b|\b(?:pague|pagar)\b[^.\n]{0,40}\b(?:para|pra)\s+(?:se\s+)?(?:candidatar|participar|inscrever)\b|\b(?:registration|application)\s+fee\b/gi,
    negatable: true,
  },
  {
    key: 'curso_pago_obrigatorio',
    re: /\b(?:curso|treinamento|capacita[cç][aã]o)\s+(?:pago|paga|obrigat[oó]ri[ao]|exclusiv[ao])\b[^.\n]{0,60}\b(?:candidat|admiss|contrata|vaga|processo)\b|\b(?:obrigat[oó]ri[ao]|exigid[ao]|dever[aá])\b[^.\n]{0,40}\b(?:adquirir|comprar|pagar|contratar|matricular)\b[^.\n]{0,25}\b(?:curso|treinamento|certifica[cç][aã]o|mentoria)\b|\bmatr[ií]cula\b[^.\n]{0,30}\b(?:curso|treinamento)\b/gi,
    negatable: true,
  },
  {
    key: 'dados_sensiveis',
    re: /\b(?:senha|password|dados\s+banc[aá]ri[oa]s|cart[aã]o\s+de\s+cr[eé]dito|dados\s+do\s+cart[aã]o|chave\s+pix)\b/gi,
    negatable: true,
    requiresAction: true,
  },
  {
    key: 'contato_apenas_mensageria',
    re: /\b(?:somente|apenas|exclusivamente|s[oó])\s+(?:(?:via|por|pelo)\s+)?(?:whatsapp|telegram)\b|\b(?:todo|toda)\s+(?:o\s+)?(?:processo|candidatura|comunica[cç][aã]o|contato)\b[^.\n]{0,40}\b(?:whatsapp|telegram)\b|\b(?:contato|comunica[cç][aã]o|candidatura)\b[^.\n]{0,25}\b(?:somente|apenas|exclusivamente)\s+(?:(?:via|por|pelo)\s+)?(?:whatsapp|telegram)\b/gi,
    negatable: false,
  },
];

function clauseBounds(text, index, length) {
  const startChars = ['.', ',', ';', ':', '\n', '!', '?'];
  let start = 0;
  for (const ch of startChars) {
    const pos = text.lastIndexOf(ch, index - 1);
    if (pos > start) start = pos + 1;
  }
  let end = text.length;
  for (const ch of startChars) {
    const pos = text.indexOf(ch, index + length);
    if (pos >= 0 && pos < end) end = pos;
  }
  return { start, end };
}

function isNegated(text, match, key) {
  if (key === 'contato_apenas_mensageria') return false;
  const { start } = clauseBounds(text, match.index, match[0].length);
  const before = text.slice(start, match.index);
  if (NEGATION_PREFIX.test(before)) return true;
  return false;
}

export function findScamSignals(text) {
  const signals = [];
  for (const pat of SCAM_PATTERNS) {
    const re = new RegExp(pat.re.source, pat.re.flags);
    let m;
    while ((m = re.exec(text))) {
      const { start, end } = clauseBounds(text, m.index, m[0].length);
      if (pat.negatable && isNegated(text, m, pat.key)) {
        if (m.index === re.lastIndex) re.lastIndex++;
        continue;
      }
      if (pat.requiresAction) {
        const windowStart = Math.max(start, m.index - 70);
        const windowEnd = Math.min(end, m.index + m[0].length + 70);
        const windowText = text.slice(windowStart, windowEnd);
        if (!COLLECTION_ACTION.test(windowText)) {
          if (m.index === re.lastIndex) re.lastIndex++;
          continue;
        }
      }
      if (!signals.includes(pat.key)) signals.push(pat.key);
      break;
    }
  }
  return signals;
}

export function scoreJob(ledger, jdText, { title = '' } = {}) {
  const text = `${title}\n${jdText || ''}`;
  const low = text.toLowerCase();
  const scamSignals = findScamSignals(text);

  const prod = (ledger.capabilities?.production || []).filter((s) => typeof s === 'string').map((s) => s.toLowerCase());
  const func = (ledger.capabilities?.functional || []).filter((s) => typeof s === 'string').map((s) => s.toLowerCase());
  const never = (ledger.capabilities?.neverClaim || []).filter((s) => typeof s === 'string').map((s) => s.toLowerCase());

  const strongMatches = findTerms(low, prod);
  const functionalMatches = findTerms(low, func);
  const gapMentions = findTerms(low, never);

  const hardBlockers = [];
  for (const pat of HARD_BLOCKER_PATTERNS) {
    if (pat.re.test(text) && !prod.some((p) => pat.key.includes(p))) {
      hardBlockers.push(pat.key);
    }
  }
  if (ledger.constraints?.remoteOnly && /\b(100%\s*presencial|on-?site only)\b/i.test(text)) {
    hardBlockers.push('onsite_only');
  }

  let score = 2.5 + Math.min(strongMatches.length, 5) * 0.5 + Math.min(functionalMatches.length, 3) * 0.2;
  score -= gapMentions.length * 0.15;
  score -= hardBlockers.length * 1.5;
  score = Math.max(0, Math.min(5, Math.round(score * 10) / 10));

  const tracks = ledger.tracks || [];
  let recommendedTrack = tracks[0]?.id || 'default';
  let bestOverlap = -1;
  for (const t of tracks) {
    const terms = [t.headline, ...(t.competencies || [])]
      .join(' ')
      .toLowerCase()
      .split(/[^a-z0-9+#]+/)
      .filter((w) => w.length > 2);
    const overlap = terms.filter((w) => termMatches(low, w)).length;
    if (overlap > bestOverlap) {
      bestOverlap = overlap;
      recommendedTrack = t.id;
    }
  }

  const decision =
    scamSignals.length > 0 || hardBlockers.length > 0 || score < 3.0 ? 'Skip' : score >= 3.8 ? 'Apply' : 'Review';
  return {
    score,
    decision,
    recommendedTrack,
    strongMatches,
    functionalMatches,
    transferableGaps: gapMentions,
    hardBlockers,
    scamSignals,
  };
}
