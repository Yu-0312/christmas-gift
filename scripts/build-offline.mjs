import { build } from 'vite';
import { readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const dataURL = async (path, mime) => `data:${mime};base64,${(await readFile(resolve(root, 'public', path))).toString('base64')}`;
const resources = { manifest: JSON.parse(await readFile(resolve(root, 'public/assets.json'), 'utf8')) };
for (const name of ['day', 'night', 'bump_roughness_clouds']) {
  const path = `textures/earth/earth_${name}_4096.jpg`;
  resources[path] = await dataURL(path, 'image/jpeg');
}
const font = await dataURL('fonts/GreatVibes-Regular.ttf', 'font/ttf');
const fontLicense = await readFile(resolve(root, 'public/fonts/OFL.txt'), 'utf8');
const editions = [
  { template: 'index.html', entry: 'src/main.js', output: '開始遊玩.html' },
  { template: 'model-studio.html', entry: 'src/model-studio.js', output: '角色工作室.html' },
];

for (const edition of editions) {
  const result = await build({
    configFile: false, root, publicDir: false, logLevel: 'warn',
    define: { __GIFT_ASSETS__: JSON.stringify(resources) },
    build: {
      target: 'es2022', write: false, minify: true,
      lib: { entry: resolve(root, edition.entry), name: 'YiyiChristmasGift', formats: ['iife'] },
    },
  });
  const outputs = (Array.isArray(result) ? result : [result]).flatMap((r) => r.output);
  const chunks = outputs.filter((item) => item.type === 'chunk');
  if (chunks.length !== 1 || chunks[0].imports.length || chunks[0].dynamicImports.length) {
    throw new Error(`${edition.output}: expected one self-contained JavaScript bundle`);
  }
  const js = chunks[0].code.replace(/<\/script/gi, '<\\/script');
  let html = await readFile(resolve(root, edition.template), 'utf8');
  html = html.replace('/fonts/GreatVibes-Regular.ttf', font)
    .replace('href="./"', 'href="./開始遊玩.html"')
    .replace(/<script type="module" src="[^"]+"><\/script>/, () => `<script>${js}</script>`);
  html = html.replace('</head>', `<!-- Bundled font license:\n${fontLicense.replaceAll('--', '—')}\n-->\n</head>`);
  if (/<script[^>]+src=|<link[^>]+rel="(?:modulepreload|stylesheet)"|https:\/\/fonts\./i.test(html)) {
    throw new Error(`${edition.output}: unresolved runtime resource`);
  }
  await writeFile(resolve(root, edition.output), html);
  console.log(`${edition.output}: ${(Buffer.byteLength(html) / 1048576).toFixed(2)} MiB, self-contained`);
}
