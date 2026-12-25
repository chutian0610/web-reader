# 站点规则巡检报告

最近增量巡检：2026-12-25 · 最近全量巡检：2026-12-24 · 规则总数 87

状态分五类：

- **命中** — 规则命中，取正文成功，结果由规则保证。
- **规则腐化** — 规则命中了域名，但选择器取不到足够正文（`mode: fallback`）。**需要修规则**。
- **规则未覆盖** — 该域名没匹配上规则（通常是文章落在子域上，而规则只写了顶级域）。
- **需浏览器** — 规则只在渲染后的 DOM 里成立，Node 侧测不到（静态 HTML 里没有正文）。
- **反爬拦截** — 站点对普通 HTTP 客户端返回 403/405/429 或直接断连，只有真实浏览器能打开。

## 结果

### 2026-12-25 本地规则增量巡检

这次只检查 31 条 `source: "local"` 规则，不包含 Miniflux 规则和渲染后规则。
首轮结果为 28 命中、2 规则腐化、1 反爬限流（`uber.com` 返回 429）。
修正选择器后，`collabora.com` 与 `postgresql.org` 均复测命中；
因此本轮 31 条规则最终确认 30 命中、1 条受限流影响。

| 域名 | 原选择器 | 新选择器 | 复测 |
| --- | --- | --- | --- |
| collabora.com | `article` | `div.newsroom2019PostBodyWrapper` | 命中，31099 字符 |
| postgresql.org | `article` | `#pgContentWrap` | 命中，729 字符 |

`uber.com` 的失败发生在首页文章 URL 请求阶段，属于 429 限流；没有证据表明规则失效，
复跑后再判断。

### 2026-12-24 全量巡检

| 状态 | 数量 | 域名 |
| --- | --- | --- |
| 命中 | 24 | blog.cloudflare.com、github.com、ilpost.it、jack-vanlightly.com、lesjoiesducode.fr、linux.com、mac4ever.com、npr.org、openingsource.org、pdiffley.dev、pitchfork.com、quantamagazine.org、renatogolia.com、smbc-comics.com、store.steampowered.com、swordscomic.com、techcrunch.com、theverge.com、this-week-in-rust.org、unit42.paloaltonetworks.com、universfreebox.com、vectorware.com、vnexpress.net、zdnet.com |
| 规则腐化 | 0 | — |
| 需浏览器 | 2 | infoworld.com、daily.dev（见下节） |
| 反爬拦截 | 27 | arstechnica.com、bbc.co.uk、bleepingcomputer.com、cbc.ca、darkreading.com、developpez.com、explosm.net、financialsamurai.com、heise.de、igen.fr、ing.dk、lapresse.ca、lemonde.fr、lepoint.fr、monwindows.com、oneindia.com、osnews.com、phoronix.com、raywenderlich.com、royalroad.com、slate.fr、steamcommunity.com、version2.dk、wdwnt.com、webtoons.com、wired.com、zeit.de |
| 无候选页 | 9 | dilbert.com、francetvinfo.fr、ikiwiki.iki.fi、lesnumeriques.com、opensource.com、pseudo-sciences.org、theoatmeal.com、theregister.com、turnoff.us |

采样页记录在 `rules/samples.json`，`npm run rules:check -- --discover` 会自动刷新。

**关于波动**：反爬名单里的 `developpez.com` 与 `financialsamurai.com` 上一轮都是命中的，
这轮失败属于间歇性反爬，不是规则问题。同一个站点两次跑出不同结果，先复跑再下结论。

## 渲染后规则

有些站点的正文只存在于**渲染后的 DOM** 里——静态 HTML 是空壳，正文由前端 JS 写进去。
这类站点的规则只能从浏览器里的实际 DOM 推导，Node 侧永远测不到，因此单独标记为
`browserOnly: true`，巡检时单列成「需浏览器」，不会混进腐化列表。

| 域名 | 选择器 | 浏览器实测 |
| --- | --- | --- |
| infoworld.com | `section.foundry-layout-article` | `mode: selector`，8168 字符，9 图 |
| daily.dev | `div.mb-5 > div[class*="markdown_"]` | `mode: selector`，1743 字符，不含评论区 |

`daily.dev` 用属性子串匹配（`class*="markdown_"`）而不是写死 CSS Module 的哈希后缀
（`markdown__WXWQx`），这样站点重新构建时选择器不会失效。

**`elastic.co` 没有加规则**：它的博客正文没有稳定锚点（连 `article`/`main`/`section` 都没有），
写出来的选择器只能靠位置或构建期哈希，腐化风险大于收益，交给通用识别。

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

规则集分三部分：`source: "miniflux"` 是 vendored 自 Miniflux 的 54 条，
`source: "local"` 是从**实际阅读列表**（`~/Temp/daily-reads/`）推导出来的 6 条，
`source: "local-rendered"` 是只能从渲染后 DOM 推导的 2 条（见上节）。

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
改规则时可以用 `npm run inspect-dom -- <url>` 列出页面上的候选容器（选择器、长度、
链接密度、开头预览），按着看而不是猜。

## 怎么读这份报告

**「反爬拦截」不是规则的问题**，是工具的边界：这些站点只有真实浏览器能打开。
这也正是技能走浏览器路径的原因——技能在用户的浏览器里跑，用的是登录态与真实指纹，
这些站点对它是透明的。Node 侧巡检只能覆盖剩下的一半。

**「无候选页」多半不是问题**：漫画站、单页站、首页即内容站的首页里本来就没有文章链接，
它们的规则只在具体页面类型上生效（如 smbc-comics.com 的漫画页）。
