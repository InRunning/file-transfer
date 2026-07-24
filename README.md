# 文件传输助手

一个可本地部署的文件传输助手，支持通过浏览器上传、查看、下载、预览和删除文件。

## 项目结构

```text
.
├── backend/                  # Go + Gin 后端
│   ├── cmd/server/main.go
│   └── internal/
│       ├── config/
│       ├── database/
│       ├── handlers/
│       ├── middleware/
│       ├── models/
│       └── storage/
├── db/init.sql               # MySQL 初始化脚本
├── frontend/                 # React + daisyUI 前端
├── local.example.yaml        # 配置示例
└── local.yaml                # 本地配置，已被 .gitignore 忽略
```

## 配置

复制配置示例并按本地环境修改：

```bash
cp local.example.yaml local.yaml
```

至少需要修改 `auth.password`，MySQL 账号密码按本地实际情况配置：

```yaml
server:
  port: 8080

mysql:
  host: 127.0.0.1
  port: 3306
  user: root
  password: ""
  database: file_transfer

storage:
  files_dir: ./files
  images_dir: ./images

auth:
  password: "请在本地修改"
```

## 初始化 MySQL

```bash
mysql -uroot -p < db/init.sql
```

如果 `local.yaml` 中使用的 MySQL 用户不是 `root`，请确保该用户有 `file_transfer` 数据库的读写权限。

## 启动后端

首次运行会自动创建 `files` 和 `images` 目录。

```bash
cd backend
go mod tidy
go run ./cmd/server -config ../local.yaml
```

后端默认监听：

```text
http://localhost:8080
```

## 启动前端

```bash
cd frontend
npm install
npm run dev
```

前端默认监听：

```text
http://localhost:5173
```

Vite 已配置 `/api` 代理到 `http://127.0.0.1:8080`。

如果后端端口不是 `8080`，可以在启动前端时指定代理目标：

```bash
FILE_TRANSFER_API=http://127.0.0.1:8090 npm run dev
```

## 接口约定

所有受保护接口需要携带认证信息：

```text
Authorization: Bearer <token>
```

图片预览场景也支持通过查询参数携带令牌：

```text
GET /api/files/:id/download?preview=1&token=<token>
```

接口列表：

```text
POST   /api/auth/login
GET    /api/files
POST   /api/files/upload
POST   /api/images/upload
GET    /api/files/:id/download
DELETE /api/files/:id
```

错误响应格式：

```json
{
  "error": "可读错误信息"
}
```

## 使用流程

1. 打开 `http://localhost:5173`。
2. 输入 `local.yaml` 中的 `auth.password`。
3. 登录成功后可以上传普通文件或图片。
4. 普通文件保存到 `files` 目录，图片保存到 `images` 目录。
5. 文件列表中可以下载、预览图片、删除文件。
6. 删除文件会同步删除本地文件和 MySQL 元数据记录。
7. 登录令牌保存在浏览器 `localStorage`，刷新页面会自动恢复登录状态；如果后端校验失败，会回到登录页。
