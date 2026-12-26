import type { AgreementType } from '../contracts/review';

const signals: Record<AgreementType, RegExp[]> = {
  nda: [/\b(non[- ]disclosure|confidentiality agreement|receiving party|disclosing party)\b/i, /\bconfidential information\b/i, /\bnot to disclose\b/i],
  services: [/\b(independent contractor|statement of work|services agreement|service provider)\b/i, /\bdeliverables?\b/i, /\bprofessional services\b/i],
  employment: [/\b(employment agreement|employee|employer|job title|salary|wages)\b/i, /\bwork for the company\b/i, /\btermination of employment\b/i],
  general: [],
};

export interface Classification { suggestedType: AgreementType; scores: Record<AgreementType, number>; overridden: boolean; effectiveType: AgreementType }

/** Use document-wide evidence and leave ambiguous documents at general. */
export function classifyAgreement(text: string, override?: AgreementType): Classification {
  const scores: Record<AgreementType, number> = { nda: 0, services: 0, employment: 0, general: 0 };
  for (const type of ['nda', 'services', 'employment'] as const) {
    for (const cue of signals[type]) {
      const matches = text.match(new RegExp(cue.source, 'giu')) ?? [];
      scores[type] += Math.min(matches.length, 4);
    }
  }
  const ranked: Exclude<AgreementType, 'general'>[] = ['nda', 'services', 'employment'];
  ranked.sort((a, b) => scores[b] - scores[a]);
  const winner = ranked[0];
  const suggestedType: AgreementType = scores[winner] >= 2 && scores[winner] > scores[ranked[1]] ? winner : 'general';
  return { suggestedType, scores, overridden: override !== undefined, effectiveType: override ?? suggestedType };
}
