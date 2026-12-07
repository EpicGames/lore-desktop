// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// @vitest-environment jsdom

import { LoreBranchLocation } from "@lore-vcs/sdk/types/enums";
import i18n from "@renderer/utils/i18n";
import { fireEvent, render, screen } from "@testing-library/react";
import { I18nextProvider } from "react-i18next";
import { describe, expect, it, vi } from "vitest";

import { BranchListItem } from "./BranchListItem";

import type { ILoreBranchExtended } from "./BranchListItem";

const archived = {
  id: "branch-old",
  name: "old-feature",
  location: LoreBranchLocation.LOCAL,
  creator: "u1",
  isArchived: true,
} as unknown as ILoreBranchExtended;

const renderItem = (props: { onRestore?: () => void; onDouble?: () => void }) =>
  render(
    <I18nextProvider i18n={i18n}>
      <BranchListItem
        branch={archived}
        isFirst
        isLast
        isCurrent={false}
        isDefault={false}
        onItemDoubleClick={props.onDouble}
        onRestore={props.onRestore}
      />
    </I18nextProvider>
  );

describe("BranchListItem archived row", () => {
  it("shows an Archived tag and no location tags, and Restore passes the id", () => {
    const onRestore = vi.fn();
    renderItem({ onRestore });

    expect(screen.getByText("Archived")).toBeTruthy();
    expect(screen.queryByText("Local")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Restore" }));
    expect(onRestore).toHaveBeenCalledWith("branch-old");
  });

  it("does not switch to an archived branch on double click", () => {
    const onDouble = vi.fn();
    renderItem({ onDouble });

    fireEvent.doubleClick(screen.getByText("old-feature"));

    expect(onDouble).not.toHaveBeenCalled();
  });
});
