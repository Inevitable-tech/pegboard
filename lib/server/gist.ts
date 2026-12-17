export async function readGist(id: string) {
  const response = await fetch("https://api.github.com/gists/" + id, {
    redirect: "error",
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) throw Error("GitHub Gist HTTP " + response.status);
  const gist = await response.json();
  if (gist.public !== true || gist.id !== id) throw Error("Private URL excluded from enrichment");
  const files = Object.values<{filename: string; content: string; truncated?: boolean; encoding?: string}>(gist.files);
  if (!files.length || gist.truncated || files.some(file =>
    file.truncated || file.encoding === "base64" || typeof file.content !== "string"
  )) throw Error("Unsupported or incomplete Gist files");
  const gistFiles = files.map(({ filename, content }) => ({ filename, content }));
  return {
    name: gist.description?.trim().slice(0, 160) || files[0].filename,
    detail: { description: files.map(file => file.filename).join(", "), gistFiles },
  };
}
