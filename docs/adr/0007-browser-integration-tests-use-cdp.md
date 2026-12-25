# 浏览器集成测试启动 Chrome 并直连 CDP

真实浏览器路径的集成测试由 Node 启动一个临时 headless Chrome，再通过
Chrome DevTools Protocol 驱动：打开受控 target，注入构建出的
`web-reader.js`，再用普通 Node 断言检查返回结果。

不经过 AI/MCP，是因为集成测试必须可复跑、可归因；也不引入 Puppeteer 或 Playwright，
是因为测试只需要进程启动、`Page.navigate`、`Runtime.evaluate` 和 `Fetch`。
Node 26 自带 `WebSocket`，零依赖已经够用。

默认用例不访问外网：`Fetch.requestPaused` 把 GitHub 采样页回放到浏览器里，
验证内置规则；再注入一个合成文章页，验证没有站点规则时 Mozilla Readability 兜底。
离线单测也走同一条浏览器链路，原先用 Happy DOM 假 DOM 验证的静态用例，
现在都在真实 Chrome 文档生命周期里执行。代价是每次测试都会启动一个独立
Chrome 进程，速度比纯 Node 解析慢；但它消除了假 DOM 与真实 DOM 的差异，
也让规则命中、Readability 兜底和 bundle 注入返回始终按交付形态一起验证。
仍可用 `--cdp` 连接已有调试实例，方便调试或复用登录态。
