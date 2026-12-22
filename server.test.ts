import { describe, expect, test, afterAll } from "bun:test";
import { mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { computeFingerprint, handleRequest } from "./server";

const tmpDir = mkdtempSync(join(tmpdir(), "collection-test-"));
const dataFile = join(tmpDir, "items.json");

afterAll(() => {
  rmSync(tmpDir, { recursive: true, force: true });
});

async function api(path: string, init?: RequestInit) {
  const req = new Request(`http://127.0.0.1:3847${path}`, init);
  const res = await handleRequest(req, dataFile);
  return { status: res.status, body: await res.json() };
}

describe("Collection local REST CRUD & dictionary", () => {
  test("starts empty and exposes dictionary", async () => {
    const list = await api("/api/items");
    expect(list.status).toBe(200);
    expect(list.body.items).toEqual([]);

    const dict = await api("/api/dictionary");
    expect(dict.status).toBe(200);
    expect(dict.body.categories).toEqual(["tech", "business", "cognition", "creation", "humanities", "life", "other"]);
    expect(dict.body.statuses).toEqual(["unread", "processing", "done", "skipped"]);
  });

  test("rejects invalid dictionary values", async () => {
    const bad = await api("/api/items", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ platform: "bilibili", title: "非法平台" }),
    });
    expect(bad.status).toBe(400);
  });

  test("creates items, dedups by URL, updates note/status, and deletes", async () => {
    const created = await api("/api/items", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify([
        {
          platform: "x",
          title: "如何建立轻量的个人消化循环",
          author: "TestAuthor",
          likes: 12400,
          type: "图文",
          category: "cognition",
          tags: ["#复盘", "知识管理"],
          summary: "作者提出先用最小流程跑通真实内容，再决定是否加架构。",
          url: "https://x.com/example/status/189000123456/",
          publishedAt: "2026-12-20T10:00:00+08:00",
        },
      ]),
    });
    expect(created.status).toBe(201);
    expect(created.body.inserted.length).toBe(1);
    const id = created.body.inserted[0].id;
    expect(created.body.inserted[0].likesDisplay).toBe("1.2万");
    expect(created.body.inserted[0].tags).toEqual(["复盘", "知识管理"]);
    expect(created.body.inserted[0].capturedAt).toBeTruthy();

    // Update user personal note and status
    const updated = await api(`/api/items/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: "done", note: "阿耀自己的消化笔记：先跑通再迭代。" }),
    });
    expect(updated.status).toBe(200);
    expect(updated.body.item.status).toBe("done");
    expect(updated.body.item.note).toBe("阿耀自己的消化笔记：先跑通再迭代。");
    expect(updated.body.item.summary).toContain("最小流程");

    // Duplicate URL (different host twitter.com + query params) deduplicates by platform fingerprint
    const dup = await api("/api/items", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        platform: "x",
        title: "重复抓取的同一条",
        url: "https://twitter.com/example/status/189000123456?s=20",
        note: "不应覆盖",
      }),
    });
    expect(dup.status).toBe(201);
    expect(dup.body.inserted.length).toBe(0);
    expect(dup.body.skipped.length).toBe(1);

    // Can also fetch directly by stable fingerprint uid
    const uid = created.body.inserted[0].uid;
    expect(uid).toBe("x_189000123456");
    const fetchedByUid = await api(`/api/items/${uid}`);
    expect(fetchedByUid.status).toBe(200);
    expect(fetchedByUid.body.item.note).toBe("阿耀自己的消化笔记：先跑通再迭代。");
    expect(fetchedByUid.body.item.status).toBe("done");

    // Stats endpoint check (including all 7 dictionary categories)
    const stats = await api("/api/stats");
    expect(stats.status).toBe(200);
    expect(stats.body.total).toBe(1);
    expect(stats.body.byStatus.done).toBe(1);
    expect(stats.body.byCategory.cognition).toBe(1);
    expect(stats.body.byCategory.creation).toBe(0);
    expect(stats.body.byCategory.humanities).toBe(0);
    expect(stats.body.byCategory.other).toBe(0);

    // Exercise newly added 6+1 category keys via PATCH
    for (const cat of ["creation", "humanities", "other"]) {
      const catRes = await api(`/api/items/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ category: cat }),
      });
      expect(catRes.status).toBe(200);
      expect(catRes.body.item.category).toBe(cat);
    }

    // Delete item
    const del = await api(`/api/items/${id}`, { method: "DELETE" });
    expect(del.status).toBe(200);
    expect(del.body.total).toBe(0);
  });

  test("generates stable cross-link fingerprints for YouTube, X, Douyin and short links", () => {
    expect(computeFingerprint("youtube", "https://youtu.be/dQw4w9WgXcQ?si=xyz")).toBe("yt_dQw4w9WgXcQ");
    expect(computeFingerprint("youtube", "https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=30s")).toBe("yt_dQw4w9WgXcQ");
    expect(computeFingerprint("youtube", "https://www.youtube.com/shorts/dQw4w9WgXcQ")).toBe("yt_dQw4w9WgXcQ");
    expect(computeFingerprint("x", "https://twitter.com/user/status/18900012345?s=20")).toBe("x_18900012345");
    expect(computeFingerprint("x", "https://x.com/user/status/18900012345")).toBe("x_18900012345");
    expect(computeFingerprint("douyin", "https://www.douyin.com/video/7456789012345")).toBe("dy_7456789012345");
    expect(computeFingerprint("douyin", "https://www.douyin.com/user/MS4wLjAB?modal_id=7456789012345")).toBe("dy_7456789012345");
    expect(computeFingerprint("douyin", "https://v.douyin.com/iXyZ123/")).toMatch(/^dy_fp_[0-9a-f]{12}$/);
  });

  test("MCP stdio server completes full JSON-RPC CRUD roundtrip", async () => {
    const mcpDataFile = join(tmpDir, "mcp-items.json");
    const proc = Bun.spawn([process.execPath, join(import.meta.dir, "mcp.ts")], {
      stdin: "pipe",
      stdout: "pipe",
      stderr: "pipe",
      env: { ...process.env, COLLECTION_DATA_FILE: mcpDataFile },
    });

    const requests = [
      {
        jsonrpc: "2.0",
        id: 1,
        method: "initialize",
        params: { protocolVersion: "2024-11-05", capabilities: {}, clientInfo: { name: "test", version: "1.0" } },
      },
      { jsonrpc: "2.0", method: "notifications/initialized" },
      { jsonrpc: "2.0", id: 2, method: "tools/list", params: {} },
      {
        jsonrpc: "2.0",
        id: 3,
        method: "tools/call",
        params: {
          name: "collection_add_items",
          arguments: {
            items: [
              {
                platform: "youtube",
                title: "MCP 收录实测视频",
                author: "MCPAuthor",
                url: "https://youtu.be/abc123XYZ00",
                category: "tech",
                type: "视频",
                note: "原始笔记",
              },
            ],
          },
        },
      },
      {
        jsonrpc: "2.0",
        id: 4,
        method: "tools/call",
        params: {
          name: "collection_add_items",
          arguments: {
            platform: "youtube",
            title: "重复链接不应覆盖",
            url: "https://www.youtube.com/watch?v=abc123XYZ00",
            note: "试图覆盖",
          },
        },
      },
      {
        jsonrpc: "2.0",
        id: 5,
        method: "tools/call",
        params: { name: "collection_get_item", arguments: { key: "yt_abc123XYZ00" } },
      },
      {
        jsonrpc: "2.0",
        id: 6,
        method: "tools/call",
        params: {
          name: "collection_update_item",
          arguments: { key: "yt_abc123XYZ00", status: "processing", tags: ["MCP"] },
        },
      },
      {
        jsonrpc: "2.0",
        id: 7,
        method: "tools/call",
        params: { name: "collection_list_items", arguments: { status: "processing" } },
      },
      { jsonrpc: "2.0", id: 8, method: "tools/call", params: { name: "collection_stats", arguments: {} } },
      {
        jsonrpc: "2.0",
        id: 9,
        method: "tools/call",
        params: { name: "collection_delete_item", arguments: { key: "yt_abc123XYZ00" } },
      },
    ];

    proc.stdin.write(requests.map((r) => JSON.stringify(r)).join("\n") + "\n");
    proc.stdin.end();

    const out = await new Response(proc.stdout).text();
    const err = await new Response(proc.stderr).text();
    await proc.exited;
    expect(err).toBe("");

    const lines = out.trim().split("\n").map((l) => JSON.parse(l));
    const byId = new Map<number, any>(lines.map((m) => [m.id, m]));
    expect(lines.length).toBe(9); // notification produces no response
    expect(byId.get(1).result.serverInfo.name).toBe("collection");
    expect(byId.get(2).result.tools.length).toBe(6);

    const added = JSON.parse(byId.get(3).result.content[0].text);
    expect(added.inserted.length).toBe(1);
    expect(added.inserted[0].uid).toBe("yt_abc123XYZ00");

    const dup = JSON.parse(byId.get(4).result.content[0].text);
    expect(dup.inserted.length).toBe(0);
    expect(dup.skipped.length).toBe(1);

    const got = JSON.parse(byId.get(5).result.content[0].text);
    expect(got.item.note).toBe("原始笔记");

    const upd = JSON.parse(byId.get(6).result.content[0].text);
    expect(upd.item.status).toBe("processing");
    expect(upd.item.tags).toEqual(["MCP"]);

    const listed = JSON.parse(byId.get(7).result.content[0].text);
    expect(listed.count).toBe(1);

    const stats = JSON.parse(byId.get(8).result.content[0].text);
    expect(stats.total).toBe(1);
    expect(stats.byStatus.processing).toBe(1);

    const del = JSON.parse(byId.get(9).result.content[0].text);
    expect(del.total).toBe(0);
  });

  test("invalidates in-memory cache immediately on external file writes (simulating MCP process)", async () => {
    const extDataFile = join(tmpDir, "ext-items.json");
    const initReq = new Request("http://127.0.0.1:3847/api/items");
    const r0 = await handleRequest(initReq, extDataFile);
    expect(r0.status).toBe(200);
    const etag0 = r0.headers.get("etag");
    expect(etag0).toBeTruthy();
    expect((await r0.json()).items).toEqual([]);

    // Simulate another process (mcp.ts) atomically rewriting the JSON file
    const extItem = {
      id: 42,
      uid: "yt_extSync0001",
      platform: "youtube",
      title: "外部进程写入的新视频",
      author: "ExtAuthor",
      likes: 88,
      likesDisplay: "88",
      type: "视频",
      category: "tech",
      status: "unread",
      defaultStatus: "unread",
      tags: ["缓存验证"],
      timely: false,
      url: "https://www.youtube.com/watch?v=extSync0001",
      summary: "外部写入",
      note: "",
      publishedAt: "2026-12-22T12:00:00+08:00",
      capturedAt: "2026-12-22T12:00:00+08:00",
      updatedAt: "2026-12-22T12:00:00+08:00",
    };
    const tmpWrite = `${extDataFile}.exttmp`;
    writeFileSync(tmpWrite, JSON.stringify([extItem], null, 2) + "\n", "utf8");
    renameSync(tmpWrite, extDataFile);

    const r1 = await handleRequest(new Request("http://127.0.0.1:3847/api/items"), extDataFile);
    expect(r1.status).toBe(200);
    const etag1 = r1.headers.get("etag");
    expect(etag1).toBeTruthy();
    expect(etag1).not.toBe(etag0);
    const b1 = await r1.json();
    expect(b1.items.length).toBe(1);
    expect(b1.items[0].uid).toBe("yt_extSync0001");

    const statsRes = await handleRequest(new Request("http://127.0.0.1:3847/api/stats"), extDataFile);
    expect(statsRes.status).toBe(200);
    expect((await statsRes.json()).total).toBe(1);

    const itemRes = await handleRequest(new Request("http://127.0.0.1:3847/api/items/yt_extSync0001"), extDataFile);
    expect(itemRes.status).toBe(200);
    expect((await itemRes.json()).item.title).toBe("外部进程写入的新视频");
  });

  test("serves ETag/304 and gzip responses for index.html and /api/items", async () => {
    const gzDataFile = join(tmpDir, "gz-items.json");
    const bigItems = Array.from({ length: 10 }, (_, i) => ({
      id: i + 1,
      uid: `yt_gz${String(i).padStart(6, "0")}`,
      platform: "youtube",
      title: `Gzip 测试条目 ${i + 1}`,
      author: "GzipAuthor",
      likes: 100 + i,
      likesDisplay: String(100 + i),
      type: "视频",
      category: "tech",
      status: "unread",
      defaultStatus: "unread",
      tags: [],
      timely: false,
      url: `https://www.youtube.com/watch?v=gz${String(i).padStart(6, "0")}`,
      summary: "这是一段足够长的摘要用于触发超过 1024 字节的 gzip 压缩传输验证。".repeat(3),
      note: "",
      publishedAt: null,
      capturedAt: "2026-12-22T12:00:00+08:00",
      updatedAt: "2026-12-22T12:00:00+08:00",
    }));
    writeFileSync(gzDataFile, JSON.stringify(bigItems, null, 2) + "\n", "utf8");

    // index.html gzip + 304
    const htmlRes = await handleRequest(
      new Request("http://127.0.0.1:3847/", { headers: { "Accept-Encoding": "gzip, br" } }),
      gzDataFile
    );
    expect(htmlRes.status).toBe(200);
    expect(htmlRes.headers.get("content-encoding")).toBe("gzip");
    const htmlEtag = htmlRes.headers.get("etag")!;
    expect(htmlEtag).toBeTruthy();

    const html304 = await handleRequest(
      new Request("http://127.0.0.1:3847/", { headers: { "If-None-Match": htmlEtag } }),
      gzDataFile
    );
    expect(html304.status).toBe(304);

    // /api/items gzip + 304
    const itemsRes = await handleRequest(
      new Request("http://127.0.0.1:3847/api/items", { headers: { "Accept-Encoding": "gzip" } }),
      gzDataFile
    );
    expect(itemsRes.status).toBe(200);
    expect(itemsRes.headers.get("content-encoding")).toBe("gzip");
    const itemsEtag = itemsRes.headers.get("etag")!;
    expect(itemsEtag).toBeTruthy();
    const gunzipped = new TextDecoder().decode(Bun.gunzipSync(new Uint8Array(await itemsRes.arrayBuffer())));
    expect(JSON.parse(gunzipped).items.length).toBe(10);

    const items304 = await handleRequest(
      new Request("http://127.0.0.1:3847/api/items", { headers: { "If-None-Match": itemsEtag } }),
      gzDataFile
    );
    expect(items304.status).toBe(304);

    const stats304 = await handleRequest(
      new Request("http://127.0.0.1:3847/api/stats", { headers: { "If-None-Match": itemsEtag } }),
      gzDataFile
    );
    expect(stats304.status).toBe(304);
  });

  test("failed PATCH validation never mutates cached item state", async () => {
    const patchFile = join(tmpDir, "patch-guard.json");
    const createRes = await handleRequest(
      new Request("http://127.0.0.1:3847/api/items", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          platform: "youtube",
          title: "不可被脏改的条目",
          url: "https://www.youtube.com/watch?v=safeCache01",
          category: "tech",
          status: "unread",
        }),
      }),
      patchFile
    );
    expect(createRes.status).toBe(201);
    const id = (await createRes.json()).inserted[0].id;

    // Valid status + invalid category must return 400 and leave cached status as "unread"
    const badPatch = await handleRequest(
      new Request(`http://127.0.0.1:3847/api/items/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "done", category: "nonexistent_category" }),
      }),
      patchFile
    );
    expect(badPatch.status).toBe(400);

    const check = await handleRequest(new Request(`http://127.0.0.1:3847/api/items/${id}`), patchFile);
    const body = await check.json();
    expect(body.item.status).toBe("unread");
    expect(body.item.defaultStatus).toBe("unread");

    const disk = JSON.parse(readFileSync(patchFile, "utf8"));
    expect(disk[0].status).toBe("unread");
  });
});
