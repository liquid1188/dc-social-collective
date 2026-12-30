// Serves the adaptive (HLS) video files from the dsc-files bucket on the site's own address, so the
// in-page player can read them without cross-site permission. Safari plays the same files straight
// from files.dcsocialcollective.com. Keys live under video/hls/<name>/ in R2.
export async function onRequestGet({ request, env, params }) {
  const path = (params.path || []).join("/");
  if (!env.FILES || !/^[A-Za-z0-9._-]+\/[A-Za-z0-9._-]+\.(m3u8|m4s)$/.test(path)) return new Response("Not found", { status: 404 });
  const m = /^bytes=(\d+)-(\d*)$/.exec(request.headers.get("range") || "");
  const range = m ? (m[2] !== "" ? { offset: +m[1], length: +m[2] - +m[1] + 1 } : { offset: +m[1] }) : null;
  const obj = await env.FILES.get("video/hls/" + path, range ? { range } : {});
  if (!obj) return new Response("Not found", { status: 404 });
  const h = new Headers();
  h.set("Content-Type", path.endsWith(".m3u8") ? "application/vnd.apple.mpegurl" : "video/mp4");
  h.set("Cache-Control", "public, max-age=31536000, immutable");
  h.set("Accept-Ranges", "bytes");
  h.set("ETag", obj.httpEtag);
  if (range) {
    const len = Math.min(range.length ?? obj.size - range.offset, obj.size - range.offset);
    h.set("Content-Range", `bytes ${range.offset}-${range.offset + len - 1}/${obj.size}`);
    h.set("Content-Length", String(len));
    return new Response(obj.body, { status: 206, headers: h });
  }
  h.set("Content-Length", String(obj.size));
  return new Response(obj.body, { headers: h });
}
