import { crc32 } from "node:zlib";
import type { GameView } from "@jackbox/types";
import { ServerConflict } from "../repository.ts";

type GalleryPhase = Extract<GameView["phase"], { phaseKey: "gallery" }>;
export type GalleryZipEntry = NonNullable<GalleryPhase["presentation"]>["entries"][number];
const MAX_IMAGES = 2048;
const MAX_IMAGE_BYTES = 16 * 1024 * 1024;
const MAX_ARCHIVE_BYTES = 64 * 1024 * 1024;
const MAX_METADATA_BYTES = 1024 * 1024;
const pngSignature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

// ZIP32, stored entries, fixed timestamps and ASCII names. No client-controlled
// paths are used. The caller must supply only entries from its authorized view.
export async function createGalleryZip(
  entries: readonly GalleryZipEntry[],
  loadImage: (imageRef: GalleryZipEntry["imageRef"]) => Promise<Uint8Array>,
): Promise<Uint8Array> {
  if (entries.length > MAX_IMAGES) throw new RangeError("galleryTooLarge");
  const files: Buffer[] = [];
  const directory: Buffer[] = [];
  let offset = 0;
  let directorySize = 0;
  function add(name: string, data: Buffer) {
    const filename = Buffer.from(name, "ascii");
    const nextSize = offset + 30 + filename.length + data.length + directorySize + 46 + filename.length + 22;
    if (nextSize > MAX_ARCHIVE_BYTES) throw new RangeError("galleryTooLarge");
    const checksum = crc32(data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x0800, 6);
    local.writeUInt16LE(0x21, 12);
    local.writeUInt32LE(checksum, 14);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(filename.length, 26);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0x0800, 8);
    central.writeUInt16LE(0x21, 14);
    central.writeUInt32LE(checksum, 16);
    central.writeUInt32LE(data.length, 20);
    central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(filename.length, 28);
    central.writeUInt32LE(offset, 42);
    files.push(local, filename, data);
    directory.push(central, filename);
    offset += local.length + filename.length + data.length;
    directorySize += central.length + filename.length;
  }
  const metadata = entries.map(({ authorId, prompt, score, reactions }, index) => ({
    file: `${String(index + 1).padStart(4, "0")}.png`, authorId, prompt, score, reactions,
  }));
  const metadataBytes = Buffer.from(JSON.stringify({ version: 1, entries: metadata }), "utf8");
  if (metadataBytes.length > MAX_METADATA_BYTES) throw new RangeError("galleryTooLarge");
  const refs = new Set<string>();
  for (const [index, entry] of entries.entries()) {
    if (refs.has(entry.imageRef)) throw new ServerConflict("duplicateGalleryImage");
    refs.add(entry.imageRef);
    const image = await loadImage(entry.imageRef);
    if (image.byteLength > MAX_IMAGE_BYTES) throw new RangeError("galleryTooLarge");
    if (image.byteLength < pngSignature.length || !Buffer.from(image.buffer, image.byteOffset, pngSignature.length).equals(pngSignature))
      throw new ServerConflict("invalidGalleryImage");
    add(metadata[index]?.file ?? "", Buffer.from(image));
  }
  add("metadata.json", metadataBytes);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length + 1, 8);
  end.writeUInt16LE(entries.length + 1, 10);
  end.writeUInt32LE(directorySize, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...files, ...directory, end], offset + directorySize + end.length);
}
