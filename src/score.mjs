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

/**
 * Conservative scam patterns. Each hit is only a signal for human-aware Skip,
 * never a substitute for reading the job description.
 */
const SCAM_PATTERNS = [
  {
    key: 'cobranca_taxa',
    re: /\b(?:taxa|tarifa|custo|valor)\s+(?:de\s+|para\s+)?(?:inscri[cç][aã]o|cadastro|admiss[aã]o|participa[cç][aã]o|candidatura)\b|\b(?:pague|pagar|pagamento)\b[^.\n]{0,40}\b(?:para|pra)\s+(?:se\s+)?(?:candidatar|participar|inscrever)\b|\b(?:registration|application)\s+fee\b/gi,
    negatable: true,
  },
  {
    key: 'curso_pago_obrigatorio',
    re: /\b(?:curso|treinamento|capacita[cç][aã]o)\s+(?:pago|paga|obrigat[oó]ri[ao]|exclusiv[ao])\b[^.\n]{0,60}\b(?:candidat|admiss|contrata|vaga|processo)\b|\b(?:obrigat[oó]ri[ao]|exigid[ao]|dever[aá])\b[^.\n]{0,40}\b(?:adquirir|comprar|pagar|contratar|matricular)\b[^.\n]{0,25}\b(?:curso|treinamento|certifica[cç][aã]o|mentoria)\b|\bmatr[ií]cula\b[^.\n]{0,30}\b(?:curso|treinamento)\b/gi,
    negatable: true,
  },
  {
    key: 'dados_sensiveis',
    re: /\b(?:dados|informa[cç][oõ]es)\s+banc[aá]ri[oa]s?\b|\b(?:senha|password)\b[^.\n]{0,25}\b(?:banc|cart[aã]o|conta|login|e-?mail)\b|\b(?:envie|informe|digite|compartilhe|passe)\b[^.\n]{0,25}\b(?:sua\s+)?senha\b|\b(?:cart[aã]o\s+de\s+cr[eé]dito|chave\s+pix|dados\s+do\s+cart[aã]o)\b[^.\n]{0,45}\b(?:candidat|inscri[cç]|vaga|taxa|pagamento)\b/gi,
    negatable: true,
  },
  {
    key: 'contato_apenas_mensageria',
    re: /\b(?:somente|apenas|exclusivamente|s[oó])\s+(?:(?:via|por|pelo)\s+)?(?:whatsapp|telegram)\b|\b(?:todo|toda)\s+(?:o\s+)?(?:processo|candidatura|comunica[cç][aã]o|contato)\b[^.\n]{0,40}\b(?:whatsapp|telegram)\b|\b(?:contato|comunica[cç][aã]o|candidatura)\b[^.\n]{0,25}\b(?:somente|apenas|exclusivamente)\s+(?:(?:via|por|pelo)\s+)?(?:whatsapp|telegram)\b/gi,
    negatable: false,
  },
];

function findScamSignals(text) {
  const signals = [];
  for (const pat of SCAM_PATTERNS) {
    const re = new RegExp(pat.re.source, pat.re.flags);
    let m;
    while ((m = re.exec(text))) {
      const before = text.slice(Math.max(0, m.index - 45), m.index).toLowerCase();
      const context = `${before} ${m[0].toLowerCase()}`;
      const negated =
        pat.negatable &&
        (/\b(?:sem|isento|isent[ao]|isen[cç][aã]o\s+de|gratuit[ao]|n[aã]o\s+h[aá]|n[aã]o\s+cobramos|nunca|jamais)\b[^.\n]{0,18}$/.test(before) ||
          /\b(?:gratuit[ao]|sem\s+custo|isento|isen[cç][aã]o|free)\b/.test(context));
      if (!negated) {
        if (!signals.includes(pat.key)) signals.push(pat.key);
        break;
      }
      if (m.index === re.lastIndex) re.lastIndex++;
    }
  }
  return signals;
}

export function scoreJob(ledger, jdText, { title = '' } = {}) {
  const text = `${title}\n${jdText || ''}`;
  const low = text.toLowerCase();
  const scamSignals = findScamSignals(text);

  const prod = (ledger.capabilities?.production || []).map((s) => s.toLowerCase());
  const func = (ledger.capabilities?.functional || []).map((s) => s.toLowerCase());
  const never = (ledger.capabilities?.neverClaim || []).map((s) => s.toLowerCase());

  const strongMatches = prod.filter((skill) => low.includes(skill));
  const functionalMatches = func.filter((skill) => low.includes(skill));
  const gapMentions = never.filter((skill) => low.includes(skill));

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
    const terms = [t.headline, ...(t.competencies || [])].join(' ').toLowerCase().split(/[^a-z0-9+#]+/).filter((w) => w.length > 2);
    const overlap = terms.filter((w) => low.includes(w)).length;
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
