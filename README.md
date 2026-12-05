# 全国电台 (cnradio)

简洁的网页版（PWA）全国调频（FM）与中波（AM）广播收听应用。支持添加到 iPhone 主屏幕使用。

## 功能

- **按省市浏览**：内置全国 31 省框架，首版收录 **中央台 + 湖北 + 广东**（119 个已检测可用的电台），可随时在 `data/config.json` 中开启更多省份或改为 `"all"` 铺开全国。
- **FM / AM 分波段筛选**：支持按热度、频率、名称排序，以及按台名、频率、城市搜索。
- **自动换源与播放**：支持 MP3 直播流与 HLS（`.m3u8`），内置 `hls.js` 并在备用流之间自动切换；支持系统锁屏控制（Media Session）。
- **收藏与最近收听**：本地自动保存。
- **每日自动巡检**：GitHub Actions 定时检测各直播流可用性，自动降级或隐藏连续失效的源，并重新发布到 GitHub Pages。

## 目录结构

```
data/
  config.json          # 省份列表与已启用省份开关（enabled）
  national.json        # 中央广播电视总台频率与流
  overrides/<省>.json  # 人工补充的 FM/AM 频率与央广本地落地频点
  raw/qtfm.json        # 采集脚本抓取的原始电台目录
  health.json          # 最近一次直播流健康检测结果
tools/
  collect.mjs          # 从蜻蜓FM公开目录采集电台
  check.mjs            # 并发检测每个直播流的可用性与 CORS
  build.mjs            # 生成 public/data/ 静态分片数据
  make_icons.py        # 生成 PWA 图标
public/                # 静态站点（GitHub Pages 发布目录）
```

## 本地运行与更新数据

需要 Node.js 20+：

```bash
# 本地预览
npm run serve
# 浏览器打开 http://localhost:8080

# 采集目录 → 检测流可用性 → 重新生成 public/data/
npm run update
```

## 扩展到全国

编辑 [data/config.json](data/config.json)，将 `"enabled"` 改为 `"all"`（或追加更多省份名），再运行：

```bash
npm run check
npm run build
```

如需补充或修正某个省的 FM/AM 频率，在 `data/overrides/<省名>.json` 中按 `湖北.json` 的格式添加即可。
