# 评分口径（RUBRIC）

共 29 个用例：4 个旧功能回归（REG）、20 个新功能 API 用例（API）、5 个 UI 用例（UI）。全部通过为参考解达标；初始工程预期旧功能回归通过、新功能用例失败。

## 权重

| 分类 | 用例 | 分值 |
| --- | --- | --- |
| 旧功能回归 | REG-01…04、UI-01 | 各 3 分，共 15 分 |
| 登记/照片/快照 | API-05…08、UI-02…04 | 各 3 分，共 21 分 |
| 预约/任务/交接 | API-09…13、UI-05 | 各 4 分，共 24 分 |
| 匹配/置换/积分/争议/权限 | API-14…24 | 各 4 分，共 44 分 |
| 合计 | 29 项 | 104 分（按百分比归一） |

- 每个用例内部所有断言全部满足才计分；成功状态码与错误码在题面明确处精确断言（`TASK.md` 第 3.1 节），题面仅规定 2xx 的入口按用例需要的最小状态码判定；界面文案仅在 `TASK.md` 第 4 节约定处断言（状态徽标、成功提示、快照成色文案）。
- 关键必过项：REG-01…04、API-05、API-06、API-09、API-11、API-14、API-15、API-16、API-17、API-18、API-19、API-23、UI-01、UI-02。必过项任一失败即视为未达标。
- 不完整实现：初始工程通过 6/29（REG-01…04、API-24 的“无接口/无越权”部分、UI-01），得分约 18 分；不达标。
- 等价正确实现 `variants/alt` 通过 29/29；缺陷副本各自在预期用例上失败。

## AC 映射

| 需求验收标准（原文） | 对应产物与证据 |
| --- | --- |
| 1 完整题目四件套 | `TASK.md`、`workspace/`、`solution/`、`grader/`、`reports/kit.json` |
| 2 环境独立启动稳定复现 | `scripts/val-replay.mjs`、`reports/replay.json`、`reports/logs/replay-*` |
| 3 独立设计复核，覆盖功能与回归、正确性、交互 | 本目录 29 项用例、`grader/REVIEW.md`、`reports/verify.json`、`reports/logs/verify-*` |
| 4 不完整与规避不通过、不同正确实现通过 | `variants/faults/`（10 个）、`variants/alt/`、`reports/faults.json` |
| 5 来源与授权 | `rights/PROVENANCE.md`、`LICENSE`、`LICENSE-DOCS.md`、`THIRD_PARTY.md`、`dependency-licenses.json`、`scripts/val-origin.mjs`、`reports/origin.json` |