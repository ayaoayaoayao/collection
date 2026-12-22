# Collection

一个零依赖、双模式、单色极简的多平台可视化收藏整理空间（支持抖音 / X / YouTube）。

> **English Summary:** A zero-dependency, monochrome visual bookmark space for curating saved items across Douyin, X, and YouTube. Works standalone in a browser (`index.html` + `localStorage`) or as a local-first Bun workspace (`server.ts` + gitignored `data/items.json`) with an optional stdio MCP server (`mcp.ts`).

## 核心特性

- **单色双主题与动态比例**：Obsidian Dark 与 Light Paper 高对比切换，卡片采用动态列数与流体宽高比（随窗口缩放稳在舒适区间），右下角配备对应平台的 3D 倾斜浮雕徽章与微顿柔和角光。
- **闭环联动筛选**：顶部 4 张 MECE 状态卡（`待查看` / `待整理` / `已沉淀` / `已跳过`）与 `主题分布` 柱图及 `共 X 条` 实时联动，支持跨平台 / 分类 / 形式 / 关键词全文搜索（覆盖标题、摘要与笔记）与顶部一键导出 Markdown。
- **克制卡片与无冗余弹窗**：卡片采用三层极简结构，左上角仅留可点切状态的小圆点图标与分类、右上显示日期，底部保留作者与点赞数，`已跳过` 自动沉底并柔和弱化；点击卡片打开 Spotlight 弹窗，聚焦 **摘要 / 状态 / 笔记**（弹窗锁定背景防穿透滚屏，`笔记` 框随字数自动撑高）。
- **可折叠摘要与时间戳直跳**：`摘要` 默认收起在第一位并带丝滑展开/收起动画，展开后无嵌套小框和内层滚动条，无摘要条目自动隐藏；YouTube 摘要中的时间戳自动识别为可点链接，点击直跳原视频对应秒数。
- **轻量高性能与双模式零依赖**：
  - **独立单文件模式**：直接双击 `index.html` 即可体验内置 16 条示例数据（状态与笔记保存在浏览器 `localStorage`）。
  - **本地 Bun 服务模式**：运行 `bun server.ts` 启动本地服务（默认 `http://127.0.0.1:3847`），实时写入已忽略的 `data/items.json`（原子写入，不混入公开仓库）；内置文件状态校验的内存快照缓存、gzip 与 `ETag`/`304` 校验、前端 O(1) 索引与写笔记单卡局部更新，以及平台内容指纹（`uid`）去重。
  - **MCP 接入**：附带零依赖 stdio JSON-RPC MCP 服务 `mcp.ts`，提供增、删、改、查与统计共 6 个工具，便于 AI 助手直接协助整理与落盘笔记。

## 开源统一数据字典

### 一级分类（`category`，2 字 MECE：6 核心 + 1 兜底）
| Key | 中文 | 说明 |
|---|---|---|
| `tech` | `科技` | AI、编程、软件工程、硬件、数码工具、自然科学 |
| `business` | `商业` | 产品、创业、赚钱、投资理财、营销增长、行业分析 |
| `cognition` | `认知` | 思维模型、学习方法、心理沟通、哲学、个人成长 |
| `creation` | `创作` | 视觉设计、UI/交互、视频剪辑、写作表达、审美灵感 |
| `humanities` | `人文` | 历史、社会观察、国际时事、人物传记、政策经济大势 |
| `life` | `生活` | 健康医疗、饮食运动、日常效率、旅行居家、好物体验 |
| `other` | `其他` | 娱乐段子、小众兴趣、暂归不进前 6 类的边缘内容（兜底） |

### 策展状态（`status`，3 字通用）
| Key | 中文 | 说明 |
|---|---|---|
| `unread` | `待查看` | 默认收件状态 |
| `processing` | `待整理` | 已筛选待精读/拆解 |
| `done` | `已沉淀` | 已完成整理或迁移 |
| `skipped` | `已跳过` | 过期、重复或暂不处理（自动沉底） |

### 关键可选字段
- `uid`：平台内容指纹（如 `yt_<id>`、`x_<id>`、`dy_<id>` 或规范化哈希），用于跨链接去重。
- `publishedAt`：ISO 8601 字符串（如 `"2026-12-15T21:53:00+08:00"` / `"2026-12-15"`）或 `null`。卡片右上显示紧凑日期，弹窗显示完整日期，支持 `排序: 最新`。
- `summary`：客观摘要纯文本（YouTube 时间戳如 `0:12-1:23` 自动转为直跳原视频链接）。
- `note`：个人消化笔记。

## 快速使用

### 方式 1：浏览器直接体验（无需安装）
直接用浏览器打开 `index.html`，即可体验内置的 **16 条虚构示例数据**。

### 方式 2：本地个人工作台（Bun）
```bash
# 启动本地服务（默认 http://127.0.0.1:3847，数据存入 gitignored 的 data/items.json）
bun server.ts

# 运行本地单元测试（REST CRUD、字典校验、跨链接指纹、MCP JSON-RPC 往返）
bun test
```

### 方式 3：作为 MCP 服务接入 AI 助手
在支持 stdio MCP 的客户端中配置命令为 `bun`、参数为 `["mcp.ts 的路径"]`，即可使用以下工具：`collection_add_items`、`collection_list_items`、`collection_get_item`、`collection_update_item`、`collection_delete_item`、`collection_stats`。

## 后续计划（按需触发）

以下改进现阶段暂不提前实现，等对应条件出现时再展开落地：

- **跨平台「最热」相对热度归一化**：接入抖音或 X 后，混排排序按平台内相对热度计算（卡片仍展示原始点赞数）。
- **多平台入库字段格式清洗**：接入新平台抓取时，在校验入口统一清理作者名前多余 `@`、日期格式与多余空白。
- **存储按需升级为 `bun:sqlite` WAL**：收藏量增至数千条且单条写入延迟可感知时，再由纯文本 `data/items.json` 迁移。

## License

[MIT](./LICENSE)
