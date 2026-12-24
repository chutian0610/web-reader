# 站点规则集来源与许可

`rules/sites.json` 中的规则初始来自 **Miniflux** 的预定义 scraper rules：

- 来源：<https://github.com/miniflux/v2/blob/main/internal/reader/scraper/rules.go>
- 许可证：Apache-2.0（上游文件带 SPDX 头：`SPDX-FileCopyrightText: Copyright The Miniflux Authors. All rights reserved.`）
- 转换方式：上游的 `map[domain]cssSelectors` 逐条转成本仓库的规则格式，
  选择器字符串原样保留。转换脚本见 git 历史（2026-12-24 提交）。

上游语义与本仓库一致的部分：域名去掉 `www.` 后**精确匹配**、命中即**替代**通用识别。
本仓库在此之上增加了通配域名（`*.example.com`）、`exclude` / `strip` / `titleSelector` 字段，
以及「规则命中但抽不出正文时回退并告警」的行为。

## 采样页（samples.json）

`rules/samples.json` 记录每个站点用来巡检的**采样文章页**。
站点首页通常不含文章容器（规则是针对文章页写的），所以巡检必须打在文章页上；
没有采样页时，`npm run rules:check` 会尝试从首页链接里自动发现候选页，
并用 `npm run rules:check -- --discover` 把成功的采样页写回本文件。

## 维护

规则会随站点改版腐化。`npm run rules:check` 会逐个站点检查并输出
「命中 / 回退 / 未命中」表格；发现失效后更新对应条目的 `selector`，必要时用
`exclude` 剔除评论区、用 `strip` 剔除正文之外的噪音节点。

新增一条规则：

```json
{
  "domains": ["example.com"],
  "selector": "article.post-content",
  "exclude": [".comments"],
  "titleSelector": "h1"
}
```

- `domains`：域名，精确匹配；`*.example.com` 匹配任意子域（不匹配顶级域本身）。
- `selector`：正文容器，逗号分隔的 CSS 选择器；命中多个元素时按顺序拼接。
- `exclude`：从正文容器内部剔除的子树（评论区、推荐位）。
- `strip`：在抽取前从整页剔除的节点（导航、侧栏）。
- `titleSelector`：标题来源；缺省用页面 `<title>`。

## 自有规则（source: "local"）

`source` 字段区分来源：`miniflux` 是上面那份 vendored 清单，`local` 是我们自己加的——
从实际阅读列表（`~/Temp/daily-reads/`）里的文章页推导出来的，涵盖 Rust 博客、
InfoWorld 之外的独立博客、Unit 42、Palo Alto Networks 等。

推导脚本：`npm run learn-rule -- <url>`。它按文本密度与链接密度找正文容器，
再把语义 class/id 变成 CSS 选择器；位置型与工具类选择器会被标记为脆弱，
应该改用 `article`、`.entry-content` 这类语义锚点。

**不写规则的情况**：页面是客户端渲染（静态 HTML 里没有正文）、SPA 只能靠位置选择器、
站点没有语义容器——这些宁可交给通用识别，也不写一条随时会腐化的规则。
