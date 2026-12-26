import type { AgreementType, Severity } from '../../contracts/review';

export type ClauseKey = 'parties' | 'confidentiality' | 'term' | 'termination' | 'indemnity' | 'liability' | 'ip' | 'restrictive' | 'payment' | 'renewal' | 'law' | 'disputes' | 'amendments' | 'notices';
export interface RuleDefinition {
  id: string;
  category: 'risk' | 'vague' | 'missing';
  severity: Severity;
  clause: ClauseKey;
  types: readonly AgreementType[];
  pattern?: RegExp;
  explanation: string;
  question: string;
}
