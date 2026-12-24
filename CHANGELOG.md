# Changelog

All notable changes to this project will be documented in this file.

## 2026-12-24

### 2026-12-24 18:50 (UTC+8)
- **修改文件**：`docs/ai-collaboration-retrospective-2026.md`（新增）
- **变更类型**：新增
- **变更描述**：AI 协作全量复盘（2026-09~12，脱敏版）——121 个会话/1276 条用户消息全量抽取，六类错误模式（环境搞错≥10、视觉事故 8 项目、声称未完成≥7、事实幻觉≥13、权限滥用≥5、过度工具化）与 18 条规则教学溯源；第 0 根因=规则持久化机制缺失，对策=长期记忆+交付流水线。已按 12-23 全库脱敏标准处理：无公司系统名/地址/群 ID/人名/单号
- **影响范围**：仅新增个人方法论文档，不影响任何现有页面与功能
- **关联请求**："全部复盘 我说的不清楚吗""本次全量复盘报告要沉淀为文档吗"→推 GitHub
- **Commit**：`016c926` - docs: 新增 AI 协作全量复盘（2026H2，脱敏版）

### 2026-12-24 11:35 (UTC+8)
- **修改文件**：`index.html`、`README.md`、`Integration/`（README、d365-log-sync/ 8 个文件、docs/ 5 个文件、feishu-bot/ 3 个文件、wecom-bot/ 3 个文件、presentations/ 3 个文件）、`Tools/ai-test-tool/index.html`、`Tools/b2x-query/index.html`、`Tools/doubao-work-deck/index.html`、`weekly-reports/2026-W38-raw.md`、`weekly-reports/2026-W38.json`，共 32 个文件
- **变更类型**：清理
- **变更描述**：全库安全脱敏，真实值统一替换为占位符——① D365 生产/UAT 环境 URL、CLIENT_ID、TENANT_ID、MCP 本地实例前缀；② 内网 Dify 主机 IP、飞书群/应用/用户 ID、企微机器人 ID、公司邮箱；③ 真实工单号（WO26082620285→WO00000000001、WO05122620026→WO24010100001）与 B2X Job 示例号；④ 周报中同事姓名（→同事A/B/C/D、责任人A）及内部运营数字（406个工单→N、73%→XX%）；⑤ monitored-chats.json 群条目→示例群A-E+占位 ID；⑥ feishu-bot-presentation.pptx 解包脱敏后重打包
- **影响范围**：集成文档与脚本模板、演示页文案、周报 W38；全部为字符串级替换，代码/JSON 结构未变（4 个 JSON 文件已验证可解析），页面功能不受影响
- **关联请求**："检查一下我的仓库中有没有任何涉及到公司机密信息或者个人敏感信息的东西……都清理，替换成占位符"
- **Commit**：`b0db218` - 安全脱敏: 移除生产环境接入信息/内部ID/同事姓名/真实工单号，统一替换为占位符

## 2026-12-23

### 2026-12-23 13:25 (UTC+8)
- **修改文件**：`Integration/presentations/recall-pipeline-talk/index.html`
- **变更类型**：修复
- **变更描述**：修正「平台级问题」页（第14页）及演讲备注中 2 处无事实支撑的「已反馈平台维护方」表述，改为「已在管线判定口径与 skill 文档留痕并绕过（验证一律走 semantic 通道），待反馈平台维护方」。事实核对结论：keyword_search 静默返回空问题仅做过内部留痕与绕过，无任何实际反馈动作记录（无邮件/消息/工单），原表述超出事实
- **影响范围**：仅该幻灯片第 14 页文案与逐字稿，不影响结构与样式
- **关联请求**："github里面的ppt更新了吗"（用户指出线上版仍为旧表述）
- **Commit**：`6040de1` - fix(deck): 修正两处无事实支撑的「已反馈平台维护方」表述

### 2026-12-23 12:05 (UTC+8)
- **修改文件**：`Integration/presentations/recall-pipeline-talk/`（新增子项目：index.html、style.css、ui/、assets/、README.md）
- **变更类型**：新增
- **变更描述**：新增「召回测试与自愈管线」技术分享幻灯片（17 页 HTML 演示稿，blueprint 蓝图风）——
  1. 内容结构：背景三盲区 → 管线架构（7 步流程条 + 高清全流程图） → 六级渠道漏斗 → 交付物（方案/累积报告桌面版截图） → 判定口径通俗化决策树 → 47 批次 SVG 轨迹图 → 台账修复状态环形图 → 关键决策与平台问题（现象→影响→处置→普遍教训四段式） → 踩坑清单 → 展望
  2. 视觉素材：4 张飞书桌面版真实截图（方案文档/累积报告/全流程图/台账仪表盘），PDF 导出后高清渲染
  3. 演讲支持：每页 150-300 字逐字稿，按 S 进入演讲者视图（当前页/下一页/逐字稿/计时器）
  4. 自包含：ui/ 目录内联全部样式与运行时，整个文件夹拷贝到任意机器双击 index.html 即可离线演示
- **影响范围**：Integration/presentations 目录新增子项目；不影响现有页面
- **关联请求**："把这个html推送到github"
- **Commit**：`cb449a3` - feat(presentations): 新增召回测试与自愈管线技术分享幻灯片
- **补充修改**：全部 14 个内容页 kicker 统一为「PART X/6 · 章节名」进度编号,与议程页 01-06 一一对应;议程 03/05 措辞随分段微调

## 2026-12-17

### 2026-12-17 15:45 (UTC+8)
- **修改文件**：`Integration/recall-test-pipeline/`（新增子项目：README.md、pipeline.md、config-example.json、queries-example.json、scripts/step2_run_test.py、scripts/step7_record.py、scripts/step21_kb_sync.py）、`Integration/README.md`、`README.md`
- **变更类型**：新增
- **变更描述**：新增「全自动召回测试与知识库自愈管线」方案资产——
  1. 方案：QA 知识库每日自动闭环（豆包日报/邮件/表格采集 → 召回测试 → 六级渠道找答案 → 自动补 QA → 推送验证 → 台账留痕 → 私聊汇报）
  2. 核心创新：判定口径 v2 答案段锚定验证（kw 逐段命中 + anchor 内容锚定，有锚未中即真缺口），实测挤出 4 条撞词虚高命中（98.6%→95.7%）
  3. 脚本：step2（锚定判定）、step7（台账批次写入）、step21（消费端知识源增量同步，file_token 不变推新版本）；端点/密钥/内部 ID 全部脱敏为 <REPLACE_ME> 或环境变量
  4. 文档：README（方案总览+复用指南）、pipeline.md（完整执行口径）、config/queries 模板
- **影响范围**：Integration 目录新增子项目；根 README 与 Integration/README 目录树/项目段落同步更新
- **关联请求**："把这一套方案补充到 github 中，形成个人资产"
- **Commit**：`4dc0cb0` - feat(Integration): 新增召回测试与知识库自愈管线方案资产

## 2026-10-26

### 仓库结构整理
- **修改文件**：`README.md`、`Tools/README.md`、`Tools/project-config.json`、`Tools/stickman-adventure/`（新）、`Tools/travel-planner/beijing-weekend-drive.html`（移入）、`Knowledge/`（删除）
- **变更类型**：重构 + 清理

## 2026-09-09

### 2026-09-09 12:15 (UTC+8)
- **修改文件**：`Knowledge/03-Lessons/cron-feishu-notification-misroute.md`、`Knowledge/03-Lessons/README.md`
- **变更类型**：新增 + 修复
- **变更描述**：
  1. 归位散落文件：`Tools/stickman-adventure.html` 移入 `Tools/stickman-adventure/index.html`（门户可自动扫描发现）；`docs/beijing-weekend-drive.html` 移入 `Tools/travel-planner/`
  2. 清理废弃文件：删除 `Knowledge/` 空壳目录（知识库已迁移至 Dify）
  3. 更新 `README.md` 仓库结构树（Knowledge 移除、Integration 修正为实际结构、Tools 补全 4 个缺失项目、Resources 修正 portal-editor 引用）
  4. 更新 `Tools/README.md` 项目索引（补充 ai-test-tool、portal-editor、project-weekly-report、stickman-adventure）
  5. `project-config.json` 新增 stickman-adventure 配置（🎮 趣味互动）
- **影响范围**：门户展示（火柴人游戏新增可见）；原 `Tools/stickman-adventure.html` 与 `docs/beijing-weekend-drive.html` 直链失效
- **关联请求**：用户要求"整理下github"
- **Commit**：`6d6de4f` - chore: 仓库结构整理

## 2026-10-22

### 19:45 (UTC+8)
- **修改文件**：`Integration/d365-log-sync/README.md`
- **变更类型**：新增
- **变更描述**：新增 D365 接口日志同步与告警系统文档，包含系统架构、数据流程、配置表说明、关键脚本说明、部署运维指南
- **影响范围**：Integration 目录新增 d365-log-sync 子项目
- **关联请求**：用户要求将今天的修改内容写入 GitHub 仓库
- **Commit**：`ac4cda8` - feat: 新增 D365 接口日志同步与告警系统文档

#### 详细变更

**D365 日志同步系统重构（2026-10-22）**

1. **配置表拆分**
   - 原单表 `tblIqZ9T8Ekj9h8y` 拆分为：
     - 迈创配置表 `tblePVTwOyMzPNG8`（Push WO to SCM 场景）
     - 非迈创配置表 `tblbscUEUlXSUQE4`（B2X/MySav/Update 等场景）
   
2. **新增 Service Store Name 字段**
   - 在 D365接口日志表新增 `Service Store Name` 字段
   - FetchXML 扩展：关联查询 `new_servicestore` 实体
   - 批量更新 614 条历史记录的 Service Store Name

3. **异常场景命名统一**
   - 从中文前缀（迈创-）改为英文前缀（Maitrox-）
   - 示例：`Maitrox-数据问题-BOM`、`B2X-接口问题-必填为空`

4. **告警卡片配置化**
   - 新增「告警卡片配置-迈创」表 `tblWugqhkySxdnlA`
   - 新增「告警卡片配置-非迈创」表 `tblcNZKfDloFgDPc`
   - 支持按场景配置不同的卡片样式、颜色、艾特规则

5. **迈创站点运营表**
   - 新增 `tbl0Xiuz6KJ3SSC4`，存储 Service Store Name → 负责人映射
   - 16 条记录，覆盖所有 RC（维修中心）

6. **卡片聚合功能**
   - 按聚合组代码（GROUP_DATA、GROUP_INTERFACE 等）合并记录
   - 同一聚合组的记录合并到一张卡片中

7. **自动 @责任人**
   - 迈创场景根据 Service Store Name 匹配负责人
   - 自动 @对应的负责人

8. **告警规则配置表**
   - 新增 `tblRa4IDCJ6ylCOz`，存储特殊优先级规则、字段显示逻辑、标红规则

---

**维护者**：Kevin Li (李奕兴)  
**最后更新**：2026-10-22
