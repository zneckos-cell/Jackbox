import assert from "node:assert/strict";
import { once } from "node:events";
import test from "node:test";
import { crc32 } from "node:zlib";
import { createApi } from "../src/http.ts";
import { GuestIdentity } from "../src/identity.ts";
import { createGalleryZip, type GalleryZipEntry } from "../src/platform/gallery-zip.ts";
import { ServerConflict, ServerDenied } from "../src/repository.ts";

const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
const entry = (index: number) => ({
  drawingId: `drawing-${index}`, imageRef: `image-${index}`, authorId: `player-${index}`,
  prompt: `Motiv ${index}`, score: null, reactions: [{ type: "heart", count: index }],
}) as unknown as GalleryZipEntry;

function storedFiles(zip: Uint8Array) {
  const bytes = Buffer.from(zip);
  const end = bytes.length - 22;
  assert.equal(bytes.readUInt32LE(end), 0x06054b50);
  let at = bytes.readUInt32LE(end + 16);
  const result = new Map<string, Buffer>();
  for (let i = 0; i < bytes.readUInt16LE(end + 10); i++) {
    assert.equal(bytes.readUInt32LE(at), 0x02014b50);
    assert.equal(bytes.readUInt16LE(at + 10), 0);
    const nameLength = bytes.readUInt16LE(at + 28);
    const size = bytes.readUInt32LE(at + 24);
    const name = bytes.toString("ascii", at + 46, at + 46 + nameLength);
    const local = bytes.readUInt32LE(at + 42);
    assert.equal(bytes.readUInt32LE(local), 0x04034b50);
    const start = local + 30 + bytes.readUInt16LE(local + 26);
    const data = bytes.subarray(start, start + size);
    assert.equal(crc32(data), bytes.readUInt32LE(at + 16));
    result.set(name, data);
    at += 46 + nameLength;
  }
  assert.equal(at, end);
  return result;
}

test("gallery ZIP contains opaque PNG names and corresponding private metadata", async () => {
  const calls: string[] = [];
  const zip = await createGalleryZip([entry(1), entry(2)], async (ref) => {
    calls.push(ref);
    return Buffer.concat([signature, Buffer.from(ref)]);
  });
  assert.deepEqual(calls, ["image-1", "image-2"]);
  const files = storedFiles(zip);
  assert.deepEqual([...files.keys()], ["0001.png", "0002.png", "metadata.json"]);
  assert.deepEqual(files.get("0001.png"), Buffer.concat([signature, Buffer.from("image-1")]));
  const metadata = JSON.parse(files.get("metadata.json")?.toString("utf8") ?? "") as {
    version: number; entries: { file: string; authorId: string; prompt: string }[];
  };
  assert.equal(metadata.version, 1);
  assert.equal(metadata.entries[1]?.file, "0002.png");
  assert.equal(metadata.entries[1]?.authorId, "player-2");
  assert.equal(metadata.entries[1]?.prompt, "Motiv 2");
});

test("gallery ZIP rejects oversized, duplicate and invalid images", async () => {
  let reads = 0;
  const load = async () => { reads++; return signature; };
  await assert.rejects(createGalleryZip(Array.from({ length: 2049 }, (_, i) => entry(i)), load), RangeError);
  assert.equal(reads, 0);
  await assert.rejects(createGalleryZip([entry(1), entry(1)], load), ServerConflict);
  await assert.rejects(createGalleryZip([entry(1)], async () => Buffer.from("bad")), ServerConflict);
  await assert.rejects(createGalleryZip([entry(1)], async () => Buffer.alloc(16 * 1024 * 1024 + 1)), RangeError);
  const large = Buffer.alloc(13 * 1024 * 1024);
  signature.copy(large);
  await assert.rejects(createGalleryZip(Array.from({ length: 5 }, (_, i) => entry(i)), async () => large), RangeError);
});

test("gallery ZIP HTTP requires identity and delegates authorization", async () => {
  const identity = new GuestIdentity("x".repeat(32));
  const server = createApi(identity, undefined, undefined, {
    async write() { throw new ServerDenied("denied"); },
    async image() { throw new ServerDenied("denied"); },
    async galleryZip(_subject, session) {
      if (session !== "allowed") throw new ServerDenied("denied");
      return createGalleryZip([entry(1)], async () => signature);
    },
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const url = `http://127.0.0.1:${address.port}/sessions`;
  const headers = { authorization: `Bearer ${identity.issue()}` };
  try {
    assert.equal((await fetch(`${url}/allowed/gallery.zip`)).status, 401);
    assert.equal((await fetch(`${url}/other/gallery.zip`, { headers })).status, 403);
    const response = await fetch(`${url}/allowed/gallery.zip`, { headers });
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("content-type"), "application/zip");
    assert.equal(response.headers.get("cache-control"), "no-store");
    assert.equal(storedFiles(new Uint8Array(await response.arrayBuffer())).size, 2);
  } finally { server.close(); }
});
