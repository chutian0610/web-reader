# 站点规则巡检报告

生成时间：2026-12-24 · 命令：`npm run rules:check` · 规则总数 60

状态分四类：

- **命中** — 规则命中，取正文成功，结果由规则保证。
- **规则腐化** — 规则命中了域名，但选择器取不到足够正文（`mode: fallback`）。**需要修规则**。
- **规则未覆盖** — 该域名没匹配上规则（通常是文章落在子域上，而规则只写了顶级域）。
- **反爬拦截** — 站点对普通 HTTP 客户端返回 403/405/429 或直接断连，只有真实浏览器能打开。

## 结果

| 状态 | 数量 | 域名 |
| --- | --- | --- |
| 命中 | 23 | blog.cloudflare.com、financialsamurai.com、ilpost.it、jack-vanlightly.com、lesjoiesducode.fr、linux.com、mac4ever.com、npr.org、openingsource.org、pdiffley.dev、pitchfork.com、quantamagazine.org、renatogolia.com、smbc-comics.com、swordscomic.com、techcrunch.com、theverge.com、this-week-in-rust.org、unit42.paloaltonetworks.com、universfreebox.com、vectorware.com、vnexpress.net、zdnet.com |
| 规则腐化 | 0 | — |
| 规则未覆盖 | 1 | developpez.com（文章在子域 intelligence-artificielle.developpez.com，加 `*.developpez.com` 即可） |
| 反爬拦截 | 26 | arstechnica.com、bbc.co.uk、bleepingcomputer.com、cbc.ca、darkreading.com、explosm.net、github.com（限流）、heise.de、igen.fr、ing.dk、lapresse.ca、lemonde.fr、lepoint.fr、monwindows.com、oneindia.com、osnews.com、phoronix.com、raywenderlich.com、royalroad.com、slate.fr、steamcommunity.com、store.steampowered.com、version2.dk、wdwnt.com、webtoons.com、wired.com、zeit.de |
| 无候选页 | 9 | dilbert.com、francetvinfo.fr、ikiwiki.iki.fi、lesnumeriques.com、opensource.com、pseudo-sciences.org、theoatmeal.com、theregister.com、turnoff.us |

采样页记录在 `rules/samples.json`，`npm run rules:check -- --discover` 会自动刷新。

## 这一轮修了什么

12 条「腐化」规则里，**只有一半是真腐化**——另一半是采样页选错了（栏目页、商品页、
节目页被当成了文章页），规则本身没坏。逐条核对后的修改：

| 域名 | 原选择器 | 新选择器 |
| --- | --- | --- |
| ilpost.it | `div.entry-content` | `article` |
| lesjoiesducode.fr | `.blog-post-content img` | `article.lg\:col-span-2` |
| linux.com | `div.content, div[property]` | `div.article-content` |
| mac4ever.com | `div[itemprop=articleBody]` | `article.article` |
| openingsource.org | `article.suxing-popup-gallery` | `div.post-content` |
| pitchfork.com | `#main-content` | `article.story` |
| theverge.com | `h2.inline:nth-child(2), …` | `div.duet--layout--entry-body-container` |
| universfreebox.com | `#corps_corps` | `article` |
| zdnet.com | `div.storyBody` | `article.single-page__content` |
| store.steampowered.com | `.EventDetailsBody` | `div.game_area_description`（浏览器里验证，Node 够不着） |

**规则没改、只换了采样页**的：npr.org（`#storytext` 仍然有效，原采样是节目页）、
smbc-comics.com（漫画页）。

**顺带改了判定逻辑**：漫画站、图集站的正文本来就是一张图，文本量接近零。
现在规则命中判定把**图片算进去**——选器命中且里面有图，就算命中。
smbc-comics.com 因此从「腐化」变成正确返回那两张漫画图。

## 自有规则

规则集分两部分：`source: "miniflux"` 是 vendored 自 Miniflux 的 54 条，
`source: "local"` 是从**实际阅读列表**（`~/Temp/daily-reads/`）里推导出来的 6 条：

| 域名 | 选择器 | 来源文章 |
| --- | --- | --- |
| pdiffley.dev | `article` | Rust Tokio Mutex vs. Std Mutex |
| renatogolia.com | `article.h-entry` | How I let my agents execute a project designed for my team |
| jack-vanlightly.com | `article.entry.h-entry` | What I found running Specular on Apache Kafka consumer groups |
| this-week-in-rust.org | `div.page-content` | This Week in Rust 683 |
| unit42.paloaltonetworks.com | `main.main` | 2026 Wrapped: Unit 42 Insights Edition |
| vectorware.com | `article` | Beating optimized CUDA with ordinary Rust |

推导方式是 `npm run learn-rule -- <url>`：按文本密度与链接密度找出正文容器，
再把它的语义 class/id 变成 CSS 选择器，脆弱选择器（位置型、Tailwind 工具类）会被标出来。

**刻意没做的**：`infoworld.com`（页面是客户端渲染，静态 HTML 里没有正文）、
`daily.dev`（SPA，只能靠位置选择器）、`elastic.co`（没有语义容器）——
这三类宁可交给通用识别，也不写一条随时会腐化的规则。

## 怎么读这份报告

**「反爬拦截」不是规则的问题**，是工具的边界：这些站点只有真实浏览器能打开。
这也正是技能走浏览器路径的原因——技能在用户的浏览器里跑，用的是登录态与真实指纹，
这些站点对它是透明的。Node 侧巡检只能覆盖剩下的一半。

**「无候选页」多半不是问题**：漫画站、单页站、首页即内容站的首页里本来就没有文章链接，
它们的规则只在具体页面类型上生效（如 smbc-comics.com 的漫画页）。
