// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { vi } from "vitest";

import { handleRewoundStateChanged } from "./rewoundStateChanged";
import { createMockStoreApi } from "./testUtils.test";
import { PlatformEventTag } from "../../../types/platformEvents";
import { setRewoundState } from "../../slices/revisionsSlice";

import type { PlatformEvent } from "../../../types/platformEvents";

const createRewoundStateChangedEvent = (
  rewoundState: boolean
): PlatformEvent => ({
  tagName: PlatformEventTag.REWOUND_STATE_CHANGED,
  data: {
    rewoundState,
  },
});

describe("handleRewoundStateChanged", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it("Should return early when event tagName does not match REWOUND_STATE_CHANGED", () => {
    const storeApi = createMockStoreApi();
    const wrongEvent = {
      tagName: PlatformEventTag.BRANCH_CREATED,
      data: { branchId: "branch-1" },
    };

    handleRewoundStateChanged(wrongEvent, storeApi);

    expect(storeApi.dispatch).not.toHaveBeenCalled();
  });

  it("Should dispatch setRewoundState(true) when the engine reports rewound", () => {
    const storeApi = createMockStoreApi();

    handleRewoundStateChanged(createRewoundStateChangedEvent(true), storeApi);

    expect(storeApi.dispatch).toHaveBeenCalledTimes(1);
    expect(storeApi.dispatch).toHaveBeenCalledWith(setRewoundState(true));
  });

  it("Should dispatch setRewoundState(false) when the engine reports not rewound", () => {
    const storeApi = createMockStoreApi({
      revisionsSlice: {
        ...createMockStoreApi().getState().revisionsSlice,
        rewound: true,
      },
    });

    handleRewoundStateChanged(createRewoundStateChangedEvent(false), storeApi);

    expect(storeApi.dispatch).toHaveBeenCalledTimes(1);
    expect(storeApi.dispatch).toHaveBeenCalledWith(setRewoundState(false));
  });
});
