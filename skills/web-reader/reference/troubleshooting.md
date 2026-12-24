# 排障手册

## 正文为空或极短

抽取结果的 `textLength` 小于 200 时，说明正文没有出现在主文档的 DOM 里。常见原因与处理顺序：

1. **页面是客户端渲染的 SPA** — 等内容渲染完再抽一次（等待某个稳定选择器出现，而不是固定 sleep）。
2. **正文在 iframe 里** — 结果里的 `frameCandidates` 会列出 iframe 的 `src`。逐个打开候选 URL 再抽：
   - 同源 iframe：抽取本身就会遍历同源 iframe 并自动选正文最多的那份，这种情况 `mode` 仍是 `selector` 或 `readability`。
   - 跨域 iframe：父页面读不到 DOM，必须单独打开该 URL 抽取。
3. **iframe 带 `sandbox` 且没有 `allow-same-origin`** — 它的内容对父页面不可见（不透明来源）。此时父页面里能看到的只是一个空壳：
   - 先抓外层 iframe 的 HTML（页面内 `fetch(iframeSrc)`，同源才能带 cookie），
   - 从 HTML 里正则出嵌套 iframe 的 `src`，
   - 打开那个 URL 单独抽取。
4. **内容在 Shadow DOM 里** — `document.body.innerHTML` 看不到 shadow root。此时需要针对宿元素改用 `shadowRoot.innerHTML`，通用脚本不覆盖这种情况。

## 抽取到了导航或页脚

通用识别依据文本密度与段落数量判断正文，站点结构特殊时会失准。两种修正：

- 传 `container` 直接指定正文容器，例如 `container: 'article.post-content'`。
- 传 `dropSelectors` 剔除干扰区域，例如 `dropSelectors: ['.sidebar', '.comments', '.related-posts']`。

## 代码块丢了语言标记

脚本会识别 `language-*`、`lang-*`、`highlight-source-*`、`brush:*` 等 class。
站点用别的写法时，把语言写进 `class` 即可；无法改动页面时，在 Markdown 产物里手工补。

## 图片链接失效

脚本会把 `data-src` / `data-original` / `data-lazy-src` / `data-actualsrc` 提升为 `src`，
并把相对地址转成绝对地址。仍然失效的通常是防盗链（Referer 校验），
此时把图片下载到本地再入库，不要指望远程链接直接可用。

## 表格变成散行

脚本会输出 GFM 管道表格。结构复杂（含合并单元格）的表格会被拍平，
此时改用 `container` 自行解析，或保留 HTML 片段。

## 结果被截断

`truncated: true` 表示内容超过了 `maxChars`（默认 120000 字符）。先调大 `maxChars`；
确实只需要概览时，保留截断并说明「已截断」。

## 规则命中了却回退

`mode: 'fallback'` 表示站点规则的选择器在当前页面上取不到足够内容——多半是站点改版了。
用 `container` 临时确认新的容器位置，然后把 `rules/sites.json` 里对应条目的 `selector` 更新掉，
再跑 `npm run rules:check` 确认。
