# test-docs-generate

按业务模块设计和维护 E2E 用例。直接询问用例时，回答用一张「序号、测试内容、断言」表，每个场景一行。生成文档时，每个模块维护一份 YAML 和一份同名 Markdown。

| 格式 | 默认路径 | 用途 |
| --- | --- | --- |
| [Markdown 示例](skills/test-docs-generate/references/标签管理.md) | `docs/tests/标签管理.md` | 从场景目录跳转到详情，按编号逐步操作并核对结果 |
| [YAML 示例](skills/test-docs-generate/references/标签管理.yaml) | `docs/tests/标签管理.yaml` | 按编号读取操作、断言和复查方式，定位或补齐 E2E 代码 |

设计新增表单时，依次考虑必填校验、最小新增、完整新增、重名、弹窗重置、超长校验和极限长度，再补业务特例。只选适用场景，同类字段合并验证。新建或整体重排的一组用例从 `0001` 连续编号，日常同步保留原编号。

更新时只维护 YAML。`when` 按执行顺序写成列表，每个动作单列一步。Markdown 默认在「操作步骤」下自动编号，随后列出预期结果和复查内容。只需编号和场景两列时设置 `tableOnly: true`。

已核实覆盖的场景用 `tests` 关联测试，待实现的场景用 `target` 指定文件。仅部分覆盖、跳过或待核对时显式写 `status`。运行结果单独报告。

可一次检查整个 `docs/tests` 目录，找出两种格式不同步、编号重复或测试已改名的场景。参数化标题和运行时跳过条件单列核对。已有的单元和脚本测试可一起检查，覆盖情况分别统计。

## 使用

> 用 `$test-docs-generate` 给我评估任务新增的用例和断言。

> 用 `$test-docs-generate` 同步角色管理的 E2E，结合需求找出缺失的场景和断言，生成 Markdown 和 YAML。

> 用 `$test-docs-generate` 查看标签管理已经覆盖了哪些场景，还有哪些缺口。

> 用 `$test-docs-generate` 核对 docs/tests 里的测试定位，列出失效的场景编号和未关联的 E2E 测试。

> 用 `$test-docs-generate` 新增场景「取消改名后保留旧名称」，先记录用例。

> 用 `$test-docs-generate` 把 TAG-0008 转成 Playwright 测试，复用现有 helper，并同步用例。

## 本地安装

在本项目根目录运行 `npx skills add .`。需要单独生成 Markdown 或校验两种格式时，可使用[场景维护命令](skills/test-docs-generate/references/commands.md)。
