// Writing in the folder of a project.

import { promises as fs } from 'node:fs';
import * as path from 'node:path';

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
