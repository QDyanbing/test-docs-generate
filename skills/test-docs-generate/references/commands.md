# E2E 场景维护命令

在目标项目根目录运行。将 `tool` 设为当前技能的 `scripts/cases.mjs` 绝对路径。脚本不加载测试配置或执行测试。

## 生成并核对 Markdown

```bash
tool="$HOME/.codex/skills/test-docs-generate/scripts/cases.mjs"
node "$tool" render docs/tests/标签管理.yaml
node "$tool" render docs/tests/标签管理.yaml --check
```

- 省略 YAML 顶层的 `tableOnly` 即可生成详细版。新建文档或需要展示操作步骤、断言时默认用详细版。仅需「编号、场景」两列时设置 `tableOnly: true`。
- `when` 按执行顺序写成 YAML 列表，每个动作单列一项，只有一步也用列表。详细版在「操作步骤」下自动编号。脚本仍可读取旧版单句，但会将整句显示为一步。
- `then`、`verify` 和 `gap` 分别渲染为「预期结果」「结果复查」「还需验证」。有多条时逐条写成 YAML 列表。脚本会按列表分行，不会自动拆分一句话里的多个预期。
- `render` 校验 YAML，在同一目录生成同名 Markdown。内容一致时不重复写入。保留末尾的校验标记，用于识别手工修改。手写文件或手动改过的生成稿会被保留，先核对差异并保留用户修改。
- `render --check` 只读比对。Markdown 缺失或内容不同会返回非零退出码。可在提交前或 CI 中使用。
- 读取 YAML 优先使用目标项目已安装的 Node.js `yaml` 包，没有时尝试 Ruby 标准库的安全解析器。编号、数字形式的输入值和易被解析成布尔值的文本使用引号。

## 从测试代码盘点和定位场景

```bash
node "$tool" scan e2e
node "$tool" list docs/tests/标签管理.yaml
node "$tool" show docs/tests/标签管理.yaml TAG-0008
node "$tool" check docs/tests/标签管理.yaml e2e/tag
node "$tool" check docs/tests
node "$tool" check docs/tests e2e
```

- `scan` 使用 TypeScript 语法树读取一个或多个目录或文件，默认扫描 `e2e`。每行输出一条声明的 `ref`、行号和静态跳过标记。复制 `ref` 到 `tests`，用行号定位断言。
- `list` 输出各状态场景数、去重定位数及每个场景的 ID、标题、状态和缺口。省略 `status` 时，已关联 `tests` 的场景按 `covered` 读取，只有 `target` 的场景按 `pending` 读取。部分覆盖、跳过、待核对须显式指定状态。
- `show` 只返回指定场景和模块公共设置。写代码时还需对照目标文件和相关 helper。
- `check 文件` 校验 YAML 字段、测试定位和静态跳过标记。同名 Markdown 用 `render --check` 单独核对。
- `check 目录` 递归检查该目录内的 `.yaml` 和 `.yml`，包括已有的 `unit/` 和 `scripts/`。同时核对每份 Markdown 和跨文件重复 ID。多个场景引用同一声明时只计一次。
- 附加测试目录或文件时，`unmapped` 列出该范围内未关联的声明。跨模块共享 spec 时，用整个用例目录核对归属。未指定测试范围时只查已有引用。

`scan` 和 `check` 使用目标项目的 `typescript` 包，识别 `test`、`it`、`describe`、`test.describe` 及常用修饰符。标题模板和 `.each(...)` 按源码中的一条声明记录，保留 `${status}`、`%i` 等占位符。静态跳过标为 `skipped`，测试体中调用 `test.skip` 或 `test.fixme` 时标为 `runtimeSkip`。

`check` 不改文件。`issues` 或 `unmapped` 非空时退出码为 1。`manual` 单列已关联的参数化声明和运行时跳过条件，单独出现不报错。另读源码核对参数组合、别名、条件分支、项目过滤和实际断言。无法解析的动态标题会在标准错误中提示。

若已有 YAML 使用展开后的标题，静态扫描可能无法匹配模板。用已有测试清单逐项核对文件路径、分组和完整标题，再检查对应源码中的输入和断言。仅凭标题相似或静态未命中，不能判定已覆盖或缺少测试。
