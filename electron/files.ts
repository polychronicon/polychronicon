// Reading and writing in the folder of a project.

import { promises as fs } from 'node:fs';
import * as path from 'node:path';
import { whyUnreadable } from '../src/core/damaged';

/** Resolve a project-relative path, refusing anything that escapes the project folder. */
export function inside(root: string, rel: string): string {
  const abs = path.resolve(root, rel);
  const r = path.resolve(root);
  if (abs !== r && !abs.startsWith(r + path.sep)) throw new Error(`Refusing to touch a file outside the project: ${rel}`);
  return abs;
}

export async function atomicWrite(file: string, content: string) {
  await fs.mkdir(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
  await fs.writeFile(tmp, content, 'utf8');
  await fs.rename(tmp, file);
}

/**
 * The files of a project. One file that can't be read does not keep the others from being read: it is in `unreadable`, with the reason.
 * That is so too for an entry or a novel that is no text in UTF-8: the app would write down other letters than were in it.
 */
export async function readProject(root: string): Promise<{ files: Record<string, string>; unreadable: Record<string, string> }> {
  const files: Record<string, string> = {};
  const unreadable: Record<string, string> = {};
  const read = async (rel: string, decode: (bytes: Buffer) => string) => {
    try {
      files[rel] = decode(await fs.readFile(path.join(root, rel)));
    } catch (err) {
      const { code, message } = err as NodeJS.ErrnoException;
      if (code !== 'ENOENT') unreadable[rel] = whyUnreadable(code === 'ERR_ENCODING_INVALID_ENCODED_DATA' ? 'ENCODING' : code, message);
    }
  };
  const strictly = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
  for (const name of ['project.json', 'timeline.json']) await read(name, (bytes) => bytes.toString('utf8'));
  for (const [folder, ext] of [['entries', '.md'], ['novels', '.json']]) {
    let names: string[] = [];
    try {
      names = await fs.readdir(path.join(root, folder));
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== 'ENOENT') throw err;
    }
    for (const name of names) if (name.endsWith(ext)) await read(`${folder}/${name}`, (bytes) => strictly.decode(bytes));
  }
  return { files, unreadable };
}
