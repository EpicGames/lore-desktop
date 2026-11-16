// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { readFile, stat } from "node:fs/promises";

import { protocol } from "electron";
import { vi } from "vitest";

import { resolveInsideDirectory } from "../../utils/resolveInsideDirectory";
import {
  initProtocolHandlers,
  registerLoreFileScheme,
  shutdownProtocolHandlers,
} from "../protocol";

import type { Stats } from "node:fs";

vi.mock("electron", () => ({
  protocol: {
    registerSchemesAsPrivileged: vi.fn(),
    handle: vi.fn(),
  },
}));

vi.mock("node:fs/promises", () => ({
  readFile: vi.fn(),
  stat: vi.fn(),
}));

vi.mock("../../utils/resolveInsideDirectory", () => ({
  resolveInsideDirectory: vi.fn(),
}));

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
      const mockStats = {
        mtimeMs: 1234567890,
        size: 1024,
      } as Partial<Stats> as Stats;

      vi.mocked(resolveInsideDirectory).mockResolvedValue(
        "/repo/images/logo.png"
      );
      vi.mocked(readFile).mockResolvedValue(mockBuffer);
      vi.mocked(stat).mockResolvedValue(mockStats);

      initProtocolHandlers(getRepositoryPath);

      const handler = vi.mocked(protocol.handle).mock.calls[0][1];
      const request = mockRequest("images/logo.png");
      const response = await handler(request);

      expect(resolveInsideDirectory).toHaveBeenCalledWith(
        "/repo",
        "images/logo.png"
      );
      expect(readFile).toHaveBeenCalledWith("/repo/images/logo.png");
      expect(stat).toHaveBeenCalledWith("/repo/images/logo.png");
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
      const mockStats = {
        mtimeMs: 1234567890,
        size: 1024,
      } as Partial<Stats> as Stats;
      const mockBuffer = Buffer.from("test image data");

      // First request
      vi.mocked(resolveInsideDirectory).mockResolvedValue(
        "/repo/images/logo.png"
      );
      vi.mocked(readFile).mockResolvedValue(mockBuffer);
      vi.mocked(stat).mockResolvedValue(mockStats);

      initProtocolHandlers(getRepositoryPath);

      const handler = vi.mocked(protocol.handle).mock.calls[0][1];
      const request = mockRequest("file.png", "mine");
      const response = await handler(request);

      expect(resolveInsideDirectory).toHaveBeenCalledWith(
        "/repo",
        "file.png~mine"
      );
      expect(response.status).toBe(200);
    });

    it("appends ~base suffix for base variant", async () => {
      const getRepositoryPath = vi.fn(() => "/repo");
      const mockBuffer = Buffer.from("conflict-image");
      const mockStats = {
        mtimeMs: 1234567890,
        size: 1024,
      } as Partial<Stats> as Stats;

      vi.mocked(resolveInsideDirectory).mockResolvedValue(
        "/repo/file.png~base"
      );
      vi.mocked(readFile).mockResolvedValue(mockBuffer);
      vi.mocked(stat).mockResolvedValue(mockStats);

      initProtocolHandlers(getRepositoryPath);

      const handler = vi.mocked(protocol.handle).mock.calls[0][1];
      const request = mockRequest("file.png", "base");
      const response = await handler(request);

      expect(resolveInsideDirectory).toHaveBeenCalledWith(
        "/repo",
        "file.png~base"
      );
      expect(response.status).toBe(200);
    });

    it("ignores invalid variant", async () => {
      const getRepositoryPath = vi.fn(() => "/repo");
      const mockBuffer = Buffer.from("image");
      const mockStats = {
        mtimeMs: 1234567890,
        size: 1024,
      } as Partial<Stats> as Stats;

      vi.mocked(resolveInsideDirectory).mockResolvedValue("/repo/file.png");
      vi.mocked(readFile).mockResolvedValue(mockBuffer);
      vi.mocked(stat).mockResolvedValue(mockStats);

      initProtocolHandlers(getRepositoryPath);

      const handler = vi.mocked(protocol.handle).mock.calls[0][1];
      const request = mockRequest("file.png", "invalid");
      const response = await handler(request);

      expect(resolveInsideDirectory).toHaveBeenCalledWith("/repo", "file.png");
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
      vi.mocked(readFile).mockRejectedValue(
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
      vi.mocked(readFile).mockRejectedValue(new Error("Disk failure"));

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
      const mockStats = {
        mtimeMs: 1234567890,
        size: 1024,
      } as Partial<Stats> as Stats;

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
        vi.mocked(readFile).mockResolvedValue(mockBuffer);
        vi.mocked(stat).mockResolvedValue(mockStats);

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
