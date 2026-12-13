# 全国电台 (cnradio)

面向全国广播听众的网页版（PWA）调频（FM）与中波（AM）在线收音机应用，支持 iPhone 添加到主屏幕离线壳运行。

## 覆盖范围

完整覆盖 **中央台 + 全国 34 个省级行政区**：
- **23 个省**：河北、山西、辽宁、吉林、黑龙江、江苏、浙江、安徽、福建、江西、山东、河南、湖北、湖南、广东、海南、四川、贵州、云南、陕西、甘肃、青海、台湾
- **5 个自治区**：内蒙古、广西、西藏、宁夏、新疆
- **4 个直辖市**：北京、天津、上海、重庆
- **2 个特别行政区**：香港、澳门

所有电台均经真实流拉取测活通过后才会发布到 `public/data/`。

## 核心功能

- **冰川蓝首页与冰晶白播放条（v0.5.0）**：播放条与电台列表分区显示，长台名自动换行。在播放条的台标或台名上左滑切到下一台，右滑切到上一台，轻点进入详情。
- **首页选台**：中央台、地方台一键切换。地方台可按拼音首字母滑动选择地区和城市，支持定位、搜索和最近选择。
- **最近收听和我的收藏**：底部独立入口，清空最近收听后可在 6 秒内撤销。浏览其他地区时，上下切台仍沿用开始播放时的列表。
- **此刻在播快捷找台（音乐 / 新闻 / 评书）**：跨全国所有地区实时拉取当前播出节目名，一键找出此刻正在放歌、播新闻或播评书/书场/小说的电台。
- **多源容灾播放**：
  - 央广卫星流 + 央广 CDN + 蜻蜓三线 CDN + 香港电台 RTHK / 新城电台 / 澳门澳广视 TDM / 台湾各台官方流 + `radio-browser.info` 备用源；
  - 播放器支持多路自动秒切、断流重连，以及内置源全部失效时实时向 `radio-browser.info` 兜底寻源；
  - 支持 Media Session 锁屏切台与暂停。
- **沉浸详情页**：封面高斯模糊氛围背景、当前节目名、全周节目单抽屉（昨天 / 今天 / 明天 + 直播中高亮）、iOS 风格滚轮定时关闭（精确到小时与分钟）。
- **电台问题反馈入库**：播放详情页内置「反馈」按钮（无法播放 / 串台 / 卡顿 / 频率有误）；本地预览时直写 `data/feedback.json`，线上部署到 GitHub Pages 时一键提交结构化 Issue 并由 GitHub Actions 自动同步写入 `data/feedback.json`。
- **每日自动巡检**：GitHub Actions 定时采集、并发测活（`ffprobe` 解码 + HLS 跨域校验）并重新构建发布到 GitHub Pages。

## 目录结构

```
data/
  config.json          # 全国 34 个省级行政区配置与开关
  national.json        # 中央广播电视总台频率与多源直播流
  overrides/<地区>.json # 人工修正的归属地、频率与官方补充流（含港/澳/台）
  raw/qtfm.json        # 蜻蜓FM 全量采集目录
  raw/rb.json          # radio-browser.info（CN/TW/HK/MO）HTTPS 采集目录
  health.json          # 直播流并发测活健康档案
tools/
  collect.mjs          # 双源采集脚本（蜻蜓FM + radio-browser.info）
  stations.mjs         # 归属地规范化、多源合并与去重逻辑
  check.mjs            # 并发流测活脚本（含 HLS 分片检测与超时重试）
  build.mjs            # 仅发布测活通过的电台到 public/data/
  make_icons.py        # PWA 图标生成脚本
public/                # 静态站点（零构建依赖，可直接部署到 GitHub Pages）
  index.html
  css/app.css
  js/app.js            # 主界面、地区/地市、节目单、滚轮定时、此刻在播筛选
  js/navigation.js     # 导航、地区选择与字母索引
  js/library.js        # 切台顺序、城市筛选与列表位置恢复
  js/player.js         # 音频播放引擎（原生 + hls.js + 多源故障转移 + RB 实时兜底）
  js/hls.light.min.js  # 本地托管的 hls.js
  sw.js                # Service Worker 离线壳
  data/                # 构建产物（index.json + p/<adcode>.json）
```

## 本地命令（Node.js 20+）

```bash
npm run serve   # 启动本地预览 http://localhost:8080
npm run update  # 依次执行：采集 → 全量测活 → 构建发布数据
```
