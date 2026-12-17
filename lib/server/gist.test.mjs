import assert from "node:assert/strict";
import test from "node:test";
import { gistId } from "../gist.ts";
import { readGist } from "./gist.ts";
import { isPublicTarget } from "./public-target.ts";

const id = "bb865b2799d3f86d55fde62d7911afbb";
const url = "https://gist.github.com/birep/" + id;

test("Gist recognition does not relax private URL protection", () => {
  assert.equal(gistId(url), id);
  assert.equal(isPublicTarget(url), false);
  assert.equal(isPublicTarget(url.slice(0, -12)), false);
  for (const value of [url + "?token=x", url + "/raw", url.replace(".com", ".com.example"), url.replace(id, "settings")])
    assert.equal(gistId(value), null);
});

test("import public Gist files verbatim and reject secret or incomplete files", async t => {
  const files = { a: { filename: "a.md", content: "# Hello\n" }, b: { filename: "b.js", content: "  x()\n" } };
  const gist = { id, public: true, description: "LLM UI Smells", files };
  t.mock.method(globalThis, "fetch", async target => {
    assert.equal(target, "https://api.github.com/gists/" + id);
    return Response.json(gist);
  });
  const result = await readGist(id);
  assert.equal(result.name, gist.description);
  assert.deepEqual(result.detail.gistFiles, Object.values(files));
  gist.public = false;
  await assert.rejects(readGist(id), /Private URL/);
  gist.public = true;
  files.b.truncated = true;
  await assert.rejects(readGist(id), /incomplete/);
});
