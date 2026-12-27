import { it, expect } from 'vitest';
import { editorSchema } from './editorSchema';
import { docToMarkdown, markdownToDoc, wordsInMarkdown } from './markdown';
import { newEntry, newProject } from './model';
import { buildPage } from './novelDoc';
it('a 12,000-word chapter converts quickly', () => {
  const s = editorSchema();
  const sentence = 'The river ran *dark* past Kessel, and Mira counted the lanterns one by one. ';
  const paras = Array.from({ length: 400 }, (_, i) =>
    s.node('paragraph', null, [s.text(sentence.repeat(2)), s.text('marked', [s.mark('highlight', { color: 'green' })]), s.text(` ${i}. `), s.text('bold end.', [s.mark('bold')])]),
  );
  const doc = s.node('doc', null, paras);
  let t = performance.now();
  const md = docToMarkdown(doc);
  const ser = performance.now() - t;
  t = performance.now();
  markdownToDoc(md);
  const par = performance.now() - t;
  console.log(`words ${wordsInMarkdown(md)}, serialize ${ser.toFixed(0)}ms, parse ${par.toFixed(0)}ms`);
  expect(ser).toBeLessThan(1500);
});
it('the page of a 150,000-word novel builds quickly', () => {
  const p = newProject('T');
  const paragraph = 'The river ran *dark* past Kessel, and [Mira](entry:e1) counted the <mark data-color="green">lanterns</mark> one by one. '.repeat(5).trim();
  for (let i = 0; i < 150; i++) p.entries[`s${i}`] = { ...newEntry(), id: `s${i}`, body: Array(15).fill(paragraph).join('\n\n') };
  p.novels = [{ id: 'n', name: 'N', contents: Object.keys(p.entries).map((scene) => ({ scene })) }];
  const words = Object.values(p.entries).reduce((sum, e) => sum + wordsInMarkdown(e.body), 0);
  const t = performance.now();
  const page = buildPage(p, 'n');
  const time = performance.now() - t;
  console.log(`novel page: words ${words}, scenes ${page.childCount}, ${time.toFixed(0)}ms`);
  expect(words).toBeGreaterThanOrEqual(150_000);
  expect(page.childCount).toBe(150);
  expect(time).toBeLessThan(500);
});
