// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { describe, it, expect } from "vitest";

import { formatFileSize } from "./formatFileSize";

describe("formatFileSize", () => {
  it("returns 'Unknown' for undefined", () => {
    expect(formatFileSize(undefined)).toBe("Unknown");
  });

  it("returns 'Unknown' for null", () => {
    expect(formatFileSize(null as unknown as number)).toBe("Unknown");
  });

  it("formats bytes less than 1024 as B", () => {
    expect(formatFileSize(0)).toBe("0 B");
    expect(formatFileSize(1)).toBe("1 B");
    expect(formatFileSize(512)).toBe("512 B");
    expect(formatFileSize(1023)).toBe("1023 B");
  });

  it("formats bytes in KB range", () => {
    expect(formatFileSize(1024)).toBe("1.0 KB");
    expect(formatFileSize(2048)).toBe("2.0 KB");
    expect(formatFileSize(1536)).toBe("1.5 KB");
    expect(formatFileSize(10240)).toBe("10.0 KB");
    expect(formatFileSize(1048575)).toBe("1024.0 KB");
  });

  it("formats bytes in MB range", () => {
    expect(formatFileSize(1048576)).toBe("1.0 MB");
    expect(formatFileSize(2097152)).toBe("2.0 MB");
    expect(formatFileSize(1572864)).toBe("1.5 MB");
    expect(formatFileSize(10485760)).toBe("10.0 MB");
    expect(formatFileSize(104857600)).toBe("100.0 MB");
  });

  it("rounds to one decimal place", () => {
    expect(formatFileSize(1234)).toBe("1.2 KB");
    expect(formatFileSize(1567)).toBe("1.5 KB");
    expect(formatFileSize(1234567)).toBe("1.2 MB");
    expect(formatFileSize(1567890)).toBe("1.5 MB");
  });
});
