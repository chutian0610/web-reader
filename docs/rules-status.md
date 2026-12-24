# 站点规则巡检报告

生成时间：2026-12-24 · 命令：`npm run rules:check`

一次巡检覆盖规则集里的全部 54 个域名。状态分四类：

- **命中** — 规则命中，取正文成功，结果由规则保证。
- **规则腐化** — 规则命中了域名，但选择器取不到足够正文（`mode: fallback`）。**需要修规则**。
- **规则未覆盖** — 该域名没匹配上规则（通常是文章落在子域上，而规则只写了顶级域），或页面本来就不是规则针对的类型。
- **反爬拦截** — 站点对普通 HTTP 客户端返回 403/405/429 或直接断连，只有真实浏览器能打开。

## 结果

| 状态 | 数量 | 域名 |
| --- | --- | --- |
| 命中 | 6 | blog.cloudflare.com、financialsamurai.com、quantamagazine.org、swordscomic.com、techcrunch.com、vnexpress.net |
| 规则腐化 | 13 | github.com、ilpost.it、lesjoiesducode.fr、linux.com、mac4ever.com、npr.org、openingsource.org、pitchfork.com、smbc-comics.com、theverge.com、universfreebox.com、webtoons.com、zdnet.com |
| 规则未覆盖 | 2 | developpez.com（文章在子域 intelligence-artificielle.developpez.com）、explosm.net |
| 反爬拦截 | 22 | arstechnica.com、bbc.co.uk、bleepingcomputer.com、cbc.ca、darkreading.com、heise.de、igen.fr、ing.dk、lapresse.ca、lemonde.fr、lepoint.fr、monwindows.com、oneindia.com、osnews.com、phoronix.com、raywenderlich.com、royalroad.com、slate.fr、steamcommunity.com、store.steampowered.com、version2.dk、wdwnt.com、wired.com、zeit.de |
| 无候选页 | 11 | dilbert.com、francetvinfo.fr、ikiwiki.iki.fi、lesnumeriques.com、opensource.com、pseudo-sciences.org、theoatmeal.com、theregister.com、turnoff.us |

采样页记录在 `rules/samples.json`，`npm run rules:check -- --discover` 会自动刷新。

## 怎么读这份报告

**「反爬拦截」不是规则的问题**，是工具的边界：这些站点只有真实浏览器能打开。
这也正是技能走浏览器路径的原因——技能在用户的浏览器里跑，用的是登录态与真实指纹，
这些站点对它是透明的。Node 侧巡检只能覆盖剩下的一半。

**「规则未覆盖」里的 developpez.com 值得单独看**：它的文章在子域上，
而规则只写了顶级域。加一条 `*.developpez.com` 就能覆盖。

**「规则腐化」是真正要修的**：这些站点改了版式，原来的选择器取不到正文了。
修法是打开站点文章页，找到新的正文容器，把 `rules/sites.json` 里对应条目的 `selector` 换掉，
再跑一次巡检确认变「命中」。
