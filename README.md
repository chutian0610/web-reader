# web-reader

给 AI Agent 用的「网页阅读模式」：把浏览器当前页面抽成干净的 Markdown 正文，
等价于 Firefox 的阅读模式（Reader View）。

核心是 `scripts/web-reader.js` —— 一个自包含的浏览器脚本，内置
[Mozilla Readability](https://github.com/mozilla/readability)（正文识别）与
[Turndown](https://github.com/mixmark-io/turndown)（HTML → Markdown），
**运行时不访问任何网络**。

## 为什么

用 `take_snapshot` 读网页，拿到的是整页无障碍树：导航、侧栏、广告、页脚全在里面，
正文占比很低。改用阅读模式算法后，同一篇长文的 token 消耗通常下降一个量级，
而且代码块、表格、标题层级都是结构化 Markdown。

## 用法

见 [`SKILL.md`](SKILL.md)。一句话版本：

```bash
cp scripts/web-reader.js "$TMPDIR/web-reader.js"
```

```json
{
  "tool": "evaluate_script",
  "arguments": {
    "pageId": 1,
    "format": "script",
    "sourcePath": "$TMPDIR/web-reader.js"
  }
}
```

返回的 JSON 里 `markdown` 字段就是正文。其它浏览器工具（Playwright MCP、
OpenCode Browse、Paseo）的用法见 `SKILL.md`。

## 目录

```text
├── SKILL.md                 技能定义（供 Agent 加载）
├── reference/
│   └── troubleshooting.md   排障手册：iframe、SPA、沙箱、表格
├── src/
│   └── extract.js           抽取核心（可读版本，生成 bundle 的源）
├── scripts/
│   ├── build.sh             把 vendor/ 与 src/ 拼成 bundle
│   └── web-reader.js        生成物：可直接注入页面的单文件脚本
└── vendor/                  内置的第三方库与许可证
```

`scripts/web-reader.js` 是生成物，**不要直接改**。改 `src/extract.js` 后执行：

```bash
./scripts/build.sh
```

## 效果

以 Rust 官方博客的发布公告为例，抽出 5844 字符正文、8840 字符 Markdown：

````markdown
The Rust team is happy to announce a new version of Rust, 1.81.0. ...

If you have a previous version of Rust installed via `rustup`, you can get 1.81.0 with:

```
$ rustup update stable
```

## What's in 1.81.0 stable
````

## 许可证

本仓库自有代码采用 MIT。内置第三方库保留各自许可证，见 [`vendor/README.md`](vendor/README.md)。
