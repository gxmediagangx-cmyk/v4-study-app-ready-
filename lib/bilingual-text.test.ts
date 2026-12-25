import test from 'node:test';
import assert from 'node:assert/strict';
import {
  detectTextDirection,
  getStructuredContentPrimaryDir,
  hasMixedDirections,
  parseBilingualBlocks,
  parseInlineMarkdown,
  parseStructuredBilingualContent,
  splitBilingualSlashLine,
  stripInlineMarkdown,
} from './bilingual-text.ts';

test('detectTextDirection detects English, Arabic, and mixed code-switched lines accurately', () => {
  assert.equal(detectTextDirection('Finish Physics Chapter 3 before 8 PM.'), 'ltr');
  assert.equal(detectTextDirection('توقف الآن والتزم بإغلاق النوم الساعة 12:00 ليلاً.'), 'rtl');
  assert.equal(detectTextDirection('ذاكر Physics ساعتين قبل النوم النهارده'), 'rtl');
  assert.equal(detectTextDirection('Review 3/10 problems carefully.'), 'ltr');
});

test('splitBilingualSlashLine cleanly separates saved inline EN / AR pairs without breaking ratios or URLs', () => {
  const pair = splitBilingualSlashLine(
    'Stop Now and Enforce a 12:00 AM Sleep Cutoff / توقف الآن والتزم بإغلاق النوم الساعة 12:00 ليلاً'
  );
  assert.equal(pair.length, 2);
  assert.equal(pair[0].dir, 'ltr');
  assert.equal(pair[0].text, 'Stop Now and Enforce a 12:00 AM Sleep Cutoff');
  assert.equal(pair[1].dir, 'rtl');
  assert.equal(pair[1].text, 'توقف الآن والتزم بإغلاق النوم الساعة 12:00 ليلاً');

  // Reverse order AR / EN also splits cleanly
  const reversed = splitBilingualSlashLine(
    'السهر وانهيار الصباح / Late Nights and Morning Collapse'
  );
  assert.equal(reversed.length, 2);
  assert.equal(reversed[0].dir, 'rtl');
  assert.equal(reversed[1].dir, 'ltr');

  // Same-script slashes, URLs, and numeric ratios stay untouched
  const ratio = splitBilingualSlashLine('Risk score is 8/10 for Do / Don’t rules on https://ruvo.app/coach');
  assert.equal(ratio.length, 1);
  assert.equal(ratio[0].dir, 'ltr');

  // Markdown links containing `/` stay untouched inside parentheses
  const mdLink = splitBilingualSlashLine('Open [Coach Guide](https://ruvo.app/coach/tips) now');
  assert.equal(mdLink.length, 1);
  assert.equal(mdLink[0].dir, 'ltr');
});

test('parseBilingualBlocks preserves multi-line lists and separates stacked EN and AR paragraphs', () => {
  const chatReply = [
    'Here is your plan:',
    '- Close extra tabs',
    '- Start a 25-min timer',
    '',
    'دي خطتك:',
    '- اقفل التبويبات الزيادة',
    '- ابدأ تايمر ٢٥ دقيقة',
  ].join('\n');

  const blocks = parseBilingualBlocks(chatReply);
  assert.equal(hasMixedDirections(blocks), true);
  assert.equal(blocks.length, 2);
  assert.equal(blocks[0].segments.length, 1);
  assert.equal(blocks[0].segments[0].dir, 'ltr');
  assert.match(blocks[0].segments[0].text, /Here is your plan:/);
  assert.equal(blocks[1].segments.length, 1);
  assert.equal(blocks[1].segments[0].dir, 'rtl');
  assert.match(blocks[1].segments[0].text, /دي خطتك:/);
});

test('parseBilingualBlocks cleanly splits single-paragraph inline slash summaries matching live Mistake Coach output', () => {
  const overview =
    'Studying (16 total) and Time Management (9 total) drive the log. / المذاكرة (16 خطأ) وإدارة الوقت (9 أخطاء) تقودان السجل.';
  const blocks = parseBilingualBlocks(overview);
  assert.equal(blocks.length, 1);
  assert.equal(blocks[0].isBilingualSplit, true);
  assert.equal(blocks[0].segments.length, 2);
  assert.equal(blocks[0].segments[0].dir, 'ltr');
  assert.equal(blocks[0].segments[1].dir, 'rtl');
});

test('parseInlineMarkdown handles bold, italic, code, safe links, unmatched asterisks, and unsafe URLs', () => {
  const tokens = parseInlineMarkdown(
    '**Bottom Line:** Solve `3 problems` *now* and see [Guide](https://ruvo.app/docs) vs [Bad](javascript:alert(1)) or 3 * 4.'
  );
  assert.equal(tokens[0].type, 'bold');
  assert.equal(tokens[0].content, 'Bottom Line:');
  assert.ok(tokens.some((t) => t.type === 'code' && t.content === '3 problems'));
  assert.ok(tokens.some((t) => t.type === 'italic' && t.content === 'now'));
  assert.ok(
    tokens.some((t) => t.type === 'link' && t.content === 'Guide' && t.href === 'https://ruvo.app/docs')
  );
  // Unsafe javascript: links stay plain text instead of clickable anchors
  assert.equal(tokens.some((t) => t.type === 'link' && t.content === 'Bad'), false);
  // Multiplication spaces `3 * 4` do not turn into italics
  assert.equal(
    tokens.some((t) => t.type === 'italic' && t.content.includes('4')),
    false
  );

  // Bilingual inline token direction tagging
  const mixedTokens = parseInlineMarkdown('راجع **Physics Ch. 3** قبل الساعة **8:00**');
  const boldEn = mixedTokens.find((t) => t.type === 'bold' && t.content.includes('Physics'));
  assert.equal(boldEn?.dir, 'ltr');

  assert.equal(stripInlineMarkdown('**My Pick:** Start `Timer` *first*'), 'My Pick: Start Timer first');
});

test('parseStructuredBilingualContent structures EN/AR headings, lists, dividers, and slash pairs cleanly', () => {
  const reply = [
    '### Bottom Line',
    '**My Pick:** Finish **Physics** first before 9:00 PM.',
    '',
    '1. Open Chapter 3 notes',
    '2. Solve 4 timed questions',
    '',
    '---',
    '',
    '### الخلاصة / Summary Note',
    '١. افتح ملخص الفصل التالت',
    '٢. حل ٤ أسئلة بمؤقت',
    '- **تنبيه:** اقفل التبويبات الزيادة',
  ].join('\n');

  const blocks = parseStructuredBilingualContent(reply);
  const dirs = getStructuredContentPrimaryDir(blocks);
  assert.equal(dirs.hasLtr, true);
  assert.equal(dirs.hasRtl, true);

  assert.equal(blocks[0].type, 'heading');
  if (blocks[0].type === 'heading') {
    assert.equal(blocks[0].level, 3);
    assert.equal(blocks[0].dir, 'ltr');
    assert.equal(blocks[0].segments[0].text, 'Bottom Line');
  }

  assert.equal(blocks[1].type, 'paragraph');
  assert.equal(blocks[2].type, 'list');
  if (blocks[2].type === 'list') {
    assert.equal(blocks[2].ordered, true);
    assert.equal(blocks[2].dir, 'ltr');
    assert.equal(blocks[2].items.length, 2);
  }

  assert.equal(blocks[3].type, 'divider');

  assert.equal(blocks[4].type, 'heading');
  if (blocks[4].type === 'heading') {
    assert.equal(blocks[4].segments.length, 2);
    assert.equal(blocks[4].segments[0].dir, 'rtl');
    assert.equal(blocks[4].segments[1].dir, 'ltr');
  }

  assert.equal(blocks[5].type, 'list');
  if (blocks[5].type === 'list') {
    assert.equal(blocks[5].ordered, true);
    assert.equal(blocks[5].dir, 'rtl');
    assert.equal(blocks[5].items[0].markerNumber, 1);
    assert.equal(blocks[5].items[1].markerNumber, 2);
  }

  assert.equal(blocks[6].type, 'list');
  if (blocks[6].type === 'list') {
    assert.equal(blocks[6].ordered, false);
    assert.equal(blocks[6].dir, 'rtl');
  }
});

