type Post = {
  id: string;
  text?: string;
  author?: { userName?: string };
  extendedEntities?: { media?: { media_url_https?: string }[] };
};

export async function readXPost(id: string) {
  const blipbirdKey = process.env.BLIPBIRD_API_KEY?.trim();
  const key = blipbirdKey || process.env.TWITTERAPI_IO_KEY?.trim();
  if (!key) throw Error("Set BLIPBIRD_API_KEY to import X posts");
  const url = new URL("/twitter/tweets", blipbirdKey ? "https://api.blipbird.com" : "https://api.twitterapi.io");
  url.searchParams.set("tweet_ids", id);
  const response = await fetch(url, {
    headers: { "X-API-Key": key },
    redirect: "error",
    signal: AbortSignal.timeout(8000),
    cache: "no-store",
  });
  if (!blipbirdKey && response.status === 410) throw Error("TwitterAPI.io retired. Set BLIPBIRD_API_KEY to import X posts");
  if (!response.ok) throw Error("X post lookup HTTP " + response.status);
  const data: { tweets?: Post[]; status?: string; error?: unknown } = await response.json();
  if (data.error || data.status === "failed" || data.status === "error" || !Array.isArray(data.tweets)) {
    throw Error("Could not read the X post");
  }
  const post = data.tweets?.find(tweet => tweet.id === id);
  const text = post?.text?.trim();
  if (!text) throw Error("Public X post text unavailable");
  const author = post?.author?.userName;
  const image = URL.parse(post?.extendedEntities?.media?.[0]?.media_url_https ?? "");
  return {
    name: author && /^[\w]{1,15}$/.test(author) ? `@${author} · X` : "X",
    detail: {
      promptText: text,
      tagline: text.replace(/\s+/g, " ").slice(0, 180),
      xUrl: `https://x.com/i/status/${id}`,
      bannerUrl: image?.origin === "https://pbs.twimg.com" && image.pathname.startsWith("/media/") ? image.href : null,
    },
  };
}
