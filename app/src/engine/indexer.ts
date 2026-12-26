import type { DocumentRevision, TextSpan } from '../contracts/review';

/** A searchable view whose offsets can always be translated to the source string. */
export interface IndexedText {
  original: string;
  normalized: string;
  /** For every normalized UTF-16 code unit, its source UTF-16 offset. */
  sourceOffsets: number[];
  toOriginalSpan(span: TextSpan): TextSpan;
}

export interface InputAssessment {
  sufficient: boolean;
  wordCount: number;
  substantiveBlocks: number;
  reason?: 'empty' | 'short' | 'headings-only';
}

/** Normalize for matching while retaining an exact source offset for every unit. */
export function indexText(original: string): IndexedText {
  let normalized = '';
  const sourceOffsets: number[] = [];
  for (let source = 0; source < original.length;) {
    const cp = original.codePointAt(source)!;
    const raw = String.fromCodePoint(cp);
    let value = raw.normalize('NFKC').replace(/[\u2018\u2019\u02bc]/g, "'")
      .replace(/[\u201c\u201d]/g, '"').replace(/[\u2010-\u2015\u2212]/g, '-');
    // Keep line boundaries so headings remain detectable; normalize other spacing.
    if (/^[\r\n\u2028\u2029]$/u.test(value)) value = '\n';
    else if (/^\s+$/u.test(value)) value = ' ';
    for (let i = 0; i < value.length; i++) {
      normalized += value[i];
      sourceOffsets.push(source);
    }
    source += raw.length;
  }
  return {
    original, normalized, sourceOffsets,
    toOriginalSpan(span) {
      const start = Math.max(0, Math.min(span.start, normalized.length));
      const end = Math.max(start, Math.min(span.end, normalized.length));
      if (start === end) {
        const offset = start === normalized.length ? original.length : sourceOffsets[start] ?? original.length;
        return { start: offset, end: offset };
      }
      const originalStart = sourceOffsets[start] ?? original.length;
      const last = sourceOffsets[end - 1] ?? originalStart;
      const cp = original.codePointAt(last);
      return { start: originalStart, end: Math.min(original.length, last + (cp !== undefined && cp > 0xffff ? 2 : 1)) };
    },
  };
}

const headingOnly = (line: string) => {
  const clean = line.trim().replace(/^\s*(?:\d+(?:\.\d+)*[.)]?|[IVXLC]+[.)])\s*/, '').replace(/[:.]+$/, '').trim();
  if (!clean || clean.length > 90) return false;
  const words = clean.match(/[\p{L}\p{N}]+/gu) ?? [];
  return words.length <= 9 && !/[.!?;]$/.test(line.trim()) && !/\b(shall|will|must|agrees?|means|is|are|may|provide|pay|own|remain|continue|notify)\b/i.test(clean);
};

export function assessInput(text: string): InputAssessment {
  const trimmed = text.trim();
  if (!trimmed) return { sufficient: false, wordCount: 0, substantiveBlocks: 0, reason: 'empty' };
  const words = trimmed.match(/[\p{L}\p{N}]+(?:['’-][\p{L}\p{N}]+)*/gu) ?? [];
  const lines = trimmed.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  const substantiveBlocks = lines.filter(line => !headingOnly(line)).length;
  if (substantiveBlocks === 0) return { sufficient: false, wordCount: words.length, substantiveBlocks, reason: 'headings-only' };
  if (words.length < 50 || substantiveBlocks < 2) return { sufficient: false, wordCount: words.length, substantiveBlocks, reason: 'short' };
  return { sufficient: true, wordCount: words.length, substantiveBlocks };
}

export function createRevision(text: string, source: DocumentRevision['source'], id: string, type: DocumentRevision['selectedType'], now = new Date()): DocumentRevision {
  return { id, text, source, isSample: source === 'sample', suggestedType: type, selectedType: type, createdAt: now.toISOString() };
}
