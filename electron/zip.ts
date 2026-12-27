// Puts texts together in one zip file, which is what a .docx is. Node has the packing and the check sums; the rest is a few numbers.
// No entries for folders: Word can refuse a file that has them.

import { crc32, deflateRawSync } from 'node:zlib';

/** names in UTF-8 */
const FLAGS = 0x0800;
const DEFLATE = 8;
/** 1 January 1980, the first day that a zip can hold: the same texts always give the same file */
const DATE = 0x21;

export function zip(files: Record<string, string>): Buffer {
  const parts: Buffer[] = [];
  const list: Buffer[] = [];
  let at = 0;
  for (const [path, text] of Object.entries(files)) {
    const name = Buffer.from(path, 'utf8');
    const data = Buffer.from(text, 'utf8');
    const packed = deflateRawSync(data);
    const about = Buffer.alloc(26); // the same in both places
    about.writeUInt16LE(20, 0); // the version that is needed to unpack it: 2.0
    about.writeUInt16LE(FLAGS, 2);
    about.writeUInt16LE(DEFLATE, 4);
    about.writeUInt16LE(DATE, 8);
    about.writeUInt32LE(crc32(data), 10);
    about.writeUInt32LE(packed.length, 14);
    about.writeUInt32LE(data.length, 18);
    about.writeUInt16LE(name.length, 22);
    parts.push(Buffer.from('PK\x03\x04', 'latin1'), about, name, packed);
    const rest = Buffer.alloc(14); // no remark, one disk, no attributes
    rest.writeUInt32LE(at, 10);
    list.push(Buffer.from('PK\x01\x02\x14\x00', 'latin1'), about, rest, name);
    at += 4 + about.length + name.length + packed.length;
  }
  const n = Object.keys(files).length;
  const end = Buffer.alloc(18);
  end.writeUInt16LE(n, 4);
  end.writeUInt16LE(n, 6);
  end.writeUInt32LE(list.reduce((sum, x) => sum + x.length, 0), 8);
  end.writeUInt32LE(at, 12);
  return Buffer.concat([...parts, ...list, Buffer.from('PK\x05\x06', 'latin1'), end]);
}
