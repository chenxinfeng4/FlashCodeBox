# AGENTS.md — 代理工作规范

本文件约束 AI 代理（OpenCode/Claude 等）在本仓库中的操作行为。

## 🔴 铁律：未经用户确认，禁止动 Docker 部署

- **禁止**在用户明确确认之前执行任何会改变 Docker 状态的操作：
  `docker compose build` / `up` / `restart` / `stop` / `down`、`docker build`、删除镜像/容器/卷等。
- 每次改动完成后，**先在 12346 端口的裸二进制实例上验证**，向用户报告结果，
  等用户说"可以/确认/更新 docker"之后，才能执行 `docker compose up -d --build` 更新 12345。
- 只读查看（`docker ps` / `logs`）不受限制，但不要借机做任何写操作。

背景：12345 是用户的生产实例，反复 build + 重启会打断使用且耗时；
用户要求迭代过程全部走二进制流程，Docker 只在确认后一次性更新。

## 标准迭代流程（改动 → 验证 → 等确认）

```bash
# 1. 前端构建（产物输出到 internal/web/dist，会被 go:embed 打进二进制）
cd frontend && npm run build

# 2. 编译静态二进制
CGO_ENABLED=0 go build -trimpath -ldflags "-s -w" -o /tmp/opencode/flashcodebox ./cmd/flashcodebox

# 3. 重启 12346 验证实例（独立数据目录，与生产隔离）
PID=$(ss -tlnp | grep ':12346' | grep -oP 'pid=\K[0-9]+' | head -1)
kill $PID 2>/dev/null; sleep 1
cd /tmp/opencode && setsid nohup ./flashcodebox -port 12346 -data /tmp/opencode/fcb-12346-data \
  > /tmp/opencode/fcb-12346.log 2>&1 < /dev/null &

# 4. 验证（curl / Playwright），报告结果，等用户确认
# 5. 用户确认后，才允许：docker compose up -d --build
```

## 环境速查

| 端口 | 形态 | 用途 |
|---|---|---|
| 12345 | Docker（compose，数据在命名卷 `flashcodebox_flashcodebox-data`） | 生产实例，**确认后才更新** |
| 12346 | 裸二进制 `/tmp/opencode/flashcodebox`，数据目录 `/tmp/opencode/fcb-12346-data` | 开发验证实例，随时可重编译重启 |

- 前端是 React + Vite（`frontend/`），构建产物 embed 进 Go 二进制（`internal/web/dist`），
  **改前端后必须 `npm run build` 再 `go build`**，只重启二进制不会带上新前端。
- 后端 Go：`go build ./... && go vet ./...` 自查；测试用 Playwright（已装，python3）。
- 配置持久化在 SQLite `settings` 表，改代码默认值不影响已初始化实例（需改库或后台调整）。
