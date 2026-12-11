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

- 当前启用：`screenshots.json` = 方案 A（6 张）。
- 备选清单：`screenshots.b.json`（4 张）、`screenshots.c.json`（4 张）。
- 切换：把对应文件复制为仓库根 `screenshots.json` 即可；registry 夜间任务从默认分支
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
