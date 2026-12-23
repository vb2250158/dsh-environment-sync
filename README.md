# dsh-environment-sync

0.8.8 支持在本机 DSH Home 的 `private-sync.local.yaml` 中设置 `preserveLocalProfileEntries: [example-entry]`。接收后，指定的 profile 补丁行及其设置以本机为准，包括原有启停属性和缺失状态。发布沿用 Git 基线中对应的共享行和设置。同一 ID 另有普通设置覆盖时，以当前本机行或设置命名空间为准，覆盖配置留在原文件。`localOnlyPlugins` 使用独立的条目 ID。重复行和无法定位的混合插入组会停止同步。

Version 0.8.8 accepts `preserveLocalProfileEntries: [example-entry]` in the DSH Home `private-sync.local.yaml`. Receive keeps the local profile rows and their settings, including disabled metadata and absent rows. Publish retains the corresponding raw shared rows and settings from the Git baseline. If an ordinary settings override also names a protected ID, the current local row or settings namespace takes precedence. The override stays in the local file. Use distinct IDs for `localOnlyPlugins`. Duplicate rows and mixed insert groups without a matching anchor stop the operation.

0.8.7 支持在本机 DSH Home 的 `private-sync.local.yaml` 中使用 `preserveLocalPluginPins: [example-plugin]`。列出的共享插件保留本机现有安装和启用状态。发布沿用 Git 基线里的插件固定来源及其环境依赖和 bundle 记录。远端新增或删除记录照常合并，不会借本机安装补写或复原缺失记录。本机尚未安装的条目继续留空，普通设置同步照常运行。默认无保留项，不能与 `localOnlyPlugins` 重复声明。

Version 0.8.7 accepts `preserveLocalPluginPins: [example-plugin]` in the DSH Home `private-sync.local.yaml`. Listed shared plugins keep their local installation and enabled bundle state. Publish retains their shared pin, environment dependency and bundle records from the Git baseline. Remote additions and deletions still merge, and publish does not add missing shared records from local installations. Missing local installations remain absent. Normal settings synchronization continues. The list is empty by default and cannot overlap `localOnlyPlugins`.

0.8.6 支持独立维护本机登录凭据。在本机 DSH Home 的 `private-sync.local.yaml` 添加 `preserveLocalCredentials: true`。接收仍验证共享密文和同步密钥，并保留本机的 `.credentials.yaml` 和 `plugins/subscriptions/auth.json`。上传保留原共享凭据和加密格式，本机凭据继续留在本机。此开关默认为关闭，须先加载 0.8.6，再按机器配置。

Version 0.8.6 supports computers that manage their own credentials. Set `preserveLocalCredentials: true` in the DSH Home's `private-sync.local.yaml`. Receive still validates the encrypted snapshot and its key, and retains this computer's `.credentials.yaml` and `plugins/subscriptions/auth.json`. Publish retains the existing shared credentials and their encrypted format. The option defaults to off. Load 0.8.6 before enabling it on each computer.

0.8.5 发布本机配置时，合并后的应用保留当前已存在的机器专属字段，包括在界面中新选的默认模型。声明中尚无当前值的字段继续使用本机 overlay 默认值，共享未遮罩字段照常合并。显式拉取应用仍采用本机 overlay；中断事务重试沿用原操作类型。

Version 0.8.5 preserves existing machine-local field values when applying a publication, including a default model selected through Settings. Declared fields without a current value use their local overlay defaults, and unmasked shared fields still merge. Explicit pull retains the local overlay behavior. Interrupted operations resume with their original upload or pull mode.

0.8.3 修复 0.8.2 及此前导出时把本机 overlay 误当作共享字段删除的问题。已有可信快照时，显式 overlay 遮住的可移植叶值保留原共享值；本机差异仍只在该电脑导入时覆盖。settings 与 profile-config 使用同一规则，未遮罩的修改和删除照常同步。首次导出没有旧值时不上传本机值。机器路径、设备地址、凭据内容、固定机器命名空间及 local-only 插件继续排除；环境变量凭据引用和模型标识仍可移植。0.8.4 在配置 clone 已提前接收新提交时，自动从真实 appliedCommit 导出本机差异，再通过 Git 三方合并保留远端尚未应用的改动。本机实际编辑和整项删除仍参与合并，冲突沿原面板选择；缺失或非祖先基线会停止并保留现场，恢复对应 Git 历史后重试。首次接收、HEAD 等于 appliedCommit 和中断操作继续原流程；未提交草稿保持原样。源码验证与正式安装、运行加载分开验收。

Version 0.8.3 fixes exports in 0.8.2 and earlier that treated local overlays as shared-field deletions. Explicitly masked portable leaves retain their prior trusted shared values, while import applies this computer's overrides. Settings and profile configuration use the same rule; unmasked edits and deletions still synchronize. Without a prior snapshot, masked local values stay excluded. Machine paths, device addresses, credential material, fixed machine namespaces and local-only plugins remain excluded; credential environment references and model identifiers remain portable. Version 0.8.4 exports local differences from the real applied commit when the configuration clone has already received newer commits, then merges them through Git without removing unapplied remote changes. Local edits and whole-file deletions participate in the merge, and conflicts use the existing choices. A missing or non-ancestor baseline stops with the environment preserved until its Git history is reconciled. Initial receive, an unchanged HEAD, interrupted operations and uncommitted drafts retain their existing handling. Source checks do not establish installation or runtime acceptance.

0.8.2 支持显式保留机器本地插件。在本机 DSH Home 的 `private-sync.local.yaml` 添加以下字段；默认是空数组。`name` 是包名，`entryIds` 列出该插件的本机设置或 Loader 行 ID，包名不必与行 ID 相同；没有额外行时使用 `[]`。

先安装并加载 0.8.2，再添加声明；旧版不识别这个本机控制字段。其他电脑不复制本机声明，按其实际集成分别配置。

```yaml
localOnlyPlugins:
  - name: local-workspace-plugin
    entryIds: [local-workspace-settings]
```

同一声明从共享插件清单、环境依赖、bundle 选择、设置及 Home/profile patch 中排除这些本机项目；导入保留本机现有依赖、bundle、设置和启停行，远端同名项目不能覆盖它们。直接以声明包名或其子路径加载、未指定 ID 的 patch 行也会保留。文件路径形式的自定义行须指定 ID 并列入 `entryIds`。声明只读取本机文件，不从共享快照读取；未声明的 `link:`、`file:` 或 `workspace:` 依赖仍拒绝导出。该保留字段不会成为设置命名空间。状态 API 的 `localOnlyPlugins` 返回本机声明，用户可在上述文件查看、修改或取消。

0.8.2 keeps explicitly declared machine-local plugins out of portable snapshots. Add `localOnlyPlugins` to the existing local overlay as shown above; it defaults to `[]`. `name` identifies the package and `entryIds` identifies its local settings and Loader rows. Export omits those packages, bundle selections, settings and Home/profile patch rows. Import retains the local dependency, bundle and configuration even if the shared snapshot lists the same name. Bare package/subpath rows are recognized without an ID; file-path rows need an explicit ID in `entryIds`. Shared snapshots cannot change this declaration, and undeclared local-only dependencies still fail export.

Install and load 0.8.2 before adding the declaration; earlier versions do not recognize this local control field. Configure each computer's own integrations instead of copying another computer's declaration.

配置同步目录仍通过插件原有的仓库设置指定，须是同一个私有配置仓库的干净普通 Git clone。未提交草稿保持原样并阻止覆盖；不同用途的 Agent 开发资产可保留原目录，正常环境导入不会调用技能链接脚本或重绑 Codex/WorkBuddy 的资产入口。共享预设仅指 DSH Home 的 `.agent-presets`。同步配置不是复制框架源码；框架和插件源码继续使用公开来源，凭据只以密文进入私有配置仓库。不要将 linked Git worktree 直接用作此同步目录，其 `.git` 文件不满足当前同步锁路径。

The existing repository settings select a clean ordinary clone of the same private configuration repository. Uncommitted drafts remain protected. Environment import does not run Agent-asset linking scripts or move other clients' skill links; portable user presets are scoped to the DSH Home's `.agent-presets`. Public framework/plugin source stays separate from private configuration and encrypted credentials. Linked Git worktrees are not supported as the synchronization directory by the current Git-lock path.

本次维护目标：Windows x64、Node 24.15.0、源码 Web 宿主 DSH `0.2.2-rc.1` / `54931fbd25050ef036e44b1daec931da2bfe7b39`。本仓库验证当前同步拥有者、真实 Git 合并、导出/导入、安装恢复和 Host Remote 描述；正式安装与加载状态由目标电脑另行回读，不把源码检查写成已实装，不追加旧宿主或其他产品矩阵。

Maintained target: Windows x64, Node 24.15.0, source-Web DSH `0.2.2-rc.1` at `54931fbd25050ef036e44b1daec931da2bfe7b39`. Checks cover the current synchronization owner, real Git workflow, export/import, installation recovery and Host Remote metadata. Installation and actual loading are verified separately on the target computer.

0.8.0 导出插件清单 schema 3，并兼容读取 schema 2。先通过官方插件安装入口升级同步器，再拉取 schema 3 清单；旧同步器会在修改 profile 前拒绝新清单。Web 冻结安装后清除已接管且获准移除的 bundle 引用，保留其他插件的启停选择。迁移见 [升级说明](docs/upgrade-0.8.0.md)。

Version 0.8.0 exports plugin manifest schema 3 and reads schemas 2 and 3. Upgrade the synchronizer through the official plugin installer before pulling a schema 3 manifest; older synchronizers reject it before profile changes. After a frozen Web install, removed managed bundles are no longer selected; other bundle choices remain unchanged. See the [upgrade guide](docs/upgrade-0.8.0.md).

Web 安装在现有回滚事务内先暂存清单中的全部目标引用，再调用官方 CLI 解析锁文件，避免解析时重新构建待替换的旧 Git 版本。构建授权、发布前检查及最终冻结安装继续执行。

Web installation stages every target reference inside the existing rollback transaction before official CLI lockfile resolution. Superseded Git sources no longer need rebuilding; build approvals, package checks and the final frozen installation still run.

本仓库的 `npm test` 覆盖环境、安装与恢复流程。独立插件维护各自的测试，不以拆仓前的 `plugins/` 目录或整体仓库的 loader ID 作为依赖。

`npm test` covers environment synchronization, installation and recovery. Independent plugins own their tests without depending on the former monorepo's `plugins/` directory or combined loader IDs.

环境同步客户端在管理面板首次打开时读取完整状态，启动时不预热插件目录；面板继续支持刷新和操作后的状态更新，并合并同时发生的状态请求。

The client reads full environment status when the management panel opens, without prefetching the plugin catalog during startup. Refresh, status updates after operations, and concurrent status-request coalescing remain available.

Web 两阶段安装在冻结锁文件安装完成后启用本次新增且声明 `dsh.bundle` 的包；保留已有 bundle 的启停选择和顺序，不启用普通依赖或仅含客户端的包。启用写入纳入原安装事务，失败恢复原 profile。

Web two-stage installation enables newly added packages declaring `dsh.bundle` after the frozen-lockfile install. Existing bundle choices and order remain intact; ordinary dependencies and client-only packages are not added to the bundle list. Activation belongs to the installation transaction and failures restore the previous profile.

## Desktop profile

接口描述读取插件自身的 Zod 依赖，独立 Desktop Home 不要求初始化 Web profile。

pnpm 安装私有 Git 仓库时可能省略依赖声明中的提交。仅在直接依赖的锁文件同时确认仓库和完整提交时，恢复固定来源声明及锁文件的 `specifier`；缺少记录或提交不匹配时拒绝并恢复，锁定的安装内容不改变。

插件默认使用应用启动器提供的 profile 和 Home。Desktop 安装及恢复通过本应用的官方 `pluginManager`，保留随应用提供的依赖，不写入源码 `link:` 覆盖，也不启动 Web Host。Web 的源码安装与重启流程保持不变。

Desktop 安装期间临时设置 `saveExact`，结束后恢复该设置并保留安装器产生的其他工作区设置；安装后回读版本与固定来源，不匹配即恢复旧包。恢复记录仅包含本次变更的第三方包，不重装无关包或随应用提供的包。

Web 与 Desktop 共用插件版本清单、主题、模型和其他可移植设置；清单中的 `profile` 标记导出来源，不阻止这两种宿主相互导入。实际安装写入明确指定的目标 profile，不复制 `node_modules`。源 profile patch 的可移植设置与启停配置应用到目标，目标自身的 Web Server 配置保留；随应用提供的必需 bundle 不被替换。Desktop 安装不提前启用新包，环境应用后再同步 bundle 选择，完全退出并重新打开后生效，关闭窗口仅隐藏应用。外部脚本不能用源码 CLI 修改 Desktop profile。

This release supports DSH 0.4.0-alpha.1 source Web and retains the existing DSH 0.2 peer ranges. See [compatibility details](docs/dsh-0.2-compatibility.md).

通过 Git 同步整套 DSH 插件与共享配置。公开和私有插件均使用固定提交，私有环境仓库保存清单、配置和加密凭据；聊天、附件、运行日志和本机资料库不上传。

## 通用注意事项

以下各条与具体电脑无关：换机、换目录、换 Windows 用户后依然成立。多数同步事故都源于其中某一条被忽略。

### 路径与设备不跨机成立

不同 Windows 用户、不同 DSH Home 的安装互不代表对方。**不要从另一台电脑的盘符或目录推断本机路径**，每次先确认当前 DSH Home、profile、实际进程与授权再动手。网络地址、NAS 路径、资料库位置等设备相关设置不进入共享配置；机器专用的额外字段登记在本机 `private-sync.local.yaml`。资料库与会话数据不随本仓库复制。

### 固定提交必须已推送到远端，且稳定可取

Git 服务端支持过滤时，来源预检只取提交、目录和选定的包信息，其他素材留到正式安装阶段；不支持过滤时保留 Git 的普通传输。预检仍按完整提交核对包名和版本。

On Git servers that support filtering, source preflight fetches commit/tree objects and the selected package manifest. Unrelated assets remain for the official installer. Servers without filtering retain ordinary Git transfer; fixed-commit package name/version checks still run before profile changes.

仓库子目录中的插件使用 `github:owner/repository#<40位提交>&path:packages/plugin`，也支持 `git+https://github.com/owner/repository.git#<40位提交>&path:packages/plugin`。子目录仅接受由字母、数字、下划线和连字符组成的相对路径段，不接受绝对路径、点路径段、反斜杠、编码路径或其他参数。安装前读取该提交中子目录的 `package.json`，核对包名和版本；Desktop 恢复被安装器规范化的来源时，锁文件也必须确认同一子目录。

清单中的 `specifier` 钉的是完整提交，安装时会到远端**按该提交取包**。三条相关约束：

- **钉一个只在本地存在的提交，会在取包阶段失败，并把本机仓库弄脏——脏仓库会阻塞下一次同步。**「本地能拉到」不代表远端有，以远端能列出该提交为准。
- **「远端现在能取到」也不等于永久能取到。** 只有**从某个分支头可达**的提交是稳定的；仅存在于本地、之后才推送或从未推送的提交，可能现在取得到、被回收后就取不到。核对该提交与远端分支的关系，而不是只确认「取到过一次」。
- **核对时使用完整提交号。** 用缩写向远端取包会被当成引用名解析并报「找不到该引用」，这是取法错了，不代表提交缺失。

fork 类插件通常同时存在自己的仓库与原作者远端，而分支的上游跟踪**可能指向原作者仓库**——据此判断「有没有推送」会得出相反结论。**先确认远端列表**，以清单中声明的那个仓库为准。

### 密钥只在机器之间人工传递

同步密钥保存在本机 `private-sync.key`，**不进入仓库**；**不能在新电脑上重新生成**去代替原有密钥，它是解密既有快照的唯一凭据。只能从一台**能解密当前快照**的电脑通过安全渠道传递。密钥、解密后的凭据、资料库与会话数据都不得提交，也不应出现在日志或分享内容里。

### 清单管不到的东西

- **浏览器配套扩展是独立对象**：它由某个插件附带的目录提供，需要在浏览器扩展管理页以「加载已解压的扩展程序」手动加载，与插件清单是两回事。**不要因为提示缺少扩展就认为清单缺项。**
- **扩展更新是两个动作**：先在扩展管理页**重新加载扩展**（浏览器只在加载那一刻读取清单文件），再**刷新已打开的页面**。只做前者，页面上已注入的旧脚本仍会报错，看起来像「更新没生效」。
- 首次接入**不会卸载清单之外的已有插件**；只有已被同步基线接管的插件才参与自动删除。

### 以当前文件为准，不以历史印象为准

- 插件数量随增删变化，**读取当前清单**，不要把过去截图或记录中的数字当成目标。
- **取到 Git 引用不等于已安装、已加载**；旧索引与「已安装插件无更新」都不构成完整清单。
- **磁盘上的版本正确不等于页面已生效**：需要重启并**核对运行版本**。安装完成不等同于旧进程已加载新代码。

### 冲突与外部改动

- 冲突是**按文件**选择本机或远端完整版本，不是逐字段合并。先读差异，不要随意覆盖双方都改过的文件。
- 仓库中由外部程序留下的未提交改动会被**保留并阻止覆盖**，应先用 Git 客户端提交或另行保存，**不要用 reset / clean 覆盖**。
- **重复同步应无新提交**，这是判断同步是否健康的一个简单信号。

## 首次安装

使用已安装并构建的 Windows DSH 源码环境，设置 `DSH_SOURCE_ROOT`。当前兼容检查使用 DSH `0.1.3-alpha.1` 源码接口（上游提交 `d347e703908d0406b7a7ef80e3a0e594d86b2215`）。本插件不更新或覆盖 DSH 源码。

克隆本插件的 `v0.6.1` 发布标签并记录其完整提交，在 PowerShell 执行：

```powershell
./scripts/bootstrap-environment.ps1 -SourceRoot <DSH源码目录> -Repository https://github.com/<owner>/<private-environment>.git
```

Git 必须已获得私有仓库读取权限。首次进入“插件 → 环境同步 → 配置”，填写与原电脑相同的同步密钥，然后点击“拉取并应用”。密钥只保存在本机 `private-sync.key`，通过仓库之外的安全渠道传递。安装目录中的恢复运行时须保留；本机 `Recover DSH.vbs` 提供不依赖 DSH 页面启动的恢复窗口。

Windows 源码 Web 启动支持用 `DSH_NODE_BIN` 指定版本兼容、具有独立名称和图标的 Node 可执行文件，不覆盖系统 Node。解析顺序仍为显式 `DSH_NODE_BIN`、标准安装路径、`PATH`。bootstrap 仅在用户已显式设置非空 `DSH_NODE_BIN` 时，把其解析后的路径写入生成的启动和恢复脚本；未设置时不固定默认解释器。`scripts/dsh-web-runtime.ps1` 提供 `Resolve-DshNodeRuntime` 和 `Get-DshWebHostProcesses`，供启动器与本机守护共同使用；Host 识别同时检查所选可执行文件名、完整路径、官方源码 Web CLI 参数和端口，不依赖固定的 `node.exe` 名称。自定义守护应保留同一个 `DSH_NODE_BIN`，不能再次覆盖为系统 Node。单独复制 `ensure-dsh-web.ps1` 到恢复目录时，必须同时复制该辅助脚本；缺失辅助脚本会明确报错。当前启动器不读取 `web-supervisor.stop`，维护暂停与恢复仍由部署者现有的启动和守护流程负责，本更新不改变其语义。

Windows source Web launchers accept `DSH_NODE_BIN` for a compatible Node executable with a deployment-owned name and icon, leaving the system Node unchanged. Resolution remains explicit `DSH_NODE_BIN`, standard installation paths, then `PATH`. Bootstrap records a resolved runtime path in generated startup and recovery scripts only when the user explicitly supplied a nonempty `DSH_NODE_BIN`; otherwise the default remains dynamic. `scripts/dsh-web-runtime.ps1` exports `Resolve-DshNodeRuntime` and `Get-DshWebHostProcesses` for the launcher and local supervisor. Host identification checks the selected executable filename, full path, source Web CLI arguments and port. A custom supervisor must preserve the same selection. Copy the helper alongside any standalone recovery copy of `ensure-dsh-web.ps1`; a missing helper fails explicitly. The launcher does not read `web-supervisor.stop`; existing deployment pause and resume behavior remains unchanged.

Windows 启动器默认等待 300 秒，并在当前 Host 的启动日志中按端口查找登录入口。普通启动遇到同一进程尚未就绪时会继续等待。超时或端口归属不符时会报错并保留原进程。可向 `ensure-dsh-web.ps1` 传入 `-StartupTimeoutSeconds` 调整等待时间，或用 `-MaxOldSpaceSizeMiB` 保留本机 Node 堆上限，默认采用 Node 自身设置。

The Windows launcher waits up to 300 seconds by default and looks up the login URL for the selected port in the current Host log. A normal launch waits for a matching process to finish starting. A timeout or a port owned by another process leaves that process running and reports an error. Pass `-StartupTimeoutSeconds` to `ensure-dsh-web.ps1` to adjust the wait or `-MaxOldSpaceSizeMiB` to retain a local heap limit. Node sets the heap limit by default.

## 日常操作

### 接管遗留环境事务（仅维护窗口）

如果 profile 中遗留 `applying`、`restore-failed` 或其它未完成事务，**不要直接点击重试、拉取并应用、上传或安装插件**；旧流程可能先恢复旧快照并继承上传意图。确认所有 Agent/网页工作已妥善收尾，并从当前运行 profile、清单、锁文件和实际进程完成只读核对后，才可在同一台机器的维护窗口运行：

```powershell
node scripts/takeover-stale-transactions.mjs `
  --dsh-home <绝对 DSH Home> `
  --profile <profile> `
  --repository <绝对私库克隆> `
  --backup-directory <DSH Home/backups/本轮目录> `
  --confirm-preserve-current `
  --acknowledge-unverified-installation `
  --confirm-exclusive-maintenance
```

该入口只备份当前文件并原样移出遗留 journal，**不恢复快照、不安装、不上传、不重启**；回执中的安装一致性、旧事务成功和同步成功仍为未证明。备份目录必须位于该 DSH Home 的 `backups` 子目录；任何锁、路径漂移、符号链接、备份不一致或中断都会拒绝并保留 pending 门禁。接管完成后，另行按当前清单执行官方安装入口并核对固定提交、解析目录、loader、运行进程和页面；不能把接管回执当作新版已加载。不要从备份目录运行旧脚本，也不要在 Agent 仍活动时调用重启入口。

重启电脑后可双击 DSH Home 中的 `Start DSH.vbs` 启动服务，再打开本机 DSH 页面。启动器保存本机源码与 Home 路径，不依赖旧聚合包环境变量；需要自动启动时可将该入口的快捷方式放入 Windows 启动目录。

- **检查更新**：只获取远端引用。
- **上传改动**：自动记录插件新增、删除、版本和共享配置；先保存本机修改，再合并远端并上传。
- **拉取并应用 / 重试**：保存已接入电脑的本机修改，合并 Git 更新，预检固定提交和密钥，安装、升级、删除插件并应用配置。首次恢复直接使用共享环境。
- **安装 / 更新插件**：输入 GitHub 仓库地址，自动解析固定提交。卸载保留插件用户数据；上传后其他电脑可以同步这一变化。
- **冲突选择**：查看本机与远端文件，选择保留的完整版本。双方历史均保留；冲突解决前不覆盖运行配置。加密凭据不以明文显示。
- **重启并加载**：插件或环境更新需要重启时会先显示确认对话框；确认后调用受管 Windows 重启入口。取消、关闭或选择稍后再说会写入本机待重启标记，显示待生效备注并保留此按钮。安装完成不等同于旧进程已经加载新代码。
- **恢复上次环境**：恢复配置和插件；网络造成恢复失败时保留恢复点供重试。

管理器自身记录在共享清单中，能随其他插件更新；普通清单删除不会卸载管理器。首次接入不会卸载清单之外的已有插件；之后只自动删除本机同步基线中已接管的插件。当前安装对象应先完成来源整理，本地开发 link 不能冒充可恢复版本。

## 配置与凭据

`environment.json` 格式 2 保存同步范围，旧格式 1 只读迁移。`config/plugins.json` 保存精确版本与来源。原作者和 fork 信息随记录保留，不改变仓库的公开或私有属性。

0.7.0 起，Home 下的 `.agent-presets/<id>/` 随共享环境上传并恢复，包括 `agent.cordis.yml`、可选 `preset.yml`、技能和二进制资产；内置预设与额外配置根目录不在该范围。文件保留原目录和 Git 历史，冲突按文件选择；`environment.json.agentPresets` 记录文件、执行权限与明确删除。只有此前记录过的文件会同步删除，目标电脑的其他预设保留。没有此字段的旧快照不改动本机预设；两台电脑均须升级管理器至 0.7.0 后同步预设，旧管理器仍可读取格式 2 并安装共享清单中的新管理器。

预设是受信任的可执行配置。该目录只能放准备跨机共享的定义、技能与资产；不要放凭据、聊天、附件或机器路径。链接、特殊文件、路径越界、已知凭据与运行数据目录、缺少组装文件或错误 YAML 均在预检时拒绝，不递归读取链接目标。预设文件纳入同一应用恢复记录，失败时恢复原内容与权限。

0.7.1 起，Home 的 `.dsh-agent-presets-sync-baseline.json` 区分已受管文件与尚未恢复的远端文件。首次升级或接入时，缺少远端文件不代表删除；应用后才接管删除语义。该基线只留在本机，并随应用失败恢复。

### 插件展示数据（`catalog.json`）

管理页面的插件显示名、作用范围分类和说明来自插件自带的 `catalog.json`，与版本和来源（私有仓库的 `config/plugins.json`）分开维护。每个条目必须带：

- `name` —— 面向用户的**显示名**，中文短名，不是包名。
- `scope` —— **作用范围**，取值 `session`（会话插件）或 `global`（全局插件）。
- `description` —— 一句话说明；`details` 补充边界和生效方式。

`scope` 按**效果的作用范围**划分，不按仓库或作者：只改变单个会话界面与行为的算会话插件（主题、聊天展示、模型下拉、按会话挂载的面板）；提供跨会话能力、注入约束或注册全局工具的算全局插件（网络、搜索与模型提供方、约束注入）。取值缺失或非法时按 `global` 处理，避免把全局插件误显示成只影响一个对话。完整字段表与判定顺序见 [docs/plugin-manager.md](docs/plugin-manager.md)。

`settings.yaml`、home/profile patch 和 `AGENTS.md` 使用 Git 历史。NAS 设置、情感资料库路径及会话绑定、Rabi Manager 地址不进入共享 settings；目标电脑的 webserver 配置保持本机值。其他机器专用字段可登记在 `private-sync.local.yaml`。

使用 profile 配置保存设置时，`private-sync.local.yaml` 登记的本机字段同时从共享 settings 和 profile patch 中排除；同一配置中的其他字段及插件条目元数据保留。目标电脑应用共享配置时，恢复其自己的本机字段和 webserver 配置。

`.credentials.yaml` 与 `plugins/subscriptions/auth.json` 共同加密到 `credentials.enc.json`，使用 AES-256-GCM 和 scrypt。显式删除的凭据不会从旧文件复活；可选文件只有明确删除记录才会从目标移除。同步密钥、解密后的凭据、资料库及会话数据不得提交。

源码版 DSH 的官方接口依赖在每台电脑上自动绑定到同一份 `DSH_SOURCE_ROOT`，避免旧 npm 接口与新源码混用。这些官方依赖路径和本机锁文件不进入共享插件清单；共享插件本身保持固定 Git 来源。

## 失败与恢复

Git 操作、插件安装和环境应用分别互斥。操作阶段和恢复点保存在 profile 下的 `.dsh-environment-operation.json`、`.dsh-plugin-operation.json`、`.dsh-environment-restore.json`。这些本机文件可能包含设置或凭据，只留在本机。

拉取前保存本机共享修改；应用前验证所需文件、密钥和变更插件的 Git 提交。报告安装失败时，尝试按原清单与锁文件恢复；进程中断后下一次操作先处理未完成的恢复。断网不能保证立即恢复全部包，但不会丢弃恢复记录。

仓库中由外部程序留下的未提交改动会被保留并阻止覆盖，可通过 Git 客户端提交后继续。上传被远端新提交拒绝时，重试会重新合并。完整回退仍需原固定提交可获取。

## 开发检查

```powershell
pnpm test
pnpm run check
npm pack --dry-run
```

测试包含两个真实 Git 克隆的修改保留、冲突选择与失败重试；插件安装单元测试使用模拟安装器。发布验收另行执行真实 Git 包安装、启动和 GUI 检查。测试结果不能代替目标电脑的设备、网络或真实模型请求验收。

MIT

插件同步没有执行安装命令时，0.7.2 的配置回滚只恢复保存的文件；中断安装和旧恢复记录仍通过官方安装器恢复依赖。

## Plugin display metadata

The plugin list shows **Environment sync** in English and **环境同步** in Chinese, following the DSH interface language. `locale/en.json` and `locale/zh.json` provide the title and description; `icon.svg` supplies self-contained artwork. The package exports and publishes these resources. The icon is adapted from Lucide; see [ICON_LICENSE.txt](ICON_LICENSE.txt).

## 插件设置入口

在插件列表中点击本插件进入详情页，即可使用原有配置和操作界面；设置菜单不再重复显示该插件入口。

The icon uses a centered 36 × 36 viewBox to leave more space around the artwork inside the plugin icon frame.

Fresh profiles may omit dependencies. Source alignment creates the dependency map before adding the official interfaces required by their plugins.
