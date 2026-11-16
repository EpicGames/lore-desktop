// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { mkdtempSync, rmSync, writeFileSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";

import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { readFileForRenderer } from "./readFileForRenderer";
import { readUassetPreview } from "./uasset/uassetPreview";

const preview = {
  metadata: [{ key: "AssetClass", value: "Material" }],
  thumbnail: null,
};

vi.mock("./uasset/uassetPreview", () => ({
  readUassetPreview: vi.fn(async () => preview),
  uassetPreviewGeneration: () => 0,
}));

let dir: string;

beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), "rffr-"));
});
afterAll(() => {
  rmSync(dir, { recursive: true, force: true });
});

const write = (name: string, data: Buffer | string) => {
  const p = join(dir, name);
  writeFileSync(p, data);
  return p;
};

// Null byte in the first bytes -> isBinaryFile detects binary.
const binary = Buffer.concat([
  Buffer.from("HDR"),
  Buffer.from([0, 1, 2, 0]),
  Buffer.alloc(4096),
]);

const SCAN_CHUNK_BYTES = 64 * 1024;

const textLine = "the quick brown fox jumps over the lazy dog\n";
const textOfAtLeast = (bytes: number) =>
  textLine.repeat(Math.ceil(bytes / textLine.length));

describe("readFileForRenderer", () => {
  it("returns full content for a text file", async () => {
    const p = write("notes.txt", "hello\nworld\n");
    const r = await readFileForRenderer(p);

    expect(r.isBinary).toBe(false);
    expect(r.byteLength).toBe(12);
    expect(Buffer.from(r.content as ArrayBuffer).toString()).toBe(
      "hello\nworld\n"
    );
  });

  it("skips content for an unsupported binary, returning size only", async () => {
    const p = write("model.blend", binary);
    const r = await readFileForRenderer(p);

    expect(r.isBinary).toBe(true);
    expect(r.byteLength).toBe(binary.length);
    expect(r.size).toBe(binary.length);
    expect((r.content as ArrayBuffer).byteLength).toBe(0);
    expect(r.uassetPreview).toBeUndefined();
  });

  it("returns a parsed preview instead of content for a .uasset", async () => {
    const p = write("asset.uasset", binary);
    const r = await readFileForRenderer(p);

    expect(r.isBinary).toBe(true);
    expect(r.byteLength).toBe(binary.length);
    expect((r.content as ArrayBuffer).byteLength).toBe(0);
    expect(r.uassetPreview).toEqual(preview);
    expect(readUassetPreview).toHaveBeenCalledWith(p, 0);
  });

  it("returns a parsed preview for a conflict-suffixed .uasset~theirs", async () => {
    const p = write("asset.uasset~theirs", binary);
    const r = await readFileForRenderer(p);

    expect(r.isBinary).toBe(true);
    expect((r.content as ArrayBuffer).byteLength).toBe(0);
    expect(r.uassetPreview).toEqual(preview);
  });

  it("skips content for a conflict-suffixed unsupported binary (.blend~mine)", async () => {
    const p = write("model.blend~mine", binary);
    const r = await readFileForRenderer(p);

    expect(r.isBinary).toBe(true);
    expect((r.content as ArrayBuffer).byteLength).toBe(0);
  });

  it.each([
    [
      "clip.mp4",
      Buffer.concat([
        Buffer.from([0, 0, 0, 0x18]),
        Buffer.from("ftypmp42"),
        Buffer.from([0, 0, 0, 0]),
        Buffer.from("isommp42"),
      ]),
    ],
    [
      "spec.pdf",
      Buffer.from("%PDF-1.7\n1 0 obj\n<< /Type /Catalog >>\nendobj\n"),
    ],
  ])("skips content for %s, which has no preview", async (name, data) => {
    const r = await readFileForRenderer(write(name, data));

    expect(r.isBinary).toBe(true);
    expect((r.content as ArrayBuffer).byteLength).toBe(0);
  });

  it("detects a binary whose first bytes are text", async () => {
    const p = write(
      "late.blend",
      Buffer.concat([
        Buffer.from(textOfAtLeast(4096)),
        Buffer.from([0, 1, 2, 0]),
      ])
    );
    const r = await readFileForRenderer(p);

    expect(r.isBinary).toBe(true);
    expect((r.content as ArrayBuffer).byteLength).toBe(0);
  });

  it("detects a binary marker past the first scan chunk", async () => {
    const p = write(
      "huge.blend",
      Buffer.concat([
        Buffer.from(textOfAtLeast(200 * 1024)),
        Buffer.from([0, 1, 2, 0]),
      ])
    );
    const r = await readFileForRenderer(p);

    expect(r.isBinary).toBe(true);
    expect((r.content as ArrayBuffer).byteLength).toBe(0);
  });

  it("keeps a multi-chunk text file as text", async () => {
    const body = textOfAtLeast(200 * 1024);
    const p = write("big.txt", body);
    const r = await readFileForRenderer(p);

    expect(r.isBinary).toBe(false);
    expect(r.byteLength).toBe(Buffer.byteLength(body));
  });

  it("keeps NUL-padded text as text", async () => {
    const body = Buffer.concat([
      Buffer.from(textOfAtLeast(1024)),
      Buffer.alloc(16),
      Buffer.from(textOfAtLeast(1024)),
    ]);
    const p = write("padded.txt", body);
    const r = await readFileForRenderer(p);

    expect(r.isBinary).toBe(false);
    expect(r.byteLength).toBe(body.length);
  });

  it("keeps text with trailing NUL padding aligned to a scan window as text", async () => {
    const body = Buffer.concat([
      Buffer.alloc(100 * 1024, "a"),
      Buffer.alloc(512),
    ]);
    const p = write("trailing-padded.txt", body);
    const r = await readFileForRenderer(p);

    expect(r.isBinary).toBe(false);
    expect(r.byteLength).toBe(body.length);
  });

  it("treats a chunk of NUL with a single printable byte as text", async () => {
    const body = Buffer.alloc(SCAN_CHUNK_BYTES);
    body[0] = 0x61;
    const p = write("sparse.blend", body);
    const r = await readFileForRenderer(p);

    expect(r.isBinary).toBe(false);
    expect(r.byteLength).toBe(body.length);
  });

  it("treats an all-NUL file as binary", async () => {
    const p = write("zeros.blend", Buffer.alloc(1024));
    const r = await readFileForRenderer(p);

    expect(r.isBinary).toBe(true);
    expect((r.content as ArrayBuffer).byteLength).toBe(0);
  });

  it("treats an empty file as text with no content", async () => {
    const p = write("empty.txt", "");
    const r = await readFileForRenderer(p);

    expect(r.isBinary).toBe(false);
    expect(r.byteLength).toBe(0);
  });
});
