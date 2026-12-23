import { scoreJob } from './score.mjs';
import { appendDebrief } from './store.mjs';

/**
 * Build a pre-interview briefing grounded in the Candidate Ledger:
 * maps JD requirements against real production evidence, surfaces STAR stories,
 * and frames honest gap defenses.
 */
export function buildInterviewPrep(ledger, { company = '', role = '', jdText = '' } = {}) {
  const analysis = scoreJob(ledger, jdText, { title: role });
  const jdLow = `${role} ${jdText}`.toLowerCase();

  const stories = (ledger.stories || [])
    .map((st) => {
      const tags = (st.tags || []).map((t) => t.toLowerCase());
      const hits = tags.filter((t) => jdLow.includes(t)).length;
      return { ...st, relevanceHits: hits };
    })
    .sort((a, b) => b.relevanceHits - a.relevanceHits);

  const gapDefenses = analysis.transferableGaps.map((gap) => ({
    gap,
    framing: `Acknowledge zero production claim on "${gap}" directly, and bridge via verified ${analysis.strongMatches.slice(0, 3).join(', ') || 'adjacent production systems'}.`,
  }));

  return {
    company,
    role,
    candidate: ledger.candidate?.name,
    fitScore: analysis.score,
    recommendedTrack: analysis.recommendedTrack,
    strengthsToLeadWith: analysis.strongMatches.slice(0, 6),
    gapDefenses,
    topStories: stories.slice(0, 4),
    checklist: [
      'Review STAR metrics and system architecture trade-offs before call',
      'Verify audio/screen-share and quiet environment (no live AI/proctoring bypass)',
      'Capture post-call questions via `coach debrief` to update the Ledger',
    ],
  };
}

/**
 * Record post-interview learnings and emit proposed Ledger update suggestions
 * for the human/agent to apply. This never mutates coach-ledger.json directly.
 */
export function recordDebrief(workspace, { company, role, outcome = 'pending', questions = [], gapsFound = [] }) {
  const ledgerSuggestions = gapsFound.map((g) => ({
    action: 'review_capability_or_story',
    topic: g,
    note: `Add verified project/study note or STAR story for "${g}" if applicable.`,
  }));
  return appendDebrief(workspace, { company, role, outcome, questions, gapsFound, ledgerSuggestions });
}
