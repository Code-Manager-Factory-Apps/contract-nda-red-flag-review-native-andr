import type { DocumentRevision } from '../../src/contracts/review';
import { scanAgreement } from '../../src/engine/evidence';
import { summarizeReview } from '../../src/engine/report';

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}
const base = (text: string, selectedType: DocumentRevision['selectedType'] = 'nda'): DocumentRevision => ({ id: 'fixture', text, source: 'paste', isSample: false, suggestedType: selectedType, selectedType, createdAt: '2026-01-01T00:00:00Z' });
const sufficientlyLong = 'This agreement is between Northstar Studio and Cedar Works. Confidential information must be protected indefinitely. The recipient shall indemnify the discloser for all losses without limit. The discloser may change this agreement at its sole discretion. Cedar Works assigns all work and ideas including unrelated work to Northstar Studio. The defined term “Project Data” means information supplied for this project. The parties will use reasonable efforts to cooperate. Payment will be made within thirty days after invoice. Each party will keep records in a secure place and promptly respond to written requests. The agreement starts on the effective date stated above. These provisions apply to the parties and their permitted representatives.';

export function runEvidenceTests(): void {
  const nda = scanAgreement(base(sufficientlyLong, 'nda'), 'fixed');
  assert(!nda.insufficientText, 'long fixture should scan');
  assert(nda.findings.length >= 5, 'sample-like fixture should produce several distinct findings');
  assert(nda.findings.some((f) => f.ruleId === 'missing-termination' && f.evidenceRole === 'context-only'), 'missing termination needs labeled context evidence');
  assert(nda.findings.some((f) => f.ruleId === 'uncapped-indemnity' && f.evidenceRole === 'operative'), 'risky indemnity needs direct evidence');
  for (const f of nda.findings) assert(nda.findings && sufficientlyLong.slice(f.span.start, f.span.end) === f.quote, 'every quote must equal its exact source slice');

  const definedText = sufficientlyLong.replace('The defined term “Project Data” means information supplied for this project.', 'Project Data means information supplied for this project. Project Data is handled carefully.');
  const defined = scanAgreement(base(definedText), 'defined');
  assert(!defined.findings.some((f) => f.ruleId === 'undefined-capitalized-term' && /^(?:Project Data|Northstar Studio|Cedar Works)$/.test(f.quote)), 'defined terms and party names are not reported as undefined');

  const services = scanAgreement(base(sufficientlyLong, 'services'), 'services');
  assert(services.findings.some((f) => f.ruleId === 'missing-payment') === false, 'services expectation recognizes payment');
  assert(services.findings.some((f) => f.ruleId === 'missing-termination'), 'changing type recomputes expected clauses');

  const short = scanAgreement(base('The parties agree.'), 'short');
  assert(short.insufficientText && short.findings.length === 0, 'thin text returns a limitation without invented findings');
  const cleanText = 'This agreement is between Northstar Studio and Cedar Works. The agreement starts on a fixed date and remains active for twelve months. The parties will keep confidential information private during that period. Either party may terminate this agreement on thirty days written notice. Payment is due within thirty days of an invoice. Each party owns its pre-existing intellectual property. Notices must be sent to the addresses listed by the parties. The parties will meet to resolve a disagreement before using other remedies. Each party will keep accurate records for the duration stated here. The parties may update this agreement only through a signed writing. The recipient protects information received from the discloser. This document contains the complete understanding of the parties.';
  const clean = scanAgreement(base(cleanText), 'clean');
  const summary = summarizeReview(clean, cleanText);
  assert(!clean.insufficientText && summary.topThree.length <= 3, 'no-match and short top-three behavior is bounded');
  assert(summary.counts.high + summary.counts.medium + summary.counts.low === summary.total, 'severity totals add up');
}
