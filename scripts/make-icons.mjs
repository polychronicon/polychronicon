// Makes the icon files from the drawings in build/: run `npm run icons` after a change to a drawing.
//   logo.svg        32 pixels and more
//   logo-small.svg  24 pixels and less, with thicker lines
//   logo-with-name.svg  the picture of the installer for Windows
// It writes icon.ico (Windows: the program, the window, the taskbar, the page), icon.icns (Mac), and logo-book.svg, which is
// the book of logo.svg without the dark square; since version 0.9 the app does not use that one. And it writes installerSidebar.bmp, which is on the
// first and last page of the installer and of the program that removes the app. Electron draws them in a window that is never shown.
import { app, BrowserWindow } from 'electron';
import { mkdtempSync, promises as fs } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

app.setPath('userData', mkdtempSync(path.join(tmpdir(), 'polychronicon-icons-')));
const dir = path.join(import.meta.dirname, '..', 'build');
const normal = await fs.readFile(path.join(dir, 'logo.svg'), 'utf8');
const small = await fs.readFile(path.join(dir, 'logo-small.svg'), 'utf8');
const withName = await fs.readFile(path.join(dir, 'logo-with-name.svg'), 'utf8');

/** a logo at its own size: the picture as PNG, and its pixels as red, green, blue, alpha */
async function draw(win, size) {
  const svg = (size <= 24 ? small : normal).replace('<svg ', `<svg width="${size}" height="${size}" `);
  return { size, ...(await picture(win, svg, size, size)) };
}

async function picture(win, svg, width, height) {
  const { png, rgba } = await win.webContents.executeJavaScript(`(async () => {
    const img = new Image();
    img.src = 'data:image/svg+xml,' + encodeURIComponent(${JSON.stringify(svg)});
    await img.decode();
    const canvas = Object.assign(document.createElement('canvas'), { width: ${width}, height: ${height} });
    const ctx = canvas.getContext('2d');
    ctx.drawImage(img, 0, 0);
    return { png: canvas.toDataURL('image/png').split(',')[1], rgba: [...ctx.getImageData(0, 0, ${width}, ${height}).data] };
  })()`);
  return { png: Buffer.from(png, 'base64'), rgba: Buffer.from(rgba) };
}

// ---------------------------------------------------------------- Windows

/** the pixels as Windows keeps them in an icon: lowest row first, blue before red, and an empty mask after them */
function bitmap({ size, rgba }) {
  const head = Buffer.alloc(40);
  head.writeUInt32LE(40, 0);
  head.writeInt32LE(size, 4);
  head.writeInt32LE(size * 2, 8);
  head.writeUInt16LE(1, 12);
  head.writeUInt16LE(32, 14);
  const pixels = Buffer.alloc(size * size * 4);
  for (let y = 0; y < size; y++) rgba.copy(pixels, (size - 1 - y) * size * 4, y * size * 4, (y + 1) * size * 4);
  for (let i = 0; i < pixels.length; i += 4) [pixels[i], pixels[i + 2]] = [pixels[i + 2], pixels[i]];
  return Buffer.concat([head, pixels, Buffer.alloc(Math.ceil(size / 32) * 4 * size)]);
}

async function windowsIcon(win) {
  const forWindows = [];
  for (const size of [16, 20, 24, 32, 40, 48, 64, 128, 256]) {
    const d = await draw(win, size);
    forWindows.push({ size, data: size === 256 ? d.png : bitmap(d) });
  }
  const list = Buffer.alloc(6 + 16 * forWindows.length);
  list.writeUInt16LE(1, 2);
  list.writeUInt16LE(forWindows.length, 4);
  let start = list.length;
  forWindows.forEach(({ size, data }, i) => {
    const o = 6 + 16 * i;
    list[o] = list[o + 1] = size % 256; // 0 stands for 256
    list.writeUInt16LE(1, o + 4);
    list.writeUInt16LE(32, o + 6);
    list.writeUInt32LE(data.length, o + 8);
    list.writeUInt32LE(start, o + 12);
    start += data.length;
  });
  await fs.writeFile(path.join(dir, 'icon.ico'), Buffer.concat([list, ...forWindows.map((x) => x.data)]));
}

/**
 * The picture on the left of the installer's first and last page: the logo with its name, as large as on the start screen, on the dark colour of
 * logo-on-dark.svg, because its letters are light. The installer needs a BMP of exactly this size. Windows enlarges the whole window with it, text and all.
 */
async function installerPicture(win) {
  const [width, height] = [164, 314];
  const logo = withName.replace('<svg ', '<svg x="14" y="104" ');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect width="100%" height="100%" fill="#15161a"/>${logo}</svg>`;
  const { rgba } = await picture(win, svg, width, height);
  const row = Math.ceil((width * 3) / 4) * 4;
  const out = Buffer.alloc(54 + row * height);
  out.write('BM', 'latin1');
  out.writeUInt32LE(out.length, 2);
  out.writeUInt32LE(54, 10);
  out.writeUInt32LE(40, 14);
  out.writeInt32LE(width, 18);
  out.writeInt32LE(height, 22);
  out.writeUInt16LE(1, 26);
  out.writeUInt16LE(24, 28);
  // lowest row first, and blue before red
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) for (let c = 0; c < 3; c++) out[54 + (height - 1 - y) * row + x * 3 + c] = rgba[(y * width + x) * 4 + 2 - c];
  await fs.writeFile(path.join(dir, 'installerSidebar.bmp'), out);
}

// ---------------------------------------------------------------- Mac

const part = (type, data) => {
  const head = Buffer.alloc(8);
  head.write(type, 'latin1');
  head.writeUInt32BE(data.length + 8, 4);
  return Buffer.concat([head, data]);
};
const channel = (rgba, i) => Buffer.from(rgba.filter((_, k) => k % 4 === i));
/** a colour of every pixel, in runs of at most 128 that are kept as they are */
const runs = (bytes) => {
  const out = [];
  for (let i = 0; i < bytes.length; i += 128) out.push(Buffer.from([Math.min(128, bytes.length - i) - 1]), bytes.subarray(i, i + 128));
  return Buffer.concat(out);
};

async function macIcon(win) {
  const forMac = [];
  for (const [size, colours, alpha] of [[16, 'is32', 's8mk'], [32, 'il32', 'l8mk']]) {
    const { rgba } = await draw(win, size);
    forMac.push(part(colours, Buffer.concat([0, 1, 2].map((i) => runs(channel(rgba, i))))), part(alpha, channel(rgba, 3)));
  }
  // the second name of a size is for a screen with twice the pixels: ic11 is 16 points in 32 pixels
  for (const [size, ...types] of [[32, 'ic11'], [64, 'ic12'], [128, 'ic07'], [256, 'ic08', 'ic13'], [512, 'ic09', 'ic14'], [1024, 'ic10']]) {
    const { png } = await draw(win, size);
    forMac.push(...types.map((t) => part(t, png)));
  }
  await fs.writeFile(path.join(dir, 'icon.icns'), part('icns', Buffer.concat(forMac)));
}

// ---------------------------------------------------------------- everything

// not `await app.whenReady()` out here: Electron is only ready when this file has been read to its end
app.whenReady().then(async () => {
  const win = new BrowserWindow({ show: false, focusable: false, skipTaskbar: true });
  await win.loadURL('about:blank');
  await windowsIcon(win);
  await installerPicture(win);
  await macIcon(win);
  const book = normal.match(/<mask.*<\/g>/s)[0]; // 96 wide and 118 high, from 16,5
  await fs.writeFile(path.join(dir, 'logo-book.svg'), `<svg xmlns="http://www.w3.org/2000/svg" viewBox="16 5 96 118">${book}</svg>\n`);

  console.log('icon.ico, icon.icns, logo-book.svg and installerSidebar.bmp are made');
  app.exit();
}).catch((e) => {
  console.error(e);
  app.exit(1);
});
