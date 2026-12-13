// 文本类文件预览：类型判定 + 内容抓取（UTF-8/GBK 降级 + 二进制探测）。
// 纯前端实现：fetch 现有下载接口（?token= 查询参数鉴权），后端零改动。

/** ≤ 该体积点击直接预览；超过则提示后直接下载（不弹窗） */
export const TEXT_PREVIEW_AUTO_MAX = 512 * 1024;

// 扩展名 → highlight.js 语言名。未列出的扩展名走 highlightAuto 自动检测。
const EXT_LANG: Record<string, string> = {
  // 纯文本
  txt: 'plaintext', text: 'plaintext', log: 'plaintext',
  // 数据
  json: 'json', jsonl: 'json', ndjson: 'json', geojson: 'json',
  // 标记 / 文档（按代码高亮展示原文，不渲染 HTML）
  md: 'markdown', markdown: 'markdown', mdx: 'markdown',
  html: 'xml', htm: 'xml', xml: 'xml', xhtml: 'xml', svg: 'xml', vue: 'xml',
  css: 'css', scss: 'scss', less: 'less',
  // 脚本 / 语言
  js: 'javascript', mjs: 'javascript', cjs: 'javascript', jsx: 'javascript',
  ts: 'typescript', tsx: 'typescript', mts: 'typescript', cts: 'typescript',
  py: 'python', pyw: 'python', rb: 'ruby', php: 'php', pl: 'perl', pm: 'perl',
  go: 'go', rs: 'rust', java: 'java', kt: 'kotlin', kts: 'kotlin', swift: 'swift',
  c: 'c', h: 'c', cpp: 'cpp', cc: 'cpp', cxx: 'cpp', hpp: 'cpp', hh: 'cpp', hxx: 'cpp',
  cs: 'csharp', scala: 'scala', dart: 'dart', lua: 'lua', jl: 'julia', ex: 'elixir',
  sh: 'bash', bash: 'bash', zsh: 'bash', fish: 'shell',
  bat: 'dos', cmd: 'dos', ps1: 'dos',
  sql: 'sql', r: 'r', groovy: 'groovy', gradle: 'gradle', vim: 'vim',
  yaml: 'yaml', yml: 'yaml', toml: 'ini', ini: 'ini', conf: 'ini', cfg: 'ini', properties: 'ini', env: 'ini',
  diff: 'diff', patch: 'diff', dockerfile: 'dockerfile', makefile: 'makefile',
};

// 无扩展名也按文本对待的常见文件名（小写）
const TEXT_BASENAMES = new Set([
  'dockerfile', 'makefile', 'rakefile', 'gemfile', 'procfile', 'vagrantfile',
  '.gitignore', '.gitattributes', '.gitmodules', '.env', '.editorconfig',
  '.npmrc', '.nvmrc', '.babelrc', '.prettierrc', '.dockerignore',
  'license', 'readme', 'changelog', 'contributing', 'authors', 'notice',
]);

/** 是否按"可预览文本"对待（无扩展名返回 true，由抓取阶段的二进制检测兜底） */
export function isTextLikeName(name: string): boolean {
  const base = (name.toLowerCase().split(/[\\/]/).pop() || '').trim();
  if (!base) return false;
  if (TEXT_BASENAMES.has(base)) return true;
  const dot = base.lastIndexOf('.');
  if (dot < 0) return true;
  const ext = base.slice(dot + 1);
  return ext in EXT_LANG || TEXT_BASENAMES.has(ext);
}

/** PDF：交给浏览器自带阅读器（桌面端弹窗内嵌 iframe / 移动端新标签页），不走文本预览 */
export function isPdfFile(name: string): boolean {
  const i = name.lastIndexOf('.');
  return i >= 0 && name.slice(i + 1).toLowerCase() === 'pdf';
}

/** 主输入为触摸的设备（手机/平板）：iOS Safari 对 iframe 内嵌 PDF 支持差，改用新标签页原生阅读器 */
export function isCoarsePointer(): boolean {
  return typeof window !== 'undefined'
    && typeof window.matchMedia === 'function'
    && window.matchMedia('(pointer: coarse)').matches;
}

/** 扩展名推断的 hljs 语言；plaintext 表示纯文本；null 表示交给自动检测 */
export function hljsLanguageFor(name: string): string | null {
  const base = (name.toLowerCase().split(/[\\/]/).pop() || '').trim();
  if (TEXT_BASENAMES.has(base)) return EXT_LANG[base] || null;
  const dot = base.lastIndexOf('.');
  if (dot < 0) return null;
  return EXT_LANG[base.slice(dot + 1)] || null;
}

export type TextContent =
  | { binary: false; text: string; lang: string | null }
  | { binary: true };

/**
 * 抓取并解码文件内容：
 * - 前 8KB 出现 NUL 字节 → 判定二进制（伪装成 .txt 的可执行文件等）；
 * - UTF-8 解码后替换符比例过高 → 降级 GBK（老 Windows 记事本中文文本）。
 */
export async function fetchTextContent(url: string, filename: string): Promise<TextContent> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`读取文件失败（HTTP ${res.status}）`);
  const buf = await res.arrayBuffer();
  const head = new Uint8Array(buf.slice(0, 8192));
  if (head.includes(0)) return { binary: true };

  let text = new TextDecoder('utf-8', { fatal: false }).decode(buf);
  const bad = (text.match(/\uFFFD/g) || []).length;
  if (bad > 0 && bad / Math.max(1, text.length) > 0.01) {
    try {
      const gbk = new TextDecoder('gbk').decode(buf);
      if ((gbk.match(/\uFFFD/g) || []).length < bad) text = gbk;
    } catch (_) {
      /* 浏览器不支持 GBK 则保持 UTF-8 结果 */
    }
  }
  return { binary: false, text, lang: hljsLanguageFor(filename) };
}

/** 程序化触发下载（保留既有 <a download> 行为） */
export function triggerDownload(url: string, filename: string): void {
  const a = document.createElement('a');
  a.href = url;
  a.download = filename || '';
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
}
