// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// @vitest-environment jsdom

import { act, render } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const harness = vi.hoisted(() => ({
  onAddExisting: null as (() => Promise<void>) | null,
}));

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));
vi.mock("@renderer/state/hooks", () => ({
  useAppDispatch: () => () => ({ unwrap: () => Promise.resolve() }),
  useAppSelector: () => undefined,
}));
vi.mock("@renderer/state/actions/loreLoadRepository", () => ({
  loreLoadRepository: () => ({ type: "lore/loadRepository" }),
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
});
