# HarnessGem

HarnessGem 是基于 LibreChat 的多账号 Gemini 聊天项目。用户可以用用户名登录，上传图片、视频和文档，在聊天中直接请求生成图片或短片。管理员可在侧栏的「用量与账单」按账号查看 token、媒体生成次数和预估费用，并逐个批准注册申请。

## 本机启动

需要 Git、Python 3.8+、Node.js 24、npm、运行中的 MongoDB，以及由部署者单独提供的 Gemini 兼容网关。默认在本机 `127.0.0.1:8766` 连接该网关。网关负责上游鉴权，应支持 Gemini 聊天流、图片的 `generateContent` 和视频的 `/v1beta/interactions`。模型可用性取决于网关。

```sh
python3 prepare.py
cd vendor/LibreChat
npm ci
npm run frontend
npm run create-user
npm run backend
```

打开 [本机聊天页面](http://localhost:3080)。在空数据库上，`create-user` 创建的首个账号获得管理员角色。默认关闭公开注册。要开放申请，请先把该管理员的 MongoDB 用户 ID 填入本机 `.env` 的 `REGISTRATION_APPROVER_ID`，再设置 `ALLOW_REGISTRATION=true` 并重启后端。使用新的专用数据库可避免与已有部署混用账号。默认使用 `mongodb://127.0.0.1:27017/HarnessGem`。

## 聊天与用量

- Carbon、Argon、Neon 和 Hydrogen 预设默认启用部署技能。20 项技能涵盖多模态创作、双语编辑、文档审阅、版本比较、项目简报和进度汇报。聊天时可以直接写任务。
- 图片工具默认选择 `gemini-nano-banana-2.1`。视频工具调用 `gemini-omni-1.2-flash`，默认 3 秒，可请求 3 至 15 秒。将网关配置为支持这些模型后，可以输入「生成一段 3 秒的纸飞机降落视频」。
- 管理页按 UTC 月份汇总账号用量。费用按源码中的费率和上游返回的用量估算。缺少定价或用量的记录单列。实际收费以网关账单为准。

## 源码与隐私

`prepare.py` 获取固定版本的公开 LibreChat，应用 `patches/librechat.patch`，再复制 `overlay/` 下的新增源码、配置和技能。每次新安装都会在忽略的 `vendor/LibreChat/.env` 中生成独立的会话和应用密钥。上游基线为 [LibreChat 4700c44](https://github.com/LibreChat-AI/LibreChat/commit/4700c44eb77c142b4f9f8b87476924f22890eb39)。

公开版移除了用户提交模型供应商密钥的 HTTP 路由和输入界面。示例中的 `local-gateway` 是固定的 SDK 占位值。实际推理凭据仅由单独配置的本机网关管理。此仓库只包含源码和通用配置。第三方技能保留各自的来源和许可证。

账号访问控制和媒体链接鉴权保护用户之间的访问。部署者仍可从运行环境、数据库、媒体目录或备份读取聊天和附件。要防止部署者读取历史内容，还需要用户独占密钥的端到端加密。
