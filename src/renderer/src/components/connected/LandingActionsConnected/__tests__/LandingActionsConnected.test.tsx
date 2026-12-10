// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// @vitest-environment jsdom

import { act, render } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const harness = vi.hoisted(() => ({
  onAddExisting: null as (() => Promise<void>) | null,
  dispatchMock: vi.fn(() => ({ unwrap: () => Promise.resolve() })),
}));

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));
vi.mock("@renderer/state/hooks", () => ({
  useAppDispatch: () => harness.dispatchMock,
  useAppSelector: () => undefined,
}));
vi.mock("@renderer/state/actions/loreLoadRepository", () => ({
  loreLoadRepository: () => ({ type: "lore/loadRepository" }),
  openRepositoryOperation: () => "op-test",
}));
vi.mock("@renderer/utils/runtimeSettings", () => ({
  runtimeSettings: Object.assign(Promise.resolve({ token: undefined }), {
    status: "fulfilled",
    value: { token: undefined },
  }),
}));
vi.mock("@renderer/components/LandingActions", () => ({
  LandingActions: (props: { onAddExisting: () => Promise<void> }) => {
    harness.onAddExisting = props.onAddExisting;
    return null;
  },
}));
vi.mock("@renderer/components/connected/CloneRepositoryModalConnected", () => ({
  CloneRepositoryModalConnected: () => null,
}));
vi.mock("@renderer/components/connected/CreateRepositoryFormConnected", () => ({
  CreateRepositoryFormConnected: () => null,
}));
vi.mock("@epicgames/eds-react", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ProgressIndicator: () => null,
  Text: () => null,
}));

const openDirectory = vi.fn();
(window as unknown as { api: unknown }).api = {
  openDirectory,
  getDefaultRepositoryLocation: () => Promise.resolve("/home/me/repositories"),
};

const { LandingActionsConnected } = await import("../LandingActionsConnected");

beforeEach(() => {
  openDirectory.mockReset();
  openDirectory.mockResolvedValue({ canceled: true, path: null });
  harness.dispatchMock.mockReset();
  harness.dispatchMock.mockReturnValue({ unwrap: () => Promise.resolve() });
});

describe("LandingActionsConnected — add existing", () => {
  it("asks main's dialog for an existing repository", async () => {
    render(<LandingActionsConnected />);

    await act(() => harness.onAddExisting!());

    expect(openDirectory).toHaveBeenCalledExactlyOnceWith(
      "existing-repository",
      "/home/me/repositories"
    );
  });

  // Per-repository ordering can lose this race to a newer load of the same
  // path — nothing failed, so it must not be logged as one.
  it("does not log a load superseded by a newer load of the same path", async () => {
    openDirectory.mockResolvedValue({ canceled: false, path: "/repo" });
    harness.dispatchMock.mockReturnValue({
      unwrap: () => Promise.reject("superseded"),
    });
    const consoleError = vi
      .spyOn(console, "error")
      .mockImplementation(() => {});

    render(<LandingActionsConnected />);
    await act(() => harness.onAddExisting!());

    expect(consoleError).not.toHaveBeenCalled();
    consoleError.mockRestore();
  });

  // Contrast with the superseded case above: a genuine failure is still logged.
  it("logs a genuine load failure", async () => {
    openDirectory.mockResolvedValue({ canceled: false, path: "/repo" });
    harness.dispatchMock.mockReturnValue({
      unwrap: () => Promise.reject(new Error("boom")),
    });
    const consoleError = vi
      .spyOn(console, "error")
      .mockImplementation(() => {});

    render(<LandingActionsConnected />);
    await act(() => harness.onAddExisting!());

    expect(consoleError).toHaveBeenCalledTimes(1);
    consoleError.mockRestore();
  });
});
