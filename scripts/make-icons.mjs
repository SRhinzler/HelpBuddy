import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import pngToIco from 'png-to-ico';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const svg = fs.readFileSync(path.join(root, 'public', 'logo.svg'));
const buildDir = path.join(root, 'build');
fs.mkdirSync(buildDir, { recursive: true });

const sizes = [16, 24, 32, 48, 64, 128, 256];
const pngPaths = [];
for (const size of sizes) {
  const output = path.join(buildDir, `icon-${size}.png`);
  await sharp(svg, { density: 384 }).resize(size, size).png().toFile(output);
  pngPaths.push(output);
}

await sharp(svg, { density: 384 }).resize(512, 512).png().toFile(path.join(buildDir, 'icon.png'));

let ico;
try {
  ico = await pngToIco(pngPaths);
} catch (error) {
  ico = await pngToIco(pngPaths.slice().reverse());
  if (!ico) throw error;
}
fs.writeFileSync(path.join(buildDir, 'icon.ico'), ico);
console.log('Created build/icon.ico and build/icon.png');
