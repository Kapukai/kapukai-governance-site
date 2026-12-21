// Node-only emulation of the classic browser worker environment. No network.
import fs from "node:fs";
import vm from "node:vm";
import assert from "node:assert/strict";
import { readImage, disposeOCR } from "../public/pilot/evidence/ocr/ocr.js";
const requests = [];
let workers = 0;
const source = (path) => {
  const key = new URL(path).pathname.split("/").pop();
  assert.ok(
    [
      "worker.min.js",
      "eng.traineddata",
      "tesseract-core-lstm.wasm",
      "tesseract-core-lstm.js",
    ].some(
      (file) => new URL(file, "https://localhost.invalid/ocr/").href === path,
    ),
    "Blocked request " + path,
  );
  requests.push(key);
  return fs.readFileSync(
    new URL("../public/pilot/evidence/ocr/" + key, import.meta.url),
  );
};
globalThis.Worker = class {
  constructor(path) {
    path = path.replace(
      new URL("../public/pilot/evidence/ocr/", import.meta.url).href,
      "https://localhost.invalid/ocr/",
    );
    workers++;
    const scope = vm.createContext({
      location: { href: path },
      WorkerGlobalScope: class {},
      console,
      crypto,
      performance,
      TextEncoder,
      TextDecoder,
      Response,
      URL,
      WebAssembly,
      fetch: async (path) =>
        new Response(source(path), {
          headers: { "Content-Type": "application/wasm" },
        }),
      atob,
      btoa,
      importScripts: (path) => vm.runInContext(source(path).toString(), scope),
      setTimeout,
      clearTimeout,
      addEventListener: (event, cb) => {
        if (event === "message") this.listener = cb;
      },
      postMessage: (data) => queueMicrotask(() => this.onmessage?.({ data })),
    });
    scope.self = scope;
    scope.importScripts(path);
  }
  postMessage(data) {
    const payload = data.payload;
    if (payload.options)
      for (const key of ["langPath", "corePath"])
        if (payload.options[key])
          payload.options[key] = payload.options[key].replace(
            new URL("../public/pilot/evidence/ocr/", import.meta.url).href,
            "https://localhost.invalid/ocr/",
          );
    this.listener({ data });
  }
  terminate() {
    workers--;
  }
};
const jpg = new Blob(
  [fs.readFileSync(new URL("./sample.jpg", import.meta.url))],
  { type: "image/jpeg" },
);
const png = new Blob(
  [fs.readFileSync(new URL("./sample.png", import.meta.url))],
  { type: "image/png" },
);
const expected = "Payment date 2025-07-15";
try {
  const recognized = await Promise.all([
    readImage(jpg),
    readImage(png),
    readImage({ width: 1100, height: 160, toBlob: (f) => f(png) }),
  ]);
  console.log(recognized, requests);
  assert.deepEqual(recognized, [expected, expected, expected]);
  assert.equal(workers, 1);
  await assert.rejects(readImage("https://blocked.invalid/file.jpg"));
  await assert.rejects(
    readImage(new Blob(["invalid"], { type: "image/jpeg" })),
  );
  await assert.rejects(readImage({ width: 20000, height: 25000 }));
  const pending = readImage(png);
  disposeOCR();
  await assert.rejects(pending);
  assert.equal(workers, 0);
  console.log("PASS");
} finally {
  disposeOCR();
}
