import {
  DICTIONARY,
  addItemsBatch,
  deleteItemByKey,
  getItemByKey,
  getStats,
  listFilteredItems,
  updateItemByKey,
} from "./server";

const ITEM_INPUT_SCHEMA = {
  type: "object",
  required: ["platform", "title"],
  properties: {
    platform: { type: "string", enum: [...DICTIONARY.platforms], description: "来源平台：douyin | x | youtube" },
    title: { type: "string", description: "作品标题（必填）" },
    author: { type: "string", description: "作者名" },
    url: { type: "string", description: "原链接（用于提取平台作品指纹并自动去重）" },
    likes: { type: "number", description: "点赞数（可选，0 或未知会自动隐藏）" },
    likesDisplay: { type: "string", description: "展示用点赞文本（不填会自动格式化）" },
    type: { type: "string", enum: [...DICTIONARY.types], description: "形式：视频 | 图文" },
    category: { type: "string", enum: [...DICTIONARY.categories], description: "分类：tech | business | cognition | creation | humanities | life | other" },
    status: { type: "string", enum: [...DICTIONARY.statuses], description: "状态：unread | processing | done | skipped" },
    tags: { type: "array", items: { type: "string" }, description: "标签数组" },
    timely: { type: "boolean", description: "是否含时效性" },
    publishedAt: { type: ["string", "null"], description: "作者发布时间（ISO 8601 或 null）" },
    summary: { type: "string", description: "客观简介（可选，后台保留）" },
    note: { type: "string", description: "个人笔记（仅在新建时写入，重复收录不会覆盖）" },
  },
};

const TOOLS = [
  {
    name: "collection_add_items",
    description: "批量或单条收录作品到 Collection 本地清单。会按平台作品指纹与链接自动去重，绝不覆盖已有条目的个人笔记或状态。",
    inputSchema: {
      type: "object",
      properties: {
        items: {
          type: "array",
          items: ITEM_INPUT_SCHEMA,
          description: "要收录的作品列表（也可以直接传单条字段）",
        },
        platform: ITEM_INPUT_SCHEMA.properties.platform,
        title: ITEM_INPUT_SCHEMA.properties.title,
        author: ITEM_INPUT_SCHEMA.properties.author,
        url: ITEM_INPUT_SCHEMA.properties.url,
        likes: ITEM_INPUT_SCHEMA.properties.likes,
        likesDisplay: ITEM_INPUT_SCHEMA.properties.likesDisplay,
        type: ITEM_INPUT_SCHEMA.properties.type,
        category: ITEM_INPUT_SCHEMA.properties.category,
        status: ITEM_INPUT_SCHEMA.properties.status,
        tags: ITEM_INPUT_SCHEMA.properties.tags,
        timely: ITEM_INPUT_SCHEMA.properties.timely,
        publishedAt: ITEM_INPUT_SCHEMA.properties.publishedAt,
        summary: ITEM_INPUT_SCHEMA.properties.summary,
        note: ITEM_INPUT_SCHEMA.properties.note,
      },
    },
  },
  {
    name: "collection_list_items",
    description: "按状态、平台、分类或关键词查询 Collection 中的收藏列表。",
    inputSchema: {
      type: "object",
      properties: {
        status: { type: "string", enum: [...DICTIONARY.statuses] },
        platform: { type: "string", enum: [...DICTIONARY.platforms] },
        category: { type: "string", enum: [...DICTIONARY.categories] },
        query: { type: "string", description: "关键词（匹配标题、作者、指纹、标签、简介和笔记）" },
        limit: { type: "number", description: "最多返回多少条" },
      },
    },
  },
  {
    name: "collection_get_item",
    description: "按数字 id 或平台唯一指纹 uid 读取单条收藏的完整信息（含笔记）。",
    inputSchema: {
      type: "object",
      required: ["key"],
      properties: {
        key: { type: ["string", "number"], description: "数字 id（如 1）或指纹 uid（如 x_189000123456）" },
      },
    },
  },
  {
    name: "collection_update_item",
    description: "更新单条收藏的状态、标签、分类、标题、作者、发布时间、简介或个人笔记。",
    inputSchema: {
      type: "object",
      required: ["key"],
      properties: {
        key: { type: ["string", "number"], description: "数字 id 或指纹 uid" },
        status: { type: "string", enum: [...DICTIONARY.statuses] },
        category: { type: "string", enum: [...DICTIONARY.categories] },
        type: { type: "string", enum: [...DICTIONARY.types] },
        tags: { type: "array", items: { type: "string" } },
        likes: { type: "number" },
        likesDisplay: { type: "string" },
        title: { type: "string" },
        author: { type: "string" },
        timely: { type: "boolean" },
        publishedAt: { type: ["string", "null"] },
        summary: { type: "string" },
        note: { type: "string" },
      },
    },
  },
  {
    name: "collection_delete_item",
    description: "按数字 id 或指纹 uid 删除一条收藏。",
    inputSchema: {
      type: "object",
      required: ["key"],
      properties: {
        key: { type: ["string", "number"], description: "数字 id 或指纹 uid" },
      },
    },
  },
  {
    name: "collection_stats",
    description: "查看 Collection 当前总条数，以及按状态、分类、平台的统计分布。",
    inputSchema: {
      type: "object",
      properties: {},
    },
  },
];

function writeMessage(msg: unknown): void {
  process.stdout.write(JSON.stringify(msg) + "\n");
}

function toolOk(data: unknown) {
  return { content: [{ type: "text", text: JSON.stringify(data) }] };
}

function toolErr(message: string) {
  return { isError: true, content: [{ type: "text", text: message }] };
}

function handleToolCall(name: string, args: Record<string, unknown> = {}) {
  switch (name) {
    case "collection_add_items": {
      const list = Array.isArray(args.items) ? args.items : [args];
      const res = addItemsBatch(list);
      if (!res.ok) return toolErr(res.error);
      return toolOk({ inserted: res.inserted, skipped: res.skipped, total: res.total });
    }
    case "collection_list_items": {
      const items = listFilteredItems({
        status: typeof args.status === "string" ? args.status : undefined,
        platform: typeof args.platform === "string" ? args.platform : undefined,
        category: typeof args.category === "string" ? args.category : undefined,
        q: typeof args.query === "string" ? args.query : undefined,
        limit: typeof args.limit === "number" ? args.limit : undefined,
      });
      return toolOk({ count: items.length, items });
    }
    case "collection_get_item": {
      const item = getItemByKey(args.key as string | number);
      if (!item) return toolErr("未找到对应收藏条目");
      return toolOk({ item });
    }
    case "collection_update_item": {
      const { key, ...patch } = args;
      const res = updateItemByKey(key as string | number, patch);
      if (!res.ok) return toolErr(res.error);
      return toolOk({ item: res.item });
    }
    case "collection_delete_item": {
      const res = deleteItemByKey(args.key as string | number);
      if (!res.ok) return toolErr(res.error);
      return toolOk({ deleted: res.deleted, uid: res.uid, total: res.total });
    }
    case "collection_stats": {
      return toolOk(getStats());
    }
    default:
      return toolErr(`未知工具：${name}`);
  }
}

function handleRpcMessage(msg: any): void {
  if (!msg || typeof msg !== "object") return;
  const hasId = Object.prototype.hasOwnProperty.call(msg, "id") && msg.id !== undefined;
  const { id, method, params } = msg;

  // Notifications have no id and MUST NOT produce a response.
  if (!hasId) return;

  try {
    switch (method) {
      case "initialize": {
        const protocolVersion =
          params && typeof params.protocolVersion === "string" ? params.protocolVersion : "2024-11-05";
        writeMessage({
          jsonrpc: "2.0",
          id,
          result: {
            protocolVersion,
            capabilities: { tools: {} },
            serverInfo: { name: "collection", version: "1.0.0" },
          },
        });
        return;
      }
      case "ping": {
        writeMessage({ jsonrpc: "2.0", id, result: {} });
        return;
      }
      case "tools/list": {
        writeMessage({ jsonrpc: "2.0", id, result: { tools: TOOLS } });
        return;
      }
      case "tools/call": {
        const toolName = params?.name;
        const toolArgs = params?.arguments && typeof params.arguments === "object" ? params.arguments : {};
        writeMessage({ jsonrpc: "2.0", id, result: handleToolCall(String(toolName || ""), toolArgs) });
        return;
      }
      default: {
        writeMessage({
          jsonrpc: "2.0",
          id,
          error: { code: -32601, message: `Method not found: ${String(method)}` },
        });
      }
    }
  } catch (err) {
    console.error("collection MCP error:", err);
    writeMessage({
      jsonrpc: "2.0",
      id,
      error: { code: -32603, message: err instanceof Error ? err.message : String(err) },
    });
  }
}

let buffer = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk: string) => {
  buffer += chunk;
  let start = 0;
  let newlineIdx: number;
  while ((newlineIdx = buffer.indexOf("\n", start)) >= 0) {
    const line = buffer.slice(start, newlineIdx).trim();
    start = newlineIdx + 1;
    if (!line) continue;
    try {
      handleRpcMessage(JSON.parse(line));
    } catch (err) {
      console.error("Invalid JSON-RPC line:", err);
    }
  }
  if (start > 0) buffer = buffer.slice(start);
});
process.stdin.resume();
