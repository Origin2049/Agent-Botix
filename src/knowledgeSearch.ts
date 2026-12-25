import type { KBDocument } from './types';

export interface KnowledgeSearchResult {
  document: KBDocument;
  score: number;
  snippet: string;
  matchedTerms: string[];
  titleMatched: boolean;
}

export function knowledgeQueryTerms(query: string): string[] {
  return [
    ...new Set(
      query
        .toLowerCase()
        .split(/[\s,，、;；]+/)
        .map((term) => term.trim())
        .filter(Boolean),
    ),
  ];
}

function countOccurrences(haystack: string, needle: string): number {
  if (!needle) return 0;
  let count = 0;
  let cursor = 0;
  while (cursor <= haystack.length) {
    const index = haystack.indexOf(needle, cursor);
    if (index < 0) break;
    count += 1;
    cursor = index + Math.max(1, needle.length);
  }
  return count;
}

/** Character-order fuzzy matching, e.g. "分提" can find "分镜提示词" without requiring an exact phrase. */
function isSubsequence(needle: string, haystack: string): boolean {
  if (needle.length < 2) return false;
  let cursor = 0;
  for (const char of haystack) {
    if (char === needle[cursor]) cursor += 1;
    if (cursor === needle.length) return true;
  }
  return false;
}

export function knowledgeSnippet(document: KBDocument, terms: string[]): string {
  const content = String(document.content || '').replace(/\s+/g, ' ').trim();
  if (!content) return '暂无内容预览';
  if (!terms.length) return content.length > 140 ? `${content.slice(0, 140)}…` : content;
  const lower = content.toLowerCase();
  let first = -1;
  let hitLength = 0;
  for (const term of terms) {
    const index = lower.indexOf(term);
    if (index >= 0 && (first < 0 || index < first)) {
      first = index;
      hitLength = term.length;
    }
  }
  if (first < 0) return content.length > 140 ? `${content.slice(0, 140)}…` : content;
  const start = Math.max(0, first - 40);
  const end = Math.min(content.length, first + hitLength + 110);
  return `${start > 0 ? '…' : ''}${content.slice(start, end)}${end < content.length ? '…' : ''}`;
}

export function searchKnowledgeDocuments(documents: KBDocument[], query: string): KnowledgeSearchResult[] {
  const terms = knowledgeQueryTerms(query);
  if (!terms.length) {
    return documents.map((document) => ({
      document,
      score: 0,
      snippet: knowledgeSnippet(document, []),
      matchedTerms: [],
      titleMatched: false,
    }));
  }

  const results: KnowledgeSearchResult[] = [];
  for (const document of documents) {
    const title = String(document.title || '').toLowerCase();
    const category = String(document.category || '').toLowerCase();
    const content = String(document.content || '').toLowerCase();
    let score = 0;
    let titleMatched = false;
    let allTermsMatched = true;

    for (const term of terms) {
      const titleHits = countOccurrences(title, term);
      const contentHits = countOccurrences(content, term);
      const categoryHits = countOccurrences(category, term);
      if (titleHits) {
        score += 120 + Math.min(titleHits, 4) * 16;
        titleMatched = true;
      }
      if (categoryHits) score += 30;
      if (contentHits) score += 24 + Math.min(contentHits, 6) * 4;
      if (!titleHits && !contentHits && !categoryHits) {
        if (title.length <= 100 && isSubsequence(term, title)) {
          score += 20;
          titleMatched = true;
        } else if (term.length >= 2 && isSubsequence(term, content.slice(0, 30000))) {
          score += 6;
        } else {
          allTermsMatched = false;
          break;
        }
      }
    }

    if (!allTermsMatched) continue;
    if (document.enabled) score += 8;
    results.push({
      document,
      score,
      snippet: knowledgeSnippet(document, terms),
      matchedTerms: terms,
      titleMatched,
    });
  }
  return results.sort(
    (left, right) =>
      right.score - left.score ||
      Number(right.document.enabled) - Number(left.document.enabled) ||
      left.document.title.localeCompare(right.document.title, 'zh-CN'),
  );
}

export function splitKnowledgeHighlight(text: string, terms: string[]): Array<{ text: string; match: boolean }> {
  if (!terms.length) return text ? [{ text, match: false }] : [];
  const escaped = [...terms]
    .filter(Boolean)
    .sort((left, right) => right.length - left.length)
    .map((term) => term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  if (!escaped.length) return text ? [{ text, match: false }] : [];
  const pattern = new RegExp(`(${escaped.join('|')})`, 'gi');
  return text
    .split(pattern)
    .filter(Boolean)
    .map((part) => ({ text: part, match: terms.includes(part.toLowerCase()) }));
}
