import { checkIndex, validate, sha } from "./guard.js";
export const every = 60000;
const enc = new TextDecoder("utf-8", { fatal: true });
async function read(path, bytes, hash, fetcher) {
  const signal = AbortSignal.timeout(15000);
  const r = await fetcher("/court-report/channel/" + path, {
    cache: "no-store",
    credentials: "same-origin",
    redirect: "error",
    signal,
  });
  if (!r.ok) throw Error("Source unavailable");
  const buf = await r.arrayBuffer();
  if (buf.byteLength > bytes || (hash && (await sha(buf)) !== hash))
    throw Error("Incomplete update");
  return enc.decode(buf);
}
export async function stage(
  live,
  waiting,
  fetcher = fetch,
  load = (path) => import(path),
) {
  const m = checkIndex(
    JSON.parse(await read("current.json", 1200, null, fetcher)),
  );
  const same = (x) =>
    x &&
    ["version", "data", "style", "view", "published"].every(
      (k) => m[k] === x[k],
    );
  if (m.version < Math.max(live?.version || 0, waiting?.version || 0))
    throw Error("Older release");
  if (same(waiting)) return undefined;
  if (same(live)) return null;
  const viewPath = "screen.js?v=" + m.view;
  const [json, css] = await Promise.all([
    read("tables.json?v=" + m.data, 1600000, m.data, fetcher),
    read("screen.css?v=" + m.style, 64000, m.style, fetcher),
    read(viewPath, 180000, m.view, fetcher),
  ]);
  const data = validate(JSON.parse(json));
  const mod = await timeout(load("/court-report/channel/" + viewPath));
  const stories = mod.program(data);
  if (
    !Array.isArray(stories) ||
    !stories.length ||
    stories.length > 32 ||
    stories.some(
      (s) =>
        !["frame", "title", "tag", "strip", "twin", "tables"].every(
          (k) => typeof s[k] === "string" && s[k].length,
        ) ||
        /NaN|Infinity|undefined|<script|<iframe|<form|onerror=/i.test(s.frame),
    )
  )
    throw Error("Frame incomplete");
  return { index: m, data, css, stories };
}

async function timeout(promise) {
  let handle;
  try {
    return await Promise.race([
      promise,
      new Promise((_, reject) => {
        handle = setTimeout(() => reject(Error("Edition timeout")), 15000);
      }),
    ]);
  } finally {
    clearTimeout(handle);
  }
}
