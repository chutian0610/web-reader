# 初始站点规则集来自 Miniflux

`rules/sites.json` 的初始 54 条规则 vendored 自 Miniflux 的预定义 scraper rules（Apache-2.0），
选择器原样保留，域名匹配与「命中即替代通用识别」的语义也与上游一致。

自己从零写规则集不现实：每个站点都要人工确认正文容器并长期跟进改版，
而 Miniflux 已经维护了这样一份清单、许可允许再分发、上游仍在更新。
Postlight Parser 的 144 条规则虽然同样可 vendor，但 2024-07 之后基本停更、腐化风险更高，
因此只作参考不引入。代价是这份清单带着别人的站点假设而来——所以规则失效必须可观测
（回退标记 + `npm run rules:check` 巡检），而不是静默降级。
