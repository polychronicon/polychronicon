// Makes the pages in website/guide/ from the one-page user guide.
//
//   node website/make-guide.mjs [folder with the guide's index.html and images; docs/guide without it]
//
// guide/ is replaced as a whole, so do not edit the pages in it by hand.
import { copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const source = process.argv[2] ?? join(here, '../docs/guide');
const out = join(here, 'guide');

// The line at the top of the start page.
const status = (version) => `This guide describes version ${version}. For the download, see the <a href="../index.html">front page</a>.`;

const extraCss = `
  /* Added for the separate pages */
  main > section:first-child { margin-top: 0; }
  .side .site { font-size: 14px; }
  .side .name { margin-top: 10px; }
  .side .name a { color: inherit; text-decoration: none; }
  .side a[aria-current] { color: var(--accent); font-weight: 600; }
  .menu summary { display: none; }
  .status { border: 1px solid var(--accent); border-radius: 9px; padding: 9px 17px; margin-bottom: 34px; }
  .contents { margin-top: 44px; }
  .contents ul { list-style: none; padding: 0; columns: 2; column-gap: 38px; }
  .contents li { break-inside: avoid; }
  .contents li:last-child, .contents li:has(+ .group) { break-before: avoid; }
  .contents .group { color: var(--soft); font-size: 15px; margin: 18px 0 4px; break-after: avoid; }
  .contents .group:first-child { margin-top: 0; }
  .pager { display: flex; justify-content: space-between; gap: 24px; margin-top: 60px; padding-top: 18px; border-top: 1px solid var(--line); }
  .pager a { min-width: 0; }
  .pager a:last-child { margin-left: auto; text-align: right; }
  .pager small { display: block; color: var(--soft); }
  @media (max-width: 960px) {
    .side { padding: 16px clamp(20px, 5vw, 72px); }
    .side .name { margin: 4px 0 8px; }
    .menu summary { display: list-item; cursor: pointer; padding: 6px 0; color: var(--accent); }
    .menu[open] summary { margin-bottom: 10px; }
    .side li a { padding: 6px 0; }
    .legend { grid-template-columns: repeat(auto-fit, minmax(min(290px, 100%), 1fr)); }
  }
  @media (max-width: 480px) {
    .contents ul { columns: 1; }
  }
  @media print {
    .contents, .pager { display: none; }
  }
`;

const extraJs = `
// Added for the separate pages: remember the choice of keys from page to page, and show the current chapter in the menu.
{
  const choice = document.getElementById('keys');
  try {
    const saved = choice.querySelector('[value="' + localStorage.getItem('guide-keys') + '"]');
    if (saved && !saved.checked) {
      saved.checked = true;
      saved.dispatchEvent(new Event('change', { bubbles: true }));
    }
    choice.addEventListener('change', (e) => localStorage.setItem('guide-keys', e.target.value));
  } catch { /* storage is blocked: every page starts with the keys of this computer */ }
  const side = document.querySelector('.side');
  side.scrollTop = side.querySelector('[aria-current]').offsetTop - side.clientHeight / 2;
}
`;

// The menu is open in a wide window and folded in a narrow one. This runs right after the menu, so nothing jumps.
const foldMenu = `<script>{ const menu = document.querySelector('.menu'), wide = matchMedia('(min-width: 961px)'); menu.open = wide.matches; wide.addEventListener('change', () => { menu.open = wide.matches; }); }</script>`;

// Notes for the makers of the guide are left out.
const html = readFileSync(join(source, 'index.html'), 'utf8').replace(/\r\n/g, '\n').replace(/<!--[\s\S]*?-->/g, '');
const part = (pattern, what) => {
  const found = html.match(pattern);
  if (!found) throw new Error(`The guide has no ${what}`);
  return found[1];
};
const css = part(/<style>([\s\S]*?)<\/style>/, 'style').replace(/\/\*[\s\S]*?\*\//g, '');
const js = part(/<script>([\s\S]*?)<\/script>/, 'script').replace(/^\s*\/\/.*\n/gm, '');
const nav = part(/<nav class="side"[^>]*>([\s\S]*?)<\/nav>/, 'menu');
const main = part(/<main id="top">([\s\S]*?)<\/main>/, 'main part');
const title = part(/<title>([\s\S]*?)<\/title>/, 'title');
const name = part(/<div class="name">([\s\S]*?)<\/div>/, 'name above the menu');
const version = part(/This guide describes version (\d+(?:\.\d+)*)/, 'version');

// The start page holds everything that is not in a chapter.
const chapter = /[ \t]*<section id="([^"]+)">[\s\S]*?<\/section>\n*/g;
const pages = [{ id: 'top', file: 'index.html', body: main.replace(chapter, '') }];
for (const [body, id] of main.matchAll(chapter)) pages.push({ id, file: `${id}.html`, body });
if (pages.length === 1 || pages.length - 1 !== main.split('<section').length - 1) throw new Error('Not every chapter was recognised');

const place = new Map(); // id -> the page it is on, and the link to it
for (const { id, file, body } of pages) {
  place.set(id, { file, href: file });
  for (const [, inner] of body.matchAll(/\sid="([^"]+)"/g)) if (inner !== id) place.set(inner, { file, href: `${file}#${inner}` });
}
const relink = (text, file) => text.replace(/href="#([^"]*)"/g, (_all, id) => {
  const to = place.get(id);
  if (!to) throw new Error(`A link leads to #${id}, which does not exist`);
  return `href="${to.file === file && to.href !== file ? `#${id}` : to.href}"`;
});

for (const page of pages) {
  const link = nav.match(new RegExp(`<a href="#${page.id}">([\\s\\S]*?)</a>`));
  if (!link) throw new Error(`The menu has no link to #${page.id}`);
  page.label = link[1];
}

const menu = nav.replace(/\s*<div class="name">[\s\S]*?<\/div>/, '');
const contents = part(/<nav class="side"[^>]*>[\s\S]*?(<ul>[\s\S]*?<\/ul>)/, 'list in the menu').replace(/\s*<li><a href="#top">[\s\S]*?<\/li>/, '');

const render = (page, i) => {
  const start = i === 0;
  const before = pages[i - 1];
  const after = pages[i + 1];
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${start ? title : `${page.label} – ${name}`}</title>
<link rel="stylesheet" href="guide.css">
</head>
<body>
<div class="page">
<nav class="side" aria-label="Contents">
  <a class="site" href="../index.html">← Website</a>
  <div class="name"><a href="index.html">${name}</a></div>
  <details class="menu" open><summary>All chapters</summary>${relink(menu, page.file).replace(`<a href="${page.file}">`, `<a href="${page.file}" aria-current="page">`)}</details>
  ${foldMenu}
</nav>

<main>
${start ? `  <p class="status">${status(version)}</p>\n` : ''}${relink(page.body, page.file).replace(/^\n+|\s+$/g, '')}
${start ? `  <nav class="contents" aria-labelledby="chapters">\n  <h2 id="chapters">Chapters</h2>\n  ${relink(contents, page.file)}\n  </nav>\n` : ''}  <nav class="pager" aria-label="Previous and next chapter">
${before ? `    <a href="${before.file}" rel="prev"><small>← Previous</small>${before.label}</a>\n` : ''}${after ? `    <a href="${after.file}" rel="next"><small>Next →</small>${after.label}</a>\n` : ''}  </nav>
</main>
</div>
<script src="guide.js"></script>
</body>
</html>
`;
};
const files = pages.map((page, i) => [page.file, render(page, i)]);
const images = new Set([...main.matchAll(/(?:src|href)="(images\/[^"]+)"/g)].map((m) => m[1]));

rmSync(out, { recursive: true, force: true });
mkdirSync(join(out, 'images'), { recursive: true });
for (const [file, text] of files) writeFileSync(join(out, file), text);
writeFileSync(join(out, 'guide.css'), css.trimStart().replace(/^/, '  ') + extraCss);
writeFileSync(join(out, 'guide.js'), js.trimStart().replace(/^/, '  ') + extraJs);
for (const image of images) copyFileSync(join(source, image), join(out, image));
console.log(`Made ${pages.length} pages with ${images.size} pictures, for version ${version}.`);
