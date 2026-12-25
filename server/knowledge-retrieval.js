/**
 * Local RAG retrieval for the workbench knowledge base.
 *
 * The retriever is a small BM25 implementation over character/word-friendly
 * chunks. It is intentionally local and dependency-free: no extra embedding
 * API/key is required, and 973-document folders can be searched quickly.
 */

const CHUNK_TARGET = 900;
const CHUNK_OVERLAP = 150;
const DEFAULT_TOP_K = 6;
const DEFAULT_MAX_CONTEXT_CHARS = 6200;
const DEFAULT_MAX_CHUNKS_PER_DOC = 3;
const MAX_QUERY_TERMS = 32;

const SEGMENTER = new Intl.Segmenter('zh-CN', { granularity: 'word' });
const STOP_WORDS = new Set([
  '的',
  '了',
  '是',
  '在',
  '和',
  '与',
  '及',
  '或',
  '吗',
  '呢',
  '吧',
  '啊',
  '什么',
  '怎么',
  '怎样',
  '如何',
  '哪个',
  '哪些',
  '哪里',
  '多少',
  '这个',
  '那个',
  '这些',
  '那些',
  '一下',
  '请问',
  '可以',
  '能否',
  '帮我',
  '帮忙',
  '告诉',
  '关于',
  '有关',
  '还有',
  '以及',
  '我们',
  '你们',
  '他们',
  '里面',
  '一个',
  '一种',
  '一份',
  '是否',
  '为什么',
  '能不能',
  '然后',
  '你好',
  '您好',
  '谢谢',
  'hi',
  'hello',
  'the',
  'and',
  'for',
  'with',
]);
const STOP_CHARS = new Set(
  '的了是在和与及或吗呢吧啊我你他她它这那有个就也都还又而把被让给为以于之其着过从到等可要会能就将若能吧呢所第'.split(
    '',
  ),
);

const chunkCache = new Map();
const MAX_CACHED_DOCUMENTS = 2200;

function countOccurrences(haystack, needle) {
  if (!needle) return 0;
  let count = 0;
  let cursor = 0;
  while (cursor < haystack.length) {
    const index = haystack.indexOf(needle, cursor);
    if (index < 0) break;
    count += 1;
    cursor = index + Math.max(1, needle.length);
  }
  return count;
}

export function knowledgeDocumentsForAgent(agent, db) {
  const selected = new Set(Array.isArray(agent?.knowledgeIds) ? agent.knowledgeIds : []);
  const all = agent?.knowledgeScope === 'all';
  return (db.documents || []).filter(
    (document) => document.enabled && (all || selected.has(document.id)),
  );
}

export function chunkDocumentContent(content) {
  const normalized = String(content || '')
    .replace(/\r\n?/g, '\n')
    .replace(/[ \t]+\n/g, '\n')
    .trim();
  if (!normalized) return [];
  if (normalized.length <= CHUNK_TARGET * 1.15) return [normalized];

  const chunks = [];
  let start = 0;
  while (start < normalized.length) {
    const hardEnd = Math.min(start + CHUNK_TARGET, normalized.length);
    let end = hardEnd;
    if (hardEnd < normalized.length) {
      const earliest = start + Math.floor(CHUNK_TARGET * 0.55);
      let cut = -1;
      for (let cursor = hardEnd; cursor >= earliest; cursor -= 1) {
        const char = normalized[cursor];
        if (char === '\n' || '。！？；.!?;'.includes(char)) {
          cut = cursor + 1;
          break;
        }
      }
      if (cut > start) end = cut;
    }
    const piece = normalized.slice(start, end).trim();
    if (piece) chunks.push(piece);
    if (end >= normalized.length) break;
    let next = end - CHUNK_OVERLAP;
    if (next <= start) next = end;
    start = next;
  }
  return chunks;
}

function documentChunks(document) {
  const content = String(document.content || '');
  const version = `${document.updatedAt || ''}|${content.length}|${document.folderFileModifiedAt || ''}`;
  const cached = chunkCache.get(document.id);
  if (cached && cached.version === version) return cached.chunks;

  const chunks = chunkDocumentContent(content).map((text) => ({
    text,
    lower: text.toLowerCase(),
  }));
  if (chunkCache.size >= MAX_CACHED_DOCUMENTS) chunkCache.clear();
  chunkCache.set(document.id, { version, chunks });
  return chunks;
}

export function knowledgeQueryTerms(query) {
  const text = String(query || '').normalize('NFKC').toLowerCase();
  if (!text.trim()) return [];
  const terms = new Set();
  let singleRun = '';
  let singleEnd = -1;
  const flushRun = () => {
    if (singleRun) {
      terms.add(singleRun);
      singleRun = '';
    }
    singleEnd = -1;
  };

  // Keep identifier-like Latin/number sequences intact (for SKU codes, etc.).
  for (const match of text.matchAll(/[a-z0-9][a-z0-9_-]{1,}/g)) {
    const word = match[0];
    if (!STOP_WORDS.has(word)) terms.add(word);
  }

  for (const part of SEGMENTER.segment(text)) {
    if (!part.isWordLike) {
      flushRun();
      continue;
    }
    const word = part.segment.trim();
    if (!word) continue;
    const isHan = /^\p{Script=Han}+$/u.test(word);
    if (!isHan) {
      flushRun();
      continue;
    }
    if ([...word].length === 1) {
      if (STOP_CHARS.has(word)) {
        flushRun();
        continue;
      }
      if (singleRun && part.index !== singleEnd) flushRun();
      singleRun += word;
      singleEnd = part.index + word.length;
      continue;
    }
    flushRun();
    if (STOP_WORDS.has(word)) continue;
    terms.add(word);
    if ([...word].length >= 3) {
      for (let index = 0; index < word.length - 1; index += 1) {
        terms.add(word.slice(index, index + 2));
      }
    }
  }
  flushRun();
  return [...terms].filter(Boolean).slice(0, MAX_QUERY_TERMS);
}

export function buildRetrievalQuery(session) {
  const messages = (session?.messages || [])
    .filter((message) => message.role === 'user' && !message.error)
    .slice(-2)
    .map((message) => String(message.content || '').trim())
    .filter(Boolean);
  return messages.join('\n').slice(-2400);
}

function makeExcerpt(text, terms) {
  const compact = String(text || '').replace(/\s+/g, ' ').trim();
  if (!compact) return '';
  if (!terms.length) return compact.length > 300 ? `${compact.slice(0, 300)}…` : compact;
  const lower = compact.toLowerCase();
  let first = -1;
  let hitLength = 0;
  for (const term of terms) {
    const index = lower.indexOf(term);
    if (index >= 0 && (first < 0 || index < first)) {
      first = index;
      hitLength = term.length;
    }
  }
  if (first < 0) return compact.length > 300 ? `${compact.slice(0, 300)}…` : compact;
  const start = Math.max(0, first - 70);
  const end = Math.min(compact.length, first + hitLength + 230);
  return `${start > 0 ? '…' : ''}${compact.slice(start, end)}${end < compact.length ? '…' : ''}`;
}

export function retrieveKnowledge(agent, db, query, options = {}) {
  const topK = Number.isInteger(options.topK) && options.topK > 0 ? options.topK : DEFAULT_TOP_K;
  const maxContextChars =
    Number.isFinite(options.maxContextChars) && options.maxContextChars > 0
      ? options.maxContextChars
      : DEFAULT_MAX_CONTEXT_CHARS;
  const maxChunksPerDoc =
    Number.isInteger(options.maxChunksPerDoc) && options.maxChunksPerDoc > 0
      ? options.maxChunksPerDoc
      : DEFAULT_MAX_CHUNKS_PER_DOC;
  const scope = agent?.knowledgeScope === 'all' ? 'all' : 'selected';
  const documents = knowledgeDocumentsForAgent(agent, db);
  const terms = knowledgeQueryTerms(query);
  const base = {
    query: String(query || '').slice(0, 1200),
    scope,
    totalDocuments: documents.length,
    totalChunks: 0,
    terms,
    hits: [],
  };
  if (!documents.length || !terms.length) return base;

  const chunks = [];
  for (const document of documents) {
    const title = String(document.title || '未命名文档');
    const titleLower = title.toLowerCase();
    for (const [chunkIndex, chunk] of documentChunks(document).entries()) {
      chunks.push({
        documentId: document.id,
        title,
        category: document.category || '',
        titleLower,
        chunkIndex,
        text: chunk.text,
        lower: chunk.lower,
        length: Math.max(1, chunk.text.length),
      });
    }
  }
  base.totalChunks = chunks.length;
  if (!chunks.length) return base;

  const totalLength = chunks.reduce((sum, chunk) => sum + chunk.length, 0);
  const averageLength = totalLength / chunks.length;
  const k1 = 1.2;
  const b = 0.75;
  const statistics = [];
  for (const term of terms) {
    const counts = new Uint16Array(chunks.length);
    let documentFrequency = 0;
    for (let index = 0; index < chunks.length; index += 1) {
      const count = countOccurrences(chunks[index].lower, term);
      if (count > 0) {
        counts[index] = Math.min(count, 65535);
        documentFrequency += 1;
      }
    }
    if (documentFrequency === 0) continue;
    statistics.push({
      term,
      counts,
      idf: Math.log(1 + (chunks.length - documentFrequency + 0.5) / (documentFrequency + 0.5)),
    });
  }
  if (!statistics.length) return base;

  const compactQuery = String(query || '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/\s+/g, '')
    .slice(0, 48);
  const scored = chunks.map((chunk, index) => {
    let score = 0;
    for (const stat of statistics) {
      const tf = stat.counts[index];
      if (tf > 0) {
        const denominator = tf + k1 * (1 - b + (b * chunk.length) / averageLength);
        score += (stat.idf * tf * (k1 + 1)) / denominator;
      }
      if (chunk.titleLower.includes(stat.term)) score += stat.idf * 0.9;
    }
    if (compactQuery.length >= 2 && chunk.lower.includes(compactQuery)) score += 2.5;
    return { ...chunk, score: Number(score.toFixed(4)) };
  });

  scored.sort(
    (left, right) =>
      right.score - left.score ||
      left.title.localeCompare(right.title, 'zh-CN') ||
      left.chunkIndex - right.chunkIndex,
  );

  const hits = [];
  const perDocument = new Map();
  let contextChars = 0;
  const topScore = scored[0]?.score || 0;
  const minimumScore = Math.max(0.03, topScore * 0.06);
  for (const candidate of scored) {
    if (hits.length >= topK) break;
    if (candidate.score < minimumScore) break;
    const usedForDocument = perDocument.get(candidate.documentId) || 0;
    if (usedForDocument >= maxChunksPerDoc) continue;
    if (hits.length > 0 && contextChars + candidate.text.length > maxContextChars) continue;
    perDocument.set(candidate.documentId, usedForDocument + 1);
    contextChars += candidate.text.length;
    hits.push({
      documentId: candidate.documentId,
      title: candidate.title,
      category: candidate.category,
      chunkIndex: candidate.chunkIndex,
      text: candidate.text,
      excerpt: makeExcerpt(candidate.text, terms),
      score: candidate.score,
    });
  }

  return { ...base, hits };
}

export function knowledgeCitations(retrieval) {
  return (retrieval?.hits || []).map((hit) => ({
    documentId: hit.documentId,
    title: hit.title,
    chunkIndex: hit.chunkIndex,
    excerpt: hit.excerpt,
    score: hit.score,
  }));
}
