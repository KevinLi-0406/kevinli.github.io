#!/usr/bin/env node
/**
 * 飞书实时监听机器人 - WebSocket 长连接模式
 *
 * 功能：
 *   1. 实时监听指定群聊中 @机器人 的消息，调用 Dify Chat API 生成回复（支持多轮对话）
 *   2. 邮件操作：当授权用户 @机器人 请求查邮件/发邮件时，通过 IMAP/SMTP 执行
 *
 * 前置条件：
 *   1. 飞书开放平台后台 → 事件与回调 → 订阅方式 → 选择"使用长连接接收事件"
 *   2. 添加事件订阅：im.message.receive_v1
 *   3. 确保机器人有 im:message 和 im:message:send_as_bot 权限
 *
 * 使用方式：
 *   npm install
 *   cp .env.example .env  (然后编辑填入真实值)
 *   node feishu-bot.js
 */

'use strict';

const fs = require('fs');
const path = require('path');

// ===== 单实例锁：防止多进程同时运行 =====
const PID_FILE = path.join(__dirname, '.feishu-bot.pid');
if (fs.existsSync(PID_FILE)) {
  const oldPid = parseInt(fs.readFileSync(PID_FILE, 'utf-8').trim());
  try {
    process.kill(oldPid, 0); // 检查进程是否存在
    console.error(`❌ 另一个实例正在运行（PID: ${oldPid}），请先停止它再启动`);
    process.exit(1);
  } catch (e) {
    // 进程不存在，删除旧 PID 文件
    fs.unlinkSync(PID_FILE);
  }
}
fs.writeFileSync(PID_FILE, String(process.pid));
process.on('exit', () => { try { fs.unlinkSync(PID_FILE); } catch(e) {} });
process.on('SIGINT', () => { try { fs.unlinkSync(PID_FILE); } catch(e) {} process.exit(0); });
process.on('SIGTERM', () => { try { fs.unlinkSync(PID_FILE); } catch(e) {} process.exit(0); });

const Lark = require('@larksuiteoapi/node-sdk');

// ────────────────────────────────────────────────────────────────
// 配置（优先从环境变量读取）
// ────────────────────────────────────────────────────────────────

// 尝试加载 .env 文件（简单实现，不引入 dotenv 依赖）
function loadEnv() {
  const envPath = path.join(__dirname, '.env');
  if (!fs.existsSync(envPath)) return;
  const lines = fs.readFileSync(envPath, 'utf-8').split('\n');
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIdx = trimmed.indexOf('=');
    if (eqIdx === -1) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    let val = trimmed.slice(eqIdx + 1).trim();
    // 去除引号
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    if (!process.env[key]) process.env[key] = val;
  }
}
loadEnv();

const APP_ID = process.env.FEISHU_APP_ID || '<REPLACE_ME_FEISHU_APP_ID>';
const APP_SECRET = process.env.FEISHU_APP_SECRET || '';
const REPO_PATH = process.env.REPO_PATH || path.resolve(__dirname, '../../');
const CONFIG_PATH = path.join(REPO_PATH, 'Integration', 'monitored-chats.json');

// Dify Chat API 配置
const DIFY_API_URL = process.env.DIFY_API_URL || 'http://<REPLACE_ME_DIFY_HOST>/v1';
const DIFY_API_KEY = process.env.DIFY_API_KEY || '';

// 邮件配置（IMAP/SMTP）
const EMAIL_IMAP_HOST = process.env.IMAP_HOST || '';
const EMAIL_IMAP_PORT = Number(process.env.IMAP_PORT) || 993;
const EMAIL_SMTP_HOST = process.env.SMTP_HOST || '';
const EMAIL_SMTP_PORT = Number(process.env.SMTP_PORT) || 994;
const EMAIL_USER = process.env.EMAIL_USER || '';
const EMAIL_PASS = process.env.EMAIL_PASS || '';
// 允许执行邮件操作的飞书用户 open_id（逗号分隔）
const EMAIL_AUTHORIZED_IDS = (process.env.EMAIL_AUTHORIZED_OPEN_IDS || '')
  .split(',')
  .map(s => s.trim())
  .filter(Boolean);

// ────────────────────────────────────────────────────────────────
// 启动前校验
// ────────────────────────────────────────────────────────────────

if (!APP_SECRET) {
  console.error('❌ 错误：FEISHU_APP_SECRET 未配置');
  console.error('   请在 .env 文件中设置，或通过环境变量传入');
  process.exit(1);
}

if (!DIFY_API_KEY) {
  console.warn('⚠️  DIFY_API_KEY 未配置，将使用固定提示回复（无法生成智能回答）');
}

if (!EMAIL_USER || !EMAIL_PASS) {
  console.warn('⚠️  EMAIL_USER/EMAIL_PASS 未配置，邮件功能不可用');
}

// ────────────────────────────────────────────────────────────────
// 知识库加载
// ────────────────────────────────────────────────────────────────

function loadKnowledgeBase() {
  const docs = [
    { name: '项目概览', file: 'README.md' },
    { name: '统一平台设计', file: 'Integration/unified-platform.md' },
    { name: '集成详情', file: 'Integration/integration-details.md' },
    { name: '需求文档', file: 'Integration/requirements.md' },
  ];

  let kb = '';
  for (const doc of docs) {
    const filePath = path.join(REPO_PATH, doc.file);
    if (fs.existsSync(filePath)) {
      kb += `\n\n===== ${doc.name} =====\n`;
      kb += fs.readFileSync(filePath, 'utf-8');
    }
  }

  console.log(`📚 知识库已加载（${(kb.length / 1024).toFixed(1)} KB）`);
  return kb;
}

let knowledgeBase = loadKnowledgeBase();

// ────────────────────────────────────────────────────────────────
// 多轮对话管理（Dify conversation_id）
// ────────────────────────────────────────────────────────────────

const conversations = new Map(); // key: user_id, value: { conversation_id, last_active }
const CONVERSATION_TTL_MS = 30 * 60 * 1000; // 30 分钟无活动则重置会话

function getConversationId(userId) {
  if (!userId) return null;
  const entry = conversations.get(userId);
  if (!entry) return null;
  if (Date.now() - entry.last_active > CONVERSATION_TTL_MS) {
    conversations.delete(userId);
    return null;
  }
  return entry.conversation_id;
}

function setConversationId(userId, conversationId) {
  if (!userId || !conversationId) return;
  conversations.set(userId, {
    conversation_id: conversationId,
    last_active: Date.now(),
  });
}

// 每小时清理一次过期的会话记录，避免内存泄漏
setInterval(() => {
  const now = Date.now();
  let cleaned = 0;
  for (const [userId, entry] of conversations.entries()) {
    if (now - entry.last_active > CONVERSATION_TTL_MS) {
      conversations.delete(userId);
      cleaned++;
    }
  }
  if (cleaned > 0) {
    console.log(`🧹 已清理 ${cleaned} 条过期会话记录（剩余 ${conversations.size} 条）`);
  }
}, 60 * 60 * 1000);

// ────────────────────────────────────────────────────────────────
// 监听配置加载
// ────────────────────────────────────────────────────────────────

function loadMonitoredChats() {
  try {
    const config = JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf-8'));

    // 检查监听模式
    const monitorMode = config.monitor_mode || 'all';
    const chats = config.monitored_chats || [];

    if (monitorMode === 'whitelist') {
      // 白名单模式：只返回 enabled=true 的群
      console.log(`📋 监听模式：白名单（仅监听指定群）`);
      return chats.filter(c => c.enabled);
    } else {
      // 全量模式：返回所有群（不检查 enabled）
      console.log(`📋 监听模式：全量（监听机器人所在的所有群）`);
      return chats.length > 0 ? chats : [{ chat_name: '全量模式', chat_id: '*', enabled: true }];
    }
  } catch (e) {
    console.error(`❌ 读取监听配置失败：${e.message}`);
    return [];
  }
}

function getMonitoredChatIds() {
  const chats = loadMonitoredChats();
  // 如果是全量模式（包含通配符 *），返回空 Set 表示不限制
  if (chats.length === 1 && chats[0].chat_id === '*') {
    return null; // null 表示监听所有群
  }
  return new Set(chats.map(c => c.chat_id));
}

// ────────────────────────────────────────────────────────────────
// 邮件操作（IMAP/SMTP）
// ────────────────────────────────────────────────────────────────

function createImapClient() {
  const { ImapFlow } = require('imapflow');
  if (!EMAIL_IMAP_HOST || !EMAIL_USER || !EMAIL_PASS) {
    throw new Error('邮件未配置：请设置 IMAP_HOST, EMAIL_USER, EMAIL_PASS');
  }
  return new ImapFlow({
    host: EMAIL_IMAP_HOST,
    port: EMAIL_IMAP_PORT,
    secure: true,
    auth: { user: EMAIL_USER, pass: EMAIL_PASS },
    tls: { rejectUnauthorized: false },
    logger: false,
  });
}

function createSmtpTransport() {
  const nodemailer = require('nodemailer');
  if (!EMAIL_SMTP_HOST || !EMAIL_USER || !EMAIL_PASS) {
    throw new Error('邮件未配置：请设置 SMTP_HOST, EMAIL_USER, EMAIL_PASS');
  }
  return nodemailer.createTransport({
    host: EMAIL_SMTP_HOST,
    port: EMAIL_SMTP_PORT,
    secure: true,
    auth: { user: EMAIL_USER, pass: EMAIL_PASS },
    tls: { rejectUnauthorized: false },
  });
}

/** 提取邮件纯文本正文（简易 RFC822 解析） */
function extractEmailBody(source) {
  if (!source) return '（无法提取正文）';
  const raw = typeof source === 'string' ? source : source.toString('utf-8');
  const headerEnd = raw.indexOf('\r\n\r\n');
  if (headerEnd === -1) return raw.slice(0, 3000);
  return raw.slice(headerEnd + 4, headerEnd + 4 + 5000);
}

/** 列出最近 N 封邮件 */
async function emailListRecent(count = 10) {
  const client = createImapClient();
  try {
    await client.connect();
    const lock = await client.getMailboxLock('INBOX');
    try {
      const total = client.mailbox.exists || 0;
      const start = Math.max(1, total - count + 1);
      const emails = [];
      for await (const msg of client.fetch(`${start}:*`, { envelope: true, uid: true, flags: true })) {
        const e = msg.envelope || {};
        emails.push({
          uid: msg.uid,
          seq: msg.seq,
          subject: e.subject || '（无主题）',
          from: e.from?.[0] ? `${e.from[0].name || ''} <${e.from[0].address || ''}>` : '',
          date: e.date ? new Date(e.date).toLocaleString('zh-CN') : '',
          read: msg.flags.has('\\Seen'),
        });
      }
      return { total, emails: emails.reverse() };
    } finally { lock.release(); }
  } finally { await client.logout().catch(() => {}); }
}

/** 读取指定邮件全文 */
async function emailRead(uid) {
  const client = createImapClient();
  try {
    await client.connect();
    const lock = await client.getMailboxLock('INBOX');
    try {
      const msg = await client.fetchOne(String(uid), { envelope: true, source: true, flags: true });
      if (!msg) throw new Error(`未找到 UID ${uid} 的邮件`);
      const e = msg.envelope || {};
      return {
        uid: msg.uid,
        subject: e.subject || '（无主题）',
        from: e.from?.[0] ? `${e.from[0].name || ''} <${e.from[0].address || ''}>` : '',
        to: (e.to || []).map(a => `${a.name || ''} <${a.address || ''}>`).join(', '),
        cc: (e.cc || []).map(a => `${a.name || ''} <${a.address || ''}>`).join(', '),
        date: e.date ? new Date(e.date).toLocaleString('zh-CN') : '',
        body: extractEmailBody(msg.source),
        read: msg.flags.has('\\Seen'),
      };
    } finally { lock.release(); }
  } finally { await client.logout().catch(() => {}); }
}

/** 搜索邮件 */
async function emailSearch(query, queryType = 'all') {
  const client = createImapClient();
  try {
    await client.connect();
    const lock = await client.getMailboxLock('INBOX');
    try {
      let criteria;
      switch (queryType) {
        case 'subject': criteria = { header: { subject: query } }; break;
        case 'from':    criteria = { from: query }; break;
        case 'to':      criteria = { to: query }; break;
        case 'unread':  criteria = { seen: false }; break;
        case 'since':   criteria = { since: new Date(query) }; break;
        default:        criteria = {};
      }
      const range = await client.search(criteria, { uid: true });
      if (!range || !range.length) return { count: 0, emails: [] };

      const emails = [];
      for await (const msg of client.fetch(range.slice(-50).join(','), { envelope: true, uid: true, flags: true })) {
        const e = msg.envelope || {};
        emails.push({
          uid: msg.uid,
          subject: e.subject || '（无主题）',
          from: e.from?.[0]?.address || '',
          date: e.date ? new Date(e.date).toLocaleString('zh-CN') : '',
          read: msg.flags.has('\\Seen'),
        });
      }
      return { count: emails.length, emails: emails.reverse() };
    } finally { lock.release(); }
  } finally { await client.logout().catch(() => {}); }
}

/** 发送邮件 */
async function emailSend(to, subject, body) {
  const transport = createSmtpTransport();
  const result = await transport.sendMail({
    from: EMAIL_USER, to, subject, text: body,
  });
  return { success: true, message_id: result.messageId };
}

/** 列出文件夹 */
async function emailListFolders() {
  const client = createImapClient();
  try {
    await client.connect();
    const tree = await client.list();
    return tree.map(f => ({
      name: f.name,
      path: f.path,
      messages: f.status?.messages ?? null,
      unseen: f.status?.unseen ?? null,
    }));
  } finally { await client.logout().catch(() => {}); }
}

/** 检测消息是否为邮件操作请求 */
function detectEmailRequest(text) {
  const lower = text.toLowerCase();

  // 查邮件/最新邮件/收件箱
  if (/(?:查看|查一下|看看|帮我查|列出|最近|最新|收件箱).{0,4}(?:邮件|email|信)/.test(lower)
      || /(?:邮件|email).{0,4}(?:列表|清单|汇总|有哪些|有什么)/.test(lower)) {
    return { operation: 'list' };
  }

  // 搜索邮件
  if (/(?:搜索|查找|找一下|搜一下|有没有|帮我找).{0,8}(?:邮件|email|信)/.test(lower)) {
    return { operation: 'search' };
  }

  // 读邮件（序号或UID）
  const numMatch = text.match(/(?:第|看|读|打开)\s*(\d+)\s*(?:封|个|条|邮件)/);
  if (numMatch) {
    return { operation: 'read', param: parseInt(numMatch[1]) };
  }
  const uidMatch = text.match(/(?:UID|uid)\s*(\d+)/);
  if (uidMatch) {
    return { operation: 'read', param: parseInt(uidMatch[1]), isUid: true };
  }

  // 发邮件
  if (/(?:发送?|发一?封|写一?封|回复).{0,4}(?:邮件|email|信)/.test(lower)
      || /(?:发邮件|发信|写邮件)/.test(lower)) {
    return { operation: 'send' };
  }

  // 文件夹
  if (/(?:文件夹|目录|folder)/.test(lower)) {
    return { operation: 'folders' };
  }

  return null;
}

/** 处理邮件操作请求 */
async function handleEmailRequest(client, messageId, senderOpenId, text) {
  // 权限检查
  if (EMAIL_AUTHORIZED_IDS.length > 0 && !EMAIL_AUTHORIZED_IDS.includes(senderOpenId)) {
    await sendText(client, null, '⚠️ 你没有权限使用邮件功能。', messageId);
    return;
  }

  const detected = detectEmailRequest(text);
  const operation = detected?.operation || 'list';

  try {
    let replyText = '';

    switch (operation) {
      case 'list': {
        const count = (text.match(/(\d+)/) || [, '10'])[1];
        const result = await emailListRecent(Math.min(parseInt(count) || 10, 30));
        const lines = [`📬 收件箱（共 ${result.total} 封，显示最近 ${result.emails.length} 封）：\n`];
        result.emails.forEach((e, i) => {
          const icon = e.read ? '📭' : '📩';
          lines.push(`${icon} ${i + 1}. [${e.read ? '已读' : '未读'}] ${e.subject}`);
          lines.push(`   From: ${e.from}  ${e.date}`);
        });
        lines.push('\n💡 输入「帮我读第N封邮件」查看内容');
        replyText = lines.join('\n');
        break;
      }

      case 'search': {
        const query = text.replace(/(?:搜索|查找|找一下|搜一下|帮我找|邮件|email|信)/g, '').trim();
        if (!query) {
          replyText = '请提供搜索关键词，例如「搜索来自 xxx 的邮件」';
          break;
        }
        let queryType = 'subject';
        if (/\d{4}-\d{2}-\d{2}/.test(query)) queryType = 'since';
        else if (/@/.test(query)) queryType = 'from';
        const result = await emailSearch(query, queryType);
        if (result.count === 0) {
          replyText = `🔍 未找到匹配「${query}」的邮件`;
        } else {
          const lines = [`🔍 找到 ${result.count} 封匹配「${query}」的邮件：\n`];
          result.emails.slice(0, 15).forEach((e, i) => {
            lines.push(`${i + 1}. [${e.read ? '已读' : '未读'}] ${e.subject}`);
            lines.push(`   From: ${e.from}  ${e.date}`);
          });
          replyText = lines.join('\n');
        }
        break;
      }

      case 'read': {
        const num = detected.param;
        let targetUid;
        if (detected.isUid) {
          targetUid = num;
        } else {
          const recent = await emailListRecent(Math.max(num, 10));
          const target = recent.emails[num - 1];
          if (!target) {
            replyText = `第 ${num} 封邮件不在最近列表中（共 ${recent.emails.length} 封）`;
            break;
          }
          targetUid = target.uid;
        }
        const email = await emailRead(targetUid);
        const bodyPreview = email.body.slice(0, 2000);
        replyText = [
          `📧 ${email.subject}`,
          `From: ${email.from}`,
          `To: ${email.to}`,
          email.cc ? `Cc: ${email.cc}` : '',
          `Date: ${email.date}`,
          `\n--- 正文 ---\n${bodyPreview}${email.body.length > 2000 ? '\n...(正文已截断)' : ''}`,
        ].filter(Boolean).join('\n');
        break;
      }

      case 'send': {
        const toMatch = text.match(/[\w.+-]+@[\w-]+\.[\w.-]+/);
        const subjectMatch = text.match(/(?:主题|标题)[：:]\s*(.+?)(?:\n|$)/);
        const bodyMatch = text.match(/(?:正文|内容)[：:]\s*([\s\S]+)$/);
        if (!toMatch) {
          replyText = '请提供收件人邮箱地址，例如「发邮件给 xxx@xxx.com 主题：测试 正文：你好」';
        } else {
          const to = toMatch[0];
          const subject = subjectMatch?.[1]?.trim() || '来自飞书助手';
          const body = bodyMatch?.[1]?.trim() || '';
          if (!body) {
            replyText = `请提供邮件正文，例如「发邮件给 ${to} 主题：${subject} 正文：你的内容」`;
          } else {
            await emailSend(to, subject, body);
            replyText = `✅ 邮件已发送\n收件人：${to}\n主题：${subject}`;
          }
        }
        break;
      }

      case 'folders': {
        const folders = await emailListFolders();
        const lines = [`📁 邮箱文件夹（共 ${folders.length} 个）：\n`];
        folders.forEach(f => {
          const icon = f.path === 'INBOX' ? '📥' : f.unseen > 0 ? '🔔' : '📁';
          const counts = f.messages !== null ? `（${f.messages} 封，未读 ${f.unseen || 0}）` : '';
          lines.push(`${icon} ${f.name}${counts}`);
        });
        replyText = lines.join('\n');
        break;
      }
    }

    await sendReply(client, messageId, senderOpenId, replyText);
  } catch (err) {
    console.error(`  ❌ 邮件操作异常：${err.message}`);
    await sendReply(client, messageId, senderOpenId, `❌ 邮件操作失败：${err.message}`);
  }
}

// ────────────────────────────────────────────────────────────────
// AI 回复生成（Dify Chat API）
// ────────────────────────────────────────────────────────────────

async function generateReply(question, senderId) {
  if (!DIFY_API_KEY) {
    return `你好，Dify API 密钥未配置，暂时无法回答你的问题。请联系管理员配置 DIFY_API_KEY。`;
  }

  try {
    const conversation_id = getConversationId(senderId);

    const requestBody = {
      inputs: {},
      query: question,
      response_mode: 'blocking',
      user: senderId || 'default-user',
    };
    if (conversation_id) {
      requestBody.conversation_id = conversation_id;
    }

    console.log(`  🧠 调用 Dify API（${conversation_id ? '多轮' : '首轮'}，user=${senderId}）...`);
    const startTime = Date.now();

    const response = await fetch(`${DIFY_API_URL}/chat-messages`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${DIFY_API_KEY}`,
      },
      body: JSON.stringify(requestBody),
    });

    if (!response.ok) {
      const errText = await response.text();
      console.error(`❌ Dify API 错误 [${response.status}]：${errText}`);
      return `抱歉，AI 服务暂时不可用（错误码 ${response.status}），请稍后再试。`;
    }

    const data = await response.json();
    const cost = Date.now() - startTime;
    console.log(`  ✅ Dify 响应完成（${cost}ms）`);

    // 保存 conversation_id 用于后续多轮对话
    if (data.conversation_id) {
      setConversationId(senderId, data.conversation_id);
    }

    return data.answer || '抱歉，我暂时无法回答这个问题。';
  } catch (e) {
    console.error(`❌ Dify 调用异常：${e.message}`);
    return `抱歉，处理你的问题时遇到了错误，请稍后再试。`;
  }
}

// ────────────────────────────────────────────────────────────────
// 消息工具函数
// ────────────────────────────────────────────────────────────────

/**
 * 检查消息是否 @了机器人
 * 飞书事件 mentions 结构：{ id: { open_id, union_id }, mentioned_type: "bot"|"user", name: "机器人名" }
 */
function isAtBot(data, botAppId) {
  const mentions = data.message?.mentions || [];
  for (const m of mentions) {
    // 最可靠：mentioned_type 为 "bot" 且 name 匹配
    if (m.mentioned_type === 'bot') return true;
    // 兼容：name 包含机器人名称
    if (m.name && m.name.includes('智能助手')) return true;
    // 兼容：id 为字符串时直接比较 app_id
    if (typeof m.id === 'string' && m.id === botAppId) return true;
  }
  return false;
}

/**
 * 从消息中提取纯文本内容
 */
function extractText(data) {
  const msgType = data.message?.message_type;
  const content = data.message?.content;
  if (!content) return '';

  try {
    const parsed = JSON.parse(content);

    if (msgType === 'text') {
      // text 类型：{"text":"@_user_1 你好"}
      return (parsed.text || '').replace(/@_user_\d+/g, '').trim();
    }

    if (msgType === 'post') {
      // post 类型：嵌套的 content 数组
      const postContent = parsed.content || parsed.zh_cn?.content || [];
      const texts = [];
      for (const line of postContent) {
        for (const segment of line) {
          if (segment.tag === 'text' && segment.text) {
            texts.push(segment.text);
          }
        }
      }
      return texts.join(' ').trim();
    }
  } catch (e) {
    // JSON 解析失败，返回空
  }
  return '';
}

/**
 * 从事件数据中提取发送者信息
 */
function getSenderInfo(data) {
  return {
    openId: data.sender?.sender_id?.open_id || '',
    senderType: data.sender?.sender_type || '',
  };
}

/**
 * 发送回复消息（基于原消息回复，形成消息串）
 * 使用 im.v1.message.reply API，回复会挂在原消息下方
 */
/**
 * 将 Markdown 文本转换为飞书 post 消息的富文本格式
 */
function markdownToFeishuPost(md) {
  if (!md) return [];

  const lines = md.split('\n');
  const rows = [];
  let currentRow = [];

  function flushRow() {
    if (currentRow.length > 0) {
      rows.push(currentRow);
      currentRow = [];
    }
  }

  function processInline(text) {
    const segments = [];
    // 匹配 **bold** 和 [text](url)
    const regex = /(\*\*(.+?)\*\*)|(\[(.+?)\]\((.+?)\))/g;
    let lastIndex = 0;
    let match;

    while ((match = regex.exec(text)) !== null) {
      if (match.index > lastIndex) {
        segments.push({ tag: 'text', text: text.slice(lastIndex, match.index) });
      }
      if (match[2]) {
        // **bold**
        segments.push({ tag: 'text', text: match[2], style: ['bold'] });
      } else if (match[4] && match[5]) {
        // [text](url)
        segments.push({ tag: 'a', text: match[4], href: match[5] });
      }
      lastIndex = match.index + match[0].length;
    }

    if (lastIndex < text.length) {
      segments.push({ tag: 'text', text: text.slice(lastIndex) });
    }

    return segments.length > 0 ? segments : [{ tag: 'text', text }];
  }

  for (const line of lines) {
    const trimmed = line.trim();

    // 空行
    if (trimmed === '') {
      flushRow();
      continue;
    }

    // 分隔线 ---
    if (trimmed === '---') {
      flushRow();
      currentRow.push({ tag: 'text', text: '────────────────' });
      flushRow();
      continue;
    }

    // 标题 ###
    if (trimmed.startsWith('### ')) {
      flushRow();
      currentRow.push({ tag: 'text', text: trimmed.slice(4), style: ['bold'] });
      flushRow();
      continue;
    }

    // 表格行 | col1 | col2 |
    if (trimmed.startsWith('|') && trimmed.endsWith('|')) {
      // 跳过分隔行 |---|---|
      if (/^\|[\s\-:|]+\|$/.test(trimmed)) continue;
      const cells = trimmed.split('|').slice(1, -1).map(c => c.trim());
      currentRow.push({ tag: 'text', text: cells.join(' | ') });
      flushRow();
      continue;
    }

    // 列表项 - 或 *
    if (trimmed.startsWith('- ') || trimmed.startsWith('* ')) {
      currentRow.push({ tag: 'text', text: '• ' + trimmed.slice(2) });
      flushRow();
      continue;
    }

    // 普通文本
    currentRow.push(...processInline(trimmed));
    flushRow();
  }

  flushRow();
  return rows;
}

async function sendReply(client, messageId, senderOpenId, replyText) {
  const postRows = markdownToFeishuPost(replyText);

  const content = {
    zh_cn: {
      title: '',
      content: [
        [
          { tag: 'at', user_id: senderOpenId, user_name: '' },
          { tag: 'text', text: ' ' },
        ],
        ...postRows,
      ],
    },
  };

  try {
    await client.im.v1.message.reply({
      path: { message_id: messageId },
      data: {
        content: JSON.stringify(content),
        msg_type: 'post',
      },
    });
    console.log(`  ✅ 回复已发送（引用原消息）`);
  } catch (e) {
    console.error(`  ❌ 回复发送失败：${e.message}`);
  }
}

/**
 * 解析 Dify 返回的结构化回答，提取各字段
 */
function parseDifyAnswer(replyText) {
  const moduleMatch = replyText.match(/\*{0,2}模块\*{0,2}[：:]\s*(.+)/);
  const confidenceMatch = replyText.match(/\*{0,2}可信度\*{0,2}[：:]\s*(.+)/);
  const sourceMatch = replyText.match(/\*{0,2}来源\*{0,2}[：:]\s*([\s\S]*?)(?:\n\n---|\n---|\n(?=####|\*\*|$))/);
  const tableMatch = replyText.match(/((?:\|[^\n]+\|\n?)+)/);
  const rulesMatch = replyText.match(/\*{0,2}关键规则\*{0,2}[：:]?\s*\n([\s\S]*?)(?=\n---|\n##|$)/);
  const titleMatch = replyText.match(/#{2,4}\s+(.+)/);

  return {
    module: moduleMatch ? moduleMatch[1].trim() : '其他',
    confidence: confidenceMatch ? confidenceMatch[1].trim() : '低',
    source: sourceMatch ? sourceMatch[1].trim() : '无',
    tableText: tableMatch ? tableMatch[1].trim() : '',
    rulesText: rulesMatch ? rulesMatch[1].trim() : '',
    title: titleMatch ? titleMatch[1].trim() : '',
  };
}

/**
 * 将 Markdown 表格文本解析为卡片 table 的 columns + rows
 */
function parseMarkdownTable(md) {
  const lines = md.split('\n').filter(l => l.trim().startsWith('|'));
  if (lines.length < 2) return null;

  const headers = lines[0].split('|').map(c => c.trim()).filter(Boolean);
  // 跳过分隔行
  const dataLines = lines.slice(1).filter(l => !/^\|[\s\-:|]+\|$/.test(l.trim()));
  const rows = dataLines.map(l => {
    const cells = l.split('|').map(c => c.trim()).filter(Boolean);
    const row = {};
    headers.forEach((h, i) => { row[h] = cells[i] || ''; });
    return row;
  });

  const columns = headers.map(h => ({
    data_type: 'text',
    name: h,
    display_name: h,
    horizontal_align: 'left',
    width: 'auto'
  }));

  return { columns, rows };
}

/**
 * 发送卡片消息回复（飞书卡片 v2 格式）
 * 保留原有 post 消息不变，额外发送一张结构化卡片
 */
async function sendCardReply(client, messageId, senderOpenId, replyText, originalQuestion) {
  const parsed = parseDifyAnswer(replyText);
  const table = parseMarkdownTable(parsed.tableText);

  // 构建卡片元素
  const elements = [];

  // 1. 原始问题（灰色背景块）
  elements.push({
    tag: 'column_set',
    flex_mode: 'stretch',
    horizontal_spacing: '12px',
    horizontal_align: 'left',
    columns: [{
      tag: 'column',
      width: 'weighted',
      weight: 1,
      background_style: 'grey-50',
      padding: '12px 12px 12px 12px',
      vertical_spacing: '8px',
      horizontal_align: 'center',
      vertical_align: 'center',
      element_id: 'original_question',
      elements: [{
        tag: 'markdown',
        content: `**原始问题**\n${originalQuestion || '未知问题'}`,
        text_align: 'left',
        text_size: 'normal',
        icon: { tag: 'standard_icon', token: 'myai_colorful', color: 'grey' },
        element_id: 'original_question_md'
      }]
    }],
    margin: '0px 0px 0px 0px',
    element_id: 'original_question_block_1'
  });

  elements.push({ tag: 'hr', margin: '0px 0px 0px 0px' });

  // 2. 模块 + 可信度（两列，带背景色）
  elements.push({
    tag: 'column_set',
    flex_mode: 'stretch',
    horizontal_spacing: '12px',
    horizontal_align: 'left',
    columns: [
      {
        tag: 'column', width: 'weighted', weight: 1,
        background_style: 'blue-50',
        padding: '12px 12px 12px 12px',
        vertical_spacing: '8px', horizontal_align: 'center', vertical_align: 'center',
        element_id: 'module_col',
        elements: [{ tag: 'markdown', content: `**模块**\n${parsed.module}`, text_align: 'center', text_size: 'normal', element_id: 'module_md' }]
      },
      {
        tag: 'column', width: 'weighted', weight: 1,
        background_style: 'orange-50',
        padding: '12px 12px 12px 12px',
        vertical_spacing: '8px', horizontal_align: 'center', vertical_align: 'center',
        element_id: 'reliability_col',
        elements: [{ tag: 'markdown', content: `**可信度**\n${parsed.confidence === '高' ? '' : parsed.confidence === '中' ? '🟡' : '🔴'} ${parsed.confidence}`, text_align: 'center', text_size: 'normal', element_id: 'reliability_md' }]
      }
    ],
    margin: '0px 0px 0px 0px',
    element_id: 'FjgXIIitC5DlL_tHfMIv'
  });

  elements.push({ tag: 'hr', margin: '0px 0px 0px 0px' });

  // 3. 答案标题
  if (parsed.title) {
    elements.push({
      tag: 'markdown',
      content: `**${parsed.title}**`,
      text_align: 'left',
      text_size: 'normal',
      icon: { tag: 'standard_icon', token: 'meego_colorful', color: 'grey' },
      margin: '0px 0px 0px 0px',
      element_id: 'ZGPhnr2bYYifE4CzQB_I'
    });
  }

  // 4. 表格
  if (table) {
    elements.push({
      tag: 'table',
      columns: table.columns,
      rows: table.rows,
      header_style: { background_style: 'grey', bold: true },
      page_size: 5,
      margin: '0px 0px 0px 0px',
      element_id: 'JAh5G2P9aHBa5Kl6aUSN'
    });
  }

  // 5. 关键规则（黄色背景块）
  if (parsed.rulesText) {
    const rules = parsed.rulesText.split('\n').filter(l => l.trim().startsWith('-')).map(l => l.trim().slice(2)).join(' | ');
    if (rules) {
      elements.push({
        tag: 'column_set',
        flex_mode: 'stretch',
        horizontal_spacing: '12px',
        horizontal_align: 'left',
        columns: [{
          tag: 'column',
          width: 'weighted', weight: 1,
          background_style: 'yellow-50',
          padding: '12px 12px 12px 12px',
          direction: 'vertical',
          horizontal_spacing: '8px',
          vertical_spacing: '8px',
          horizontal_align: 'center',
          vertical_align: 'center',
          element_id: 'keyRule_col',
          elements: [{
            tag: 'markdown',
            content: `**⚡ 关键规则**\n${rules}`,
            text_align: 'left', text_size: 'normal',
            element_id: 'keyRule_md'
          }]
        }],
        margin: '0px 0px 0px 0px',
        element_id: 'keyRuleBlock'
      });
    }
  }

  // 6. 知识来源（灰色背景块，带链接）
  if (parsed.source && parsed.source !== '无') {
    elements.push({ tag: 'hr', margin: '0px 0px 0px 0px' });
    const sourceLines = parsed.source.split('、').map(s => s.trim()).filter(Boolean);
    const sourceMd = sourceLines.map(s => `- ${s}`).join('\n');
    elements.push({
      tag: 'column_set',
      flex_mode: 'stretch',
      horizontal_spacing: '12px',
      horizontal_align: 'left',
      columns: [{
        tag: 'column',
        width: 'weighted', weight: 1,
        background_style: 'grey-50',
        padding: '12px 12px 12px 12px',
        vertical_spacing: '8px',
        horizontal_align: 'center',
        vertical_align: 'center',
        element_id: 'knowledgeSource_col',
        elements: [{
          tag: 'markdown',
          content: `** 知识来源**\n${sourceMd}`,
          text_align: 'left', text_size: 'normal',
          element_id: 'knowledgeSource_md'
        }]
      }],
      margin: '0px 0px 0px 0px',
      element_id: 'knowledgeSourceBlock'
    });
  }

  const cardContent = {
    schema: '2.0',
    config: {
      update_multi: true,
      style: {
        text_size: {
          normal: { default: 'normal', mobile: 'heading', pc: 'normal' }
        }
      }
    },
    header: {
      title: { tag: 'plain_text', content: 'EU SPP 业务顾问助手' },
      subtitle: { tag: 'plain_text', content: '' },
      template: 'blue',
      icon: { tag: 'standard_icon', token: 'ai-common_colorful' }
    },
    body: {
      direction: 'vertical',
      elements
    }
  };

  try {
    await client.im.v1.message.reply({
      path: { message_id: messageId },
      data: {
        content: JSON.stringify(cardContent),
        msg_type: 'interactive',
      },
    });
    console.log(`  ✅ 卡片回复已发送`);
  } catch (e) {
    console.error(`  ❌ 卡片回复发送失败：${e.message}`);
  }
}

/**
 * 发送简单文本消息
 */
async function sendText(client, chatId, text, replyMessageId) {
  try {
    if (replyMessageId) {
      // 如果有原消息ID，使用回复方式
      await client.im.v1.message.reply({
        path: { message_id: replyMessageId },
        data: {
          content: JSON.stringify({ text }),
          msg_type: 'text',
        },
      });
    } else {
      await client.im.v1.message.create({
        params: { receive_id_type: 'chat_id' },
        data: {
          receive_id: chatId,
          content: JSON.stringify({ text }),
          msg_type: 'text',
        },
      });
    }
  } catch (e) {
    console.error(`  ❌ 消息发送失败：${e.message}`);
  }
}

// ────────────────────────────────────────────────────────────────
// 主流程
// ────────────────────────────────────────────────────────────────

async function main() {
  const monitoredChatIds = getMonitoredChatIds();

  if (monitoredChatIds === null) {
    console.log('📋 全量监听模式：监听机器人所在的所有群聊');
  } else if (monitoredChatIds.size === 0) {
    console.error('❌ 没有启用的监听群聊，请检查配置：' + CONFIG_PATH);
    process.exit(1);
  }

  console.log('┌─────────────────────────────────────────────┐');
  console.log('│       飞书实时监听机器人（WebSocket 模式）       │');
  console.log('└─────────────────────────────────────────────┘');
  console.log(`🤖 App ID：${APP_ID}`);
  if (monitoredChatIds === null) {
    console.log(`📋 监听群聊：全量模式（所有群）`);
  } else {
    console.log(`📋 监听群聊数：${monitoredChatIds.size}`);
    for (const chat of loadMonitoredChats()) {
      console.log(`   • ${chat.chat_name} (${chat.chat_id})`);
    }
  }
  console.log(`🧠 Dify 端点：${DIFY_API_URL}`);
  console.log(`📧 邮件功能：${EMAIL_USER ? '已配置 (' + EMAIL_USER + ')' : '未配置'}`);
  console.log(`🔐 邮件授权用户：${EMAIL_AUTHORIZED_IDS.length ? EMAIL_AUTHORIZED_IDS.join(', ') : '（未限制）'}`);
  console.log(`📡 连接模式：WebSocket 长连接`);
  console.log('─────────────────────────────────────────────');

  // 初始化飞书 Client（用于发送消息）
  const client = new Lark.Client({
    appId: APP_ID,
    appSecret: APP_SECRET,
    appType: Lark.AppType.SelfBuild,
    domain: Lark.Domain.Feishu,
  });

  // 初始化 WebSocket Client（用于接收事件）
  const wsClient = new Lark.WSClient({
    appId: APP_ID,
    appSecret: APP_SECRET,
    loggerLevel: Lark.LoggerLevel.warn,
    autoReconnect: true,
    onReady: () => {
      console.log('✅ WebSocket 已连接，正在实时监听消息...\n');
    },
    onError: (err) => {
      console.error('❌ WebSocket 致命错误：', err.message);
    },
    onReconnecting: () => {
      console.log('⚠️  连接断开，正在重连...');
    },
    onReconnected: () => {
      console.log('✅ 重连成功');
    },
  });

  // 消息去重（防止重复处理）
  const processedMessages = new Set();
  const MAX_CACHE_SIZE = 1000;

  // 启动 WebSocket 监听
  wsClient.start({
    eventDispatcher: new Lark.EventDispatcher({}).register({
      'im.message.receive_v1': async (data) => {
        const messageId = data.message?.message_id;
        const chatId = data.message?.chat_id;

        // 去重
        if (messageId && processedMessages.has(messageId)) return;
        if (messageId) {
          processedMessages.add(messageId);
          if (processedMessages.size > MAX_CACHE_SIZE) {
            const arr = [...processedMessages];
            arr.slice(0, Math.floor(arr.length / 2)).forEach(id => processedMessages.delete(id));
          }
        }

        const { openId: senderOpenId, senderType } = getSenderInfo(data);

        // 判断是否为私聊
        const chatType = data.message?.chat_type;
        const isPrivateChat = chatType === 'p2p';

        // ① 群聊需要检查监听列表，私聊始终处理
        if (!isPrivateChat && monitoredChatIds !== null && !monitoredChatIds.has(chatId)) return;

        // ② 排除机器人自己发的消息
        if (senderType === 'app') return;

        // ③ 群聊需要 @机器人，私聊不需要
        if (!isPrivateChat && !isAtBot(data, APP_ID)) return;

        const questionText = extractText(data);
        if (!questionText) return;

        // ④ 忽略指令类消息
        if (questionText.startsWith('/')) return;

        const timestamp = new Date().toLocaleTimeString('zh-CN', { hour12: false });
        console.log(`[${timestamp}] 💬 收到 @消息：${questionText.slice(0, 60)}${questionText.length > 60 ? '...' : ''}`);

        // ⑤ 给消息贴表情，表示已收到（异步执行，不阻塞后续处理，3秒超时）
        const reactStartTime = Date.now();
        const reactPromise = Promise.race([
          client.request({
            method: 'POST',
            url: `https://open.feishu.cn/open-apis/im/v1/messages/${messageId}/reactions`,
            data: {
              reaction_type: {
                emoji_type: 'LOVE',
              },
            },
          }),
          new Promise((_, reject) => setTimeout(() => reject(new Error('贴表情超时（3s）')), 3000))
        ]);

        reactPromise.then(reactionRes => {
          const cost = Date.now() - reactStartTime;
          if (reactionRes.code === 0) {
            console.log(`  ✅ 已贴表情（${cost}ms）`);
          } else {
            console.log(`  ⚠️ 贴表情失败：code=${reactionRes.code}, msg=${reactionRes.msg}（${cost}ms）`);
          }
        }).catch(e => {
          const cost = Date.now() - reactStartTime;
          console.log(`  ⚠️ 贴表情异常：${e.message}（${cost}ms）`);
        });

        // ⑥ 检测是否为邮件操作请求
        const emailRequest = detectEmailRequest(questionText);
        if (emailRequest) {
          console.log(`  📧 识别为邮件操作：${emailRequest.operation}`);
          await handleEmailRequest(client, messageId, senderOpenId, questionText);
          return;
        }

        // ⑦ 调用 Dify 生成回复（支持多轮对话）
        const replyText = await generateReply(questionText, senderOpenId);

        // ⑧ 发送 post 消息回复（基于原消息回复，@提问人）
        await sendReply(client, messageId, senderOpenId, replyText);

        // ⑨ 发送卡片消息回复（结构化展示）
        await sendCardReply(client, messageId, senderOpenId, replyText, questionText);
      },
    }),
  });

  // 支持热重载知识库：监听文件变化
  const watchFiles = ['README.md', 'Integration/unified-platform.md', 'Integration/integration-details.md'];
  for (const file of watchFiles) {
    const filePath = path.join(REPO_PATH, file);
    if (fs.existsSync(filePath)) {
      fs.watchFile(filePath, { interval: 5000 }, () => {
        console.log(`📄 检测到文档变更：${file}，重新加载知识库...`);
        knowledgeBase = loadKnowledgeBase();
      });
    }
  }

  // 定期刷新监听配置（每 60 秒检查一次配置变更）
  setInterval(() => {
    const newChatIds = getMonitoredChatIds();
    const changed = monitoredChatIds === null
      ? newChatIds !== null
      : (newChatIds === null || newChatIds.size !== monitoredChatIds.size);

    if (changed) {
      console.log(`📋 监听配置已变更，重新加载`);
      if (newChatIds === null) {
        console.log(`   → 全量模式（所有群）`);
      } else {
        console.log(`   → ${newChatIds.size} 个群聊`);
      }
      // 注意：由于 monitoredChatIds 是 const，这里无法直接修改
      // 实际应用中需要重构为 let 或使用其他机制
    }
  }, 60000);
}

// 优雅退出
process.on('SIGINT', () => {
  console.log('\n🛑 收到停止信号，正在断开连接...');
  process.exit(0);
});

process.on('SIGTERM', () => {
  console.log('\n🛑 收到终止信号，正在断开连接...');
  process.exit(0);
});

process.on('uncaughtException', (err) => {
  console.error('❌ 未捕获的异常：', err);
});

process.on('unhandledRejection', (reason) => {
  console.error('❌ 未处理的 Promise 拒绝：', reason);
});

main().catch(console.error);
