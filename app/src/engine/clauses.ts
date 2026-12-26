import type { TextSpan } from '../contracts/review';
import { indexText, type IndexedText } from './indexer';

export const CLAUSE_FAMILIES = [
  'parties', 'confidentiality', 'term', 'termination', 'indemnity', 'limitation-of-liability',
  'ip-ownership', 'non-compete-solicit', 'payment', 'renewal', 'governing-law',
  'dispute-resolution', 'amendments', 'notices',
] as const;
export type ClauseFamily = typeof CLAUSE_FAMILIES[number];
export interface ClauseLocation { family: ClauseFamily; span: TextSpan; text: string; matchedBy: 'heading' | 'body'; occurrence: number }

const definitions: Record<ClauseFamily, { heading: RegExp; body: RegExp }> = {
  parties: { heading: /^(?:parties|the parties|agreement parties|who is signing)$/i, body: /\b(?:between\s+.+\s+and\s+.+|by and between|party(?:ies)? to this agreement|each a party and together the parties)\b/i },
  confidentiality: { heading: /^(?:confidentiality|confidential information|non[- ]disclosure|nondisclosure)$/i, body: /\b(?:confidential information|keep(?:s)? .* confidential|not disclose|non[- ]disclosure|use .* only for the purpose)\b/i },
  term: { heading: /^(?:term|duration|agreement term|effective period)$/i, body: /\b(?:effective date|term of this agreement|will remain in effect|continues? until|for a period of)\b/i },
  termination: { heading: /^(?:termination|ending this agreement|cancellation)$/i, body: /\b(?:terminate|termination|end this agreement|cancel(?:lation)?)\b/i },
  indemnity: { heading: /^(?:indemn(?:ity|ification)|hold harmless)$/i, body: /\b(?:indemnif(?:y|ies|ication)|hold harmless|defend and indemnify)\b/i },
  'limitation-of-liability': { heading: /^(?:limitation of liability|liability limits|limits on liability|disclaimer of damages)$/i, body: /\b(?:limit(?:ation)? of liability|aggregate liability|consequential damages|indirect damages|liability shall not exceed)\b/i },
  'ip-ownership': { heading: /^(?:intellectual property|ip ownership|ownership of work|work product|assignments?)$/i, body: /\b(?:intellectual property|work product|assign(?:ment|s|ed)? of (?:all )?(?:right|ownership)|owns? all (?:work|deliverables)|inventions? created)\b/i },
  'non-compete-solicit': { heading: /^(?:non[- ]compete|non[- ]competition|non[- ]solicitation|non[- ]solicit|restrictive covenants?)$/i, body: /\b(?:non[- ]comp(?:ete|etition)|non[- ]solicit(?:ation)?|solicit any (?:employee|customer)|compete with)\b/i },
  payment: { heading: /^(?:payment|fees|compensation|invoicing|price and payment)$/i, body: /\b(?:pay(?:ment)?|fees?|compensation|invoice|billing|within \d+ days)\b/i },
  renewal: { heading: /^(?:renewal|automatic renewal|extension|renewal and extension)$/i, body: /\b(?:auto(?:matic(?:ally)?)?[- ]renew|renew(?:al|s|ed)?|successive terms?|extend(?:ed|s|ing)? for another)\b/i },
  'governing-law': { heading: /^(?:governing law|applicable law|choice of law)$/i, body: /\b(?:governed by the laws? of|laws? of [\p{L} .'-]+ govern|construed in accordance with the laws?)\b/iu },
  'dispute-resolution': { heading: /^(?:dispute resolution|resolving disputes|arbitration|venue and jurisdiction)$/i, body: /\b(?:dispute(?:s)? (?:will|shall) be resolved|arbitrat(?:e|ion)|mediat(?:e|ion)|exclusive jurisdiction|courts? of)\b/i },
  amendments: { heading: /^(?:amendments?|changes to this agreement|modifications?)$/i, body: /\b(?:amend(?:ment|ed)?|modif(?:y|ication)|change this agreement|waiver must be in writing)\b/i },
  notices: { heading: /^(?:notices?|notice procedure|how to give notice)$/i, body: /\b(?:notice(?:s)? (?:must|shall|will) be (?:given|sent|delivered)|written notice|deliver notice to|notice address)\b/i },
};

function normalizedLines(index: IndexedText): Array<{ text: string; start: number; end: number }> {
  const rows: Array<{ text: string; start: number; end: number }> = [];
  const re = /[^\n\r]+/g; let match: RegExpExecArray | null;
  while ((match = re.exec(index.normalized))) rows.push({ text: match[0].trim(), start: match.index + match[0].search(/\S|$/), end: match.index + match[0].trimEnd().length });
  return rows;
}

export function locateClauses(text: string, indexed: IndexedText = indexText(text)): ClauseLocation[] {
  const hits: Array<{ family: ClauseFamily; span: TextSpan; matchedBy: 'heading' | 'body' }> = [];
  const lines = normalizedLines(indexed);
  const headings: Array<{ family: ClauseFamily; start: number; end: number }> = [];
  for (const line of lines) {
    const title = line.text.replace(/^\s*(?:(?:section\s+)?\d+(?:\.\d+)*[.)]?|[IVXLC]+[.)])\s*/i, '').replace(/[:.]+$/, '').trim();
    for (const family of CLAUSE_FAMILIES) if (definitions[family].heading.test(title)) headings.push({ family, start: line.start, end: line.end });
  }
  for (let i = 0; i < headings.length; i++) {
    const heading = headings[i];
    const next = headings.slice(i + 1).find(item => item.start > heading.start);
    const end = next ? next.start : indexed.normalized.length;
    const sectionEnd = lines.find(line => line.start >= end)?.start ?? indexed.normalized.length;
    hits.push({ family: heading.family, span: indexed.toOriginalSpan({ start: heading.start, end: Math.max(heading.end, sectionEnd) }), matchedBy: 'heading' });
  }

  // Split prose into sentence-sized evidence spans; a body cue points to the sentence itself.
  const sentenceRe = /[^.!?;\n]+(?:[.!?;]+|(?=\n)|$)/g; let sentence: RegExpExecArray | null;
  while ((sentence = sentenceRe.exec(indexed.normalized))) {
    const value = sentence[0].trim(); if (!value) continue;
    const localStart = sentence.index + sentence[0].search(/\S|$/);
    for (const family of CLAUSE_FAMILIES) if (definitions[family].body.test(value)) {
      hits.push({ family, span: indexed.toOriginalSpan({ start: localStart, end: localStart + value.length }), matchedBy: 'body' });
    }
  }

  // A body cue inside an already located heading section is represented by that section.
  const filtered = hits.filter(hit => hit.matchedBy === 'heading' || !hits.some(other => other !== hit && other.family === hit.family && other.matchedBy === 'heading' && hit.span.start >= other.span.start && hit.span.end <= other.span.end));
  const order = new Map<ClauseFamily, number>();
  return filtered.sort((a, b) => a.span.start - b.span.start || a.span.end - b.span.end).map(hit => {
    const occurrence = (order.get(hit.family) ?? 0) + 1; order.set(hit.family, occurrence);
    return { ...hit, occurrence, text: indexed.original.slice(hit.span.start, hit.span.end) };
  });
}
