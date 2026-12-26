import type { AgreementType } from '../../contracts/review';
import type { ClauseKey } from './types';

/** Review prompts, not legal requirements. */
export const expectations: Record<AgreementType, readonly ClauseKey[]> = {
  nda: ['parties', 'confidentiality', 'term', 'termination'],
  services: ['parties', 'payment', 'termination', 'ip', 'liability'],
  employment: ['parties', 'payment', 'termination', 'ip'],
  general: ['parties', 'term'],
};

export const clausePatterns: Record<ClauseKey, RegExp> = {
  parties: /\b(parties|between\s+.+\s+and\s+|company|recipient|disclos(?:ing|er))\b/i,
  confidentiality: /\b(confidential|non[- ]disclosure|proprietary information)\b/i,
  term: /\b(term|duration|effective date|remain in effect|expires?)\b/i,
  termination: /\b(terminat(?:e|ion|ed)|end this agreement|cancel(?:lation)?)\b/i,
  indemnity: /\bindemnif(?:y|ication|ies)\b/i,
  liability: /\b(liabilit(?:y|ies)|damages|cap on)\b/i,
  ip: /\b(intellectual property|work product|assign(?:ment)?|ownership|inventions)\b/i,
  restrictive: /\b(non[- ]compete|non[- ]solicit|solicit(?:ation)?)\b/i,
  payment: /\b(pay(?:ment)?|fee|compensation|invoice|wages|salary)\b/i,
  renewal: /\b(renew(?:al|s|ed)?|automatically extend)\b/i,
  law: /\b(governing law|laws of|jurisdiction)\b/i,
  disputes: /\b(disput(?:e|es|e resolution)|arbitrat(?:ion|e)|mediat(?:ion|e))\b/i,
  amendments: /\b(amend(?:ment|ed|s)?|change this agreement|modify)\b/i,
  notices: /\b(notice|notices|written notice)\b/i,
};
