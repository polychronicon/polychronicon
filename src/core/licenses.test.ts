import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
// @ts-expect-error a script of the packing, without types
import { foldersIn, licenseTexts, ownLicense, STATEMENT } from '../../scripts/licenses.mjs';

const react = { name: 'react', version: '18.3.1', identifier: 'MIT', text: 'Copyright of react' };

describe('the license texts that go along with the packed app', () => {
  it('has our own license, unchanged below what the author states, in the same words as the README', () => {
    const license = readFileSync('LICENSE', 'utf8');
    const [head, rest] = ownLicense(license).split(`${'='.repeat(80)}\n\n`);
    expect(head).toContain(STATEMENT);
    expect(rest).toBe(license);
    expect(readFileSync('README.md', 'utf8')).toContain(STATEMENT);
  });

  it('holds each package once, in order, with its text', () => {
    const text = licenseTexts([react, { name: 'entities', version: '8.1.0', text: 'Copyright\r\nof entities' }, react]);
    expect(text.match(/Copyright\n?.*/g)).toEqual(['Copyright\nof entities', 'Copyright of react']);
    expect(text).toContain('\nreact 18.3.1 (MIT)\n');
    expect(text).toContain('\nentities 8.1.0\n');
  });

  it('stops at packages without a text, and names them all', () => {
    const none = { name: 'none', version: '1.0.0' };
    const empty = { name: '@some/empty', version: '2.0.0', text: ' \n' };
    expect(() => licenseTexts([react, none, empty])).toThrow('No license text found for: none 1.0.0, @some/empty 2.0.0.');
  });

  it('finds the packages of the main process, also one inside another', () => {
    const sources = ['../electron/main.ts', '../node_modules/yaml/dist/index.js', '../node_modules/yaml/dist/log.js',
      '../node_modules/@tiptap/core/src/a.ts', '../node_modules/a/node_modules/b/index.js'];
    expect(foldersIn(sources)).toEqual(['node_modules/yaml', 'node_modules/@tiptap/core', 'node_modules/a/node_modules/b']);
  });
});
