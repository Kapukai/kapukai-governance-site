// Adapter for the pinned 7.0.0 browser worker protocol. No URLs accepted as input.
// One serialized worker per module, released at end of batch or after 30s idle.
const assets = new URL('.', import.meta.url);
const asset = name => new URL(name, assets).href;
let worker, cancel, idle, queue = Promise.resolve(), generation = 0, serial = 0;
const stopped = () => new Error('Text recognition cancelled.');

function release() {
  clearTimeout(idle);
  cancel?.(stopped());
  worker?.terminate();
  worker = null;
}
export function disposeOCR() {
  generation++;
  release();
}

function request(action, payload, buffers = []) {
  const active = worker;
  const jobId = String(++serial);
  return new Promise((resolve, reject) => {
    const finish = (fn, result) => {
      clearTimeout(timer);
      active.onmessage = active.onerror = active.onmessageerror = cancel = null;
      fn(result);
    };
    cancel = error => finish(reject, error);
    const timer = setTimeout(() => finish(reject, new Error('Local OCR timed out.')), 45000);
    active.onmessage = ({ data }) => {
      if (data.jobId !== jobId || data.status === 'progress') return;
      if (data.status === 'resolve') finish(resolve, data.data);
      else finish(reject, new Error('Local OCR could not read this image.'));
    };
    active.onerror = active.onmessageerror = () => finish(reject, new Error('Local OCR could not start or read the image.'));
    try { active.postMessage({ workerId: 'en', jobId, action, payload }, buffers); }
    catch (error) { finish(reject, error); }
  });
}

async function start() {
  worker = new Worker(asset('worker.min.js'));
  await request('load', { options: { corePath: asset('tesseract-core-lstm.js'), lstmOnly: true, logging: false } });
  await request('loadLanguage', {
    langs: ['eng'],
    options: { langPath: assets.href, gzip: false, cacheMethod: 'none', lstmOnly: true }
  });
  // Page segmentation mode 3 automatically detects layout on upright printed pages.
  await request('initialize', { langs: 'eng', oem: 1, config: 'tessedit_pageseg_mode 3\n' });
}

function checkSize(width, height) {
  if (!width || !height || width > 16384 || height > 16384 || width * height > 20000000)
    throw new Error('For local OCR use an image up to 20 megapixels and 16,384 pixels on either side.');
}
function validate(bytes) {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
  if (bytes.length >= 33 && v.getUint32(0) === 0x89504e47 && v.getUint32(4) === 0x0d0a1a0a &&
      v.getUint32(8) === 13 && v.getUint32(12) === 0x49484452)
    return checkSize(v.getUint32(16), v.getUint32(20));
  if (bytes[0] === 255 && bytes[1] === 216) {
    let p = 2;
    while (p + 9 < bytes.length && bytes[p++] === 255) {
      while (bytes[p] === 255) p++;
      const marker = bytes[p++];
      if (p + 7 > bytes.length || marker === 218 || marker === 217) break;
      const length = v.getUint16(p);
      if (length < 2 || p + length > bytes.length) break;
      if ([192, 193, 194].includes(marker) && length >= 8)
        return checkSize(v.getUint16(p + 5), v.getUint16(p + 3));
      p += length;
    }
  }
  throw new TypeError('Select a valid PNG or JPEG file for text recognition.');
}
async function bytesOf(value) {
  let blob = value;
  if (!(blob instanceof Blob)) {
    checkSize(value?.width, value?.height);
    if (typeof value.convertToBlob === 'function') blob = await value.convertToBlob({ type: 'image/png' });
    else if (typeof value.toBlob === 'function') blob = await new Promise(done => value.toBlob(done, 'image/png'));
  }
  if (!(blob instanceof Blob) || blob.size > 32 * 1024 ** 2)
    throw new TypeError('Use a PNG, JPEG, or rendered page up to 32 MiB.');
  const bytes = new Uint8Array(await blob.arrayBuffer());
  validate(bytes);
  return bytes;
}

export async function readImage(blobOrCanvas) {
  const epoch = generation;
  const run = queue.then(async () => {
    if (epoch !== generation) throw stopped();
    clearTimeout(idle);
    try {
      const image = await bytesOf(blobOrCanvas);
      if (epoch !== generation) throw stopped();
      if (!worker) await start();
      const result = await request('recognize', { image, options: {}, output: { text: true } }, [image.buffer]);
      if (epoch !== generation) throw stopped();
      idle = setTimeout(release, 30000);
      return result.text.trim();
    } catch (error) {
      release();
      throw error;
    }
  });
  queue = run.catch(() => {});
  return run;
}
