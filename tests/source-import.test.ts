import assert from "node:assert/strict";
import test from "node:test";
import { buildSearchIndex, searchIndexedTools } from "../lib/search.ts";
import { normalizeToolDetail } from "../lib/api/client.ts";
import { githubReadmeCover, readmeCover } from "../lib/server/github-readme.ts";
import { readXPost } from "../lib/server/x-post.ts";
import { canonicalizeUrl } from "../lib/url-parser.ts";

test("README covers prefer screenshots over badges, logos and generic images", () => {
  const markdown = [
    "[![Downloads](https://img.shields.io/npm/dm/tool)](https://example.com)",
    "![Logo](../logo.png)",
    "![Team](../team.jpg)",
    "<img alt='Product screenshot' src='../images/ui.png' width='680'>",
  ].join("\n\n");
  assert.equal(
    readmeCover(markdown, "https://raw.githubusercontent.com/owner/repo/main/docs/README.md"),
    "https://raw.githubusercontent.com/owner/repo/main/images/ui.png",
  );
  assert.equal(
    readmeCover("![Build badge](badge.png)", "https://raw.githubusercontent.com/owner/repo/main/README.md"),
    null,
  );
});

test("GitHub README API response resolves reference images and blob links", async (t) => {
  t.mock.method(globalThis, "fetch", async (url: string) => {
    assert.equal(url, "https://api.github.com/repos/owner/repo/readme");
    return Response.json({
      encoding: "base64",
      download_url: "https://raw.githubusercontent.com/owner/repo/main/README.md",
      content: Buffer.from("![Preview][demo]\n\n[demo]: https://github.com/owner/repo/blob/main/demo.gif?raw=true").toString("base64"),
    });
  });
  assert.equal(await githubReadmeCover("owner/repo"), "https://raw.githubusercontent.com/owner/repo/main/demo.gif");
});

test("shared X and Twitter variants resolve to the same post without tracking parameters", () => {
  const canonicalUrl = "https://x.com/i/status/1234567890123456789";
  for (const input of [
    "https://twitter.com/example/status/1234567890123456789?s=20",
    "https://x.com/example/status/1234567890123456789/photo/1?t=abc",
    canonicalUrl,
  ]) {
    assert.equal(canonicalizeUrl(input).canonicalUrl, canonicalUrl);
  }
  assert.equal(canonicalizeUrl("https://x.com/example").canonicalUrl, "https://x.com/example");
});

test("X import matches the exact post and preserves prompt formatting in detail", async (t) => {
  const previousKey = process.env.X_BEARER_TOKEN;
  process.env.X_BEARER_TOKEN = "test-key";
  t.after(() => {
    if (previousKey === undefined) delete process.env.X_BEARER_TOKEN;
    else process.env.X_BEARER_TOKEN = previousKey;
  });
  const text = "Write a summary.\n\nUse three bullets.";
  t.mock.method(globalThis, "fetch", async (url: URL, init: RequestInit) => {
    assert.equal(url.origin + url.pathname, "https://api.x.com/2/tweets/2");
    assert.equal(url.searchParams.get("post.fields"), "attachments,note_post,article");
    assert.equal(url.searchParams.get("expansions"), "author_id,attachments.media_keys");
    assert.equal(new Headers(init.headers).get("Authorization"), "Bearer test-key");
    return Response.json({
      data: { id: "2", text: "Write…", note_post: { text }, author_id: "4", attachments: { media_keys: ["3_2"] } },
      includes: {
        users: [{ id: "3", username: "other" }, { id: "4", username: "example" }],
        media: [{ media_key: "3_2", url: "https://pbs.twimg.com/media/example.jpg" }],
      },
    });
  });
  const source = await readXPost("2");
  assert.equal(source.name, "@example · X");
  assert.equal(source.detail.bannerUrl, "https://pbs.twimg.com/media/example.jpg");
  const detail = normalizeToolDetail({ ...source, url: "https://x.com/i/status/2" });
  assert.equal(detail.promptText, text);
  assert.equal(detail.links.x, "https://x.com/i/status/2");
  assert.equal(detail.links.website, null);
});

test("X articles retain the original title and full body instead of the short link", async (t) => {
  const previous = process.env.X_BEARER_TOKEN;
  process.env.X_BEARER_TOKEN = "test-key";
  t.after(() => {
    if (previous === undefined) delete process.env.X_BEARER_TOKEN;
    else process.env.X_BEARER_TOKEN = previous;
  });
  const article = { title: "Design process", plain_text: "Intro.\n\nPrompt: Draw a map.\nConclusion." };
  t.mock.method(globalThis, "fetch", async () => Response.json({
    data: { id: "2", text: "https://t.co/example", article },
  }));
  const source = await readXPost("2");
  const tool = normalizeToolDetail({ ...source, url: "https://x.com/i/status/2" });
  assert.equal(tool.prompt?.title, article.title);
  assert.equal(tool.prompt?.text, article.plain_text);
  const index = buildSearchIndex([tool]);
  assert.deepEqual(searchIndexedTools(index, "通用提示词"), [tool]);
  assert.deepEqual(searchIndexedTools(index, "Conclusion"), [tool]);
  assert.equal(tool.links.x, "https://x.com/i/status/2");
});

test("X import rejects mismatched posts and surfaces rate limits", async (t) => {
  const previous = process.env.X_BEARER_TOKEN;
  process.env.X_BEARER_TOKEN = "test-key";
  t.after(() => {
    if (previous === undefined) delete process.env.X_BEARER_TOKEN;
    else process.env.X_BEARER_TOKEN = previous;
  });
  const request = t.mock.method(globalThis, "fetch", async () => Response.json({ data: { id: "1", text: "Other" } }));
  await assert.rejects(readXPost("2"), /unavailable/);
  request.mock.mockImplementation(async () => new Response(null, { status: 429 }));
  await assert.rejects(readXPost("2"), /X API HTTP 429/);
});

test("imported prompt opens with editable source text and strips explicit wrapper", () => {
  const tool = normalizeToolDetail({
    url: "https://x.com/i/status/2",
    detail: { promptText: "Try this.\n\nPrompt:\n```text\nDesign a settings page.\n\nUse two layouts.\n```\nFollow for more." },
  });
  assert.deepEqual(tool.prompt, {
    title: "Design a settings page.", text: "Design a settings page.\n\nUse two layouts.",
    category: "general", version: 0,
  });
});

test("search finds the edited prompt by its title, body or category", () => {
  const source = { url: "https://x.com/i/status/2", detail: { promptText: "Write a summary." } };
  const edited = normalizeToolDetail({
    ...source, id: "design",
    prompt: { title: "Settings layout", text: "Use a compact inspector.", category: "design", version: 1 },
  });
  const unrelated = normalizeToolDetail({
    ...source, id: "writing",
    prompt: { title: "Design prompt title", text: "Design a prompt about travel.", category: "writing", version: 1 },
  });
  const index = buildSearchIndex([edited, unrelated]);
  assert.equal(edited.name, "Settings layout");
  for (const query of ["Settings layout", "compact inspector", "design prompt", "设计提示词"]) {
    assert.deepEqual(searchIndexedTools(index, query).map(tool => tool.id), ["design"], query);
  }
});

test("X cards prefer an edited title over the generated title and preserve the post", () => {
  const promptText = "Prompt\nRemove layout shift from my product.";
  const source = { url: "https://x.com/i/status/2", detail: { promptText, promptTitle: "修复页面布局跳动" } };
  const tool = normalizeToolDetail(source);
  assert.equal(tool.name, "修复页面布局跳动");
  assert.equal(tool.prompt?.title, tool.name);
  assert.equal(tool.prompt?.text, promptText);
  const prompt = { title: "我的布局检查", text: promptText, category: "coding", version: 1 };
  assert.equal(normalizeToolDetail({ ...source, prompt }).name, prompt.title);
});

test("实体产品 search includes tagged goods and excludes untagged software", () => {
  const index = buildSearchIndex([
    normalizeToolDetail({ id: "buds", url: "https://example.com/products/buds", isPhysical: true }),
    normalizeToolDetail({ id: "app", url: "https://screen.studio/", name: "Screen Studio" }),
  ]);
  assert.deepEqual(searchIndexedTools(index, "实体产品").map(tool => tool.id), ["buds"]);
});
