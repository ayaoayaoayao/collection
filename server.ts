import { createHash } from "node:crypto";
import { mkdirSync, existsSync, readFileSync, writeFileSync, renameSync } from "node:fs";
import { dirname, join } from "node:path";

export const DICTIONARY = {
  platforms: ["douyin", "x", "youtube"] as const,
  categories: ["tech", "business", "cognition", "creation", "humanities", "life", "other"] as const,
  statuses: ["unread", "processing", "done", "skipped"] as const,
  types: ["视频", "图文"] as const,
};

export type Platform = (typeof DICTIONARY.platforms)[number];
export type Category = (typeof DICTIONARY.categories)[number];
export type Status = (typeof DICTIONARY.statuses)[number];
export type ItemType = (typeof DICTIONARY.types)[number];

export interface CollectionItem {
  id: number;
  uid: string;
  platform: Platform;
  title: string;
  author: string;
  likes: number;
  likesDisplay: string;
  type: ItemType;
  category: Category;
  status: Status;
  defaultStatus: Status;
  tags: string[];
  timely: boolean;
  url: string;
  summary: string;
  note: string;
  publishedAt: string | null;
  capturedAt: string;
  updatedAt: string;
}

const ROOT_DIR = import.meta.dir;
const INDEX_HTML_PATH = join(ROOT_DIR, "index.html");
const DEFAULT_DATA_FILE = join(ROOT_DIR, "data", "items.json");

export function getDataFilePath(): string {
  return process.env.COLLECTION_DATA_FILE || DEFAULT_DATA_FILE;
}

function nowISO(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  const offsetMin = -d.getTimezoneOffset();
  const sign = offsetMin >= 0 ? "+" : "-";
  const absMin = Math.abs(offsetMin);
  const hh = pad(Math.floor(absMin / 60));
  const mm = pad(absMin % 60);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}${sign}${hh}:${mm}`;
}

export function formatLikes(likes: number): string {
  const n = Math.max(0, Math.round(Number(likes) || 0));
  if (n >= 10000) {
    const val = (n / 10000).toFixed(1).replace(/\.0$/, "");
    return `${val}万`;
  }
  return n.toLocaleString("en-US");
}

export function normalizeUrl(url: string): string {
  const raw = String(url || "").trim();
  if (!raw) return "";
  try {
    const u = new URL(raw);
    u.hash = "";
    const pathname = u.pathname.replace(/\/+$/, "") || "/";
    return `${u.protocol}//${u.host.toLowerCase()}${pathname}${u.search}`;
  } catch {
    return raw.replace(/\/+$/, "");
  }
}

const PLATFORM_PREFIX: Record<Platform, string> = {
  douyin: "dy",
  x: "x",
  youtube: "yt",
};

export function computeFingerprint(platform: Platform, url: string, title = "", author = ""): string {
  const raw = String(url || "").trim();
  if (raw) {
    try {
      const u = new URL(raw);
      const host = u.host.toLowerCase();
      const path = u.pathname;

      if (platform === "youtube" || host.includes("youtube.com") || host === "youtu.be") {
        let vid = "";
        if (host === "youtu.be") {
          vid = path.replace(/^\/+/, "").split("/")[0] || "";
        } else {
          vid = u.searchParams.get("v") || "";
          if (!vid) {
            const m = path.match(/^\/(?:shorts|live|embed|v)\/([A-Za-z0-9_-]{6,})/);
            if (m) vid = m[1];
          }
        }
        if (/^[A-Za-z0-9_-]{6,}$/.test(vid)) return `yt_${vid}`;
      }

      if (platform === "x" || host.includes("x.com") || host.includes("twitter.com")) {
        const m = path.match(/\/status(?:es)?\/(\d{5,})/);
        if (m) return `x_${m[1]}`;
      }

      if (platform === "douyin" || host.includes("douyin.com")) {
        const m = path.match(/\/(?:video|note|share\/video|share\/note)\/(\d{5,})/);
        const modalId = u.searchParams.get("modal_id") || "";
        const dyId = (m && m[1]) || (/^\d{5,}$/.test(modalId) ? modalId : "");
        if (dyId) return `dy_${dyId}`;
      }
    } catch {
      // fall through to hash
    }
  }

  const prefix = PLATFORM_PREFIX[platform] || "item";
  const basis = raw ? `${platform}:${normalizeUrl(raw)}` : `${platform}:${author.trim()}:${title.trim()}`;
  const hash = createHash("sha256").update(basis).digest("hex").slice(0, 12);
  return `${prefix}_fp_${hash}`;
}

function sanitizeTags(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  for (const t of raw) {
    const clean = String(t ?? "").trim().replace(/^#+/, "").slice(0, 24);
    if (clean && !out.includes(clean)) out.push(clean);
  }
  return out;
}

function isOneOf<T extends readonly string[]>(arr: T, val: unknown): val is T[number] {
  return typeof val === "string" && arr.includes(val);
}

export function readItems(dataFile = getDataFilePath()): CollectionItem[] {
  if (!existsSync(dataFile)) {
    mkdirSync(dirname(dataFile), { recursive: true });
    writeFileSync(dataFile, "[]\n", "utf8");
    return [];
  }
  try {
    const raw = readFileSync(dataFile, "utf8").trim();
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.map((item) => {
      if (item && typeof item === "object" && !item.uid && isOneOf(DICTIONARY.platforms, item.platform)) {
        return { ...item, uid: computeFingerprint(item.platform, item.url || "", item.title || "", item.author || "") };
      }
      return item;
    });
  } catch {
    return [];
  }
}

export function writeItems(items: CollectionItem[], dataFile = getDataFilePath()): void {
  mkdirSync(dirname(dataFile), { recursive: true });
  const tmp = `${dataFile}.tmp.${process.pid}.${Date.now()}`;
  writeFileSync(tmp, JSON.stringify(items, null, 2) + "\n", "utf8");
  renameSync(tmp, dataFile);
}

export function validateNewItem(input: Record<string, unknown>, nextId: number): { ok: true; item: CollectionItem } | { ok: false; error: string } {
  if (!input || typeof input !== "object") {
    return { ok: false, error: "条目格式必须是对象" };
  }
  const title = String(input.title ?? "").trim();
  if (!title) return { ok: false, error: "缺少必填字段：title" };

  const platform = input.platform;
  if (!isOneOf(DICTIONARY.platforms, platform)) {
    return { ok: false, error: `platform 必须是 ${DICTIONARY.platforms.join(" | ")}` };
  }

  const category = input.category ?? "tech";
  if (!isOneOf(DICTIONARY.categories, category)) {
    return { ok: false, error: `category 必须是 ${DICTIONARY.categories.join(" | ")}` };
  }

  const status = input.status ?? input.defaultStatus ?? "unread";
  if (!isOneOf(DICTIONARY.statuses, status)) {
    return { ok: false, error: `status 必须是 ${DICTIONARY.statuses.join(" | ")}` };
  }

  const type = input.type ?? "视频";
  if (!isOneOf(DICTIONARY.types, type)) {
    return { ok: false, error: `type 必须是 ${DICTIONARY.types.join(" | ")}` };
  }

  const likes = Math.max(0, Math.round(Number(input.likes) || 0));
  const likesDisplay = String(input.likesDisplay ?? "").trim() || formatLikes(likes);
  const now = nowISO();
  const publishedAt = input.publishedAt ? String(input.publishedAt).trim() : null;

  const author = String(input.author ?? "").trim() || "未知作者";
  const url = String(input.url ?? "").trim();
  const uid = String(input.uid ?? "").trim() || computeFingerprint(platform, url, title, author);

  const item: CollectionItem = {
    id: nextId,
    uid,
    platform,
    title,
    author,
    likes,
    likesDisplay,
    type,
    category,
    status,
    defaultStatus: status,
    tags: sanitizeTags(input.tags),
    timely: Boolean(input.timely),
    url,
    summary: String(input.summary ?? "").trim(),
    note: String(input.note ?? ""),
    publishedAt,
    capturedAt: String(input.capturedAt ?? "").trim() || now,
    updatedAt: now,
  };
  return { ok: true, item };
}

export function listFilteredItems(
  filter: { status?: string; platform?: string; category?: string; q?: string; limit?: number } = {},
  dataFile = getDataFilePath()
): CollectionItem[] {
  let items = readItems(dataFile);
  if (filter.status) items = items.filter((i) => i.status === filter.status);
  if (filter.platform) items = items.filter((i) => i.platform === filter.platform);
  if (filter.category) items = items.filter((i) => i.category === filter.category);
  const q = (filter.q || "").trim().toLowerCase();
  if (q) {
    items = items.filter((i) =>
      [i.uid, i.title, i.author, i.summary, i.note, ...(i.tags || [])].join(" ").toLowerCase().includes(q)
    );
  }
  if (typeof filter.limit === "number" && filter.limit > 0) {
    items = items.slice(0, Math.floor(filter.limit));
  }
  return items;
}

function findItemIndex(items: CollectionItem[], key: string | number): number {
  const s = String(key ?? "").trim();
  if (!s) return -1;
  return /^\d+$/.test(s)
    ? items.findIndex((i) => i.id === Number(s))
    : items.findIndex((i) => i.uid === s);
}

export function getItemByKey(key: string | number, dataFile = getDataFilePath()): CollectionItem | null {
  const items = readItems(dataFile);
  const idx = findItemIndex(items, key);
  return idx >= 0 ? items[idx] : null;
}

export function addItemsBatch(
  rawList: unknown[],
  dataFile = getDataFilePath()
):
  | { ok: true; inserted: CollectionItem[]; skipped: Array<{ uid?: string; url: string; title?: string; reason: string }>; total: number }
  | { ok: false; error: string } {
  const existing = readItems(dataFile);
  const seenUids = new Set(existing.map((i) => i.uid).filter(Boolean));
  const seenUrls = new Set(existing.map((i) => normalizeUrl(i.url)).filter(Boolean));
  let maxId = existing.reduce((m, i) => Math.max(m, Number(i.id) || 0), 0);

  const inserted: CollectionItem[] = [];
  const skipped: Array<{ uid?: string; url: string; title?: string; reason: string }> = [];

  for (const entry of rawList) {
    const rec = entry as Record<string, unknown>;
    const res = validateNewItem(rec, maxId + 1);
    if (!res.ok) return { ok: false, error: res.error };
    const normUrl = normalizeUrl(res.item.url);
    if (seenUids.has(res.item.uid) || (normUrl && seenUrls.has(normUrl))) {
      skipped.push({ uid: res.item.uid, url: res.item.url, title: res.item.title, reason: "同一作品已存在，已按指纹自动去重" });
      continue;
    }
    maxId += 1;
    seenUids.add(res.item.uid);
    if (normUrl) seenUrls.add(normUrl);
    existing.unshift(res.item);
    inserted.push(res.item);
  }

  if (inserted.length > 0) writeItems(existing, dataFile);
  return { ok: true, inserted, skipped, total: existing.length };
}

export function updateItemByKey(
  key: string | number,
  patch: Record<string, unknown>,
  dataFile = getDataFilePath()
): { ok: true; item: CollectionItem } | { ok: false; status: 400 | 404; error: string } {
  const items = readItems(dataFile);
  const idx = findItemIndex(items, key);
  if (idx < 0) return { ok: false, status: 404, error: "未找到对应收藏条目" };

  const cur = items[idx];
  if (patch.status !== undefined) {
    if (!isOneOf(DICTIONARY.statuses, patch.status)) {
      return { ok: false, status: 400, error: `status 必须是 ${DICTIONARY.statuses.join(" | ")}` };
    }
    cur.status = patch.status;
    cur.defaultStatus = patch.status;
  }
  if (patch.category !== undefined) {
    if (!isOneOf(DICTIONARY.categories, patch.category)) {
      return { ok: false, status: 400, error: `category 必须是 ${DICTIONARY.categories.join(" | ")}` };
    }
    cur.category = patch.category;
  }
  if (patch.type !== undefined) {
    if (!isOneOf(DICTIONARY.types, patch.type)) {
      return { ok: false, status: 400, error: `type 必须是 ${DICTIONARY.types.join(" | ")}` };
    }
    cur.type = patch.type;
  }
  if (patch.tags !== undefined) cur.tags = sanitizeTags(patch.tags);
  if (patch.note !== undefined) cur.note = String(patch.note);
  if (patch.summary !== undefined) cur.summary = String(patch.summary).trim();
  if (patch.likes !== undefined) {
    cur.likes = Math.max(0, Math.round(Number(patch.likes) || 0));
    cur.likesDisplay =
      patch.likesDisplay !== undefined
        ? String(patch.likesDisplay).trim() || formatLikes(cur.likes)
        : formatLikes(cur.likes);
  } else if (patch.likesDisplay !== undefined) {
    cur.likesDisplay = String(patch.likesDisplay).trim() || formatLikes(cur.likes);
  }
  if (patch.title !== undefined) {
    const t = String(patch.title).trim();
    if (!t) return { ok: false, status: 400, error: "title 不能为空" };
    cur.title = t;
  }
  if (patch.author !== undefined) cur.author = String(patch.author).trim();
  if (patch.timely !== undefined) cur.timely = Boolean(patch.timely);
  if (patch.publishedAt !== undefined) {
    cur.publishedAt = patch.publishedAt ? String(patch.publishedAt).trim() : null;
  }
  cur.updatedAt = nowISO();
  writeItems(items, dataFile);
  return { ok: true, item: cur };
}

export function deleteItemByKey(
  key: string | number,
  dataFile = getDataFilePath()
): { ok: true; deleted: number; uid: string; total: number } | { ok: false; error: string } {
  const items = readItems(dataFile);
  const idx = findItemIndex(items, key);
  if (idx < 0) return { ok: false, error: "未找到对应收藏条目" };
  const [removed] = items.splice(idx, 1);
  writeItems(items, dataFile);
  return { ok: true, deleted: removed.id, uid: removed.uid, total: items.length };
}

export function getStats(dataFile = getDataFilePath()): {
  total: number;
  byStatus: Record<string, number>;
  byCategory: Record<string, number>;
  byPlatform: Record<string, number>;
} {
  const items = readItems(dataFile);
  const byStatus: Record<string, number> = Object.fromEntries(DICTIONARY.statuses.map((k) => [k, 0]));
  const byCategory: Record<string, number> = Object.fromEntries(DICTIONARY.categories.map((k) => [k, 0]));
  const byPlatform: Record<string, number> = Object.fromEntries(DICTIONARY.platforms.map((k) => [k, 0]));
  for (const item of items) {
    byStatus[item.status] = (byStatus[item.status] || 0) + 1;
    byCategory[item.category] = (byCategory[item.category] || 0) + 1;
    byPlatform[item.platform] = (byPlatform[item.platform] || 0) + 1;
  }
  return { total: items.length, byStatus, byCategory, byPlatform };
}

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}

export async function handleRequest(req: Request, dataFile = getDataFilePath()): Promise<Response> {
  const url = new URL(req.url);
  const { pathname } = url;

  if (req.method === "GET" && (pathname === "/" || pathname === "/index.html")) {
    return new Response(Bun.file(INDEX_HTML_PATH), {
      headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" },
    });
  }

  if (req.method === "GET" && pathname === "/api/health") {
    const items = readItems(dataFile);
    return json({ ok: true, count: items.length, dataFile });
  }

  if (req.method === "GET" && pathname === "/api/dictionary") {
    return json(DICTIONARY);
  }

  if (req.method === "GET" && pathname === "/api/stats") {
    return json(getStats(dataFile));
  }

  if (req.method === "GET" && pathname === "/api/items") {
    const limitParam = url.searchParams.get("limit");
    const items = listFilteredItems(
      {
        status: url.searchParams.get("status") || undefined,
        platform: url.searchParams.get("platform") || undefined,
        category: url.searchParams.get("category") || undefined,
        q: url.searchParams.get("q") || undefined,
        limit: limitParam ? Number(limitParam) : undefined,
      },
      dataFile
    );
    return json({ items });
  }

  if (req.method === "POST" && pathname === "/api/items") {
    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return json({ error: "请求体不是合法 JSON" }, 400);
    }
    const rawList = Array.isArray(body)
      ? body
      : body && typeof body === "object" && Array.isArray((body as { items?: unknown }).items)
        ? (body as { items: unknown[] }).items
        : [body];

    const res = addItemsBatch(rawList, dataFile);
    if (!res.ok) return json({ error: res.error }, 400);
    return json({ inserted: res.inserted, skipped: res.skipped, total: res.total }, 201);
  }

  const itemMatch = pathname.match(/^\/api\/items\/([^/]+)$/);
  if (itemMatch) {
    const key = decodeURIComponent(itemMatch[1]);

    if (req.method === "GET") {
      const item = getItemByKey(key, dataFile);
      if (!item) return json({ error: "未找到对应收藏条目" }, 404);
      return json({ item });
    }

    if (req.method === "PATCH") {
      let patch: Record<string, unknown>;
      try {
        patch = (await req.json()) as Record<string, unknown>;
      } catch {
        return json({ error: "请求体不是合法 JSON" }, 400);
      }
      const res = updateItemByKey(key, patch, dataFile);
      if (!res.ok) return json({ error: res.error }, res.status);
      return json({ item: res.item });
    }

    if (req.method === "DELETE") {
      const res = deleteItemByKey(key, dataFile);
      if (!res.ok) return json({ error: res.error }, 404);
      return json({ deleted: res.deleted, total: res.total });
    }
  }

  return json({ error: "接口不存在" }, 404);
}

if (import.meta.main) {
  const port = Number(process.env.PORT || 3847);
  const host = process.env.HOST || "127.0.0.1";
  readItems(); // ensure data/items.json exists
  const server = Bun.serve({
    hostname: host,
    port,
    fetch: (req) => handleRequest(req),
  });
  console.log(`Collection local server running at http://${server.hostname}:${server.port}`);
}
