// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// @vitest-environment jsdom

import { act, render } from "@testing-library/react";
import { Suspense } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { ReactNode } from "react";

const state = vi.hoisted(() => ({
  pluginOrganizations: ["acme"] as readonly string[] | null,
}));

const comboBoxProps = vi.hoisted(() => ({
  org: null as { value: { value: string } | null } | null,
}));

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

vi.mock("@renderer/state/hooks", () => ({
  useAppDispatch: () => vi.fn(() => ({ unwrap: () => Promise.resolve() })),
  useAppSelector: (selector: (s: unknown) => unknown) =>
    selector({
      orgs: { organizations: state.pluginOrganizations },
      global: { lastUsedRepositoryLocation: "/repos" },
    }),
}));

vi.mock("@renderer/state/selectors/orgNamesForServerSelector", () => ({
  selectOrgNamesForServer: () => null,
}));

vi.mock("@renderer/state/selectors/remoteServersSelector", () => ({
  selectRemoteServers: () => [],
}));

vi.mock("@renderer/state/slices/globalSlice", () => ({
  setLastUsedRepositoryLocation: vi.fn((path: string) => ({
    type: "global/setLastUsedRepositoryLocation",
    payload: path,
  })),
}));

vi.mock("@renderer/state/slices/serversSlice", () => ({
  cacheRepositories: vi.fn(() => ({ type: "servers/cacheRepositories" })),
}));

vi.mock("@renderer/state/actions/loreRepositoryCreateAndLoad", () => ({
  loreRepositoryCreateAndLoad: vi.fn(() => ({ type: "lore/repositoryCreate" })),
}));

vi.mock("@renderer/state/actions/loreRepositoryList", () => ({
  loreRepositoryList: vi.fn(() => ({ type: "lore/repositoryList" })),
}));

// Bypasses window.api.loadRuntimeSettings() and the Suspense tick it forces.
vi.mock("@renderer/utils/runtimeSettings", () => ({
  runtimeSettings: Promise.resolve({ token: "test-token" }),
}));

vi.mock("@epicgames/eds-react", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  EDSProvider: ({ children }: { children: ReactNode }) => <>{children}</>,
  Modal: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  ModalHeader: () => null,
  ModalContent: ({ children }: { children: ReactNode }) => <>{children}</>,
  ModalFooter: () => null,
  Button: ({ children }: { children?: ReactNode }) => <>{children}</>,
  TextField: () => null,
  // serverUrl prop skips the server ComboBox, so only org's is captured.
  ComboBox: (props: { label: string; value: { value: string } | null }) => {
    if (props.label === "createRepository.field.org") {
      comboBoxProps.org = props;
    }
    return null;
  },
}));

const { CreateRepositoryFormConnected } =
  await import("../CreateRepositoryFormConnected");

const form = () => (
  <Suspense fallback={null}>
    <CreateRepositoryFormConnected
      onClose={() => {}}
      serverUrl="lores://server-a"
    />
  </Suspense>
);

// render()'s act() wrapper is synchronous and can't await the
// runtimeSettings promise the component suspends on.
const renderForm = async () => {
  let utils!: ReturnType<typeof render>;
  await act(async () => {
    utils = render(form());
  });
  return utils;
};

const rerenderForm = async (rerender: (el: JSX.Element) => void) => {
  await act(async () => {
    rerender(form());
  });
};

beforeEach(() => {
  state.pluginOrganizations = ["acme"];
  comboBoxProps.org = null;
});

describe("CreateRepositoryFormConnected — org selection", () => {
  it("clears a selected org that a later plugin list no longer includes", async () => {
    const { rerender } = await renderForm();

    act(() => {
      comboBoxProps.org!.onChange({ value: "acme" });
    });
    expect(comboBoxProps.org?.value?.value).toBe("acme");

    // Plugin refreshes its list without "acme" (e.g. the org was removed).
    state.pluginOrganizations = ["globex"];
    await rerenderForm(rerender);

    // Falls back to Personal, not the removed org.
    expect(comboBoxProps.org?.value?.value).toBe("");
  });

  it("preserves a selected org still present after an identical plugin list refresh", async () => {
    const { rerender } = await renderForm();

    act(() => {
      comboBoxProps.org!.onChange({ value: "acme" });
    });
    expect(comboBoxProps.org?.value?.value).toBe("acme");

    // Plugin re-asserts the same list — selection must survive.
    state.pluginOrganizations = ["acme"];
    await rerenderForm(rerender);

    expect(comboBoxProps.org?.value?.value).toBe("acme");
  });
});
