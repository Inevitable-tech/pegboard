import { gistId } from "../gist.ts";
import { canonicalizeUrl } from "../url-parser.ts";

export function isPublicTarget(value: string): boolean {
  const url = URL.parse(value);
  if (!url || url.hash || gistId(url.href) || !canonicalizeUrl(value).valid) return false;

  const product = /^\/products\/([a-z0-9]+(?:-[a-z0-9]+)*)\/?$/.exec(url.pathname)?.[1];
  if (url.search) {
    const variant = /^\?variant=\d{1,20}$/.test(url.search);
    const color = /^\?color=[a-z]{2,12}(?:(?:%20|\+|-)[a-z]{2,12}){0,2}$/i.test(url.search);
    if (!product || !(variant || color)) return false;
  }

  try {
    const path = decodeURIComponent(url.pathname);
    if (/(?:^|\/)(?:invite|share|token|auth|reset|join|magic|callback)(?:\/|$)/i.test(path)) return false;
    if (!/[a-zA-Z0-9_-]{32,}/.test(path)) return true;

    // Long product names can look like tokens. Require multiple words and exclude opaque IDs.
    return !!product && !/^[a-f0-9-]+$/.test(product) &&
      product.split("-").filter(word => /^[a-z]{3,}$/.test(word)).length >= 3 &&
      !/[a-z0-9]{20,}/.test(product);
  } catch {
    return false;
  }
}
