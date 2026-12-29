# Changelog

## 0.8.15 (2026-12-29)

- 扩展兼容范围，新增 DSH 0.4.1-alpha.1、Cordis 4.3.1-alpha.1、Schemastery 3.21.1-alpha.1。
- Add DSH 0.4.1-alpha.1, Cordis 4.3.1-alpha.1, Schemastery 3.21.1-alpha.1 to the supported version ranges.

## 0.8.14 (2026-12-26)

- 兼容目标：DSH 0.4.0-rc.1。保留已有版本范围，验证待完成。
- Compatibility target: DSH 0.4.0-rc.1. Existing version ranges remain; validation is pending.

## 0.8.13 (2026-12-26)

- 安装清单增加对 DSH 0.4.0-alpha.2、Cordis 4.2.2-alpha.4、Schemastery 3.20.2-alpha.4 的支持，原有版本范围保持不变。
- The manifest adds support for DSH 0.4.0-alpha.2, Cordis 4.2.2-alpha.4, Schemastery 3.20.2-alpha.4 and retains the previous version ranges.

## 0.8.12 (2026-12-24)

- Windows 源码 Web 启动器可从较早的日志行找到当前端口的登录入口。普通启动等待已有进程就绪，保留显式堆上限，遇到其它进程占用端口时停止启动。
- The Windows source Web launcher finds the login URL even after later log output, waits for a matching process on normal startup, and supports a local heap limit. It reports a port conflict without stopping the other process.

## 0.8.11 (2026-12-23)

- 插件安装清单新增 Cordis 4.2.2-alpha.3、Schemastery 3.20.2-alpha.3，保留原版本范围。
- The plugin manifest now accepts Cordis 4.2.2-alpha.3, Schemastery 3.20.2-alpha.3. Previous version ranges remain in the manifest.

## 0.8.10 (2026-12-23)

- 插件安装清单新增 DSH 0.4.0-alpha.1、Cordis 4.2.2-alpha.1、Schemastery 3.20.2-alpha.1，保留原版本范围。
- The plugin manifest now accepts DSH 0.4.0-alpha.1, Cordis 4.2.2-alpha.1, Schemastery 3.20.2-alpha.1. Previous version ranges remain in the manifest.

## 0.8.9 (2026-12-15)

- Support DSH 0.3.0-rc.2 source Web by using the Host Remote protocol and preserving the native Plugins panel. Existing shared pins, machine-specific overrides and encrypted credential handling stay intact.

## 0.8.8 (2026-11-30)

- Retain selected machine-local profile entries on receive and their corresponding shared rows and settings on publish.
- 接收时保留指定的本机 profile 补丁行，上传时沿用对应的共享行和设置。

## 0.8.7 (2026-11-30)

- Keep selected shared plugin pins on a single computer while retaining the Git baseline pin and inventory records during upload.
- 允许单台电脑保留指定共享插件的本机固定版本，上传时沿用 Git 基线中的固定版本及安装清单项。

## 0.8.6 (2026-11-30)

- Add a machine-local credential setting. Receive still validates shared ciphertext and applies shared settings. Publish keeps the existing shared ciphertext. Both preserve locally managed credentials when enabled.
- 增加本机凭据保留选项。接收仍验证共享密文并应用共享设置。上传保留原有共享密文。启用后两项操作均保留本机管理的凭据。

## 0.8.5 (2026-11-18)

- Preserve current declared machine-local settings during publication so an older overlay cannot revert a model selected through Settings. Missing current values retain local defaults, explicit pull keeps the configured overlay, and retries use the persisted operation mode.
- 发布时保留当前已声明的本机字段，避免旧 overlay 改回界面中的模型选择。缺少当前值时使用本机默认值，显式拉取仍应用配置中的 overlay，重试沿用持久化操作类型。

## 0.8.4 (2026-11-12)

- Export runtime changes against the applied Git commit when the configuration clone has advanced independently, then merge into its current history. Preserve unapplied remote fields and deletions, local edits and whole-file removals, existing conflict choices and transaction retries. Reject missing or non-ancestor baselines before export and preserve uncommitted drafts.
- 配置 clone 已提前接收新提交时，从已应用 Git 提交导出本机真实差异并合入当前历史，保留远端未应用字段与删除、本机编辑与整项删除，沿用原冲突选择及事务重试。缺失或非祖先基线在导出前拒绝，未提交草稿原样保留。

## 0.8.3 (2026-11-06)

- Preserve prior portable shared values masked by explicit machine overlays during export, consistently across settings and profile configuration. Keep unmasked changes/deletions, original key order, initial-export exclusion and hard machine/local-plugin isolation. Reject invalid prior snapshots before changing the preset baseline.
- 修复 0.8.2 及此前导出会删除被本机 overlay 遮住的共享值；settings/profile-config 统一保留旧可移植值，未遮罩修改与删除照常输出，保留键序避免无关 Git 冲突。没有旧快照不上传本机值，机器字段和 local-only 插件仍隔离；旧快照无效时在修改预设基准前拒绝。正式安装和运行加载仍需独立验收。

## 0.8.2 (2026-11-06)

- Add explicit `localOnlyPlugins` ownership in the existing machine overlay. Use one declaration for portable plugin/environment export, local patch/settings retention, incoming package selection, baseline removals and rollback. Keep undeclared local sources rejected and expose declarations in status.
- 在现有本机配置中声明 `localOnlyPlugins`，统一导出过滤、设置与启停保留、安装及基线删除；未声明的本地来源继续拒绝，状态接口可回读声明。

## 0.8.1 (2026-11-05)

- Share Windows Node resolution and source Web Host identification between launchers and supervisors, including renamed runtime executables; standalone restart recovery copies the helper as well. Bootstrap preserves explicit runtime selection without fixing the default. Existing pause and restart semantics remain unchanged.
- 复用 Windows Node 解析与源码 Web Host 识别，支持更名的解释器；独立重启恢复同时复制辅助脚本。bootstrap 保留显式解释器选择、不固定默认值，保留现有暂停与重启语义。

## 0.8.0 (2026-11-01)

- Remove baseline-approved retired bundles after frozen Web installation, including removal-only updates; preserve unrelated bundle selections.
- Export plugin manifest schema 3, retaining schema 2 reads. Upgrade the synchronizer before importing new manifests so older installers cannot leave a retired bundle selected.
- Web 冻结安装后清理基线批准移除的 bundle，覆盖仅卸载场景；保留其他启停选择。插件清单导出升级为 schema 3，兼容 schema 2 读取；导入新清单前先升级同步器。

## 0.7.21 (2026-10-29)

- Exclude local-overlay fields from both shared settings and the profile patch during profile-config export. Preserve unmasked fields and entry metadata; restore the target computer’s local values when preparing the environment.
- 使用 profile 配置导出时，从共享 settings 和 profile patch 同时排除本机 overlay 字段；保留未屏蔽字段及条目元数据，准备环境时恢复目标电脑自己的本机值。

## 0.7.20 (2026-10-26)

- Stage all target plugin references within the rollback transaction before resolving replacements, preventing superseded Git builds from blocking an upgrade. Official CLI resolution, build approval and frozen installation remain required.
- 在可回滚事务内先写入全部目标插件引用，再解析替换版本，避免已被替换的旧 Git 包构建失败而阻塞升级；保留官方 CLI、构建授权和冻结安装。

## 0.7.19 (2026-10-25)

- Pin Zod 4.6.7 to include the oversized-collection validation fix (GHSA-mrhx-c7xc-m3w5); preserve existing plugin behavior and settings.
- 固定 Zod 4.6.7，包含超大集合校验的资源消耗修复；保留原有插件行为和设置。

## 0.7.18 (2026-10-21)

- 移除客户端启动时的全量状态预热，改为打开管理面板时读取，减少首屏资源竞争；保留请求合并、刷新、失败提示及已有缓存。
- Read full status when the management panel opens instead of prefetching it during startup. Preserve request coalescing, refresh, error reporting, and cached panel data.

## 0.7.17 (2026-10-21)

- 两阶段 Web 安装完成后补启用本次新增的 bundle，修复依赖版本正确但插件未加载的问题；保留原有启停选择，启用失败按原事务恢复。
- Activate newly added Web bundles after the frozen install. Preserve existing bundle choices and restore the previous profile if activation fails.

## 0.7.16 (2026-10-20)

- Initialize the dependency map when a fresh profile has no dependencies field. Keep bundles and unrelated manifest fields and make repeated source alignment idempotent.
- 首次同步支持尚无 dependencies 的空 profile；保留 bundle 与其他字段，重复对齐不产生漂移。


## 0.7.15 (2026-10-20)

- 包信息仅解析 Git 标准输出；诊断日志继续保留在失败信息中，不再混入 JSON。增加带传输诊断的名称与版本核验回归。
- Parse Git package metadata from stdout while retaining diagnostics for failed reads. Transport warnings no longer corrupt a successful manifest response.

## 0.7.14 (2026-10-20)

- 来源预检使用具名的 Git 按需取文件缓存，读取固定提交中的包信息时不预下载无关素材。保留子目录、包名、版本和写前拒绝检查；服务端不支持过滤时仍兼容普通 Git 传输。
- Fetch source metadata through a named Git promisor remote. Preflight reads the selected fixed-commit package manifest without fetching unrelated asset blobs on servers that support filtering; subdirectory and name/version checks remain in place before installation.
- 私有目录拒绝用例按自身文件定位仓库，不依赖运行目录；测试文档明确独立插件的测试归属。
- Make the private-directory rejection fixture independent of the caller's working directory and document standalone test ownership.

## Unreleased — 0.7.13

- 同步固定 Git 提交中的插件子目录，预检对应目录的包名和版本；拒绝路径穿越及额外参数，Desktop 固定来源恢复同时核对锁定子目录。

## 0.7.12 (2026-10-08)

- Desktop 私有 Git 安装在锁文件确认同一仓库和固定提交后恢复来源声明；缺少或错误的提交记录仍拒绝并恢复。

## 0.7.11 (2026-10-08)

- Desktop 接口描述直接读取插件自身的 Zod 依赖，不要求初始化 Web profile。

## 0.7.10 (2026-10-08)

- Web 和 Desktop 复用同一插件版本清单及可移植设置，包括主题、模型和启停状态；目标 profile 仍使用自身安装器及 Web Server 配置。

## 0.7.9 (2026-10-08)

- 自动识别启动器所属 profile；Desktop 插件安装与回滚使用官方管理器，保留应用依赖和待重启状态。
- Desktop 不再启动源码 Web Host，完整退出并重新打开后应用更新。

## 0.7.8 (2026-10-07)

- 缩小图标绘制内容约三分之一，增加方框内的留白。
- Reduce icon artwork by one third with a centered, padded viewBox.

## 0.7.7 — 2026-10-07

- Open this plugin from the Plugins list to access its existing configuration and controls. Settings no longer duplicates its navigation entry.
- 在插件列表中点击本插件进入详情页，即可使用原有配置和操作界面；设置菜单不再重复显示该插件入口。

## 0.7.6 (2026-10-07)

- 为插件列表提供中英文名称与说明，并发布独立的 SVG 图标。
- Publish English and Chinese plugin display metadata and a dedicated SVG icon.

## 0.7.5

- Migrate onboarding and Jev configuration ids when importing legacy shared settings into a DSH 0.2 profile, and omit the retired blue-theme selector.

## 0.7.4

- Refresh the frozen recovery lockfile for the DSH 0.2 runtime and disable implicit peer installation in maintenance clones.

## 0.7.3

- Update DSH compatibility requirements and interfaces for 0.2.1-alpha.1.

## 0.7.2 — 2026-10-03

- Skip dependency reinstallation when rolling back a completed plugin no-op. Configuration and preset verification failures now restore their saved files without requiring an otherwise unused harness source directory. Interrupted and legacy installation records still use the official installer.

已有电脑首次升级管理器时，保留尚未在本机应用的远端预设；本机同步基线只把已经导出或导入的文件认作可删除对象，避免旧管理器未恢复预设却被误判为用户删除。基线保存在 Home，纳入应用恢复，不上传 Git。

验证增加旧管理器升级后的首次导出、首次恢复与后续真实删除。

# 0.7.0

共享环境支持 Home 用户 Agent 预设：上传、拉取、按文件解决冲突、明确删除和失败恢复均包含 `.agent-presets`，携带组装、展示信息、技能与二进制资产，并保留文件执行权限。内置和其他配置根目录不导出，目标电脑未受管的预设保留。

格式 2 新增可选 `agentPresets` 清单；旧快照不删除本机预设，旧管理器可先安装共享清单中的升级版本，双方管理器升级后再同步预设。预检拒绝错误定义、缺失文件、路径越界、链接与已知敏感运行目录。

验证涵盖隔离 Home 往返与删除、二进制恢复、旧快照、错误输入、链接拒绝和两个真实 Git 克隆的上传与冲突处理。

# 0.6.8

跟随 `dsh-usage-plugin` 改名：`catalog.json` 里该条目的 `packageName` 由
`@feiyang666/dsh-usage-plugin` 改为 `dsh-usage-plugin`。`id`、`loaderId`、`repository`
都不动——它仍然是 patch 里的 `usage-plugin` 行与 `vb2250158/dsh-usage-plugin` 仓库。

为什么必须跟着改：`private-plugin-manager.js` 用 `catalog.get(installed.name)` 查表，而
`installed.name` 取已安装包的 `package.json.name`。登记名与实际不符时查表落空，条目降级为
`discoveredPluginStatus`：显示名变成包名、没有说明与更新日志，并且 `manageable: false`，
在「我的插件」页面失去可管理入口。

验证：改名后 `node --test`、以及 profile 内 `catalog.get('dsh-usage-plugin')` 命中。

# 0.6.7

`catalog.json` 新增「用量与消耗」（`@feiyang666/dsh-usage-plugin`，本机 `vb2250158/dsh-usage-plugin` 的 fork），`scope` 为 `global`：它记录跨会话的调用与费用，并提供全局 HTTP 接口，不只影响单个会话。

同版记录上游来源：该 fork 的 `package.json` 在 `dsh` 块写入 `upstreamRepository`，插件管理器（`lib/private-plugin-manager.js` 第 899 行）会把它存为清单里的 `upstreamRepository` 字段，用于区分 fork 与原始项目。

验证：`npm run check`、`node --test`（44 项通过；14 项预先存在的模块解析失败未变，原因同 0.6.6）。

# 0.6.6

插件展示数据新增**作用范围分类**：`catalog.json` 每个条目必须带 `scope`（`session` 会话插件 / `global` 全局插件）和 `description`（一句话说明），`name` 固定为面向用户的显示名。“我的插件”页面把已安装插件按这两个分组展示，并在每组下写明该作用范围的含义；原有 13 个条目已完成分类和说明补全。

`scope` 按效果的作用范围判断，不按仓库或作者。取值缺失或非法时按 `global` 降级，避免把只影响一个会话的插件误显示成全局插件，或反之。字段规范与判定顺序写入 `docs/plugin-manager.md`。

验证：`npm run check`、`node --test tests/private-plugin-manager.test.mjs`（12 项，含新增的作用范围与 catalog 完整性检查）、`node --test tests/private-plugin-manager-client.test.mjs`（4 项，含分组渲染与未分类降级）通过。完整仓库测试仍受当前维护工作树缺失 `plugins/` 子目录影响（14 项预先存在的模块解析失败）。

# 0.6.5

新增显式“保留当前现状”陈旧环境事务接管入口：在隔离维护确认、备份、锁与快照校验通过后，原样归档并移出遗留事务记录；接管未完成时阻断同步、恢复和插件安装。该入口不恢复旧快照、不安装、不上传、不重启，安装一致性与旧事务成功均保持未证明。

修复多锁接管在进程内所有权表冲突导致的幂等/中断续接失败；补充独占维护确认和隔离接管回归测试。

验证：`npm run check`、`node --test tests/stale-takeover.test.mjs`（5 项）和 `npm pack --dry-run` 通过。完整仓库测试仍受当前维护工作树缺失若干依赖/插件测试资源影响。

# 0.6.3

在重启确认框选择取消、关闭或“稍后再说”时，写入 profile 的待重启标记，并显示“已缓存待生效更新；重启 DSH 后加载全部变化。”备注。该标记会保留到后续重启流程处理。

验证：同步测试、语法检查与打包检查。

# 0.6.2

在“拉取并应用 / 重试”、本机插件安装更新或环境恢复成功且需要重启时，管理页面会立即打开确认对话框。确认后自动调用受管 Windows 重启入口；取消则保留“重启并加载”按钮供稍后使用。

验证：同步测试、语法检查与打包检查。

# 0.6.1

首次安装生成独立的 Start DSH.vbs 与 start-dsh.ps1，保存本机启动路径。重启电脑后无需使用旧聚合包脚本或重新配置环境变量即可启动。原有环境的开机入口应改指向这个启动器。

验证：PowerShell 语法解析、30 项同步测试与打包检查；同步执行代码与已通过实际 GUI 验收的 0.6.0 相同。

# 0.6.0

整套 Git 插件与共享配置同步正式版。上传与拉取包含新增、删除、固定版本更新、启停和配置；配置预检、Git 冲突选择、失败恢复、管理器自更新及 Windows GUI 重启使用同一入口。

兼容验收基于干净的官方 DSH 提交 d347e703908d0406b7a7ef80e3a0e594d86b2215。30 项测试、真实双 Home 上传与拉取、实际插件增删及失败回退、首次安装、22 插件启动、含空格路径安装和 GUI 重启后实际进程切换通过。目标电脑的设备地址、资料库挂载和模型服务仍需在首次安装时验证。

迁移要求：正式共享插件使用固定 Git 提交；旧聚合包不再安装；本机开发目录保留，不作为恢复来源。同步密钥在仓库外分发，旧仓库中的密钥需备份后轮换，历史密文仍按旧密钥的访问范围保护。

# 0.6.0-rc.7

Windows 安装通过 cross-spawn 处理带空格的源码与用户目录；重启使用原生绝对路径与隐藏的独立 PowerShell 进程，保留启动和执行日志。

验证：30 项测试、语法检查、带空格目录的真实插件安装通过。GUI 进程切换继续验收。

# 0.6.0-rc.6

报告管理器实际加载版本和内容摘要，区分已安装与运行中版本。GUI 重启使用独立本机脚本并保留重启日志，不依赖更新前的包目录；显式请求重启。

验证：继续执行自更新后的实际进程切换验收。

# 0.6.0-rc.5

GUI 单独安装和卸载也保存完整环境恢复点；恢复不依赖配置仓库已设置。迁移本地开发链接时先移动链接本身，保护源码目录免受安装写入。

验证：干净官方 d347e703908d0406b7a7ef80e3a0e594d86b2215 构建、首次安装、22 插件启动、GUI 新增和卸载通过；真实本地链接转 Git 安装后源码校验未变化。

# 0.6.0-rc.4

修复环境应用与插件安装嵌套锁的释放冲突，修正 pnpm remove 的解析参数；启停状态采用实际补丁值，已有 profile 配置可以保留并通过管理区块调整启停。

验证：真实双环境 Git 上传/拉取、共享设置、删除与新增插件、用户数据保留、安装后失败回退及重试通过；增加独立锁释放与补丁状态回归测试。干净官方源码与首次安装验收仍在执行。

# 0.6.0-rc.3

插件变更先在独立解析目录生成锁文件，再通过官方入口统一安装，避免 pnpm 11 将已安装源码链接误解析为未发布的注册表版本。首次安装复用同一顺序；GUI 保存密钥前验证现有加密快照。

验证：27 项测试、语法检查通过；22 插件环境中管理器固定 Git 更新、重启与实际管理页面加载通过。整套双环境验收仍在执行。

# 0.6.0-rc.2

移除管理器未使用、已拆分的 `dsh-client-runtime` 注入与 peer 声明，避免源码启动环境更新时解析旧接口包。完整部署验收仍在执行。

# 0.6.0-rc.1

候选版本，继续进行整套部署验收。

- 将上传和拉取合并为保存本机修改、Git 合并、配置与插件应用、上传的可恢复流程；增加冲突 GUI 与失败重试。
- 将管理器自身纳入清单，增加 GUI 安装/更新、卸载、密钥设置、环境恢复和重启。
- 提交预检、插件删除基线、跨进程互斥、持久化插件与配置回退记录。
- 凭据格式覆盖订阅账户，并明确删除；隔离 NAS、情感资料配置与 Rabi Manager 地址，保留本机 webserver 配置。
- 源码启动的官方依赖统一绑定到本机 DSH 源码，防止旧 npm 接口导致启动失败。
- 首次安装脚本保留独立恢复运行时和 Windows 恢复入口。

验证：27 项测试及语法检查通过；现有 22 个目标插件的固定 Git 安装和隔离启动检查通过。候选管理器的完整 GUI、自更新与双环境安装验收仍在执行。

# 0.5.9

增加 GUI 检查更新和上传/拉取主操作；缺失清单停止、配置预检、凭据解密前置、本机 overlay 字段剔除。此版本没有完整环境事务、冲突 GUI 或管理器自更新。
