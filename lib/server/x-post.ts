type Post = {
  id: string;
  text?: string;
  author_id?: string;
  article?: { title?: string; plain_text?: string };
  note_post?: { text?: string };
  attachments?: { media_keys?: string[] };
};

type PostResponse = {
  data?: Post;
  includes?: {
    users?: { id: string; username: string }[];
    media?: { media_key: string; url?: string }[];
  };
};

export async function readXPost(id: string) {
  const token = process.env.X_BEARER_TOKEN;
  if (!token) throw Error("X_BEARER_TOKEN missing");
  const url = new URL(`https://api.x.com/2/tweets/${id}`);
  url.searchParams.set("post.fields", "attachments,note_post,article");
  url.searchParams.set("expansions", "author_id,attachments.media_keys");
  url.searchParams.set("user.fields", "username");
  url.searchParams.set("media.fields", "url");
  const response = await fetch(url, {
    headers: { Authorization: `Bearer ${token}` },
    redirect: "error",
    signal: AbortSignal.timeout(8000),
    cache: "no-store",
  });
  if (!response.ok) throw Error("X API HTTP " + response.status);
  const { data: post, includes }: PostResponse = await response.json();
  const articleText = post?.article?.plain_text?.trim();
  const text = articleText || post?.note_post?.text?.trim() || post?.text?.trim();
  if (post?.id !== id || !text) throw Error("Public X post text unavailable");
  const author = includes?.users?.find(user => user.id === post.author_id)?.username;
  const mediaKey = post.attachments?.media_keys?.[0];
  const image = URL.parse(includes?.media?.find(media => media.media_key === mediaKey)?.url ?? "");
  return {
    name: author && /^[\w]{1,15}$/.test(author) ? `@${author} · X` : "X",
    detail: {
      ...(articleText && { isXArticle: true, promptTitle: post.article?.title?.trim() }),
      promptText: text,
      tagline: text.replace(/\s+/g, " ").slice(0, 180),
      xUrl: `https://x.com/i/status/${id}`,
      bannerUrl: image?.origin === "https://pbs.twimg.com" && image.pathname.startsWith("/media/") ? image.href : null,
    },
  };
}
