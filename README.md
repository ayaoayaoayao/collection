# Collection

一个零依赖、单文件、单色极简的多平台可视化收藏整理空间（支持抖音 / X / YouTube）。

> **English Summary:** A zero-dependency, single-file, monochrome visual bookmark space for curating saved items across Douyin, X, and YouTube. Features linked KPI status cards, a category distribution bar, keyboard-friendly search, 3D-tilted cards, a Spotlight review drawer with tags & notes, local persistence via `localStorage`, and Markdown/JSON export.

## 核心特性

- **单色双主题**：Obsidian Dark 与 Light Paper 高对比切换，卡片右下角配备对应平台的 3D 倾斜浮雕徽章。
- **闭环联动筛选**：顶部 4 张 MECE 状态卡（`待查看` / `待整理` / `已沉淀` / `已跳过`）与 `主题分布` 柱图及右上角 `共 X 条` 实时联动，跨平台 / 分类 / 形式 / 搜索同步更新。
- **克制卡片与 Spotlight 抽屉**：卡片正面保持清爽无标签堆叠；点击任意卡片进入 Split-Screen Spotlight 抽屉，可编辑自由标签、切换状态并撰写个人笔记。
- **本地优先与零依赖**：单个 `index.html` 双击即可运行，无后端、无 CDN 依赖、无遥测；所有状态/标签/笔记仅存浏览器 `localStorage`，支持一键导出 Markdown 与 JSON。

## 开源统一数据字典

### 一级分类（`category`，2 字 MECE）
| Key | 中文 | 说明 |
|---|---|---|
| `tech` | `科技` | AI、Agent、开发、开源、数码工具 |
| `cognition` | `认知` | 思维模型、决策、沟通、学习方法 |
| `life` | `生活` | 健康、效率习惯、日常实用、饮食 |
| `business` | `商业` | 商业模式、产品定价、运营增长 |

### 策展状态（`status`，3 字通用）
| Key | 中文 | 说明 |
|---|---|---|
| `unread` | `待查看` | 默认收件状态 |
| `processing` | `待整理` | 已筛选待精读/拆解 |
| `done` | `已沉淀` | 已完成整理或迁移 |
| `skipped` | `已跳过` | 过期或暂不处理 |

### 作者发布时间（`publishedAt`）
- 格式为 ISO 8601 字符串（如 `"2026-12-15T21:53:00+08:00"`）或 `null`。
- 卡片左下角紧凑显示：当年显示 `MM-DD`，跨年显示 `YYYY-MM-DD`，`null` 时自动省略。
- Spotlight 详情抽屉显示完整 `发布时间`（`YYYY-MM-DD HH:mm` / `YYYY-MM-DD` / `待补充`）。
- 支持 `排序: 最新` 按 `publishedAt` 倒序排列，`null` 条目自动排在末尾。

## 快速使用

1. 直接用浏览器打开 `index.html` 即可体验内置的 **16 条虚构示例数据**。
2. 替换为你自己的数据：编辑 `index.html` 中的 `const ITEMS = [...]` 数组，每条包含：
   ```js
   {
     id: 1,
     platform: "douyin", // "douyin" | "x" | "youtube"
     title: "标题",
     author: "作者名",
     likes: 1200,
     likesDisplay: "1,200",
     type: "视频",       // "视频" | "图文"
     category: "tech",   // "tech" | "cognition" | "life" | "business"
     defaultStatus: "unread",
     tags: ["AI", "工具"],
     timely: false,
     url: "https://example.com/item",
     publishedAt: "2026-12-15T21:53:00+08:00" // ISO 8601 字符串或 null（作者发布时间）
   }
   ```
3. 截图预览：欢迎在本地打开 Dark / Light 两种模式后添加自己的 `docs/preview.png`。

## License

[MIT](./LICENSE)
