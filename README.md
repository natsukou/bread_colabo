# bread_colabo

合伙人协作与商业化行动工作台。支持企业邀请与共享、项目任务和阶段看板、交付验收、会议行动和变更历史。新企业会载入标为「示例数据」的演示记录。

本机运行需要 Node.js 24。

```sh
npm test
npm start
```

打开 `http://127.0.0.1:8310`。生产环境配置见 [ECS 部署指南](deploy/README.md)。

实际账户和企业记录存放在运行环境的 SQLite 数据库中。原 ChatGPT Sites 的部署标识通过本地 `.openai/hosting.json` 提供，ECS 构建无需该文件。
