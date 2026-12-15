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

export function scoreJob(ledger, jdText, { title = '' } = {}) {
  const text = `${title}\n${jdText || ''}`;
  const low = text.toLowerCase();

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

  const decision = hardBlockers.length > 0 || score < 3.0 ? 'Skip' : score >= 3.8 ? 'Apply' : 'Review';
  return {
    score,
    decision,
    recommendedTrack,
    strongMatches,
    functionalMatches,
    transferableGaps: gapMentions,
    hardBlockers,
  };
}
