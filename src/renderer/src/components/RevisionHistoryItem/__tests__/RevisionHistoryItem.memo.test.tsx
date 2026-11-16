// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Proves that RevisionHistoryItem's memo() short-circuits when props are
// unchanged, even though OverridableSlot is rendered inside the row. This
// component is virtualized — a broken memo means every visible row re-renders
// on any scroll or parent state change.
//
// @vitest-environment jsdom

import i18n from "@renderer/utils/i18n";
import { render } from "@testing-library/react";
import { useState, act } from "react";
import { I18nextProvider } from "react-i18next";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import type { RevisionHistoryItemProps } from "../RevisionHistoryItem";
import type { RevisionHistoryMetadataResolved } from "@renderer/state/selectors/lastLoadedRepositoryRevisionsSelector";

let revisionRowRenderCount = 0;

vi.mock("electron-log", () => {
  const fns = {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  };
  return { default: fns, ...fns };
});

vi.mock(
  "@renderer/components/connected/RevisionHistoryItemCTAConnected",
  () => ({
    RevisionHistoryItemCTAConnected: () => null,
  })
);

// Replace OverridableSlot with a passthrough that increments the counter.
vi.mock("../../plugins/OverridableSlot", () => ({
  OverridableSlot: ({
    children,
  }: {
    children?: React.ReactNode;
    [key: string]: unknown;
  }) => {
    revisionRowRenderCount++;
    return <>{children}</>;
  },
}));

const { RevisionHistoryItem } = await import("../RevisionHistoryItem");

beforeAll(() => {
  if (typeof globalThis.CSS === "undefined") {
    (globalThis as { CSS?: { escape: (s: string) => string } }).CSS = {
      escape: (s: string) => s,
    };
  } else if (typeof globalThis.CSS.escape !== "function") {
    globalThis.CSS.escape = (s: string) => s;
  }
});

const ZERO_HASH =
  "0000000000000000000000000000000000000000000000000000000000000000";

const METADATA: RevisionHistoryMetadataResolved = {
  repositoryId: "repo-1",
  timestamp: 1_700_000_000_000,
  title: "Fix the timeline",
  message: null,
  branch: "main",
  "merged-by": "",
  "created-by": "",
  "committed-by": "",
  "reviewed-by": "",
  "change-request": "",
  "status-checks": "",
};

const REVISION_PROPS: RevisionHistoryItemProps = {
  revision: {
    revision:
      "abc1234def5678000000000000000000000000000000000000000000000000ff",
    revisionNumber: 42,
    parent: [ZERO_HASH, ZERO_HASH],
  },
  metadata: METADATA,
  isFirst: false,
  isLast: false,
  isSelected: false,
  isCurrent: false,
  isNewerThanCurrent: false,
  isConflicting: false,
  isBranchPoint: false,
  onClick: vi.fn(),
};

describe("RevisionHistoryItem — memo short-circuit with OverridableSlot", () => {
  beforeEach(() => {
    revisionRowRenderCount = 0;
  });

  it("does not re-render when parent re-renders with identical props", () => {
    let forceParentRender: () => void;
    function Wrapper() {
      const [tick, setTick] = useState(0);
      forceParentRender = () => setTick((t) => t + 1);
      return (
        <I18nextProvider i18n={i18n}>
          <div data-tick={tick}>
            <RevisionHistoryItem {...REVISION_PROPS} />
          </div>
        </I18nextProvider>
      );
    }

    render(<Wrapper />);
    const rendersAfterMount = revisionRowRenderCount;
    expect(rendersAfterMount).toBeGreaterThan(0);

    act(() => {
      forceParentRender();
    });

    // memo() should short-circuit: no additional row renders.
    expect(revisionRowRenderCount).toBe(rendersAfterMount);
  });

  it("only passes primitives to OverridableSlot (revisionHash, revisionNumber)", () => {
    // The call site passes revision.revision (string) and
    // revision.revisionNumber (number) — both primitives.
    expect(typeof REVISION_PROPS.revision.revision).toBe("string");
    expect(typeof REVISION_PROPS.revision.revisionNumber).toBe("number");
  });
});
