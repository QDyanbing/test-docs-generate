import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { relative, resolve, sep } from 'node:path';
import { render, statusNames } from './markdown.mjs';

// Resolve parsers from the target project. Never import its specs, fixtures or config.
const project = createRequire(resolve('package.json'));
const read = (file) => readFileSync(file, 'utf8');
const pathOf = (file) => relative(process.cwd(), resolve(file)).split(sep).join('/');
const output = (value) => console.log(JSON.stringify(value));
const states = Object.keys(statusNames);

function filesIn(input) {
  if (!statSync(input).isDirectory()) return [pathOf(input)];
  return readdirSync(input, { withFileTypes: true }).flatMap((entry) => {
    const path = resolve(input, entry.name);
    if (entry.isDirectory() && !['node_modules', '.git'].includes(entry.name)) return filesIn(path);
    return entry.isFile() && /\.(spec|test)\.[cm]?[jt]sx?$/.test(entry.name) ? [pathOf(path)] : [];
  });
}

function scan(files) {
  const ts = project('typescript');
  const records = [];
  for (const file of [...new Set(files)].sort()) {
    const source = ts.createSourceFile(file, read(file), ts.ScriptTarget.Latest);
    if (source.parseDiagnostics.length) throw new Error('无法解析 ' + file);
    function visit(node, groups = [], skipped = false) {
      const walk = (child) => visit(child, groups, skipped);
      if (!ts.isCallExpression(node)) return ts.forEachChild(node, walk);
      const method = node.expression.getText(source);
      const group = /^test\.describe(?:\.(?:serial|parallel))?(?:\.(?:only|skip|fixme))?$/.test(
        method,
      );
      const test = /^test(?:\.(?:only|skip|fixme|fail))?$/.test(method);
      if (!group && !test) return ts.forEachChild(node, walk);
      const title = node.arguments[0];
      const callback = node.arguments.at(-1);
      const line = source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1;
      const disabled = skipped || /\.(skip|fixme)$/.test(method);
      if (
        group &&
        node.arguments.length === 1 &&
        title &&
        (ts.isArrowFunction(title) || ts.isFunctionExpression(title))
      ) {
        return visit(title, groups, disabled);
      }
      if (!title || !ts.isStringLiteralLike(title) || node.arguments.length < 2) {
        console.error('需人工核对动态标题或条件修饰符 ' + file + ':' + line);
        return;
      }
      const names = [...groups, title.text];
      if (group) return visit(callback, names, disabled);
      records.push({ ref: file + '#' + names.join(' › '), line, skipped: disabled });
    }
    visit(source);
  }
  return records;
}

function parseYaml(input) {
  try {
    return project('yaml').parse(input);
  } catch (error) {
    if (error.code !== 'MODULE_NOT_FOUND') throw error;
  }
  // A documentation-only workspace may not have a Node dependency tree.
  const parser = 'puts JSON.generate(YAML.safe_load(STDIN.read))';
  try {
    return JSON.parse(
      execFileSync('ruby', ['-W0', '-ryaml', '-rjson', '-e', parser], {
        input,
        encoding: 'utf8',
        maxBuffer: 16 * 1024 * 1024,
      }),
    );
  } catch (error) {
    if (error.code === 'ENOENT') throw new Error('读取用例需要项目的 yaml 包或 Ruby 标准库');
    throw error;
  }
}

const isText = (v) => typeof v === 'string' && v.trim().length > 0;
const isSteps = (v) => isText(v) || (Array.isArray(v) && v.length > 0 && v.every(isText));

function load(file) {
  const doc = parseYaml(read(file));
  if (!isText(doc?.module) || !Array.isArray(doc.cases)) throw new Error('缺少 module 或 cases');
  if (doc.setup !== undefined && !isSteps(doc.setup))
    throw new Error('setup 需要文本或非空文本列表');
  const ids = new Set();
  for (const item of doc.cases) {
    const { id, status, tests } = item;
    const fail = (message) => {
      throw new Error((id || '未知 ID') + ' ' + message);
    };
    if (ids.has(id)) fail('ID 重复');
    ids.add(id);
    if (!states.includes(status)) fail('未知状态');
    const required = ['id', 'title'];
    if (item.feature !== undefined) required.push('feature');
    if (status === 'pending') required.push('target');
    if (status === 'skipped' || status === 'review') required.push('reason');
    for (const key of required) {
      if (!isText(item[key])) fail('缺少字符串字段 ' + key);
    }
    const steps = ['given', 'when', 'then'];
    if (item.verify !== undefined) steps.push('verify');
    if (status === 'partial' || item.gap !== undefined) steps.push('gap');
    for (const key of steps) {
      if (!isSteps(item[key])) fail(key + ' 需要文本或非空文本列表');
    }
    if (
      !Array.isArray(tests) ||
      tests.some((ref) => typeof ref !== 'string' || !/^.+?#.+/.test(ref))
    ) {
      fail('tests 必须是路径#标题数组');
    }
    if (status === 'pending' && tests.length) fail('pending 不能关联已实现的测试');
    if (!tests.length && !['pending', 'review'].includes(status)) fail('缺少测试定位');
    if (status === 'covered' && item.gap) fail('仍有未解决的 gap');
  }
  return doc;
}

function check(doc, scope) {
  const files = new Set(scope.flatMap(filesIn));
  const refs = new Set(doc.cases.flatMap((item) => item.tests));
  const paths = [...refs].map((ref) => ref.split('#')[0]);
  const tests = scan([...files, ...paths.filter((path) => existsSync(path))]);
  const issues = [];
  for (const item of doc.cases) {
    const matched = [];
    for (const ref of item.tests) {
      const found = tests.filter((test) => test.ref === ref);
      if (found.length !== 1) issues.push({ id: item.id, ref, matches: found.length });
      else matched.push(found[0]);
    }
    if (!matched.length || item.status === 'review') continue;
    const allSkipped = matched.every((test) => test.skipped);
    if ((item.status === 'skipped') !== allSkipped) {
      issues.push({ id: item.id, status: item.status, allSkipped });
    }
  }
  const unmapped = tests.filter((test) => files.has(test.ref.split('#')[0]) && !refs.has(test.ref));
  output({ module: doc.module, cases: doc.cases.length, references: refs.size, issues, unmapped });
  if (issues.length || unmapped.length) process.exitCode = 1;
}

function main([command, file, ...args]) {
  if (command === 'scan') {
    scan([file || 'e2e', ...args].flatMap(filesIn)).forEach(output);
    return;
  }
  if (!['list', 'show', 'check', 'render'].includes(command) || !file) {
    throw new Error(
      'cases.mjs scan [spec...] | list <yaml> | show <yaml> <id> | check <yaml> [spec...] | render <yaml> [--check]',
    );
  }
  const doc = load(file);
  if (command === 'render') {
    if (args.length > 1 || (args.length && args[0] !== '--check')) {
      throw new Error('cases.mjs render <yaml> [--check]');
    }
    return output(render(file, doc, args[0] === '--check'));
  }
  if (command === 'check') return check(doc, args);
  const { cases, ...context } = doc;
  if (command === 'show') {
    const item = cases.find(({ id }) => id === args[0]);
    if (!item) throw new Error('未找到场景 ' + args[0]);
    output({ ...context, case: item });
    return;
  }
  const counts = Object.fromEntries(
    states.map((state) => [state, cases.filter((c) => c.status === state).length]),
  );
  output({
    module: context.module,
    counts,
    references: new Set(cases.flatMap((c) => c.tests)).size,
  });
  cases.forEach(({ id, title, status, gap, reason }) => output({ id, status, title, gap, reason }));
}

try {
  main(process.argv.slice(2));
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
