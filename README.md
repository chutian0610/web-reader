# web-reader

给 AI Agent 用的「网页阅读模式」：把浏览器当前页面抽成干净的 Markdown 正文，
等价于 Firefox 的阅读模式（Reader View）。

对外只有一件东西：一个技能（`skills/web-reader/`）。它把一段自包含的脚本注入页面，
脚本用 [Mozilla Readability](https://github.com/mozilla/readability) 识别正文、
用 [Turndown](https://github.com/mixmark-io/turndown) 转成 Markdown，
**运行时零网络依赖**。

## 为什么

用 `take_snapshot` 读网页，拿到的是整页无障碍树：导航、侧栏、广告、页脚全在里面，
正文占比很低。改用阅读模式算法后，同一篇长文的 token 消耗通常下降一个量级，
而且代码块、表格、标题层级都是结构化 Markdown。

站点规则优先：命中规则的站点直接按规则取正文，结果由人工维护的选择器决定，
不随启发式漂移；规则抽不出东西时回退到通用识别并明确告警。

## 核心特性

- **为浏览器场景设计**：复用当前页面与登录态，不做独立抓取器。
- **确定性优先**：命中站点规则时直接用人工维护的选择器，结果可解释。
- **通用兜底**：未命中规则的页面交给 Readability，并明确返回抽取模式与告警。
- **Markdown 保真**：保留标题层级、列表、表格、链接、图片与代码块。
- **体积可控**：返回结构包含字符数、图片数、截断状态和 iframe 候选。

## 安装

```bash
npx skills add <owner>/web-reader --skill web-reader -a codex -g
```

或本地软链（改代码即时生效）：

```bash
ln -s "$PWD/skills/web-reader" ~/.agents/skills/web-reader
```

安装后即可被 Codex、Claude Code、OpenCode、Cursor 等读取 `SKILL.md` 的 Agent 发现。

## 目录

```text
├── skills/web-reader/          ← 技能本体（安装的就是这个目录）
│   ├── SKILL.md                Agent 指令：怎么调、返回什么、怎么排障
│   ├── scripts/web-reader.js   生成物：注入页面的单文件脚本
│   └── reference/              排障手册
├── src/
│   ├── core/                   抽取链路（预处理 → 规则 → 通用识别 → Markdown）
│   ├── browser/entry.js        浏览器适配层
│   └── node/adapter.js         Node 适配层（测试用）
├── rules/sites.json            站点规则集（87 个域名，54 条来自 Miniflux）
├── test/                       离线 fixture 单测 + 实时抓取测试
├── vendor/                     内置的第三方库与许可证
├── scripts/                    构建、巡检、抓 fixture、抽取
├── site/                       GitHub Pages 静态首页
├── GLOSSARY.md                 术语表
└── docs/adr/                   架构决策记录
```

`skills/web-reader/scripts/web-reader.js` 是生成物，**不要直接改**。
改 `src/` 之后执行：

```bash
./scripts/build.sh
```

## 开发

```bash
npm install          # 开发脚本需要（happy-dom）
npm run build        # 生成注入脚本
npm test             # 启动临时 headless Chrome：fixture + 合成用例，无网络
npm run test:live    # Chrome 加载真实文章：需要外网
npm run test:browser # Node 启动 Chrome CDP：规则 + Readability 兜底
npm run rules:check  # 规则巡检：逐站点输出 命中 / 回退 / 未命中
npm run extract -- <file.html|url>   # 开发用抽取命令
```

Node 只用于开发与测试；技能本身在浏览器里运行，不需要 Node。

`npm test` 和 `test:browser` 都会启动一个带独立临时 profile 的 headless Chrome。
默认用例通过 CDP 拦截并回放本地 fixture，不访问外网；追加 URL 可以做真实页面
smoke 测试，例如
`npm run test:browser -- https://example.com/article`。
若要复用已有调试实例，用 `npm run test:browser -- --cdp http://127.0.0.1:9222`。

`rules:check` 对多数站点会报「抓取失败」：这些站点对普通 HTTP 客户端有反爬（403/405），
只有真实浏览器能拿到页面——这也正是技能走浏览器路径的原因。巡检的价值在于**发现规则腐化**，
而不是替代浏览器。

## GitHub Pages

`site/index.html` 是无构建依赖的静态项目首页；推送到 `main` 后，
`.github/workflows/deploy-pages.yml` 会自动发布到 GitHub Pages。
首次启用时，在仓库的 **Settings → Pages → Build and deployment → Source** 中选择
**GitHub Actions**。

## 站点规则

规则在 `rules/sites.json`，字段与维护方式见 [`rules/NOTICE.md`](rules/NOTICE.md)。
新增或修正一条规则后，跑 `npm run rules:check` 确认它命中。

最近一次全量巡检结果见 [`docs/rules-status.md`](docs/rules-status.md)：
规则集当前覆盖 87 个域名（54 条来自 Miniflux，31 条来自实际阅读列表，
2 条只能在渲染后 DOM 中验证）；巡检报告中的状态对应报告生成时的规则集。
采样页记录在 `rules/samples.json`。

## 许可证

本仓库自有代码采用 MIT。内置第三方库保留各自许可证，见 [`vendor/README.md`](vendor/README.md)
与 [`rules/NOTICE.md`](rules/NOTICE.md)。
