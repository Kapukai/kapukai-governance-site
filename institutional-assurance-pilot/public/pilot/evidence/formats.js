// Local, read-only intake preflight. Structural checks cannot replace a media
// decoder or PDF parser. Only hand successful results to the matching reader.
export const accept = ".pdf,.m4a,.mp3,.wav,.ogg,.webm,.mp4,.png,.jpg,.jpeg";
const allowed = new Set(accept.split(",").map((part) => part.slice(1)));
const audioOnly =
  "Choose an audio-only recording. Video or another track was detected.";
const invalid = "File contents are incomplete or do not match the extension.";
function requireThat(ok, message = invalid) {
  if (!ok) throw new Error(message);
}

export function identify(name, bytes) {
  const ext = /\.([a-z0-9]+)$/i.exec(name)?.[1].toLowerCase();
  requireThat(
    allowed.has(ext),
    "Choose a PDF, M4A, MP3, WAV, OGG, WebM, audio-only MP4, PNG or JPEG.",
  );
  requireThat(bytes instanceof Uint8Array && bytes.length >= 12);
  const n = bytes.length;
  requireThat(n <= 40 * 1024 * 1024, "Choose a file up to 40 MB.");
  const view = new DataView(bytes.buffer, bytes.byteOffset, n);
  const ascii = (offset, text) => {
    if (offset < 0 || offset + text.length > n) return false;
    for (let i = 0; i < text.length; i++) {
      if (bytes[offset + i] !== text.charCodeAt(i)) return false;
    }
    return true;
  };
  const read16 = (offset, little = false) => {
    requireThat(offset + 2 <= n);
    return view.getUint16(offset, little);
  };
  const read32 = (offset, little = false) => {
    requireThat(offset + 4 <= n);
    return view.getUint32(offset, little);
  };
  // Bound iteration on crafted tiny container elements, independent of size.
  let budget = 100000;
  const step = () =>
    requireThat(--budget > 0, "Too many file sections to inspect safely.");
  const imageSize = (w, h) => {
    requireThat(w && h);
    requireThat(
      w <= 12000 && h <= 12000 && w * h <= 20000000,
      "Use a still image up to 20 megapixels and 12,000 pixels per side.",
    );
  };

  function png() {
    requireThat(
      ascii(0, "\x89PNG\r\n\x1a\n") && read32(8) === 13 && ascii(12, "IHDR"),
    );
    imageSize(read32(16), read32(20));
    let data = false;
    for (let p = 8; p + 12 <= n; ) {
      step();
      const length = read32(p);
      const next = p + 12 + length;
      requireThat(next <= n && (p === 8 || !ascii(p + 4, "IHDR")));
      requireThat(!ascii(p + 4, "acTL"), "Choose a still PNG image.");
      if (ascii(p + 4, "IDAT") && length) data = true;
      if (ascii(p + 4, "IEND")) {
        requireThat(data && length === 0 && next === n);
        return;
      }
      p = next;
    }
    requireThat(false);
  }

  function jpeg() {
    requireThat(read16(0) === 0xffd8 && read16(n - 2) === 0xffd9);
    let frame = false;
    for (let p = 2; p + 3 < n; ) {
      step();
      requireThat(bytes[p++] === 255);
      while (bytes[p] === 255) {
        step();
        p++;
      }
      const marker = bytes[p++];
      const length = read16(p);
      requireThat(length >= 2 && p + length <= n - 2);
      if ([0xc0, 0xc1, 0xc2].includes(marker)) {
        requireThat(!frame && length >= 11 && bytes[p + 2] === 8);
        imageSize(read16(p + 5), read16(p + 3));
        frame = true;
      }
      if (marker === 0xda) {
        requireThat(frame && length >= 8 && p + length < n - 2);
        return;
      }
      p += length;
    }
    requireThat(false);
  }

  function mp4() {
    requireThat(ascii(4, "ftyp"));
    let media = false,
      movie = false,
      tracks = 0;
    function boxes(p, end, visit) {
      for (; p < end; ) {
        step();
        requireThat(p + 8 <= end);
        let size = read32(p),
          header = 8;
        if (size === 0) size = end - p;
        else if (size === 1) {
          requireThat(p + 16 <= end && read32(p + 8) === 0);
          size = read32(p + 12);
          header = 16;
        }
        requireThat(size >= header && p + size <= end);
        visit((word) => ascii(p + 4, word), p + header, p + size);
        p += size;
      }
    }
    boxes(0, n, (type, start, end) => {
      if (type("ftyp")) requireThat(end - start >= 8);
      if (type("mdat") && end > start) media = true;
      if (!type("moov")) return;
      requireThat(!movie);
      movie = true;
      boxes(start, end, (t, a, b) => {
        if (!t("trak")) return;
        let handler = false;
        boxes(a, b, (child, left, right) => {
          if (!child("mdia")) return;
          boxes(left, right, (entry, x, y) => {
            if (!entry("hdlr")) return;
            requireThat(!handler && y - x >= 12);
            requireThat(ascii(x + 8, "soun"), audioOnly);
            handler = true;
          });
        });
        requireThat(handler);
        tracks++;
      });
    });
    requireThat(movie && media && tracks);
  }

  function webm() {
    // Parse variable-length EBML headers. Browser streams may have an
    // unknown segment/cluster length. TrackEntry sizes must be explicit.
    const vint = (p, end, id) => {
      requireThat(p < end && bytes[p]);
      const width = Math.clz32(bytes[p]) - 23;
      requireThat(width <= (id ? 4 : 8) && p + width <= end);
      const mask = 255 >>> width;
      let value = id ? bytes[p] : bytes[p] & mask;
      let unknown = !id && value === mask;
      for (let j = 1; j < width; j++) {
        unknown = unknown && bytes[p + j] === 255;
        value = value * 256 + bytes[p + j];
      }
      requireThat(unknown || Number.isSafeInteger(value));
      return [unknown ? -1 : value, p + width];
    };
    function children(p, end, visit) {
      while (p < end) {
        step();
        const [id, pos] = vint(p, end, true);
        const [size, start] = vint(pos, end, false);
        requireThat(size >= 0 || id === 0x18538067 || id === 0x1f43b675);
        p = size < 0 ? end : start + size;
        requireThat(p <= end);
        visit(id, start, p);
      }
    }
    requireThat(read32(0) === 0x1a45dfa3);
    let doc = false,
      tracks = 0,
      media = false,
      segment = false;
    children(0, n, (id, a, b) => {
      if (id === 0x1a45dfa3) {
        requireThat(!doc);
        children(a, b, (tag, x, y) => {
          if (tag === 0x4282) {
            requireThat(y - x === 4 && ascii(x, "webm"));
            doc = true;
          }
        });
      }
      if (id !== 0x18538067) return;
      requireThat(doc && !segment);
      segment = true;
      children(a, b, (tag, x, y) => {
        if (tag === 0x1f43b675 && y - x > 5) media = true;
        if (tag !== 0x1654ae6b) return;
        children(x, y, (entry, s, e) => {
          if (entry !== 0xae) return;
          let audio = false,
            codec = false;
          children(s, e, (key, from, to) => {
            requireThat(key !== 0xe0, audioOnly);
            if (key === 0x83) {
              requireThat(to - from === 1 && bytes[from] === 2, audioOnly);
              audio = true;
            }
            if (key === 0x86) {
              requireThat(
                ["A_OPUS", "A_VORBIS"].some(
                  (c) => c.length === to - from && ascii(from, c),
                ),
                audioOnly,
              );
              codec = true;
            }
          });
          requireThat(audio && codec);
          tracks++;
        });
      });
    });
    requireThat(doc && segment && tracks && media);
  }

  function ogg() {
    const streams = new Set();
    let body = false;
    for (let p = 0; p < n; ) {
      step();
      requireThat(p + 27 <= n && ascii(p, "OggS") && bytes[p + 4] === 0);
      const serial = read32(p + 14, true);
      const count = bytes[p + 26],
        start = p + 27 + count;
      requireThat(start <= n);
      let end = start;
      for (let i = p + 27; i < start; i++) end += bytes[i];
      requireThat(end <= n);
      if (bytes[p + 5] & 2) {
        requireThat(
          end - start >= 8 &&
            (ascii(start, "OpusHead") || ascii(start, "\x01vorbis")),
          audioOnly,
        );
        streams.add(serial);
      } else {
        requireThat(streams.has(serial));
        if (end > start && read32(p + 6, true)) body = true;
      }
      p = end;
    }
    requireThat(streams.size && body);
  }

  function wav() {
    requireThat(
      ascii(0, "RIFF") && ascii(8, "WAVE") && read32(4, true) + 8 <= n,
    );
    const end = read32(4, true) + 8;
    let format = false,
      data = false;
    for (let p = 12; p + 8 <= end; ) {
      step();
      const size = read32(p + 4, true);
      requireThat(p + size + 8 <= end);
      if (ascii(p, "fmt ")) {
        requireThat(size >= 16 && read16(p + 10, true) && read32(p + 12, true));
        format = true;
      }
      if (ascii(p, "data") && size > 0) data = true;
      p += size + 8 + (size % 2);
    }
    requireThat(format && data);
  }

  function mp3() {
    let p = 0;
    if (ascii(0, "ID3")) {
      let size = 0;
      for (let i = 6; i < 10; i++) {
        requireThat(bytes[i] < 128);
        size = size * 128 + bytes[i];
      }
      p = 10 + size + (bytes[3] === 4 && bytes[5] & 16 ? 10 : 0);
    }
    // Require consecutive complete MPEG layer III frames, not just an ID3 tag.
    for (let i = 0; i < 2; i++) {
      const h = read32(p),
        ver = (h >>> 19) & 3;
      requireThat(h >>> 21 === 2047 && ver !== 1 && ((h >>> 17) & 3) === 1);
      const table =
        ver === 3
          ? [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320]
          : [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160];
      const bitRate = table[(h >>> 12) & 15];
      const rate = [44100, 48000, 32000][(h >>> 10) & 3] / [4, 0, 2, 1][ver];
      requireThat(bitRate && rate);
      p +=
        Math.floor(((ver === 3 ? 144000 : 72000) * bitRate) / rate) +
        ((h >>> 9) & 1);
      requireThat(p <= n);
    }
  }

  switch (ext) {
    case "pdf": {
      // Preserve the header and EOF checks. Some print drivers leave a BOM,
      // whitespace or NUL padding around an otherwise valid PDF.
      const first = new TextDecoder().decode(bytes.subarray(0, 1036));
      const tail = new TextDecoder("latin1").decode(bytes.subarray(Math.max(0, n - 8192)));
      requireThat(
        /^[\x00\t\n\f\r ]{0,1014}%PDF-(1\.[0-7]|2\.0)[\x00\t\n\f\r %]/.test(first),
        "File contents do not begin with a readable PDF header. Download the original PDF again.",
      );
      requireThat(
        /%%EOF[\s\x00]*$/.test(tail),
        "File contents are incomplete or have extra data after the PDF. Download the complete original or export a fresh PDF.",
      );
      return { kind: "pdf", ext, mime: "application/pdf" };
    }
    case "png":
      png();
      return { kind: "image", ext, mime: "image/png" };
    case "jpg":
    case "jpeg":
      jpeg();
      return { kind: "image", ext, mime: "image/jpeg" };
    case "m4a":
    case "mp4":
      mp4();
      return { kind: "audio", ext, mime: "audio/mp4" };
    case "mp3":
      mp3();
      return { kind: "audio", ext, mime: "audio/mpeg" };
    case "wav":
      wav();
      return { kind: "audio", ext, mime: "audio/wav" };
    case "ogg":
      ogg();
      return { kind: "audio", ext, mime: "audio/ogg" };
    case "webm":
      webm();
      return { kind: "audio", ext, mime: "audio/webm" };
  }
}
