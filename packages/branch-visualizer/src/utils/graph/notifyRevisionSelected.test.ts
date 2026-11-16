// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { notifyRevisionSelected } from "./notifyRevisionSelected";

describe("notifyRevisionSelected", () => {
  it("passes the selection or null through, tolerates a missing handler, and logs a throwing handler instead of propagating", () => {
    const handler = vi.fn();
    notifyRevisionSelected(handler, { branchId: "b", revisionId: "1" });
    notifyRevisionSelected(handler, { branchId: "b", revisionId: null });
    notifyRevisionSelected(handler, null);
    expect(handler.mock.calls).toEqual([
      [{ branchId: "b", revisionId: "1" }],
      [{ branchId: "b", revisionId: null }],
      [null],
    ]);

    expect(() => notifyRevisionSelected(undefined, null)).not.toThrow();

    const error = vi
      .spyOn(console, "error")
      .mockImplementation(() => undefined);
    const boom = new Error("boom");
    expect(() =>
      notifyRevisionSelected(() => {
        throw boom;
      }, null)
    ).not.toThrow();
    expect(error).toHaveBeenCalledWith(
      "Error in onRevisionSelected callback:",
      boom
    );
    error.mockRestore();
  });
});
