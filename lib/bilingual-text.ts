export type TextDirection = 'ltr' | 'rtl';

export interface BilingualSegment {
  text: string;
  dir: TextDirection;
}

export interface BilingualBlock {
  segments: BilingualSegment[];
  isBilingualSplit: boolean;
}

export interface InlineToken {
  type: 'text' | 'bold' | 'italic' | 'code' | 'link';
  content: string;
  href?: string;
  dir?: TextDirection;
}

export interface BilingualListItem {
  segments: BilingualSegment[];
  dir: TextDirection;
  markerNumber?: number;
}

export type StructuredBilingualBlock =
  | {
      type: 'heading';
      level: 1 | 2 | 3 | 4;
      segments: BilingualSegment[];
      dir: TextDirection;
    }
  | {
      type: 'paragraph';
      segments: BilingualSegment[];
      isBilingualSplit: boolean;
    }
  | {
      type: 'list';
      ordered: boolean;
      start: number;
      dir: TextDirection;
      items: BilingualListItem[];
    }
  | {
      type: 'blockquote';
      segments: BilingualSegment[];
      dir: TextDirection;
    }
  | {
      type: 'code';
      language: string;
      code: string;
    }
  | {
      type: 'divider';
    };

const ARABIC_CHAR_REGEX =
  /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/g;
const LATIN_CHAR_REGEX = /[A-Za-z]/g;
const STRONG_CHAR_REGEX =
  /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFFA-Za-z]/;
const SINGLE_ARABIC_REGEX =
  /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/;

function countScripts(text: string): { arabic: number; latin: number } {
  const arabicMatches = text.match(ARABIC_CHAR_REGEX);
  const latinMatches = text.match(LATIN_CHAR_REGEX);
  return {
    arabic: arabicMatches ? arabicMatches.length : 0,
    latin: latinMatches ? latinMatches.length : 0,
  };
}

/**
 * Determine the base writing direction of a line or paragraph.
 * Handles mixed sentences (like an Arabic sentence with one English term) cleanly.
 */
export function detectTextDirection(text: string): TextDirection {
  const trimmed = text.trim();
  if (!trimmed) return 'ltr';

  const { arabic, latin } = countScripts(trimmed);
  if (arabic === 0) return 'ltr';
  if (latin === 0) return 'rtl';

  // If predominantly Arabic, or Arabic appears first AND represents a meaningful chunk (>= 35%), treat as RTL.
  const firstStrong = trimmed.match(STRONG_CHAR_REGEX)?.[0];
  const startsWithArabic = firstStrong ? SINGLE_ARABIC_REGEX.test(firstStrong) : false;

  if (arabic >= latin) return 'rtl';
  if (startsWithArabic && arabic / (arabic + latin) >= 0.35) return 'rtl';
  return 'ltr';
}

function getDominantScript(text: string): 'ar' | 'en' | 'mixed' | 'neutral' {
  const { arabic, latin } = countScripts(text);
  if (arabic === 0 && latin === 0) return 'neutral';
  if (arabic >= 2 && (latin === 0 || arabic / (arabic + latin) >= 0.72)) return 'ar';
  if (latin >= 2 && (arabic === 0 || latin / (arabic + latin) >= 0.72)) return 'en';
  if (arabic >= 1 && latin >= 1) return 'mixed';
  if (arabic >= 1) return 'ar';
  return 'en';
}

/**
 * Finds a bilingual ` / ` split point inside a single line where one side is
 * predominantly English/Latin and the other side is predominantly Arabic.
 * Preserves numeric ratios (`3/10`), URLs (`https://...`), markdown links,
 * and same-script slashes (`Do / Don't`).
 */
export function splitBilingualSlashLine(line: string): BilingualSegment[] {
  const trimmed = line.trim();
  if (!trimmed) return [];

  const { arabic, latin } = countScripts(trimmed);
  // Fast exit if only one script exists
  if (arabic < 2 || latin < 2) {
    return [{ text: trimmed, dir: detectTextDirection(trimmed) }];
  }

  // Track parentheses/brackets so we don't split inside Markdown URLs like `[text](https://a/b)`
  const inUrlParen = new Set<number>();
  const linkRe = /\[[^\]]+\]\((https?:\/\/[^\s)]+)\)/g;
  let linkMatch: RegExpExecArray | null;
  while ((linkMatch = linkRe.exec(trimmed)) !== null) {
    const start = linkMatch.index;
    const end = start + linkMatch[0].length;
    for (let k = start; k < end; k++) inUrlParen.add(k);
  }

  // Look for ` / ` (or ` /` followed by Arabic/Latin transition) candidates
  const slashMatches: number[] = [];
  for (let i = 1; i < trimmed.length - 1; i++) {
    if (trimmed[i] !== '/' || inUrlParen.has(i)) continue;
    // Skip URLs (`://`)
    if (i > 0 && trimmed[i - 1] === ':') continue;
    if (i + 1 < trimmed.length && trimmed[i + 1] === '/') continue;
    if (i > 0 && trimmed[i - 1] === '/') continue;

    // Require whitespace around `/` OR clear script boundary across `/` (`foo / بار` or `EN/عربي` or `bar/بار`)
    const prevChar = trimmed[i - 1];
    const nextChar = trimmed[i + 1];
    const hasSpaceBoundary = /\s/.test(prevChar) && /\s/.test(nextChar);
    const hasCrossScriptChar =
      (SINGLE_ARABIC_REGEX.test(prevChar) && /[A-Za-z]/.test(nextChar)) ||
      (/[A-Za-z]/.test(prevChar) && SINGLE_ARABIC_REGEX.test(nextChar));

    if (hasSpaceBoundary || hasCrossScriptChar) {
      slashMatches.push(i);
    }
  }

  if (slashMatches.length === 0) {
    return [{ text: trimmed, dir: detectTextDirection(trimmed) }];
  }

  // Pick the cleanest split where left & right have opposite dominant scripts
  let bestIndex = -1;
  let bestScore = -1;

  for (const idx of slashMatches) {
    const left = trimmed.slice(0, idx).trim();
    const right = trimmed.slice(idx + 1).trim();
    if (left.length < 2 || right.length < 2) continue;

    const leftCounts = countScripts(left);
    const rightCounts = countScripts(right);
    if (leftCounts.arabic + leftCounts.latin < 2 || rightCounts.arabic + rightCounts.latin < 2) {
      continue;
    }

    const leftDom = getDominantScript(left);
    const rightDom = getDominantScript(right);

    const isOpposite =
      (leftDom === 'en' && rightDom === 'ar') ||
      (leftDom === 'ar' && rightDom === 'en');

    if (!isOpposite) continue;

    // Score prefers pure single-script sides and ` / ` spaced boundaries
    const leftPurity =
      leftDom === 'en'
        ? leftCounts.latin / Math.max(1, leftCounts.arabic + leftCounts.latin)
        : leftCounts.arabic / Math.max(1, leftCounts.arabic + leftCounts.latin);
    const rightPurity =
      rightDom === 'ar'
        ? rightCounts.arabic / Math.max(1, rightCounts.arabic + rightCounts.latin)
        : rightCounts.latin / Math.max(1, rightCounts.arabic + rightCounts.latin);
    const spacedBonus = trimmed[idx - 1] === ' ' && trimmed[idx + 1] === ' ' ? 0.5 : 0;
    const score = leftPurity + rightPurity + spacedBonus;

    if (score > bestScore) {
      bestScore = score;
      bestIndex = idx;
    }
  }

  if (bestIndex === -1) {
    return [{ text: trimmed, dir: detectTextDirection(trimmed) }];
  }

  const left = trimmed.slice(0, bestIndex).trim();
  const right = trimmed.slice(bestIndex + 1).trim();

  return [
    { text: left, dir: detectTextDirection(left) },
    { text: right, dir: detectTextDirection(right) },
  ];
}

/**
 * Parses a block of plain or markdown-like text (with `\n` or inline ` / ` bilingual pairs)
 * into ordered directional segments ready to render cleanly without BiDi scrambling.
 */
export function parseBilingualBlocks(rawText: string): BilingualBlock[] {
  const normalized = rawText.replace(/\r\n/g, '\n').trim();
  if (!normalized) return [];

  // Split by blank lines into paragraphs first
  const rawParagraphs = normalized.split(/\n{2,}/);
  const blocks: BilingualBlock[] = [];

  for (const rawPara of rawParagraphs) {
    const lines = rawPara
      .split('\n')
      .map((l) => l.trimEnd())
      .filter((l) => l.trim().length > 0);

    if (lines.length === 0) continue;

    // Expand any inline `EN / AR` line splits first
    const expandedLines: BilingualSegment[] = [];
    let splitHappened = false;

    for (const line of lines) {
      const splitParts = splitBilingualSlashLine(line);
      if (splitParts.length > 1) {
        splitHappened = true;
      }
      for (const part of splitParts) {
        expandedLines.push(part);
      }
    }

    // Group consecutive lines with the SAME direction so multi-line English lists or multi-line Arabic blocks flow smoothly together
    const grouped: BilingualSegment[] = [];
    for (const item of expandedLines) {
      const prev = grouped[grouped.length - 1];
      if (prev && prev.dir === item.dir && !splitHappened) {
        prev.text = `${prev.text}\n${item.text}`;
      } else if (prev && prev.dir === item.dir) {
        // Also merge consecutive same-dir lines from same paragraph unless split across opposite pairs
        prev.text = `${prev.text}\n${item.text}`;
      } else {
        grouped.push({ ...item });
      }
    }

    blocks.push({
      segments: grouped,
      isBilingualSplit:
        splitHappened ||
        (grouped.some((s) => s.dir === 'ltr') && grouped.some((s) => s.dir === 'rtl')),
    });
  }

  return blocks;
}

export function hasMixedDirections(blocks: BilingualBlock[]): boolean {
  let hasLtr = false;
  let hasRtl = false;
  for (const b of blocks) {
    for (const seg of b.segments) {
      if (seg.dir === 'ltr') hasLtr = true;
      if (seg.dir === 'rtl') hasRtl = true;
      if (hasLtr && hasRtl) return true;
    }
  }
  return false;
}

function sanitizeSafeHref(rawUrl: string): string | null {
  const trimmed = rawUrl.trim();
  if (!/^https?:\/\/[^\s)]+$/i.test(trimmed)) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString();
    }
  } catch {
    return null;
  }
  return null;
}

function detectTokenScriptDir(content: string): TextDirection | undefined {
  const { arabic, latin } = countScripts(content);
  if (arabic > 0 && latin === 0) return 'rtl';
  if (latin > 0 && arabic === 0) return 'ltr';
  if (arabic > 0 && latin > 0) return detectTextDirection(content);
  return undefined;
}

/**
 * Parses inline Markdown (`**bold**`, `__bold__`, `*italic*`, `` `code` ``, `[label](https://...)`)
 * cleanly without failing on unmatched delimiters or leaking raw asterisks.
 */
export function parseInlineMarkdown(rawLine: string): InlineToken[] {
  if (!rawLine) return [];
  const tokens: InlineToken[] = [];
  let textBuf = '';
  let i = 0;

  const flushText = () => {
    if (textBuf) {
      tokens.push({ type: 'text', content: textBuf });
      textBuf = '';
    }
  };

  while (i < rawLine.length) {
    const ch = rawLine[i];

    // 1. Inline code: `code`
    if (ch === '`') {
      const closeIdx = rawLine.indexOf('`', i + 1);
      if (closeIdx > i + 1) {
        const inner = rawLine.slice(i + 1, closeIdx);
        flushText();
        tokens.push({
          type: 'code',
          content: inner,
          dir: detectTokenScriptDir(inner),
        });
        i = closeIdx + 1;
        continue;
      }
    }

    // 2. Bold: **text** or __text__
    if (
      (ch === '*' && rawLine[i + 1] === '*') ||
      (ch === '_' && rawLine[i + 1] === '_')
    ) {
      const marker = ch + ch;
      const closeIdx = rawLine.indexOf(marker, i + 2);
      if (closeIdx > i + 2) {
        const inner = rawLine.slice(i + 2, closeIdx);
        if (inner.trim().length > 0) {
          flushText();
          tokens.push({
            type: 'bold',
            content: inner,
            dir: detectTokenScriptDir(inner),
          });
          i = closeIdx + 2;
          continue;
        }
      }
    }

    // 3. Italic: *text* (only when non-whitespace touches inside delimiters so `3 * 4` stays intact)
    if (ch === '*' && rawLine[i + 1] !== '*' && rawLine[i + 1] && !/\s/.test(rawLine[i + 1])) {
      const closeIdx = rawLine.indexOf('*', i + 1);
      if (
        closeIdx > i + 1 &&
        rawLine[closeIdx - 1] &&
        !/\s/.test(rawLine[closeIdx - 1]) &&
        rawLine[closeIdx + 1] !== '*'
      ) {
        const inner = rawLine.slice(i + 1, closeIdx);
        flushText();
        tokens.push({
          type: 'italic',
          content: inner,
          dir: detectTokenScriptDir(inner),
        });
        i = closeIdx + 1;
        continue;
      }
    }

    // 4. Safe link: [label](https://...)
    if (ch === '[') {
      const closeBracket = rawLine.indexOf(']', i + 1);
      if (closeBracket > i + 1 && rawLine[closeBracket + 1] === '(') {
        const closeParen = rawLine.indexOf(')', closeBracket + 2);
        if (closeParen > closeBracket + 2) {
          const label = rawLine.slice(i + 1, closeBracket);
          const rawHref = rawLine.slice(closeBracket + 2, closeParen);
          const safeHref = sanitizeSafeHref(rawHref);
          if (safeHref) {
            flushText();
            tokens.push({
              type: 'link',
              content: label,
              href: safeHref,
              dir: detectTokenScriptDir(label),
            });
            i = closeParen + 1;
            continue;
          }
        }
      }
    }

    textBuf += ch;
    i += 1;
  }

  flushText();
  return tokens;
}

/**
 * Removes lightweight Markdown markers (`**`, `*`, `` ` ``, `# `, `[label](url)`)
 * cleanly for single-line headings or accessibility labels.
 */
export function stripInlineMarkdown(rawText: string): string {
  return parseInlineMarkdown(rawText)
    .map((t) => t.content)
    .join('');
}

const HEADING_RE = /^(#{1,4})\s+(.+?)\s*#*$/;
const DIVIDER_RE = /^(?:-{3,}|\*{3,}|_{3,})\s*$/;
const UL_ITEM_RE = /^\s*[-*•]\s+(.+)$/;
const OL_ITEM_RE = /^\s*([0-9\u0660-\u0669]+)[.)]\s+(.+)$/;
const BLOCKQUOTE_RE = /^>\s?(.*)$/;
const FENCE_START_RE = /^```([A-Za-z0-9_-]*)\s*$/;

function parseDigitString(raw: string): number {
  const normalized = raw.replace(/[\u0660-\u0669]/g, (d) =>
    String(d.charCodeAt(0) - 0x0660)
  );
  const n = Number.parseInt(normalized, 10);
  return Number.isFinite(n) && n > 0 ? n : 1;
}

function mergeBilingualLineIntoSegments(
  target: BilingualSegment[],
  rawLine: string
): boolean {
  const parts = splitBilingualSlashLine(rawLine);
  const splitOccurred = parts.length > 1;
  for (const part of parts) {
    const prev = target[target.length - 1];
    if (prev && prev.dir === part.dir) {
      prev.text = `${prev.text}\n${part.text}`;
    } else {
      target.push({ ...part });
    }
  }
  return splitOccurred;
}

/**
 * Parses bilingual English/Arabic responses containing Markdown headings, lists,
 * blockquotes, dividers, and bilingual slash pairs into structured blocks while
 * preserving per-block and per-item LTR/RTL BiDi isolation.
 */
export function parseStructuredBilingualContent(
  rawText: string
): StructuredBilingualBlock[] {
  const normalized = rawText.replace(/\r\n/g, '\n').trim();
  if (!normalized) return [];

  const lines = normalized.split('\n');
  const blocks: StructuredBilingualBlock[] = [];

  let paraSegments: BilingualSegment[] = [];
  let paraSplit = false;

  let quoteSegments: BilingualSegment[] = [];

  let activeList: {
    ordered: boolean;
    start: number;
    dir: TextDirection;
    items: BilingualListItem[];
  } | null = null;

  const flushParagraph = () => {
    if (paraSegments.length === 0) return;
    blocks.push({
      type: 'paragraph',
      segments: paraSegments,
      isBilingualSplit:
        paraSplit ||
        (paraSegments.some((s) => s.dir === 'ltr') &&
          paraSegments.some((s) => s.dir === 'rtl')),
    });
    paraSegments = [];
    paraSplit = false;
  };

  const flushBlockquote = () => {
    if (quoteSegments.length === 0) return;
    blocks.push({
      type: 'blockquote',
      segments: quoteSegments,
      dir: quoteSegments[0].dir,
    });
    quoteSegments = [];
  };

  const flushList = () => {
    if (!activeList || activeList.items.length === 0) {
      activeList = null;
      return;
    }
    blocks.push({
      type: 'list',
      ordered: activeList.ordered,
      start: activeList.start,
      dir: activeList.dir,
      items: activeList.items,
    });
    activeList = null;
  };

  const flushAllText = () => {
    flushParagraph();
    flushBlockquote();
    flushList();
  };

  let idx = 0;
  while (idx < lines.length) {
    const rawLine = lines[idx];
    const trimmed = rawLine.trim();

    // 1. Blank line closes active blocks
    if (!trimmed) {
      flushAllText();
      idx += 1;
      continue;
    }

    // 2. Fenced code block
    const fenceMatch = trimmed.match(FENCE_START_RE);
    if (fenceMatch) {
      flushAllText();
      const lang = fenceMatch[1] || '';
      const codeLines: string[] = [];
      idx += 1;
      while (idx < lines.length && lines[idx].trim() !== '```') {
        codeLines.push(lines[idx]);
        idx += 1;
      }
      if (idx < lines.length && lines[idx].trim() === '```') {
        idx += 1;
      }
      blocks.push({
        type: 'code',
        language: lang,
        code: codeLines.join('\n'),
      });
      continue;
    }

    // 3. Horizontal rule
    if (DIVIDER_RE.test(trimmed)) {
      flushAllText();
      const prev = blocks[blocks.length - 1];
      if (!prev || prev.type !== 'divider') {
        blocks.push({ type: 'divider' });
      }
      idx += 1;
      continue;
    }

    // 4. Markdown Heading
    const headingMatch = trimmed.match(HEADING_RE);
    if (headingMatch) {
      flushAllText();
      const level = Math.min(4, Math.max(1, headingMatch[1].length)) as 1 | 2 | 3 | 4;
      const body = headingMatch[2].trim();
      const segments = splitBilingualSlashLine(body);
      blocks.push({
        type: 'heading',
        level,
        segments,
        dir: segments[0]?.dir ?? detectTextDirection(body),
      });
      idx += 1;
      continue;
    }

    // 5. Blockquote
    const quoteMatch = rawLine.match(BLOCKQUOTE_RE);
    if (quoteMatch) {
      flushParagraph();
      flushList();
      const quoteBody = quoteMatch[1].trim();
      if (quoteBody) {
        mergeBilingualLineIntoSegments(quoteSegments, quoteBody);
      }
      idx += 1;
      continue;
    }

    // 6. Unordered or Ordered List Item
    const ulMatch = rawLine.match(UL_ITEM_RE);
    const olMatch = ulMatch ? null : rawLine.match(OL_ITEM_RE);
    if (ulMatch || olMatch) {
      flushParagraph();
      flushBlockquote();
      const ordered = Boolean(olMatch);
      const itemBody = (olMatch ? olMatch[2] : ulMatch![1]).trim();
      const markerNumber = olMatch ? parseDigitString(olMatch[1]) : undefined;
      const itemSegments = splitBilingualSlashLine(itemBody);
      const itemDir = itemSegments[0]?.dir ?? detectTextDirection(itemBody);

      // Start a new list if ordered/unordered changes OR primary writing direction flips
      if (
        !activeList ||
        activeList.ordered !== ordered ||
        activeList.dir !== itemDir
      ) {
        flushList();
        activeList = {
          ordered,
          start: markerNumber ?? 1,
          dir: itemDir,
          items: [],
        };
      }
      activeList.items.push({
        segments: itemSegments,
        dir: itemDir,
        ...(markerNumber !== undefined ? { markerNumber } : {}),
      });
      idx += 1;
      continue;
    }

    // 7. Standard paragraph line (handles continuation lines and indented wrapped list continuation)
    if (activeList && /^\s{2,}\S/.test(rawLine)) {
      const lastItem = activeList.items[activeList.items.length - 1];
      if (lastItem) {
        mergeBilingualLineIntoSegments(lastItem.segments, trimmed);
        idx += 1;
        continue;
      }
    }

    flushBlockquote();
    flushList();
    if (mergeBilingualLineIntoSegments(paraSegments, rawLine)) {
      paraSplit = true;
    }
    idx += 1;
  }

  flushAllText();
  return blocks;
}

export function getStructuredContentPrimaryDir(
  blocks: StructuredBilingualBlock[]
): { hasLtr: boolean; hasRtl: boolean } {
  let hasLtr = false;
  let hasRtl = false;
  for (const b of blocks) {
    if (b.type === 'paragraph' || b.type === 'heading' || b.type === 'blockquote') {
      for (const seg of b.segments) {
        if (seg.dir === 'ltr') hasLtr = true;
        if (seg.dir === 'rtl') hasRtl = true;
      }
    } else if (b.type === 'list') {
      for (const item of b.items) {
        for (const seg of item.segments) {
          if (seg.dir === 'ltr') hasLtr = true;
          if (seg.dir === 'rtl') hasRtl = true;
        }
      }
    }
  }
  return { hasLtr, hasRtl };
}
