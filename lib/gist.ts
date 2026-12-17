export function gistId(url: string) {
  return /^https:\/\/gist\.github\.com\/(?:[a-z0-9-]+\/)?([a-f0-9]{32}|[a-f0-9]{20}|\d{5,10})\/?$/i.exec(url)?.[1].toLowerCase() ?? null;
}
