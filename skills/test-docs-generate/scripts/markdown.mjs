import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, extname } from 'node:path';

export const statusNames = {
  covered: '已覆盖',
  partial: '部分覆盖',
  pending: '待实现',
  skipped: '已跳过',
  review: '待核对',
};

const hash = (s) => createHash('sha256').update(s).digest('hex');
const lines = (value) => (Array.isArray(value) ? value : [value]);
const anchor = (id) => 'case-' + (/^[A-Za-z0-9_-]+$/.test(id) ? id : hash(id).slice(0, 16));

// Field values are plain text, including titles used in the Markdown table.
function text(value) {
  return value
    .trim()
    .replace(/\s*\r?\n\s*/g, ' ')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replace(/[\\\x60*_[\]|]/g, '\\$&');
}

function block(label, value, numbered = false) {
  if (!value) return '';
  const entries = lines(value);
  if (!numbered && entries.length === 1) return '**' + label + '**　' + text(entries[0]);
  const list = entries.map((item, i) => (numbered ? i + 1 + '. ' : '- ') + text(item));
  return '**' + label + '**\n\n' + list.join('\n');
}

function markdown(doc, filename) {
  if (doc.tableOnly) {
    const rows = doc.cases.map(({ id, title }) => '| ' + text(id) + ' | ' + text(title) + ' |');
    return ['| 编号 | 场景 |', '| --- | --- |', ...rows].join('\n') + '\n';
  }
  const counts = Object.entries(statusNames).flatMap(([state, name]) => {
    const n = doc.cases.filter((c) => c.status === state).length;
    return n ? [name + ' ' + n] : [];
  });
  const summary = ['**' + doc.cases.length + ' 个场景**', ...counts].join(' · ');
  const index = ['| 编号 | 场景 | 覆盖状态 |', '| --- | --- | --- |'];
  const groups = new Map();
  for (const item of doc.cases) {
    const link = '[' + text(item.id) + '](#' + anchor(item.id) + ')';
    index.push('| ' + link + ' | ' + text(item.title) + ' | ' + statusNames[item.status] + ' |');
    const feature = item.feature || '场景详情';
    if (!groups.has(feature)) groups.set(feature, []);
    groups.get(feature).push(item);
  }
  const parts = [
    '# ' + text(doc.module) + '测试用例',
    summary,
    index.join('\n'),
    block('公共前置条件', doc.setup),
  ];
  for (const [feature, cases] of groups) {
    parts.push('## ' + text(feature));
    for (const item of cases) {
      parts.push(
        '<a id="' + anchor(item.id) + '"></a>',
        '### ' + text(item.id) + '　' + text(item.title) + '（' + statusNames[item.status] + '）',
        block(item.status === 'skipped' ? '跳过原因' : '待核对原因', item.reason),
        block('前置条件', item.given),
        block('操作步骤', item.when, true),
        block('预期结果', item.then),
        block('结果复查', item.verify),
        block('还需验证', item.gap),
      );
    }
  }
  parts.push(
    '---',
    '覆盖状态根据测试代码中的断言统计。更新场景请编辑 [YAML 源文件](./' +
      encodeURIComponent(filename) +
      ')。',
  );
  return parts.filter(Boolean).join('\n\n') + '\n';
}

export function render(file, doc, checkOnly) {
  if (!/^\.ya?ml$/i.test(extname(file))) throw new Error('输入文件需要 .yaml 或 .yml 扩展名');
  const path = file.slice(0, -extname(file).length) + '.md';
  const body = markdown(doc, basename(file));
  const next = body + '\n<!-- test-docs-generate ' + hash(body) + ' -->\n';
  const previous = existsSync(path) ? readFileSync(path, 'utf8').replaceAll('\r\n', '\n') : null;
  if (previous === next) return { path, updated: false };
  if (checkOnly) throw new Error(path + ' 缺失或与 YAML 不同步');
  if (previous !== null) {
    // Keep handwritten documents and edits intact, even after a YAML change.
    const stamp = /\n<!-- test-docs-generate ([a-f0-9]{64}) -->\n$/.exec(previous);
    if (!stamp || stamp[1] !== hash(previous.slice(0, stamp.index))) {
      throw new Error(path + ' 包含手写内容，已保留。先将差异合入 YAML 并备份原文，再重新生成。');
    }
  }
  writeFileSync(path, next, { flag: previous === null ? 'wx' : 'w' });
  return { path, updated: true };
}
