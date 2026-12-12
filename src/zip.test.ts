import { describe, expect, it } from 'vitest';
import { deflateRawSync } from 'node:zlib';
import { openZip, writeZip } from './zip';

const text = (b: Uint8Array) => new TextDecoder().decode(b);
const sample = () =>
  writeZip([
    { name: 'photos/a.jpg', data: new Blob([new Uint8Array([0xff, 0xd8, 0, 1, 2, 255])]) },
    { name: 'closet.json', data: new Blob(['{"name":"Été"}']) },
    { name: 'empty.txt', data: new Blob([]) },
  ]);
const bytesOf = async (b: Blob) => new Uint8Array(await b.arrayBuffer());

describe('zip', () => {
  it('reads back what it wrote', async () => {
    const zip = await openZip(await sample());
    expect(zip.names).toEqual(['photos/a.jpg', 'closet.json', 'empty.txt']);
    expect([...(await zip.read('photos/a.jpg'))]).toEqual([0xff, 0xd8, 0, 1, 2, 255]);
    expect(text(await zip.read('closet.json'))).toBe('{"name":"Été"}');
    expect((await zip.read('empty.txt')).length).toBe(0);
  });

  it('finds the index behind a zip comment', async () => {
    const bytes = await bytesOf(await sample());
    new DataView(bytes.buffer).setUint16(bytes.length - 2, 5, true);
    const zip = await openZip(new Blob([bytes, 'hello']));
    expect(text(await zip.read('closet.json'))).toContain('name');
  });

  it('reads compressed entries, and stops when one is bigger than it says', async () => {
    const plain = new TextEncoder().encode('shirt '.repeat(500));
    const packed = deflateRawSync(plain);
    // Write it stored, then patch the method, size and CRC in the local header and the index.
    const { crc } = await crcOf(plain);
    const patch = async (size: number) => {
      const bytes = await bytesOf(await writeZip([{ name: 'a', data: new Blob([packed]) }]));
      const v = new DataView(bytes.buffer);
      const index = v.getUint32(bytes.length - 6, true);
      v.setUint16(index + 10, 8, true);
      v.setUint32(index + 16, crc, true);
      v.setUint32(index + 24, size, true);
      return openZip(new Blob([bytes]));
    };
    expect(text(await (await patch(plain.length)).read('a'))).toBe('shirt '.repeat(500));
    await expect((await patch(100)).read('a')).rejects.toThrow(/Damaged/);
  });

  it('rejects files that are not zips or were cut short', async () => {
    await expect(openZip(new Blob(['just some text']))).rejects.toThrow(/Not a zip/);
    await expect(openZip(new Blob([]))).rejects.toThrow(/Not a zip/);
    const whole = await sample();
    await expect(openZip(whole.slice(0, whole.size - 40))).rejects.toThrow();
    await expect(openZip(whole.slice(20))).rejects.toThrow(/Damaged/);
  });

  it('notices changed bytes, missing entries and entries over the size limit', async () => {
    const bytes = await bytesOf(await sample());
    bytes[30 + 'photos/a.jpg'.length + 3] ^= 1;
    const zip = await openZip(new Blob([bytes]));
    await expect(zip.read('photos/a.jpg')).rejects.toThrow(/damaged/);
    await expect(zip.read('nope')).rejects.toThrow(/missing/);
    await expect(zip.read('closet.json', 3)).rejects.toThrow(/too big/);
  });
});

/** The CRC the writer put in the index. */
async function crcOf(data: Uint8Array<ArrayBuffer>) {
  const bytes = await bytesOf(await writeZip([{ name: 'x', data: new Blob([data]) }]));
  const v = new DataView(bytes.buffer);
  return { crc: v.getUint32(14, true) };
}
