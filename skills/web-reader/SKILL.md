---
name: web-reader
description: "Extract the main article body of the current web page as clean Markdown using the Firefox Reader Mode algorithm (Mozilla Readability) plus site-specific rules, instead of reading the full accessibility tree or DOM. Use whenever the user asks to read, summarise, extract or scrape a webpage's body text, especially for technical articles, blog posts, docs and README pages with code blocks and images. 网页正文提取 / 阅读模式 / 正文转 Markdown / 抓取文章内容。"
---

# Web Reader

把当前网页的正文抽成干净 Markdown，等价于 Firefox 的阅读模式（Reader View）。

## 铁律

1. **不要用 `take_snapshot` 读整页正文**。它返回的是无障碍树，含导航、侧栏、广告、页脚，正文只占很小一部分，token 浪费极大。只有需要**点击某个具体元素**时才用 `take_snapshot`。
2. **不要从 CDN 动态 `import` Readability**（`https://esm.sh/...`）。内网、严格 CSP、离线环境都会失败，而且属于外部依赖。本技能已内置算法，直接用 `scripts/web-reader.js`。
3. 只抽取正文。导航、推荐位、评论区、分享条、Cookie 提示都不该出现在结果里。

## 执行：Chrome DevTools MCP（首选）

脚本位置：本技能目录下的 `scripts/web-reader.js`（单文件 bundle，自带 Readability + Turndown + 站点规则集）。

**第 1 步** — 把脚本放到 MCP 允许读取的目录。
`chrome-devtools-mcp` 只允许读取协商过的 workspace roots 与系统临时目录，技能目录不一定在允许列表里，所以复制一份到 `$TMPDIR`：

```bash
cp scripts/web-reader.js "$TMPDIR/web-reader.js"
```

**第 2 步** — 在目标页面执行（脚本最后一个表达式即返回值）：

```
evaluate_script(pageId=<目标页>, format="script", sourcePath="$TMPDIR/web-reader.js")
```

返回值是 JSON，`markdown` 字段就是正文。

**第 3 步**（可选）— 需要别的参数时，脚本已在页面里注册了 `window.__webReaderExtract(options)`，直接再调一次：

```
evaluate_script(pageId=<目标页>, format="function",
  function="() => window.__webReaderExtract({ includeText: true, maxChars: 60000 })")
```

## 执行：其它浏览器工具（Playwright MCP / OpenCode Browse / Paseo）

这些工具把字符串当表达式求值，没有「脚本完成值」语义，所以分两步：先注入，再读全局变量。

```js
// 1) 注入：读取 scripts/web-reader.js 的内容，包一层函数体执行
await page.evaluate('(function(){ ' + source + '\n return true; })()');
// 2) 取结果
const result = await page.evaluate('window.__webReaderResult');
```

`source` 的读取方式随工具而定（如 `files.read`、`fs.readFile`、或直接内联脚本内容）。注入后 `window.__webReaderResult` 就是抽取结果，`window.__webReaderExtract(options)` 可再次调用。

## 返回结构

| 字段 | 含义 |
| --- | --- |
| `ok` | 是否抽取成功 |
| `mode` | `selector`（命中站点规则）/ `readability`（通用识别）/ `fallback`（规则命中但没抽到，已回退）/ `heuristic`（通用识别也没把握） |
| `rule` | 命中的站点规则域名（若有） |
| `title` / `byline` / `excerpt` / `publishedTime` | 文章元信息 |
| `markdown` | 正文 Markdown，保留代码块语言、标题层级、列表、表格、链接、图片 |
| `textLength` | 正文纯文本长度，用于判断抽没抽到东西 |
| `imageCount` | 输出 Markdown 中的图片数量；装饰性小图标不计入 |
| `videoCount` | 输出 Markdown 中的视频链接数量 |
| `audioCount` | 输出 Markdown 中的音频链接数量 |
| `extractedAt` | 抽取时刻（ISO 8601） |
| `truncated` | 是否因 `maxChars` 被截断 |
| `warnings` | 告警（如「规则命中但内容过少，已回退」） |
| `frameCandidates` | 正文过少时，列出可能的 iframe 地址 |

`mode` 不是 `selector` 时要留意 `warnings`：说明结果不是由站点规则保证的。

## 常用参数（传给 `window.__webReaderExtract`）

- `includeText: true` — 额外返回 `text` 纯文本字段（只需要摘要时可开）
- `maxChars: 60000` — 限制返回长度（默认 120000，`0` 表示不限制）
- `container: '.post-content'` — 跳过规则与识别，直接指定容器
- `dropSelectors: ['.related', '#comments']` — 额外剔除的区域
- `charThreshold: 200` — 正文判定阈值
- `minChars: 200` — 规则命中后低于此长度即视为失效并回退

## 排障

**`textLength` 很小（< 200）** — 正文不在主文档里，多半渲染在 iframe 中。看 `frameCandidates`，打开候选 URL 再抽一次；若是 `sandbox` 属性的 iframe，父页面读不到 DOM，只能单独打开那个 URL。详见 `reference/troubleshooting.md`。

**`mode` 是 `fallback`** — 站点规则命中了但没抽到东西，说明该站改版、规则已失效。用 `container` 临时指定容器，或提醒用户这个站的规则需要更新。

**`mode` 是 `readability` / `heuristic`** — 没有命中站点规则，走的是通用识别。要么换用该站点的 RSS/原文链接，要么为它加一条规则。

**需要登录态** — 用用户已经登录的浏览器上下文（Chrome DevTools MCP 默认连的就是用户本机 Chrome），不要另起无痕实例。

## 边界

- 只处理**已在浏览器中打开**的页面；本技能不负责抓取 URL。
- 不绕过付费墙、验证码或反爬；页面不给你看的内容，这里也拿不到。
- 抽取结果里的图片保留原始链接，不下载图片。
