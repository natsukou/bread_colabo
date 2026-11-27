# ECS 自托管

工作台使用 Node.js 24（含 `node:sqlite`）和本机 SQLite。运行无需 npm 第三方依赖或外部登录服务。保留原有 Sites 构建路径，ECS 入口使用 `npm start`。

## 本机检查

```sh
npm run build
npm start
```

访问 `http://127.0.0.1:8310`，默认数据库位于 `.ecs-data/workbench.sqlite`。首次打开一家企业时写入带「示例数据」标记的原站样例，包含示例会议、关联任务和变更历史。

## 发布

1. 将项目内容放在 `/opt/bread-workbench`。确认已有 Node.js 24，若不在 `/usr/bin/node`，调整 systemd 文件中的 `ExecStart`。运行 `npm run build`。应用目录应由部署管理员管理并允许服务用户读取。
2. 将 `bread-workbench.service` 放入 `/etc/systemd/system/`，执行 `sudo systemctl daemon-reload` 和 `sudo systemctl enable --now bread-workbench`。检查 `curl -fsS http://127.0.0.1:8310/health`；应用端口只监听回环地址。
3. 将 `bread` 的 DNS A 记录指向目标 ECS 公网 IP。在现有 Nginx 的生效配置目录加入独立的 `bread.ai-lux.org.nginx.conf`。确认端口 80 和 443 可达后，执行 `sudo nginx -t`、`sudo systemctl reload nginx`，再使用已有的证书签发流程，例如 `sudo certbot --nginx -d bread.ai-lux.org --redirect`，配置 TLS 和 HTTP 到 HTTPS 的跳转。已有 CDN 或代理时，按当前可信代理链配置真实客户端 IP；不要直接信任客户端提供的 IP 头。
4. 检查 HTTPS 证书、HTTP 跳转和 `curl -fsS https://bread.ai-lux.org/health`，再用两个账号核对邀请、共享记录与企业隔离。

每个账号可以创建 20 家企业。创建者通过七天有效、仅可成功加入一次的邀请代码添加成员，也可以移除成员。成员可以查看和更新企业记录，历史记录会保留操作者。注册时提供邮箱或手机号作为登录名，密码至少 12 个字符，恢复码在注册或重设密码时显示。

服务数据保存在 `/var/lib/bread-workbench/workbench.sqlite`。运行期间用 SQLite 的在线备份功能生成备份，避免只复制正在写入的主数据库文件。源代码里的示例数据会自动初始化。原 Sites 线上新增记录若要迁移，需要另行导出 D1 数据并确定导入到哪家企业。
