// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { laneToY } from "./laneToY";

describe("laneToY", () => {
  it("maps lane 0 to y 0 and each further lane 48 world units lower (NODE_DISTANCE 40 × Y_AXIS_SCALING_COEFF 1.2)", () => {
    expect(laneToY(0)).toBe(0);
    expect(laneToY(1)).toBe(48);
    expect(laneToY(3)).toBe(144);
  });
});
