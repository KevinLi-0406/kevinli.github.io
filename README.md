# Kevin Li (李奕兴) - Personal Portal

## 👋 关于我

我是**李奕兴（Kevin）**，就职于**九号公司（Ninebot / Segway）**集团信息化中心海外销服系统部，担任应用工程师。

2022 年 12 月加入九号公司，主要负责海外售后服务相关系统的业务分析、项目管理、系统配置、接口集成以及上线运维。

---

##  职业方向

- **核心项目**：NA SDS（北美）、EU SPP（欧洲）—— Microsoft Dynamics 365 售后 CRM 系统
- **负责模块**：线上、线下、备件、结算、主数据
- **技术栈**：D365（含 Omni-channel、Copilot）、Salesforce、Udesk、UIBot
- **对接系统**：B2X 数据平台、OA、SAP
- **协作范围**：北美、欧洲（荷兰/法国/德国）、墨西哥

---

## 📂 仓库结构

```
kevinli.github.io/
├── index.html              # 个人门户（GitHub Pages）
├── user.json               # 用户系统
├── README.md               # 本文件
├── CHANGELOG.md            # 变更日志
│
├── Tools/                  # HTML 工具项目（门户自动扫描子目录发现项目）
│   ├── project-config.json # 项目配置（图标/分类元数据）
│   ├── ai-test-tool/       # AI API 测试工具
│   ├── b2x-query/          # B2X 工单查询
│   ├── chicks/             # 奇怪的小鸡毛
│   ├── css-editor/         # CherryStudio CSS 编辑器
│   ├── f1-data/            # F1 数据大全
│   ├── photo-album/        # 共享相册
│   ├── pokemon-pokedex/    # 宝可梦全国图鉴
│   ├── portal-editor/      # 门户可视化编辑器
│   ├── project-weekly-report/ # 项目周报管理系统
│   ├── squirts/            # 奇怪的杰尼龟
│   ├── stickman-adventure/ # 火柴人冒险小游戏
│   └── travel-planner/     # 城市漫游行程助手（含行程示例）
│
├── Integration/            # 统一信息平台 / 集成项目
│   ├── assets/             # 共享资源
│   ├── b2x-mysav-auto-repush/ # B2X-MySAV 工单自动重推
│   ├── d365-log-sync/      # D365 接口日志同步与告警
│   ├── docs/               # 集成设计文档
│   ├── feishu-bot/         # 飞书 Bot
│   ├── monitored-chats.json # 监控群聊配置
│   ├── presentations/      # 演示文稿
│   ├── wecom-bot/          # 企业微信 Bot
│   └── recall-test-pipeline/  # 全自动召回测试与知识库自愈管线（方案+脚本）
│
├── docs/                   # 技术文档
│   └── mysav-issue-analysis.md # MySAV 问题分析
│
└── Resources/              # 公共资源
    ├── F1-images/          # F1 赛车图片
    ├── Media/              # 共享相册文件
    ├── index2077.html      # 赛博朋克风格门户
    └── project-thumbnail-icons.js # 项目缩略图图标
```

---

## 🤖 统一信息平台项目

我正在构建一个**统一信息平台**，整合企微、飞书、Teams、邮件四大平台，并通过 AI Bot 实现智能问答和自动总结。

详细设计文档：[统一信息平台架构设计](Integration/unified-platform.md)

### 召回测试与知识库自愈管线

QA 知识库每日自动化闭环：召回测试（答案段锚定判定）→ 差距修补 → 多端分发 → 台账留痕。方案总览：[recall-test-pipeline/README.md](Integration/recall-test-pipeline/README.md)

### 已完成集成

| 平台 | 消息读取 | 消息发送 | 日程/会议 | 待办 | 联系人 | AI 问答 | 备注 |
|------|---------|---------|----------|------|--------|---------|------|
| **飞书** | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ Bot + Dify（WebSocket 实时） | 已接入 Dify，引用原消息回复 |
| **企业微信** |  (需启用) | ✅ | ✅ | ✅ | ✅ | ✅ Bot + Dify（流式回复 + 会话隔离） | 已接入 Dify，支持多轮对话；门户首页嵌入了 Chatbot iframe |
| **Teams** | ⏳ |  | ⏳ | ⏳ |  | - | 待开发 |
| **邮箱** | ✅ (IMAP) | ✅ (SMTP) | - | - | - | - | 飞书 Bot 已集成邮件收发 |

### AI 引擎

| 组件 | 说明 |
|------|------|
| **Dify** | 内网部署（`http://<REPLACE_ME_DIFY_HOST>`），飞书/企微 Bot 共用，知识库 36+ 文档（SDS PRD / 集成文档 / 业务规则） |
| **D365 MCP** | Dataverse 运维助手（SPP），支持查询/修改/DDL/发布，环境：dataverse-prd + dataverse-uat2 |
| **门户 Chatbot** | 个人门户首页通过 iframe 嵌入 Dify Chatbot，内网可直接对话 |

---

## 🧩 个人项目

| 项目 | 说明 |
|------|------|
| B2X 工单查询 | 工作中用到的工单查询工具 |
| CherryStudio CSS 编辑器 | 为 Cherry Studio 做的 CSS 编辑器 |
| F1 数据大全 | 个人兴趣 - F1 赛车数据 |
| 城市漫游行程助手 | 旅行规划工具 (v2.2.0) |
| 共享相册 | 图片分享工具 |
| 宝可梦全国图鉴 | 个人兴趣 - 宝可梦 |
| 奇怪的杰尼龟 | 个人兴趣 - 虚拟宠物 |
| 奇怪的小鸡毛 | 个人兴趣 - 虚拟宠物 |

---

## 💻 技术能力

### 客服系统
- Microsoft Dynamics 365 Customer Service
  - Omni-channel（Chat/Phone/Email 多渠道）
  - Copilot（AI 辅助）
- Salesforce Service Cloud
- Udesk（欧洲历史系统）

### RPA
- 来也 UIBot

### 对接系统
- B2X 数据平台（工单双向同步）
- OA 系统
- SAP

### 系统集成
- OA 接口对接、SAP ↔ D365 数据同步
- B2X 接口映射
- REST API 数据交互
- Azure Data Factory

### 项目管理
- 需求调研与 PDD 设计
- UAT 测试组织
- 跨部门沟通协调
- 海外团队支持（北美/欧洲/墨西哥）

---

## 📊 工作数据

| 指标 | 数值 |
|------|------|
| 入职时间 | 2022 年 12 月 |
| 参与项目数 | 10+ |
| 负责模块 | 线上、线下、备件、结算、主数据 |
| 协作区域 | 北美、欧洲（全区域）、墨西哥 |
| 日均处理消息 | 企微 100+ / Teams ~100 / 邮件 4-5 |

---

## 🔗 访问链接

- **个人门户**：https://kevinli-0406.github.io/kevinli.github.io/
- **GitHub**：https://github.com/KevinLi-0406
