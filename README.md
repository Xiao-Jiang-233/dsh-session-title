# DSH Session Title

DeepSeek Harness 智能会话标题插件，npm 包名 `@littlesirius/dsh-session-title`。

作者：[Xiao-Jiang-233](https://github.com/Xiao-Jiang-233) · [MIT 许可证](LICENSE) · [安全问题报告](SECURITY.md)

**当前是仓库骨架，不是可用的标题插件。** Host 与 Web 入口可以构建和加载，但不会注册标题生成器、添加菜单、读取消息、调用模型或改动现有标题。没有安装到用户的 DSH 环境。

## 本地开始

推荐使用与 CI 相同的 Node.js 版本（见 [.node-version](.node-version)）和随附的 npm。仓库只有一个包，只保留 npm 的锁文件。

```sh
npm ci --ignore-scripts
npm run verify
```

`verify` 依次检查代码风格、类型、双端构建、产物契约及 npm 打包清单。无需 API Key、DSH 账号或本地服务。构建结果位于 `lib/`，不纳入 Git。

| 目录 | 职责 |
| --- | --- |
| `src/host/` | 宿主入口，未来负责标题服务、模型调用和写入校验 |
| `src/client/` | Web 模块工厂，未来负责会话菜单及反馈 |
| `src/shared/` | 两端共享的标识与纯逻辑，不依赖宿主或 DOM |
| `locale/` | 插件管理器读取的中、英文元数据 |
| `scripts/` | 构建双端产物、核对打包范围 |
| `tests/contracts/` | 从实际产物验证插件入口及包的约束 |

## 项目资料

- [设计评审稿 v0.1](DESIGN-v0.1.md)：目标、待定选项及 T01～T18 产品验收场景。
- [贡献流程](CONTRIBUTING.md)：Linear 项目入口、工单引用、分支和评审要求。
- [维护约定](AGENTS.md)：变更边界与自动化协作规则。
- [发布前核对](docs/release.md) · [变更记录](CHANGELOG.md)

当前工程采用 TypeScript，开发时构建，安装端不执行编译脚本。开发包暂以 DSH `0.4.0-rc.1` 为验证基准。设计默认沿用官方 `all-prompts` 自然标题，不追加分类或 Emoji。M1 将逐版验证兼容范围，目前尚未实机验收。

## 开源授权

Copyright (c) 2026 Xiao-Jiang-233

本项目的原创代码、文档和图标均按 [MIT 许可证](LICENSE) 授权。复制或分发全部或实质性部分时，请保留版权声明和许可声明。第三方内容遵循各自的许可证。

当前保留 `private: true`，防止开发包误发布到 npm。这不改变上述开源授权。
