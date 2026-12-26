import type { ReviewFinding, ReviewResult, Severity } from '../contracts/review';
import { validateFinding } from './evidence';

export interface RiskSummary {
  overall: 'high' | 'medium' | 'low' | 'no-flags' | 'insufficient-text';
  counts: Record<Severity, number>;
  total: number;
  topThree: ReviewFinding[];
  message: string;
}

const rank: Record<Severity, number> = { high: 0, medium: 1, low: 2 };

/** Revalidates source quotes and applies the same stable ordering used by the scanner. */
export function summarizeReview(result: ReviewResult, sourceText: string): RiskSummary {
  const counts: Record<Severity, number> = { high: 0, medium: 0, low: 0 };
  if (result.insufficientText) return { overall: 'insufficient-text', counts, total: 0, topThree: [], message: result.limitationMessage ?? 'There is not enough text to assess reliably.' };
  const valid = result.findings.filter((finding) => validateFinding(sourceText, finding));
  const ordered = [...valid].sort((a, b) => rank[a.severity] - rank[b.severity] || a.span.start - b.span.start || a.ruleId.localeCompare(b.ruleId));
  for (const finding of ordered) counts[finding.severity] += 1;
  const unique: ReviewFinding[] = [];
  const seen = new Set<string>();
  for (const finding of ordered) {
    const key = finding.ruleId;
    if (seen.has(key)) continue;
    seen.add(key); unique.push(finding);
    if (unique.length === 3) break;
  }
  if (!ordered.length) return { overall: 'no-flags', counts, total: 0, topThree: [], message: 'No flags detected by this first pass. Review the agreement yourself and consult a qualified lawyer before signing.' };
  const overall = ordered[0]!.severity;
  const words = { high: 'High', medium: 'Medium', low: 'Low' };
  return { overall, counts, total: ordered.length, topThree: unique, message: `${words[overall]} risk review: ${ordered.length} finding${ordered.length === 1 ? '' : 's'} to consider.` };
}
