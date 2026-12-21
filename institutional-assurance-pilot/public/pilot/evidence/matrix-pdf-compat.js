// PDF.js here depends on APIs newer than some mobile and desktop engines.
// Both the document reader and PDF worker import this before their vendor code.
function fallback(target, key, implementation) {
  if (typeof target[key] !== "function") {
    Object.defineProperty(target, key, {
      value: implementation, writable: true, configurable: true,
    });
  }
}
fallback(Uint8Array.prototype, "toHex", function () {
  let value = "";
  for (const byte of this) value += byte.toString(16).padStart(2, "0");
  return value;
});
fallback(Promise, "withResolvers", function () {
  let resolve, reject;
  const promise = new this((accept, fail) => {
    resolve = accept;
    reject = fail;
  });
  return { promise, resolve, reject };
});
fallback(URL, "parse", function (value, base) {
  try { return new URL(value, base); } catch { return null; }
});
// PDF.js uses transferToFixedLength for trim-only font buffers.
fallback(ArrayBuffer.prototype, "transferToFixedLength", function (size = this.byteLength) {
  if (typeof structuredClone !== "function") throw Error("This browser cannot process the font.");
  const copy = new ArrayBuffer(size);
  new Uint8Array(copy).set(new Uint8Array(this, 0, Math.min(this.byteLength, copy.byteLength)));
  structuredClone(this, { transfer: [this] });
  return copy;
});
for (const prototype of [Map.prototype, WeakMap.prototype]) {
  fallback(prototype, "getOrInsertComputed", function (key, compute) {
    if (typeof compute !== "function") throw TypeError("Expected a function");
    if (this.has(key)) return this.get(key);
    const value = compute(key);
    this.set(key, value);
    return value;
  });
  fallback(prototype, "getOrInsert", function (key, value) {
    if (this.has(key)) return this.get(key);
    this.set(key, value);
    return value;
  });
}
