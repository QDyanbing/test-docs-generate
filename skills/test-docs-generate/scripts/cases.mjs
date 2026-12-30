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

function filesIn(input, pattern) {
  if (!statSync(input).isDirectory()) return [pathOf(input)];
  return readdirSync(input, { withFileTypes: true }).flatMap((entry) => {
    const path = resolve(input, entry.name);
    if (entry.isDirectory() && !['node_modules', '.git'].includes(entry.name))
      return filesIn(path, pattern);
    return entry.isFile() && pattern.test(entry.name) ? [pathOf(path)] : [];
  });
}

const specsIn = (input) => filesIn(input, /\.(spec|test)\.[cm]?[jt]sx?$/);

function scan(files) {
  const ts = project('typescript');
  const records = [];
  for (const file of [...new Set(files)].sort()) {
    const source = ts.createSourceFile(file, read(file), ts.ScriptTarget.Latest);
    if (source.parseDiagnostics.length) throw new Error('无法解析 ' + file);
    function hasRuntimeSkip(node) {
      if (ts.isCallExpression(node) && /^test\.(skip|fixme)$/.test(node.expression.getText(source)))
        return true;
      return ts.forEachChild(node, hasRuntimeSkip);
    }
    function visit(node, groups = [], skipped = false, parameterized = false) {
      const walk = (child) => visit(child, groups, skipped, parameterized);
      if (!ts.isCallExpression(node)) return ts.forEachChild(node, walk);
      // Treat each table or loop as one declaration. Never evaluate the input data.
      const callee = node.expression;
      const each =
        ts.isCallExpression(callee) &&
        ts.isPropertyAccessExpression(callee.expression) &&
        callee.expression.name.text === 'each';
      const method = (each ? callee.expression.expression : callee).getText(source);
      const group =
        /^(?:test\.)?describe(?:\.(?:serial|parallel))?(?:\.(?:only|skip|fixme))?$/.test(method);
      const test = /^(?:test|it)(?:\.(?:only|skip|fixme|fail))?$/.test(method);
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
        return visit(title, groups, disabled, parameterized);
      }
      const template = title && ts.isTemplateExpression(title);
      if (!title || (!template && !ts.isStringLiteralLike(title)) || node.arguments.length < 2) {
        console.error('需人工核对动态标题或条件修饰符 ' + file + ':' + line);
        return;
      }
      const names = [...groups, template ? title.getText(source).slice(1, -1) : title.text];
      const variants = parameterized || template || each;
      if (group) return visit(callback, names, disabled, variants);
      const record = { ref: file + '#' + names.join(' › '), line, skipped: disabled };
      if (variants) record.parameterized = true;
      if (hasRuntimeSkip(callback)) record.runtimeSkip = true;
      records.push(record);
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
  if (doc.tableOnly !== undefined && typeof doc.tableOnly !== 'boolean')
    throw new Error('tableOnly 需要布尔值');
  if (doc.setup !== undefined && !isSteps(doc.setup))
    throw new Error('setup 需要文本或非空文本列表');
  const ids = new Set();
  for (const item of doc.cases) {
    if (item.status === undefined) item.status = item.target === undefined ? 'covered' : 'pending';
    if (item.status === 'pending' && item.tests === undefined) item.tests = [];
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

function check(input, scope) {
  const directory = statSync(input).isDirectory();
  const sources = filesIn(input, /\.ya?ml$/i).sort();
  if (!sources.length) throw new Error(input + ' 下没有 YAML 用例');
  const docs = sources.map((file) => {
    try {
      return { file, doc: load(file) };
    } catch (error) {
      throw new Error(file + ' ' + error.message);
    }
  });
  const files = new Set(scope.flatMap(specsIn));
  const cases = docs.flatMap(({ doc }) => doc.cases);
  const refs = new Set(cases.flatMap((item) => item.tests));
  const paths = [...refs].map((ref) => ref.split('#')[0]);
  const tests = scan([...files, ...paths.filter((path) => existsSync(path))]);
  const byRef = new Map();
  for (const test of tests) {
    if (!byRef.has(test.ref)) byRef.set(test.ref, []);
    byRef.get(test.ref).push(test);
  }
  const issues = [];
  const ids = new Map();
  for (const { file, doc } of docs) {
    if (directory) {
      try {
        render(file, doc, true);
      } catch (error) {
        issues.push({ file, message: error.message });
      }
    }
    for (const { id, status, tests: links } of doc.cases) {
      if (ids.has(id)) issues.push({ file, id, duplicateOf: ids.get(id) });
      ids.set(id, file);
      const matched = [];
      for (const ref of links) {
        const found = byRef.get(ref) || [];
        if (found.length !== 1) issues.push({ file, id, ref, matches: found.length });
        else matched.push(found[0]);
      }
      if (!matched.length || matched.length !== links.length || status === 'review') continue;
      const allSkipped = matched.every((test) => test.skipped);
      if ((status === 'skipped') !== allSkipped) issues.push({ file, id, status, allSkipped });
    }
  }
  const unmapped = tests.filter((test) => files.has(test.ref.split('#')[0]) && !refs.has(test.ref));
  const manual = tests.filter((t) => refs.has(t.ref) && (t.parameterized || t.runtimeSkip));
  const summary = directory ? { modules: docs.length } : { module: docs[0].doc.module };
  output({ ...summary, cases: cases.length, references: refs.size, issues, unmapped, manual });
  if (issues.length || unmapped.length) process.exitCode = 1;
}

function main([command, file, ...args]) {
  if (command === 'scan') {
    scan([file || 'e2e', ...args].flatMap(specsIn)).forEach(output);
    return;
  }
  if (!['list', 'show', 'check', 'render'].includes(command) || !file) {
    throw new Error(
      'cases.mjs scan [spec...] | list <yaml> | show <yaml> <id> | check <yaml|dir> [spec...] | render <yaml> [--check]',
    );
  }
  if (command === 'check') return check(file, args);
  const doc = load(file);
  if (command === 'render') {
    if (args.length > 1 || (args.length && args[0] !== '--check')) {
      throw new Error('cases.mjs render <yaml> [--check]');
    }
    return output(render(file, doc, args[0] === '--check'));
  }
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
