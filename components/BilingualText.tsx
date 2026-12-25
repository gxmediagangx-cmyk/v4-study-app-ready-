'use client';

import React from 'react';
import {
  getStructuredContentPrimaryDir,
  hasMixedDirections,
  parseBilingualBlocks,
  parseInlineMarkdown,
  parseStructuredBilingualContent,
  type BilingualSegment,
  type StructuredBilingualBlock,
  type TextDirection,
} from '@/lib/bilingual-text';

export interface BilingualTextProps {
  text: string;
  /**
   * - `block`: Renders full bilingual blocks with structured Markdown hierarchy (headings, lists, bold, subtle EN/AR dividers).
   * - `compact`: Tight vertical stack for list rows, starter prompts, and labeled cues.
   * - `inline`: Single-line inline BiDi-isolated `<bdi>` spans for short metadata chips (`Before sleeping · قبل النوم`).
   */
  variant?: 'block' | 'compact' | 'inline';
  /**
   * - `default`: Standard surface contrast (card / assistant bubble).
   * - `inverted`: High-contrast white-on-accent bubble (user message).
   */
  tone?: 'default' | 'inverted';
  className?: string;
  rtlClassName?: string;
  as?: 'p' | 'div' | 'span' | 'h2' | 'h3';
  id?: string;
}

function renderInlineFormatted(
  rawText: string,
  tone: 'default' | 'inverted'
): React.ReactNode {
  const tokens = parseInlineMarkdown(rawText);
  if (tokens.length === 0) return rawText;
  if (tokens.length === 1 && tokens[0].type === 'text') {
    return tokens[0].content;
  }

  const codeClass =
    tone === 'inverted'
      ? 'px-1.5 py-0.5 rounded bg-current/[0.12] font-mono text-[0.88em] font-medium'
      : 'px-1.5 py-0.5 rounded bg-slate-900/[0.06] dark:bg-white/[0.08] font-mono text-[0.88em] text-slate-900 dark:text-slate-100';

  const linkClass =
    tone === 'inverted'
      ? 'underline underline-offset-2 text-current hover:opacity-85'
      : 'underline underline-offset-2 text-violet-600 dark:text-violet-400 hover:opacity-85';

  return tokens.map((tok, idx) => {
    if (tok.type === 'text') {
      return <React.Fragment key={idx}>{tok.content}</React.Fragment>;
    }
    if (tok.type === 'bold') {
      return (
        <bdi key={idx} dir={tok.dir ?? 'auto'}>
          <strong className="font-semibold">{tok.content}</strong>
        </bdi>
      );
    }
    if (tok.type === 'italic') {
      return (
        <bdi key={idx} dir={tok.dir ?? 'auto'}>
          <em className="italic">{tok.content}</em>
        </bdi>
      );
    }
    if (tok.type === 'code') {
      return (
        <bdi key={idx} dir={tok.dir ?? 'ltr'}>
          <code className={codeClass}>{tok.content}</code>
        </bdi>
      );
    }
    return (
      <a
        key={idx}
        href={tok.href}
        target="_blank"
        rel="noopener noreferrer"
        dir={tok.dir ?? 'auto'}
        className={linkClass}
      >
        {tok.content}
      </a>
    );
  });
}

function getBlockPrimaryDir(block: StructuredBilingualBlock): TextDirection | null {
  if (block.type === 'heading' || block.type === 'blockquote' || block.type === 'list') {
    return block.dir;
  }
  if (block.type === 'paragraph') {
    return block.segments[0]?.dir ?? null;
  }
  return null;
}

function getBlockTrailingDir(block: StructuredBilingualBlock): TextDirection | null {
  if (block.type === 'heading' || block.type === 'blockquote' || block.type === 'list') {
    return block.dir;
  }
  if (block.type === 'paragraph') {
    return block.segments[block.segments.length - 1]?.dir ?? null;
  }
  return null;
}

function renderDirectionalSegments(
  segments: BilingualSegment[],
  options: {
    tone: 'default' | 'inverted';
    rtlClassName: string;
    compact?: boolean;
    asParagraph?: boolean;
  }
) {
  const { tone, rtlClassName, compact = false, asParagraph = true } = options;
  const Tag = asParagraph ? 'p' : 'span';

  return segments.map((seg, sIdx) => {
    const isRtl = seg.dir === 'rtl';
    const prevDir = segments[sIdx - 1]?.dir;
    const showSubtleSeparator = !compact && sIdx > 0 && prevDir !== seg.dir;

    return (
      <Tag
        key={sIdx}
        dir={seg.dir}
        className={`${asParagraph ? '' : 'block '}${
          isRtl
            ? `text-right ${compact ? 'leading-relaxed' : 'leading-[1.9]'} ${rtlClassName}`
            : 'text-left leading-relaxed'
        } ${
          showSubtleSeparator
            ? 'mt-2.5 pt-2.5 border-t border-current/10'
            : ''
        } whitespace-pre-wrap break-words`}
      >
        {renderInlineFormatted(seg.text, tone)}
      </Tag>
    );
  });
}

export function BilingualText({
  text,
  variant = 'block',
  tone = 'default',
  className = '',
  rtlClassName = '',
  as = 'div',
  id,
}: BilingualTextProps) {
  // 1. Single-line inline mode (safe inside chip spans, timestamps, metadata rows)
  if (variant === 'inline') {
    const blocks = parseBilingualBlocks(text);
    if (blocks.length === 0) return null;
    const flatSegments = blocks.flatMap((b) => b.segments);
    const mixed = hasMixedDirections(blocks);
    if (!mixed && flatSegments.length === 1) {
      return (
        <span id={id} dir={flatSegments[0].dir} className={className}>
          {renderInlineFormatted(flatSegments[0].text, tone)}
        </span>
      );
    }
    return (
      <span id={id} className={`inline-flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5 ${className}`}>
        {flatSegments.map((seg, idx) => (
          <React.Fragment key={idx}>
            {idx > 0 && (
              <span aria-hidden="true" className="opacity-45 select-none">
                /
              </span>
            )}
            <bdi
              dir={seg.dir}
              className={seg.dir === 'rtl' ? `font-normal ${rtlClassName}` : undefined}
            >
              {renderInlineFormatted(seg.text, tone)}
            </bdi>
          </React.Fragment>
        ))}
      </span>
    );
  }

  // 2. Compact or explicit heading/paragraph/span element: keep clean inline-span stack (never invalid nested headings/lists inside buttons)
  const useCompactFlow = variant === 'compact' || as !== 'div';
  if (useCompactFlow) {
    const blocks = parseBilingualBlocks(text);
    if (blocks.length === 0) return null;

    const mixed = hasMixedDirections(blocks);
    const singleSegment = blocks.length === 1 && blocks[0].segments.length === 1;
    const isHeading = as === 'h2' || as === 'h3';

    if (singleSegment && !mixed) {
      const only = blocks[0].segments[0];
      const Tag = as;
      return (
        <Tag
          id={id}
          dir={only.dir}
          className={`${only.dir === 'rtl' ? 'text-right leading-[1.85]' : 'text-left'} whitespace-pre-wrap break-words ${className} ${
            only.dir === 'rtl' ? rtlClassName : ''
          }`}
        >
          {renderInlineFormatted(only.text, tone)}
        </Tag>
      );
    }

    const containerGap = variant === 'compact' ? 'space-y-1' : 'space-y-2.5';
    const segmentGap = variant === 'compact' ? 'space-y-1' : 'space-y-2';
    const OuterTag = isHeading ? as : 'div';
    const InnerBlockTag = isHeading ? 'span' : 'div';
    const InnerLineTag = isHeading ? 'span' : 'p';

    return (
      <OuterTag id={id} className={`${isHeading ? 'block ' : ''}${containerGap} min-w-0 ${className}`}>
        {blocks.map((block, bIdx) => (
          <InnerBlockTag
            key={bIdx}
            className={`${isHeading ? 'block ' : ''}${block.segments.length > 1 ? segmentGap : ''}`}
          >
            {block.segments.map((seg, sIdx) => {
              const isRtl = seg.dir === 'rtl';
              const showSubtleSeparator =
                variant === 'block' &&
                sIdx > 0 &&
                block.segments[sIdx - 1]?.dir !== seg.dir;
              return (
                <InnerLineTag
                  key={sIdx}
                  dir={seg.dir}
                  className={`${isHeading ? 'block ' : ''}${
                    isRtl
                      ? `text-right ${variant === 'compact' ? 'leading-relaxed' : 'leading-[1.85]'} ${rtlClassName}`
                      : 'text-left leading-relaxed'
                  } ${
                    showSubtleSeparator
                      ? 'pt-2 border-t border-current/10'
                      : ''
                  } whitespace-pre-wrap break-words`}
                >
                  {renderInlineFormatted(seg.text, tone)}
                </InnerLineTag>
              );
            })}
          </InnerBlockTag>
        ))}
      </OuterTag>
    );
  }

  // 3. Rich Structured Bilingual Block Mode (`variant="block"`, `as="div"`)
  const structured = parseStructuredBilingualContent(text);
  if (structured.length === 0) return null;

  const { hasLtr, hasRtl } = getStructuredContentPrimaryDir(structured);
  const isBilingualMessage = hasLtr && hasRtl;

  const dividerBorderClass =
    tone === 'inverted'
      ? 'border-current/20'
      : 'border-slate-200/80 dark:border-[#242C46]';

  return (
    <div id={id} className={`space-y-3 min-w-0 ${className}`}>
      {structured.map((block, bIdx) => {
        const prevBlock = bIdx > 0 ? structured[bIdx - 1] : null;
        const nextBlock = bIdx + 1 < structured.length ? structured[bIdx + 1] : null;

        if (block.type === 'divider') {
          const prevDir = prevBlock ? getBlockTrailingDir(prevBlock) : null;
          const nextDir = nextBlock ? getBlockPrimaryDir(nextBlock) : null;
          const isLanguageBreak = Boolean(
            isBilingualMessage && prevDir && nextDir && prevDir !== nextDir
          );

          return (
            <div
              key={bIdx}
              role="separator"
              className={`my-1 pt-2 border-t ${dividerBorderClass} ${
                isLanguageBreak
                  ? `flex items-center ${nextDir === 'rtl' ? 'justify-end' : 'justify-start'}`
                  : ''
              }`}
            >
              {isLanguageBreak && (
                <span
                  dir={nextDir ?? 'ltr'}
                  className="text-[10px] font-medium tracking-wide opacity-55 select-none"
                >
                  {nextDir === 'rtl' ? 'العربية' : 'English'}
                </span>
              )}
            </div>
          );
        }

        // Subtle automatic language transition divider when switching between standalone EN and AR sections without an explicit `---`
        const curDir = getBlockPrimaryDir(block);
        const prevDir =
          prevBlock && prevBlock.type !== 'divider' ? getBlockTrailingDir(prevBlock) : null;
        const needsAutoLanguageBreak = Boolean(
          isBilingualMessage &&
            prevBlock &&
            prevBlock.type !== 'divider' &&
            curDir &&
            prevDir &&
            curDir !== prevDir
        );

        const languageBreakHeader = needsAutoLanguageBreak ? (
          <div
            className={`pt-2.5 border-t ${dividerBorderClass} flex items-center ${
              curDir === 'rtl' ? 'justify-end' : 'justify-start'
            }`}
          >
            <span
              dir={curDir ?? 'ltr'}
              className="text-[10px] font-medium tracking-wide opacity-55 select-none"
            >
              {curDir === 'rtl' ? 'العربية' : 'English'}
            </span>
          </div>
        ) : null;

        if (block.type === 'heading') {
          const HeadingTag =
            block.level === 1 || block.level === 2 ? 'h3' : 'h4';
          const headingSizeClass =
            block.level === 1
              ? 'text-[15px] sm:text-base font-semibold tracking-tight'
              : block.level === 2
                ? 'text-sm sm:text-[15px] font-semibold tracking-tight'
                : 'text-[13px] sm:text-sm font-semibold';

          return (
            <React.Fragment key={bIdx}>
              {languageBreakHeader}
              <HeadingTag
                className={`${headingSizeClass} ${
                  tone === 'inverted'
                    ? 'text-current'
                    : 'text-slate-900 dark:text-white'
                } ${bIdx > 0 && !needsAutoLanguageBreak ? 'pt-1' : ''} space-y-1`}
              >
                {block.segments.map((seg, sIdx) => (
                  <span
                    key={sIdx}
                    dir={seg.dir}
                    className={`block ${
                      seg.dir === 'rtl'
                        ? `text-right leading-[1.7] ${rtlClassName}`
                        : 'text-left leading-snug'
                    } break-words`}
                  >
                    {renderInlineFormatted(seg.text, tone)}
                  </span>
                ))}
              </HeadingTag>
            </React.Fragment>
          );
        }

        if (block.type === 'list') {
          const ListTag = block.ordered ? 'ol' : 'ul';
          const listPaddingClass =
            block.dir === 'rtl' ? 'pr-5 pl-0 text-right' : 'pl-5 pr-0 text-left';
          const listMarkerClass = block.ordered
            ? 'list-decimal'
            : 'list-disc';

          return (
            <React.Fragment key={bIdx}>
              {languageBreakHeader}
              <ListTag
                dir={block.dir}
                start={block.ordered && block.start !== 1 ? block.start : undefined}
                className={`${listMarkerClass} ${listPaddingClass} space-y-1.5 marker:opacity-60`}
              >
                {block.items.map((item, iIdx) => (
                  <li
                    key={iIdx}
                    dir={item.dir}
                    className={`${
                      item.dir === 'rtl'
                        ? `text-right leading-[1.85] ${rtlClassName}`
                        : 'text-left leading-relaxed'
                    } break-words`}
                  >
                    {item.segments.length === 1 ? (
                      <span className="whitespace-pre-wrap">
                        {renderInlineFormatted(item.segments[0].text, tone)}
                      </span>
                    ) : (
                      <div className="space-y-1">
                        {renderDirectionalSegments(item.segments, {
                          tone,
                          rtlClassName,
                          compact: true,
                          asParagraph: false,
                        })}
                      </div>
                    )}
                  </li>
                ))}
              </ListTag>
            </React.Fragment>
          );
        }

        if (block.type === 'blockquote') {
          return (
            <React.Fragment key={bIdx}>
              {languageBreakHeader}
              <blockquote
                dir={block.dir}
                className={`rounded-lg px-3.5 py-2.5 text-[12.5px] sm:text-[13px] ${
                  tone === 'inverted'
                    ? 'bg-current/10 border border-current/20 text-current'
                    : 'bg-slate-200/50 dark:bg-white/[0.04] border border-slate-200/80 dark:border-[#242C46] text-slate-700 dark:text-slate-200'
                } space-y-1.5`}
              >
                {renderDirectionalSegments(block.segments, {
                  tone,
                  rtlClassName,
                  compact: false,
                })}
              </blockquote>
            </React.Fragment>
          );
        }

        if (block.type === 'code') {
          return (
            <pre
              key={bIdx}
              dir="ltr"
              className={`rounded-lg px-3 py-2 text-xs font-mono overflow-x-auto text-left ${
                tone === 'inverted'
                  ? 'bg-black/25 text-white'
                  : 'bg-slate-900 text-slate-100 dark:bg-[#090D18] border border-slate-800/80'
              }`}
            >
              <code>{block.code}</code>
            </pre>
          );
        }

        // Paragraph block
        return (
          <React.Fragment key={bIdx}>
            {languageBreakHeader}
            <div className={block.segments.length > 1 ? 'space-y-2' : undefined}>
              {renderDirectionalSegments(block.segments, {
                tone,
                rtlClassName,
                compact: false,
              })}
            </div>
          </React.Fragment>
        );
      })}
    </div>
  );
}
