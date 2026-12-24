# test-docs-generate

按业务模块维护 E2E 用例。每个模块包含全部场景，默认输出两种格式，共用场景编号。

| 格式 | 默认路径 | 用途 |
| --- | --- | --- |
| [Markdown 示例](skills/test-docs-generate/references/标签管理.md) | `docs/tests/标签管理.md` | 查看覆盖情况，按编号跳转到操作、预期和待补断言 |
| [YAML 示例](skills/test-docs-generate/references/标签管理.yaml) | `docs/tests/标签管理.yaml` | 按 ID 读取场景，定位已有测试，生成或补齐 E2E 代码 |

更新时只需维护 YAML。技能会重新生成 Markdown 并检查两份内容是否一致。覆盖状态反映测试代码里已有的断言，运行结果单独报告。

可一次检查整个 `docs/tests` 目录，找出两种格式不同步、编号重复或测试已改名的场景。参数化标题和运行时跳过条件单列核对。已有的单元和脚本测试可一起检查，覆盖情况分别统计。

## 使用

> 用 `$test-docs-generate` 同步角色管理的 E2E，结合需求找出缺失的场景和断言，生成 Markdown 和 YAML。

> 用 `$test-docs-generate` 查看标签管理已经覆盖了哪些场景，还有哪些缺口。

> 用 `$test-docs-generate` 核对 docs/tests 里的测试定位，列出失效的场景编号和未关联的 E2E 测试。

> 用 `$test-docs-generate` 新增场景「取消改名后保留旧名称」，先记录用例。

> 用 `$test-docs-generate` 把 TAG-003 转成 Playwright 测试，复用现有 helper，并同步用例状态。

## 本地安装

在本项目根目录运行 `npx skills add .`。需要单独生成 Markdown 或校验两种格式时，可使用[场景维护命令](skills/test-docs-generate/references/commands.md)。
