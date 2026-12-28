# 贡献流程

## 授权与安全

提交前请确认你有权按 [MIT 许可证](LICENSE) 提供原创代码、文档和图标。引入第三方内容时，请注明来源、许可证和需要保留的声明。

涉及会话泄露、越权操作或凭据暴露时，请按 [安全报告流程](SECURITY.md) 私下联系维护者，不要把复现细节贴到公开工单。

## Linear 工单

团队 `littlesirius` 在 [dsh-session-title](https://linear.app/xiao-jiang/project/dsh-session-title-1ab35e7d56bb) 跟踪任务。`P-XIA-1` 是项目编号，不是工单号。

- 开工前先查已有工单，确认它属于本项目。关联时使用实际的 `XIA-<数字>` 编号和工单链接，不要用项目编号代替。
- 有工单时，把编号放进分支名或 PR 标题，例如 `fix/xia-<数字>-stale-rename`，并在 PR 正文粘贴工单链接。
- 没有工单或不能访问 Linear 时，引用 GitHub Issue 或设计稿中的验收编号即可，不必重复建单。

这些是仓库约定。自动关联 PR 还需要为对应的远程仓库启用 [Linear 的 GitHub 集成](https://linear.app/docs/github)。

## 从问题到变更

1. 缺陷先给出最小复现、预期与实际结果。改变命名规则、发送给模型的内容或固定状态时，先讨论行为和验收标准，再改实现。
2. 从 `main` 创建短分支，例如 `fix/stale-rename` 或 `docs/local-checks`。一个 PR 只解决一个问题，不混入批量格式化。
3. 对缺陷先写能暴露问题的测试。复用 [设计稿](DESIGN-v0.1.md) 中的案例编号，注明哪些是新增场景。
4. 运行本地检查，在 PR 中给出实际结果和未覆盖范围。用户可见的变化写入 [未发布记录](CHANGELOG.md)。

## 开发与检查

在仓库根目录工作。首次使用或锁文件变化后运行 `npm ci --ignore-scripts`。如需更新依赖，同时评审包清单和锁文件，不提交生成的 `lib/` 或安装目录。

| 命令 | 用途 |
| --- | --- |
| `npm run format` | 格式化源码、脚本、测试和受管 JSON，不改设计稿 |
| `npm run lint` | 检查格式、导入顺序与静态规则，不写文件 |
| `npm run typecheck` | 严格检查 TypeScript 源码，不生成文件 |
| `npm run build` | 输出 Host ESM 和浏览器普通脚本 |
| `npm test` | 先构建，再运行 Node 内置测试 |
| `npm run check:pack` | 构建后执行，核对 npm 实际会打包的文件，不写压缩包 |
| `npm run verify` | 完整检查。Windows 和 Linux 的 CI 使用同一命令 |

## 改动放在哪里

- Host 管理业务和副作用，Client 负责界面。只有两端实际共享的值和纯函数才进入 `src/shared/`。
- 入口、导出、语言资源和安装声明的测试放在 `tests/contracts/`。业务测试按实际功能放到 `tests/host/`、`tests/client/` 或 `tests/shared/`，不提前创建占位文件。
- 统一 UTF-8、LF、两空格缩进。公开标识符使用英文；用户可见文字同时提供中英文。
- 测试使用合成对话和可控的模型返回。不得在仓库、Issue 或 CI 日志中粘贴密钥、真实对话、完整请求或本机用户配置。

## 评审与合并

建议提交或 PR 标题采用 `类型(范围): 变更`，例如 `test(bundle): 检查客户端入口`。常用类型为 `feat`、`fix`、`test`、`docs`、`build`、`ci`、`chore`。

评审时先检查修改范围和测试证据，再核对失败路径、隐私边界与回滚。涉及真实 DSH 的验证必须另获授权，在隔离环境执行，按 [发布前核对](docs/release.md) 留下记录。合并不自动发布。
