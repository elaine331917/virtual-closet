/**
 * A small zip writer and reader for closet backups. Entries are stored uncompressed (photos are JPEGs, which
 * don't shrink) and handled one at a time, so a large backup is never fully in memory on the phone.
 * The reader also accepts compressed entries, since a computer may have unzipped and re-zipped the file.
 * No zip64: up to 4 GB and 65,534 files.
 */

const LOCAL = 0x04034b50;
const CENTRAL = 0x02014b50;
const END = 0x06054b50;
const END_SIZE = 22;
const UTF8_NAMES = 0x0800;
const MAX_U32 = 0xffffffff;
const MAX_FILES = 0xffff - 1;

const crcTable = Uint32Array.from({ length: 256 }, (_, n) => {
  for (let k = 0; k < 8; k++) n = n & 1 ? (n >>> 1) ^ 0xedb88320 : n >>> 1;
  return n >>> 0;
});

function crc32(bytes: Uint8Array): number {
  let c = MAX_U32;
  for (let i = 0; i < bytes.length; i++) c = crcTable[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ MAX_U32) >>> 0;
}

/** Little-endian record from [size in bytes, value] pairs. */
function record(fields: [2 | 4, number][]): Uint8Array<ArrayBuffer> {
  const out = new DataView(new ArrayBuffer(fields.reduce((n, [size]) => n + size, 0)));
  let at = 0;
  for (const [size, value] of fields) {
    if (size === 2) out.setUint16(at, value, true);
    else out.setUint32(at, value, true);
    at += size;
  }
  return new Uint8Array(out.buffer);
}

export interface ZipInput {
  name: string;
  data: Blob;
}

export async function writeZip(entries: AsyncIterable<ZipInput> | Iterable<ZipInput>, now = new Date()): Promise<Blob> {
  const time = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1);
  const date = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
  const parts: BlobPart[] = [];
  const index: BlobPart[] = [];
  let offset = 0;
  let indexSize = 0;
  let count = 0;

  for await (const { name, data } of entries) {
    const nameBytes = new TextEncoder().encode(name);
    const crc = crc32(new Uint8Array(await data.arrayBuffer()));
    // Shared by the local header and the index: version, flags, method 0 (stored), time, date, CRC, sizes, name length, no extra.
    const common: [2 | 4, number][] = [
      [2, 20], [2, UTF8_NAMES], [2, 0], [2, time], [2, date],
      [4, crc], [4, data.size], [4, data.size], [2, nameBytes.length], [2, 0],
    ];
    const local = record([[4, LOCAL], ...common]);
    const central = record([[4, CENTRAL], [2, 20], ...common, [2, 0], [2, 0], [2, 0], [4, 0], [4, offset]]);
    parts.push(local, nameBytes, data);
    index.push(central, nameBytes);
    offset += local.length + nameBytes.length + data.size;
    indexSize += central.length + nameBytes.length;
    count++;
    if (count > MAX_FILES || offset + indexSize > MAX_U32) throw new Error('Too big for one zip file');
  }

  const end = record([[4, END], [2, 0], [2, 0], [2, count], [2, count], [4, indexSize], [4, offset], [2, 0]]);
  return new Blob([...parts, ...index, end], { type: 'application/zip' });
}

interface Entry {
  method: number;
  crc: number;
  packed: number;
  size: number;
  offset: number;
}

/** Bytes are only read from the file when an entry is asked for. */
export interface ZipReader {
  names: string[];
  /** Throws if the entry is missing, damaged, or bigger than `maxSize`. */
  read(name: string, maxSize?: number): Promise<Uint8Array<ArrayBuffer>>;
}

const slice = async (file: Blob, start: number, end: number) => new Uint8Array(await file.slice(start, end).arrayBuffer());
const view = (b: Uint8Array) => new DataView(b.buffer, b.byteOffset, b.byteLength);

/** Throws if this isn't a zip, or it was cut short. */
export async function openZip(file: Blob): Promise<ZipReader> {
  // The end record is the last thing in the file, followed only by an optional comment.
  const tailStart = Math.max(0, file.size - END_SIZE - 0xffff);
  const tail = view(await slice(file, tailStart, file.size));
  let at = tail.byteLength - END_SIZE;
  while (at >= 0 && tail.getUint32(at, true) !== END) at--;
  if (at < 0) throw new Error('Not a zip file');

  const count = tail.getUint16(at + 10, true);
  const indexSize = tail.getUint32(at + 12, true);
  const indexStart = tail.getUint32(at + 16, true);
  if (indexStart + indexSize > tailStart + at) throw new Error('Damaged zip file');

  const bytes = await slice(file, indexStart, indexStart + indexSize);
  const index = view(bytes);
  const entries = new Map<string, Entry>();
  let p = 0;
  for (let i = 0; i < count; i++) {
    if (p + 46 > index.byteLength || index.getUint32(p, true) !== CENTRAL) throw new Error('Damaged zip file');
    const nameLength = index.getUint16(p + 28, true);
    entries.set(new TextDecoder().decode(bytes.subarray(p + 46, p + 46 + nameLength)), {
      method: index.getUint16(p + 10, true),
      crc: index.getUint32(p + 16, true),
      packed: index.getUint32(p + 20, true),
      size: index.getUint32(p + 24, true),
      offset: index.getUint32(p + 42, true),
    });
    p += 46 + nameLength + index.getUint16(p + 30, true) + index.getUint16(p + 32, true);
  }

  return {
    names: [...entries.keys()],
    async read(name, maxSize = MAX_U32) {
      const e = entries.get(name);
      if (!e) throw new Error(`${name} is missing`);
      if (e.size > maxSize) throw new Error(`${name} is too big`);
      const head = view(await slice(file, e.offset, e.offset + 30));
      if (head.byteLength < 30 || head.getUint32(0, true) !== LOCAL) throw new Error(`${name} is damaged`);
      const start = e.offset + 30 + head.getUint16(26, true) + head.getUint16(28, true);
      const packed = file.slice(start, start + e.packed);
      let data: Uint8Array<ArrayBuffer>;
      if (e.method === 0) data = new Uint8Array(await packed.arrayBuffer());
      else if (e.method === 8) data = await inflate(packed, e.size);
      else throw new Error(`${name} uses an unsupported compression`);
      if (data.length !== e.size || crc32(data) !== e.crc) throw new Error(`${name} is damaged`);
      return data;
    },
  };
}

/** Stops as soon as there is more data than the index promised, so a bad file can't fill up memory. */
async function inflate(packed: Blob, size: number): Promise<Uint8Array<ArrayBuffer>> {
  const out = new Uint8Array(size);
  const reader = packed.stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
  let at = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return out.subarray(0, at);
    if (at + value.length > size) {
      await reader.cancel().catch(() => {});
      throw new Error('Damaged zip file');
    }
    out.set(value, at);
    at += value.length;
  }
}
