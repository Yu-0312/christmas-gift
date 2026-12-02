import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tr } from '../src/i18n.js';

const root = fileURLToPath(new URL('../', import.meta.url));
const languageLinks = '[繁體中文](README.md) · [简体中文](README.zh-CN.md)';
const filenames = [
  '開始遊玩.html', '角色工作室.html',
  '開始預覽.command', '開始預覽.bat', '開始預覽.sh',
  '先讀我.txt', '先读我.txt', '給依依的聖誕禮物.zip',
];
// Documentation wording only: code, URLs and filenames are already replaced
// by protected tokens before these regional terminology choices are applied.
const mainlandWording = [
  ['私人保存库', '私有仓库'], ['私人储存库', '私有仓库'],
  ['私人 GitHub', '私有 GitHub 仓库'], ['保存库', '仓库'], ['建置', '构建'],
  ['单档', '单文件'], ['预设', '默认'], ['压缩档', '压缩包'],
  ['本机', '本地'], ['捷径', '快捷方式'], ['终端机', '终端'],
  ['保存空间', '存储空间'], ['启动档', '启动脚本'],
];

function preserveFences(text, keep) {
  const lines = text.match(/[^\n]*\n|[^\n]+$/g) || [];
  let output = '', block = '', closing = null;
  for (const line of lines) {
    if (closing) {
      block += line;
      if (closing.test(line)) { output += keep(block); block = ''; closing = null; }
      continue;
    }
    const opening = line.match(/^ {0,3}(`{3,}|~{3,})[^\r\n]*(?:\r?\n)?$/);
    if (!opening) { output += line; continue; }
    block = line;
    closing = new RegExp(`^ {0,3}${opening[1][0]}{${opening[1].length},}[\\t ]*(?:\\r?\\n)?$`);
  }
  return output + (block ? keep(block) : '');
}

// A bracket label is translated, but its complete destination stays byte-for-
// byte intact. Balanced parentheses also cover image URLs and paths with ().
function preserveDestinations(text, keep) {
  let output = '', cursor = 0;
  while (cursor < text.length) {
    const start = text.indexOf('](', cursor);
    if (start < 0) return output + text.slice(cursor);
    let depth = 1, end = start + 2, angle = false, quote = '';
    for (; end < text.length; end++) {
      if (text[end] === '\\') { end++; continue; }
      if (angle) { if (text[end] === '>') angle = false; continue; }
      if (quote) { if (text[end] === quote) quote = ''; continue; }
      if (text[end] === '<') { angle = true; continue; }
      if ((text[end] === '"' || text[end] === "'") && /\s/.test(text[end - 1])) { quote = text[end]; continue; }
      if (text[end] === '(') depth++;
      if (text[end] === ')' && --depth === 0) break;
    }
    if (depth !== 0) return output + text.slice(cursor);
    output += text.slice(cursor, start + 1) + keep(text.slice(start + 1, end + 1));
    cursor = end + 1;
  }
  return output;
}

export function translateDocument(source, { markdown = true } = {}) {
  const protectedText = [];
  let prefix = 'GIFT_DOC_KEEP_';
  while (source.includes(prefix)) prefix += '_';
  const keep = (text) => `${prefix}${protectedText.push(text) - 1}__`;
  let text = source.replaceAll(languageLinks, () => keep(languageLinks));
  text = text.replaceAll('简体／繁體', () => keep('简体／繁體'));
  if (markdown) {
    text = preserveFences(text, keep);
    text = text.replace(/(?<!`)(`+)(?!`)([\s\S]*?)(?<!`)\1(?!`)/g, (code) => keep(code));
    text = preserveDestinations(text, keep);
    text = text.replace(/^( {0,3}\[[^\]\r\n]+\]:[\t ]*)(<[^>\r\n]+>|\S+)/gm, (_, label, url) => label + keep(url));
    text = text.replace(/<(?:https?:\/\/|mailto:)[^>\r\n]+>/g, (url) => keep(url));
  }
  // Plain text instructions also mention these filenames without code markup.
  for (const name of filenames) text = text.replaceAll(name, () => keep(name));
  let translated = tr(text, 'zh-CN');
  for (const [from, to] of mainlandWording) translated = translated.replaceAll(from, to);
  if (!markdown) translated = translated.replaceAll('README.md', 'README.zh-CN.md');
  return translated.replace(new RegExp(`${prefix}(\\d+)__`, 'g'), (_, index) => protectedText[Number(index)]);
}

export async function buildDocs() {
  for (const [from, to, markdown] of [
    ['README.md', 'README.zh-CN.md', true],
    ['先讀我.txt', '先读我.txt', false],
  ]) {
    const source = await readFile(resolve(root, from), 'utf8');
    await writeFile(resolve(root, to), translateDocument(source, { markdown }), 'utf8');
    console.log(`Generated ${to}`);
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await buildDocs();
