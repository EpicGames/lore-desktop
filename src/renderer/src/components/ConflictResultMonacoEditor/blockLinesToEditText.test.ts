// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { blockLinesToEditText } from "./blockLinesToEditText";

describe("blockLinesToEditText", () => {
  it("joins LF lines unchanged", () => {
    expect(blockLinesToEditText(["a", "b"])).toBe("a\nb");
  });

  it("drops the trailing CR each CRLF line keeps after splitting on LF", () => {
    expect(blockLinesToEditText(["a\r", "b\r"])).toBe("a\nb");
  });

  it("keeps a CR that is not at the end of a line", () => {
    expect(blockLinesToEditText(["a\rb\r"])).toBe("a\rb");
  });

  it("returns an empty string for no lines", () => {
    expect(blockLinesToEditText([])).toBe("");
  });
});
