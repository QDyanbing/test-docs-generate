# E2E 场景维护命令

在目标项目根目录运行。将 `tool` 设为当前技能的 `scripts/cases.mjs` 绝对路径。脚本不加载测试配置或执行测试。

## 生成并核对 Markdown

```bash
tool="$HOME/.codex/skills/test-docs-generate/scripts/cases.mjs"
node "$tool" render docs/tests/标签管理.yaml
node "$tool" render docs/tests/标签管理.yaml --check
```

- `render` 校验 YAML，在同一目录生成同名 Markdown。内容一致时不重复写入。手写文件或手动改过的生成稿会被保留，先核对差异并保留用户修改。
- `render --check` 只读比对。Markdown 缺失或内容不同会返回非零退出码。可在提交前或 CI 中使用。
- 读取 YAML 优先使用目标项目已安装的 Node.js `yaml` 包，没有时尝试 Ruby 标准库的安全解析器。编号、数字形式的输入值和易被解析成布尔值的文本使用引号。

## 从测试代码盘点和定位场景

```bash
node "$tool" scan e2e
node "$tool" list docs/tests/标签管理.yaml
node "$tool" show docs/tests/标签管理.yaml TAG-003
node "$tool" check docs/tests/标签管理.yaml e2e/tag
```

- `scan` 使用 TypeScript 语法树读取一个或多个目录或文件，默认扫描 `e2e`。每行输出一条声明的 `ref`、行号和静态跳过标记。复制 `ref` 到 `tests`，用行号定位断言。
- `list` 输出各状态场景数、去重定位数及每个场景的 ID、标题、状态和缺口。
- `show` 只返回指定场景和模块公共设置。写代码时还需对照目标文件和相关 helper。
- `check` 校验文档字段、测试定位和静态跳过标记。附加目录或文件时，另列出该范围内没有关联的测试声明。混合多个模块的 spec 应先按业务判断归属。出现错误或未关联项时退出码为 1，脚本不修改文件。

`scan` 和 `check` 使用目标项目的 `typescript` 包，识别常规 `test()`、`test.describe()`、`test.skip()` 和 `test.fixme()` 等字面量声明。动态标题、循环展开、别名、运行时跳过、项目过滤和实际断言均需另读源码核实。静态检查通过只表示所检查的定位一致。
