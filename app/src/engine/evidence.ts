import type { AgreementType, DocumentRevision, ReviewEngine, ReviewFinding, ReviewRequest, ReviewResult } from '../contracts/review';
import { builtInRules } from './rules/builtins';
import { clausePatterns, expectations } from './rules/expectations';
import type { ClauseKey, RuleDefinition } from './rules/types';

const substantiveWords = (text: string): string[] => text.match(/[\p{L}\p{N}]+/gu) ?? [];
const sentences = (text: string): Array<{ start: number; end: number }> => {
  const spans: Array<{ start: number; end: number }> = [];
  const pattern = /[^.!?\n]+(?:[.!?]+|(?=\n)|$)/g;
  for (const match of text.matchAll(pattern)) {
    const raw = match[0]; const leading = raw.search(/\S/);
    if (leading < 0) continue;
    const start = (match.index ?? 0) + leading;
    spans.push({ start, end: (match.index ?? 0) + raw.trimEnd().length });
  }
  return spans;
};
const intersectsExclusion = (text: string, start: number): boolean => {
  const lineStart = text.lastIndexOf('\n', start - 1) + 1;
  const prefix = text.slice(lineStart, start);
  return /^\s*(?:\d+(?:\.\d+)*\s+)?(?:definitions?|meaning of)\b/i.test(prefix) || /^\s*\d+(?:\.\d+)*\s+definitions?\s*$/i.test(prefix);
};

export function validateFinding(text: string, finding: ReviewFinding): boolean {
  return Number.isInteger(finding.span.start) && Number.isInteger(finding.span.end)
    && finding.span.start >= 0 && finding.span.end > finding.span.start && finding.span.end <= text.length
    && text.slice(finding.span.start, finding.span.end) === finding.quote && finding.quote.trim().length > 0;
}

function makeFinding(text: string, rule: RuleDefinition, start: number, end: number, quote: string, evidenceRole: ReviewFinding['evidenceRole']): ReviewFinding {
  const finding: ReviewFinding = { id: `${rule.id}:${start}:${end}`, ruleId: rule.id, severity: rule.severity, clause: rule.clause, quote, span: { start, end }, evidenceRole, explanation: rule.explanation, question: rule.question, provenance: 'built-in' };
  if (!validateFinding(text, finding)) throw new Error(`Evidence validation failed for ${rule.id}`);
  return finding;
}

function firstClauseContext(text: string, key: ClauseKey): { start: number; end: number; quote: string } {
  const pattern = clausePatterns[key];
  const found = sentences(text).find(({ start, end }) => pattern.test(text.slice(start, end)));
  if (found) return { ...found, quote: text.slice(found.start, found.end) };
  const first = sentences(text)[0];
  if (first) return { ...first, quote: text.slice(first.start, first.end) };
  const end = Math.min(text.length, 160);
  return { start: 0, end, quote: text.slice(0, end) };
}

function definedTerms(text: string): Set<string> {
  const defs = new Set<string>();
  const quotedBefore = /[“"']([A-Z][A-Za-z0-9 &'’-]{1,48})[”"']\s+(?:means|shall mean|is defined as|refers to)\b/g;
  const plainBefore = /\b([A-Z][A-Za-z0-9-]*(?:\s+[A-Z][A-Za-z0-9-]*){0,3})\s+(?:means|shall mean|is defined as|refers to)\b/g;
  for (const pattern of [quotedBefore, plainBefore]) for (const m of text.matchAll(pattern)) { const term = m[1]?.trim(); if (term) defs.add(term.toLowerCase()); }
  return defs;
}

function partyNames(text: string): Set<string> {
  const names = new Set<string>();
  const pattern = /\bbetween\s+(.{2,70}?)\s+and\s+(.{2,70}?)(?=,|\s+(?:effective|dated|agree|the parties)|[.;\n]|$)/gi;
  for (const m of text.matchAll(pattern)) for (const part of [m[1], m[2]]) if (part) {
    names.add(part.trim().toLowerCase());
    for (const word of part.match(/[A-Z][A-Za-z0-9'-]*/g) ?? []) names.add(word.toLowerCase());
  }
  return names;
}

function riskMatches(text: string, rule: RuleDefinition): ReviewFinding[] {
  const pattern = rule.pattern;
  if (!pattern) return [];
  const found: ReviewFinding[] = [];
  const regex = new RegExp(pattern.source, pattern.flags.includes('g') ? pattern.flags : `${pattern.flags}g`);
  for (const match of text.matchAll(regex)) {
    const start = match.index ?? 0; const end = start + match[0].length;
    if (!match[0].trim() || intersectsExclusion(text, start)) continue;
    found.push(makeFinding(text, rule, start, end, text.slice(start, end), 'operative'));
  }
  return found;
}

function vagueMatches(text: string, rule: RuleDefinition, definitions: Set<string>): ReviewFinding[] {
  if (rule.id !== 'undefined-capitalized-term') return riskMatches(text, rule);
  const result: ReviewFinding[] = [];
  // Skip headings, defined terms and ordinary sentence-initial capitalization.
  const ignoredNames = partyNames(text);
  const pattern = /\b([A-Z][A-Za-z0-9-]*(?:\s+[A-Z][A-Za-z0-9-]*){0,3})\b/g;
  for (const m of text.matchAll(pattern)) {
    const term = m[1]!.trim(); const start = m.index ?? 0;
    if (intersectsExclusion(text, start) || definitions.has(term.toLowerCase()) || ignoredNames.has(term.toLowerCase())) continue;
    const before = text.slice(Math.max(0, start - 2), start);
    if (start === 0 || /[.!?]\s$/.test(before) || /\b(?:Section|Article|Exhibit)$/.test(text.slice(Math.max(0, start - 10), start))) continue;
    const wordEnd = start + term.length;
    result.push(makeFinding(text, rule, start, wordEnd, text.slice(start, wordEnd), 'operative'));
    break;
  }
  return result;
}

export function scanAgreement(revision: DocumentRevision, scanId = `scan-${revision.id}-${Date.now()}`, signal?: AbortSignal): ReviewResult {
  const text = revision.text;
  const now = new Date().toISOString();
  const blocks = sentences(text);
  const words = substantiveWords(text);
  if (words.length < 50 || blocks.length < 2) return { revisionId: revision.id, scanId, findings: [], insufficientText: true, limitationMessage: 'There is not enough agreement text to assess reliably. Add the full agreement or more complete sections and scan again.', completedAt: now };
  if (signal?.aborted) throw new DOMException('Scan cancelled', 'AbortError');
  const type: AgreementType = revision.selectedType;
  const findings: ReviewFinding[] = [];
  for (const rule of builtInRules) {
    if (!rule.types.includes(type)) continue;
    if (rule.category === 'missing') continue;
    findings.push(...(rule.id === 'undefined-capitalized-term' ? vagueMatches(text, rule, definedTerms(text)) : rule.category === 'vague' ? vagueMatches(text, rule, new Set()) : riskMatches(text, rule)));
  }
  for (const clause of expectations[type]) {
    if (clausePatterns[clause].test(text)) continue;
    const missing: RuleDefinition = { id: `missing-${clause}`, category: 'missing', severity: clause === 'termination' ? 'medium' : 'low', clause, types: [type], explanation: `No ${clause} provision was detected. This review prompt may be absent, or it may use wording the scanner does not recognize.`, question: `Can you confirm whether a ${clause} provision is needed and add clear wording if so?` };
    const context = firstClauseContext(text, clause);
    findings.push(makeFinding(text, missing, context.start, context.end, context.quote, 'context-only'));
  }
  const order = { high: 0, medium: 1, low: 2 } as const;
  findings.sort((a, b) => order[a.severity] - order[b.severity] || a.span.start - b.span.start || a.ruleId.localeCompare(b.ruleId));
  return { revisionId: revision.id, scanId, findings, insufficientText: false, completedAt: now };
}

export const localReviewEngine: ReviewEngine = { async scan(request: ReviewRequest, signal?: AbortSignal) { return scanAgreement(request.revision, undefined, signal); } };
