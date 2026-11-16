// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { setShowOrgAndPersonalSections } from "../../slices/globalSlice";
import { clearOrganizations } from "../../slices/orgsSlice";
import { orgPluginLifecycleMiddleware } from "../orgPluginLifecycleMiddleware";

import type { AppDispatch, RootState } from "../../store";
import type { MiddlewareAPI } from "@reduxjs/toolkit";

const setup = (supplyingPluginId: string | null) => {
  const dispatch = vi.fn();
  const storeApi = {
    dispatch,
    getState: () => ({ orgs: { supplyingPluginId } }) as unknown as RootState,
  } as unknown as MiddlewareAPI<AppDispatch, RootState>;

  const next = vi.fn();
  const invoke = orgPluginLifecycleMiddleware(storeApi)(next);

  return { dispatch, next, invoke };
};

describe("orgPluginLifecycleMiddleware", () => {
  it("clears org data and hides the sections when the supplying plugin deactivates", () => {
    const { dispatch, invoke } = setup("@acme/org-plugin");

    invoke({
      type: "plugins/deactivated",
      payload: { pluginId: "@acme/org-plugin" },
    });

    expect(dispatch).toHaveBeenCalledWith(clearOrganizations());
    expect(dispatch).toHaveBeenCalledWith(setShowOrgAndPersonalSections(false));
  });

  it("leaves state alone when an unrelated plugin deactivates", () => {
    const { dispatch, invoke } = setup("@acme/org-plugin");

    invoke({
      type: "plugins/deactivated",
      payload: { pluginId: "@other/plugin" },
    });

    expect(dispatch).not.toHaveBeenCalled();
  });

  it("leaves state alone on a dev reload — the renderer keeps the previous registration live", () => {
    const { dispatch, invoke } = setup("@acme/org-plugin");

    invoke({
      type: "plugins/deactivated",
      payload: { pluginId: "@acme/org-plugin", reason: "reload" },
    });

    expect(dispatch).not.toHaveBeenCalled();
  });

  it("leaves state alone when no plugin has ever supplied org data", () => {
    const { dispatch, invoke } = setup(null);

    invoke({
      type: "plugins/deactivated",
      payload: { pluginId: "@acme/org-plugin" },
    });

    expect(dispatch).not.toHaveBeenCalled();
  });

  it("passes every action through to next regardless of type", () => {
    const { next, invoke } = setup("@acme/org-plugin");
    const action = { type: "unrelated/action" };

    invoke(action);

    expect(next).toHaveBeenCalledWith(action);
  });
});
