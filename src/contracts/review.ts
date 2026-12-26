export type AgreementType = 'nda' | 'services' | 'employment' | 'general';
export type Severity = 'high' | 'medium' | 'low';

export interface DocumentRevision {
  id: string;
  text: string;
  source: 'paste' | 'file' | 'sample';
  isSample: boolean;
  suggestedType: AgreementType;
  selectedType: AgreementType;
  createdAt: string;
}

export interface TextSpan {
  /** Half-open UTF-16 offsets into DocumentRevision.text. */
  start: number;
  end: number;
}

export interface ReviewFinding {
  id: string;
  ruleId: string;
  severity: Severity;
  clause: string;
  quote: string;
  span: TextSpan;
  evidenceRole: 'operative' | 'context-only';
  explanation: string;
  question: string;
  provenance: 'built-in' | 'playbook';
}

export interface ReviewResult {
  revisionId: string;
  scanId: string;
  findings: ReviewFinding[];
  insufficientText: boolean;
  limitationMessage?: string;
  completedAt: string;
}

export interface ReviewRequest {
  revision: DocumentRevision;
  enabledPlaybookRuleIds: string[];
  rulesetVersion: string;
}

export interface ReviewEngine {
  scan(request: ReviewRequest, signal?: AbortSignal): Promise<ReviewResult>;
}
