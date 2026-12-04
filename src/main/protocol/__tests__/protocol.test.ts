// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { open, stat } from "node:fs/promises";

import { protocol } from "electron";
import { vi } from "vitest";

import { resolveInsideDirectory } from "../../utils/resolveInsideDirectory";
import {
  initProtocolHandlers,
  MAX_IMAGE_PREVIEW_BYTES,
  registerLoreFileScheme,
  shutdownProtocolHandlers,
} from "../protocol";

import type * as ResolveInsideDirectoryModule from "../../utils/resolveInsideDirectory";
import type { Stats } from "node:fs";
import type { FileHandle } from "node:fs/promises";

vi.mock("electron", () => ({
  protocol: {
    registerSchemesAsPrivileged: vi.fn(),
    handle: vi.fn(),
  },
}));

vi.mock("node:fs/promises", () => ({
  open: vi.fn(),
  stat: vi.fn(),
}));

// The metadata check and the open re-check resolve real paths through this
// module; identity realpaths keep them off the disk, where /repo does not exist.
vi.mock("../../utils/resolveInsideDirectory", async (importOriginal) => ({
  ...(await importOriginal<typeof ResolveInsideDirectoryModule>()),
  resolveInsideDirectory: vi.fn(),
  realpathWithVfsFallback: vi.fn(async (target: string) => target),
  realpathRootCached: vi.fn(async (root: string) => root),
}));

type FakeFile = {
  content: Buffer;
  size?: number;
  mtimeMs?: number;
  isFile?: boolean;
  ino?: number;
};

// `size` is what fstat reports; `content` is what reads return, so the two can
// disagree the way a file that grows after the size check does.
const mockFile = ({
  content,
  size = content.byteLength,
  mtimeMs = 1234567890,
  isFile = true,
  ino = 1,
}: FakeFile) => {
  const handle = {
    stat: vi.fn(async () => ({
      size,
      mtimeMs,
      dev: 1,
      ino,
      isFile: () => isFile,
    })),
    read: vi.fn(
      async (
        buffer: Buffer,
        offset: number,
        length: number,
        position: number
      ) => ({
        bytesRead: content.copy(
          buffer,
          offset,
          position,
          Math.min(content.byteLength, position + length)
        ),
        buffer,
      })
    ),
    close: vi.fn(async () => undefined),
  };
  vi.mocked(open).mockResolvedValue(handle as unknown as FileHandle);
  vi.mocked(stat).mockResolvedValue({ dev: 1, ino: 1 } as Stats);
  return handle;
};

const encode = (s: string) =>
  btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

const mockRequest = (relativePath: string, variant?: string) => {
  const encoded = encode(relativePath);
  const url = variant
    ? `lore-file://image/${encoded}?variant=${variant}`
    : `lore-file://image/${encoded}`;
  return { url } as unknown as Request;
};

describe("protocol", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("registerLoreFileScheme", () => {
    it("registers lore-file scheme as privileged", () => {
      registerLoreFileScheme();

      expect(protocol.registerSchemesAsPrivileged).toHaveBeenCalledWith([
        {
          scheme: "lore-file",
          privileges: {
            standard: true,
            secure: true,
            supportFetchAPI: true,
            corsEnabled: false,
            bypassCSP: false,
          },
        },
      ]);
    });
  });

  describe("initProtocolHandlers", () => {
    it("registers protocol handler for lore-file scheme", () => {
      const getRepositoryPath = vi.fn(() => "/repo");

      initProtocolHandlers(getRepositoryPath);

      expect(protocol.handle).toHaveBeenCalledWith(
        "lore-file",
        expect.any(Function)
      );
    });

    it("returns 200 with correct MIME type and cache headers for valid image", async () => {
      const getRepositoryPath = vi.fn(() => "/repo");
      const mockBuffer = Buffer.from("fake-image-data");

      vi.mocked(resolveInsideDirectory).mockResolvedValue(
        "/repo/images/logo.png"
      );
      mockFile({ content: mockBuffer });

      initProtocolHandlers(getRepositoryPath);

      const handler = vi.mocked(protocol.handle).mock.calls[0][1];
      const request = mockRequest("images/logo.png");
      const response = await handler(request);

      expect(resolveInsideDirectory).toHaveBeenCalledWith(
        "/repo",
        "images/logo.png",
        undefined
      );
      expect(open).toHaveBeenCalledWith(
        "/repo/images/logo.png",
        expect.any(Number)
      );
      expect(response.status).toBe(200);
      expect(response.headers.get("Content-Type")).toBe("image/png");
      expect(response.headers.get("Content-Length")).toBe("15");
      expect(response.headers.get("Cache-Control")).toBe(
        "private, max-age=300"
      );
      expect(response.headers.get("ETag")).toBeTruthy();
    });

    it("appends ~theirs suffix for conflict variant", async () => {
      const getRepositoryPath = vi.fn(() => "/repo");
      const mockBuffer = Buffer.from("test image data");

      // First request
      vi.mocked(resolveInsideDirectory).mockResolvedValue(
        "/repo/images/logo.png"
      );
      mockFile({ content: mockBuffer });

      initProtocolHandlers(getRepositoryPath);

      const handler = vi.mocked(protocol.handle).mock.calls[0][1];
      const request = mockRequest("file.png", "mine");
      const response = await handler(request);

      expect(resolveInsideDirectory).toHaveBeenCalledWith(
        "/repo",
        "file.png~mine",
        undefined
      );
      expect(response.status).toBe(200);
    });

    it("appends ~base suffix for base variant", async () => {
      const getRepositoryPath = vi.fn(() => "/repo");
      const mockBuffer = Buffer.from("conflict-image");

      vi.mocked(resolveInsideDirectory).mockResolvedValue(
        "/repo/file.png~base"
      );
      mockFile({ content: mockBuffer });

      initProtocolHandlers(getRepositoryPath);

      const handler = vi.mocked(protocol.handle).mock.calls[0][1];
      const request = mockRequest("file.png", "base");
      const response = await handler(request);

      expect(resolveInsideDirectory).toHaveBeenCalledWith(
        "/repo",
        "file.png~base",
        undefined
      );
      expect(response.status).toBe(200);
    });

    // ref 26435: lore-file must not serve repository metadata.
    it("returns 404 for a path inside repository metadata", async () => {
      vi.mocked(resolveInsideDirectory).mockResolvedValue("/repo/.lore/config");

      initProtocolHandlers(vi.fn(() => "/repo"));

      const handler = vi.mocked(protocol.handle).mock.calls[0][1];
      const response = await handler(mockRequest(".lore/config"));

      expect(response.status).toBe(404);
      expect(open).not.toHaveBeenCalled();
    });

    it("returns 413 without reading a file over the byte limit", async () => {
      vi.mocked(resolveInsideDirectory).mockResolvedValue("/repo/huge.png");
      const handle = mockFile({
        content: Buffer.alloc(0),
        size: MAX_IMAGE_PREVIEW_BYTES + 1,
      });

      initProtocolHandlers(vi.fn(() => "/repo"));
      const handler = vi.mocked(protocol.handle).mock.calls[0][1];
      const response = await handler(mockRequest("huge.png"));

      expect(response.status).toBe(413);
      expect(handle.read).not.toHaveBeenCalled();
      expect(handle.close).toHaveBeenCalled();
    });

    it("returns 413 when the file grows after the size check", async () => {
      vi.mocked(resolveInsideDirectory).mockResolvedValue("/repo/grow.png");
      const handle = mockFile({ content: Buffer.alloc(64), size: 16 });

      initProtocolHandlers(vi.fn(() => "/repo"));
      const handler = vi.mocked(protocol.handle).mock.calls[0][1];
      const response = await handler(mockRequest("grow.png"));

      expect(response.status).toBe(413);
      const requested = handle.read.mock.calls.reduce(
        (sum, call) => sum + call[2],
        0
      );
      expect(requested).toBeLessThanOrEqual(17);
      expect(handle.close).toHaveBeenCalled();
    });

    it("returns 404 when the opened file is not the one that was checked", async () => {
      vi.mocked(resolveInsideDirectory).mockResolvedValue("/repo/swap.png");
      const handle = mockFile({ content: Buffer.from("image"), ino: 2 });

      initProtocolHandlers(vi.fn(() => "/repo"));
      const handler = vi.mocked(protocol.handle).mock.calls[0][1];
      const response = await handler(mockRequest("swap.png"));

      expect(response.status).toBe(404);
      expect(handle.read).not.toHaveBeenCalled();
      expect(handle.close).toHaveBeenCalled();
    });

    it("returns 404 for something other than a regular file", async () => {
      vi.mocked(resolveInsideDirectory).mockResolvedValue("/repo/dir.png");
      const handle = mockFile({ content: Buffer.alloc(0), isFile: false });

      initProtocolHandlers(vi.fn(() => "/repo"));
      const handler = vi.mocked(protocol.handle).mock.calls[0][1];
      const response = await handler(mockRequest("dir.png"));

      expect(response.status).toBe(404);
      expect(handle.close).toHaveBeenCalled();
    });

    it("previews an 8192x8192 image", async () => {
      const png = Buffer.alloc(33);
      png.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13]);
      png.write("IHDR", 12, "ascii");
      png.writeUInt32BE(8192, 16);
      png.writeUInt32BE(8192, 20);
      vi.mocked(resolveInsideDirectory).mockResolvedValue("/repo/8k.png");
      mockFile({ content: png });

      initProtocolHandlers(vi.fn(() => "/repo"));
      const handler = vi.mocked(protocol.handle).mock.calls[0][1];
      const response = await handler(mockRequest("8k.png"));

      expect(response.status).toBe(200);
    });

    it("returns 413 for an image that declares too many pixels", async () => {
      const bomb = Buffer.alloc(33);
      bomb.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13]);
      bomb.write("IHDR", 12, "ascii");
      bomb.writeUInt32BE(65535, 16);
      bomb.writeUInt32BE(65535, 20);
      vi.mocked(resolveInsideDirectory).mockResolvedValue("/repo/bomb.png");
      mockFile({ content: bomb });

      initProtocolHandlers(vi.fn(() => "/repo"));
      const handler = vi.mocked(protocol.handle).mock.calls[0][1];
      const response = await handler(mockRequest("bomb.png"));

      expect(response.status).toBe(413);
    });

    it("ignores invalid variant", async () => {
      const getRepositoryPath = vi.fn(() => "/repo");
      const mockBuffer = Buffer.from("image");

      vi.mocked(resolveInsideDirectory).mockResolvedValue("/repo/file.png");
      mockFile({ content: mockBuffer });

      initProtocolHandlers(getRepositoryPath);

      const handler = vi.mocked(protocol.handle).mock.calls[0][1];
      const request = mockRequest("file.png", "invalid");
      const response = await handler(request);

      expect(resolveInsideDirectory).toHaveBeenCalledWith(
        "/repo",
        "file.png",
        undefined
      );
      expect(response.status).toBe(200);
    });

    it("returns 404 for path traversal attempt", async () => {
      const getRepositoryPath = vi.fn(() => "/repo");

      vi.mocked(resolveInsideDirectory).mockImplementation(() => {
        throw new Error("Path escapes root directory");
      });

      initProtocolHandlers(getRepositoryPath);

      const handler = vi.mocked(protocol.handle).mock.calls[0][1];
      const request = mockRequest("../../etc/passwd");
      const response = await handler(request);

      expect(response.status).toBe(404);
      expect(await response.text()).toBe("Not Found");
    });

    it("returns 404 for missing file", async () => {
      const getRepositoryPath = vi.fn(() => "/repo");

      vi.mocked(resolveInsideDirectory).mockResolvedValue(
        "/repo/missing/file.png"
      );
      vi.mocked(open).mockRejectedValue(
        Object.assign(new Error("ENOENT: no such file"), { code: "ENOENT" })
      );

      initProtocolHandlers(getRepositoryPath);

      const handler = vi.mocked(protocol.handle).mock.calls[0][1];
      const request = mockRequest("missing/file.png");
      const response = await handler(request);

      expect(response.status).toBe(404);
      expect(await response.text()).toBe("Not Found");
    });

    it("returns 503 when no repository loaded", async () => {
      const getRepositoryPath = vi.fn(() => "");

      initProtocolHandlers(getRepositoryPath);

      const handler = vi.mocked(protocol.handle).mock.calls[0][1];
      const request = mockRequest("file.png");
      const response = await handler(request);

      expect(response.status).toBe(503);
      expect(await response.text()).toBe("No repository loaded");
    });

    it("returns 400 for empty path", async () => {
      const getRepositoryPath = vi.fn(() => "/repo");

      initProtocolHandlers(getRepositoryPath);

      const handler = vi.mocked(protocol.handle).mock.calls[0][1];
      const request = { url: "lore-file://image/" } as unknown as Request;
      const response = await handler(request);

      expect(response.status).toBe(400);
      expect(await response.text()).toBe("Bad Request: missing path");
    });

    it("returns 500 for unexpected errors", async () => {
      const getRepositoryPath = vi.fn(() => "/repo");

      vi.mocked(resolveInsideDirectory).mockResolvedValue("/repo/file.png");
      vi.mocked(open).mockRejectedValue(new Error("Disk failure"));

      initProtocolHandlers(getRepositoryPath);

      const handler = vi.mocked(protocol.handle).mock.calls[0][1];
      const request = mockRequest("file.png");
      const response = await handler(request);

      expect(response.status).toBe(500);
      expect(await response.text()).toBe("Internal Server Error");
    });

    it("handles different image MIME types", async () => {
      const getRepositoryPath = vi.fn(() => "/repo");
      const mockBuffer = Buffer.from("image");

      const testCases = [
        { ext: "jpg", mime: "image/jpeg" },
        { ext: "jpeg", mime: "image/jpeg" },
        { ext: "gif", mime: "image/gif" },
        { ext: "svg", mime: "image/svg+xml" },
        { ext: "webp", mime: "image/webp" },
        { ext: "bmp", mime: "image/bmp" },
        { ext: "ico", mime: "image/x-icon" },
        { ext: "unknown", mime: "application/octet-stream" },
      ];

      for (const { ext, mime } of testCases) {
        vi.clearAllMocks();
        vi.mocked(resolveInsideDirectory).mockResolvedValue(
          `/repo/file.${ext}`
        );
        mockFile({ content: mockBuffer });

        initProtocolHandlers(getRepositoryPath);

        const handler = vi.mocked(protocol.handle).mock.calls[0][1];
        const request = mockRequest(`file.${ext}`);
        const response = await handler(request);

        expect(response.headers.get("Content-Type")).toBe(mime);
      }
    });
  });

  describe("shutdownProtocolHandlers", () => {
    it("is a no-op", () => {
      expect(() => shutdownProtocolHandlers()).not.toThrow();
    });
  });
});
