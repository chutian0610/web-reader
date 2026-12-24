# 内置第三方库

`scripts/web-reader.js` 由 `scripts/build.sh` 从下列文件拼装而成，运行时**不访问网络**。

| 文件 | 来源 | 版本 | 许可证 |
| --- | --- | --- | --- |
| `Readability.js` | [@mozilla/readability](https://github.com/mozilla/readability) | 0.6.0 | Apache-2.0（见 `LICENSE.mozilla-readability.md`） |
| `Readability-readerable.js` | [@mozilla/readability](https://github.com/mozilla/readability) | 0.6.0 | Apache-2.0 |
| `turndown.js` | [turndown](https://github.com/mixmark-io/turndown) | 7.2.5 | MIT（见 `LICENSE.turndown.md`） |

升级步骤：

```bash
npm pack @mozilla/readability turndown
# 解包后替换本目录下的同名文件，然后：
./scripts/build.sh
```

许可证全文随文件保留，勿删。
