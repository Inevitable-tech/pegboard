import assert from "node:assert/strict";
import test from "node:test";
import { createJiti } from "jiti";

const load = createJiti(import.meta.url);
const { boundedBody, canonical, auth } = load("./base.ts");
const { canonicalizeUrl } = load("../url-parser.ts");
const { isPublicTarget } = load("./public-target.ts");

test("public sharing and enrichment reject private or malformed saved URLs", () => {
  for (const url of ["https://example.com/", "https://example.com/docs/guide", "https://github.com/org/repo"]) {
    assert.equal(isPublicTarget(url), true, url);
  }
  for (const url of [
    "https://example.com/?token=example",
    "https://example.com/#example",
    "https://example.com/%73hare/example",
    "https://example.com/%zz",
    "https://example.com/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
    "https://name:password@example.com/",
    "http://service.internal/",
  ]) {
    assert.equal(isPublicTarget(url), false, url);
  }
});

test("browser and server use the same public URL identity", () => {
  const input = "https://www.github.com/Org/Repo.git/?ref=campaign#section";
  assert.equal(canonical(input).href, canonicalizeUrl(input).canonicalUrl);
  assert.equal(canonical(input).href, "https://github.com/org/repo");
  for (const url of ["https://name:password@example.com", "https://service.internal", "https://example.com:8010"]) {
    assert.equal(canonicalizeUrl(url).valid, false);
    assert.throws(() => canonical(url));
  }
});

test("stream reader enforces the byte limit without a length header", async () => {
  const req = new Response(new Uint8Array(9));
  await assert.rejects(boundedBody(req, 8), { status: 413 });
  assert.equal((await boundedBody(new Response("abcd"), 4)).toString(), "abcd");
});

test("Google registration requires verification and accepts new accounts", async () => {
  const old = process.env.TOOLBOX_ALLOWED_EMAILS;
  process.env.TOOLBOX_ALLOWED_EMAILS = "person@example.org";
  try {
    const signIn = (email, verified) => auth.callbacks.signIn({ user: { email }, profile: { email_verified: verified } });
    assert.equal(await signIn("PERSON@example.org", true), true);
    assert.equal(await signIn("person@example.org", false), false);
    assert.equal(await signIn("someone@example.org", true), true);
  } finally {
    if (old === undefined) delete process.env.TOOLBOX_ALLOWED_EMAILS;
    else process.env.TOOLBOX_ALLOWED_EMAILS = old;
  }
});

test("brand product pages retain the selected variant without exposing private URLs", () => {
  const path = "/products/liberty-5-pro-max-tomorrowland-earbuds";
  const selected = "?variant=49878471311550";
  const input = "https://www.soundcore.com" + path + selected +
    "&utm_source=google&utm_medium=shopping&gad_source=1&gad_campaignid=22492353781&gbraid=abc&gclid=xyz";
  const url = canonical(input).href;
  assert.equal(url, "https://soundcore.com" + path + selected);
  assert.equal(isPublicTarget(url), true);
  assert.equal(isPublicTarget("https://soundcore.com" + path), true);
  assert.equal(isPublicTarget("https://example.com/products/case?variant=123"), true);
  const color = "https://whisprompt.ai/products/whisprompt?Color=Lava%20Orange";
  assert.equal(isPublicTarget(color), true);
  for (const value of [
    color + "&token=secret", color + "%26token%3Dsecret",
    url + "&token=secret", url + "&variant=2", url + "#secret",
    "https://example.com/docs/case?variant=123",
    "https://example.com/products/case?variant=secret",
    "https://example.com/products/invite?variant=123",
    "https://example.com/products/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
    "https://example.com/products/abcdefff-1234-4567-8901-abcdefabcdef",
    "https://example.com/share" + path,
  ]) assert.equal(isPublicTarget(value), false, value);
});
