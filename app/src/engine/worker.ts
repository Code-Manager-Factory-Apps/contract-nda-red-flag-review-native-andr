import type { ReviewEngine, ReviewRequest, ReviewResult } from '../contracts/review';
import { assessInput } from './indexer';
import { classifyAgreement } from './classify';
import { locateClauses, type ClauseLocation } from './clauses';

export interface ScanOutput { result: ReviewResult; clauses: ClauseLocation[]; suggestedType: ReturnType<typeof classifyAgreement>['suggestedType']; effectiveType: ReturnType<typeof classifyAgreement>['effectiveType'] }

/** Local, deterministic scan entry point. Detection findings are added by the rules slice. */
export function runReviewScan(request: ReviewRequest, scanId = makeId()): ScanOutput {
  const { revision } = request;
  const assessment = assessInput(revision.text);
  const classification = classifyAgreement(revision.text, revision.selectedType);
  const clauses = assessment.sufficient ? locateClauses(revision.text) : [];
  const result: ReviewResult = {
    revisionId: revision.id,
    scanId,
    findings: [],
    insufficientText: !assessment.sufficient,
    ...(assessment.sufficient ? {} : { limitationMessage: assessment.reason === 'headings-only'
      ? 'This input contains headings but not enough agreement text to assess. Add the contract body before reviewing.'
      : 'There is not enough agreement text to assess reliably. Add more of the document before reviewing.' }),
    completedAt: new Date().toISOString(),
  };
  return { result, clauses, suggestedType: classification.suggestedType, effectiveType: classification.effectiveType };
}

function makeId(): string {
  return typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `scan-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

/** Drops late results when a new revision or scan supersedes the current request. */
export class LocalReviewEngine implements ReviewEngine {
  private generation = 0;
  private currentRevisionId?: string;

  replaceInput(revisionId: string): void {
    this.currentRevisionId = revisionId;
    this.generation++;
  }

  async scan(request: ReviewRequest, signal?: AbortSignal): Promise<ReviewResult> {
    return (await this.scanDetailed(request, signal)).result;
  }

  async scanDetailed(request: ReviewRequest, signal?: AbortSignal): Promise<ScanOutput> {
    const revisionId = request.revision.id;
    if (revisionId !== this.currentRevisionId) this.replaceInput(revisionId);
    const generation = ++this.generation;
    if (signal?.aborted) throw new DOMException('Scan cancelled', 'AbortError');
    // Yield once so UI can paint the pending state and cancellation can be observed.
    await Promise.resolve();
    if (signal?.aborted || generation !== this.generation || revisionId !== this.currentRevisionId) throw new DOMException('Scan superseded', 'AbortError');
    return runReviewScan(request);
  }
}
