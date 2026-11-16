// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// @vitest-environment jsdom

import { render } from "@testing-library/react";
import { act, useState } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { TAvatarColors } from "@renderer/utils/avatarColors";

// memo() bailout prevents the component body from executing, so its children
// never render. Counting Avatar renders is deterministic proof of bailout —
// unlike the previous Profiler actualDuration threshold which was wall-clock
// dependent and unreliable across CI and local hardware.
let avatarRenderCount = 0;

vi.mock("@epicgames/eds-react", async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>();
  return {
    ...actual,
    Avatar: (props: Record<string, unknown>) => {
      avatarRenderCount++;
      return <div data-testid="mock-avatar" {...props} />;
    },
  };
});

// Import after mock so the mock is in place when UserAvatar loads.
const { UserAvatar } = await import("../UserAvatar");

const stableAvatarProps = { size: "md" as const };
const stableRootCss = { position: "relative" as const };

function Parent({
  userName,
  avatarColor,
}: {
  userName?: string;
  avatarColor?: TAvatarColors;
}) {
  const [, setTick] = useState(0);

  return (
    <div>
      <UserAvatar
        userName={userName}
        avatarColor={avatarColor}
        avatarProps={stableAvatarProps}
        rootCss={stableRootCss}
      />
      <button onClick={() => setTick((n) => n + 1)}>rerender</button>
    </div>
  );
}

describe("UserAvatar render count", () => {
  beforeEach(() => {
    avatarRenderCount = 0;
  });

  it("does not re-render when parent re-renders with stable props", () => {
    const { getByRole } = render(
      <Parent userName="Alice Smith" avatarColor="blue" />
    );

    const countAfterMount = avatarRenderCount;

    act(() => {
      getByRole("button", { name: /rerender/i }).click();
    });
    act(() => {
      getByRole("button", { name: /rerender/i }).click();
    });

    expect(avatarRenderCount).toBe(countAfterMount);
  });

  it("re-renders when userName changes", () => {
    const { rerender } = render(
      <Parent userName="Alice Smith" avatarColor="blue" />
    );

    const countAfterMount = avatarRenderCount;

    act(() => {
      rerender(<Parent userName="Bob Jones" avatarColor="blue" />);
    });

    expect(avatarRenderCount).toBeGreaterThan(countAfterMount);
  });

  it("re-renders when avatarColor changes", () => {
    const { rerender } = render(
      <Parent userName="Alice Smith" avatarColor="blue" />
    );

    const countAfterMount = avatarRenderCount;

    act(() => {
      rerender(<Parent userName="Alice Smith" avatarColor="red" />);
    });

    expect(avatarRenderCount).toBeGreaterThan(countAfterMount);
  });
});
