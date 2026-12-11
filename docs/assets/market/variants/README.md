# 市场画廊方案（中文）

> 背景：dsh-market 的画廊只渲染仓库根 `screenshots.json` 里的图片，**没有 caption 字段、
> 没有语言维度**；卡片缩略图的 `alt` 为空。所以说明必须做进图片里。
>
> 三套方案都使用中文界面截图：文字描述仍会随界面语言切换（中文 `description.zh`、
> 英文 `description.en`），英文用户看到英文描述 + 中文画廊图。

## 方案对比

| 方案 | 张数 | 形态 | 优点 | 代价 |
|---|---|---|---|---|
| A | 6 | 故事板 + 5 张「160px 标题栏 + 真实截图」 | 每张图自带一句说明，顺序即故事 | 图更高（1600×1160） |
| B | 4 | 故事板 + 3 张双栏故事板（两张真实截图 + 标题/说明） | 单图信息密度高、文字更多 | 截图被缩小，UI 细节弱 |
| C | 4 | 故事板 + 主图 + 回传 + 保存 | 张数最少、歧义最少 | 缺「主会话执行」结果 |

## 文件与切换

- 当前启用（已选定）：`screenshots.json` = 方案 A（6 张）。
- 归档备选：`screenshots.b.json`（4 张）、`screenshots.c.json`（4 张），保留供以后调整。
- 切换：`node tools/render-market-gallery.cjs --use b`（或 `c` / `a`）会把对应清单复制为仓库根 `screenshots.json`；registry 夜间任务从默认分支
  HEAD 读取根清单。
- 图片：A 的标题栏图在 `docs/assets/market/variants/a/`；B 的复合图在
  `docs/assets/market/variants/b/`；C 复用 A 的侧聊/回传/保存三张；三套的第一张都是
  `docs/assets/market/00-storyboard-zh.png`。
- 重新生成：`node tools/render-market-gallery.cjs`（中文截图取自
  `docs/assets/zh/screenshots/`）。

## 说明

- 中文画廊是全局的：所有语言的用户都看到中文截图；这是 dsh-market 画廊单数组、无
  caption 的硬限制，不是遗漏。
- 英文 README 里的截图仍是英文界面（README 与市场画廊是两个展示面）。
- 卡片缩略图会很小，标题栏文字在缩略图里约 7–8px；灯箱/详情页里清楚。

## dsh-market 端约束（1.73.1 源码）

- `MAX_SCREENSHOTS = 6`：策划截图最多显示 6 张；卡片缩略条只显示前 3 张。
- `gateScreenshot`：只接受 https 且属于 GitHub 四个主机的图片；`.svg` 直接丢弃。
- 画廊只有 `screenshots` 数组，没有 caption、没有语言字段：说明只能做进图。
- `previewDimensionScore()`：比例 1.35–2.05 满档，1.18–2.4 次档；A 1.38、B 1.86、
  故事板 1.60 都在满档。

## 校验

```bash
node tools/render-market-gallery.cjs --check
node tools/render-market-gallery.cjs --use b   # 切换启用方案：a / b / c
```

检查四份清单：路径存在、PNG 签名、尺寸/比例、张数，并按 dsh-market 的
`previewDimensionScore()` 复算尺寸分；当前四份清单的图片全部是 90 分（满分档）。