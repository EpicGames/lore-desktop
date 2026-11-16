// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import appI18n from "@renderer/utils/i18n";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { I18nextProvider } from "react-i18next";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ViewFilterTree } from "../ViewFilterTree";

import type { RemoteTreeEntry } from "@renderer/state/actions/loreRevisionTreeListChildren";
import type { ReactElement } from "react";

// Resolves/rejects on demand, so a test can control fetch ordering across
// requests (e.g. respond to a later request before an earlier one).
function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

const dispatchMock = vi.fn();

vi.mock("@renderer/state/hooks", () => ({
  useAppDispatch: () => dispatchMock,
}));

vi.mock("@renderer/state/actions/loreRevisionTreeListChildren", () => ({
  loreRevisionTreeListChildren: (args: unknown) => ({
    type: "loreRevisionTreeListChildren",
    args,
  }),
}));

vi.mock("@renderer/state/actions/loreRemoteRevisionTreeListChildren", () => ({
  loreRemoteRevisionTreeListChildren: (args: unknown) => ({
    type: "loreRemoteRevisionTreeListChildren",
    args,
  }),
}));

const REPOSITORY_PATH = "/repos/fortnite";
const REMOTE_URL = "https://lore.example.com/fortnite";
const REPOSITORY_ID = "repo-1";
const REVISION = "rev-1";

function entry(
  name: string,
  nodeId: number,
  type: RemoteTreeEntry["type"] = "directory"
): RemoteTreeEntry {
  return { name, nodeId, type, size: 0 };
}

// Routes a dispatched loreRevisionTreeListChildren action to the right
// fixture by parentNodeId, same shape awaitLoreInvoke callers get back.
function mockFetchesByParentNodeId(
  byParentNodeId: Record<number, RemoteTreeEntry[] | "error">
) {
  dispatchMock.mockImplementation(
    (action: { args: { parentNodeId: number } }) => ({
      unwrap: () => {
        const result = byParentNodeId[action.args.parentNodeId];
        return result === "error"
          ? Promise.reject(new Error("boom"))
          : Promise.resolve(result ?? []);
      },
    })
  );
}

function renderWithI18n(ui: ReactElement) {
  return render(<I18nextProvider i18n={appI18n}>{ui}</I18nextProvider>);
}

beforeEach(() => {
  dispatchMock.mockReset();
});

afterEach(() => {
  vi.clearAllMocks();
});

describe("ViewFilterTree", () => {
  it("fetches the root on mount and renders only directories, sorted", async () => {
    mockFetchesByParentNodeId({
      0: [
        entry("README.md", 1, "file"),
        entry("Source", 2),
        entry("Content", 3),
      ],
    });

    renderWithI18n(
      <ViewFilterTree
        source={{ kind: "local", repositoryPath: REPOSITORY_PATH }}
        repository={REPOSITORY_ID}
        revision={REVISION}
      />
    );

    await waitFor(() => expect(screen.getByText("Content")).toBeTruthy());
    expect(screen.getByText("Source")).toBeTruthy();
    expect(screen.queryByText("README.md")).toBeNull();

    const names = screen
      .getAllByText(/^(Content|Source)$/)
      .map((el) => el.textContent);
    expect(names).toEqual(["Content", "Source"]);
  });

  it("dispatches the remote thunk with remoteUrl when source is remote", async () => {
    mockFetchesByParentNodeId({ 0: [entry("Content", 1)] });

    renderWithI18n(
      <ViewFilterTree
        source={{ kind: "remote", remoteUrl: REMOTE_URL }}
        repository={REPOSITORY_ID}
        revision={REVISION}
      />
    );

    await waitFor(() => expect(screen.getByText("Content")).toBeTruthy());

    expect(dispatchMock).toHaveBeenCalledWith(
      expect.objectContaining({
        type: "loreRemoteRevisionTreeListChildren",
        args: expect.objectContaining({
          remoteUrl: REMOTE_URL,
          repository: REPOSITORY_ID,
          revision: REVISION,
          parentNodeId: 0,
        }),
      })
    );
  });

  it("re-fetches when switching from a local to a remote source for the same repository/revision", async () => {
    let calls = 0;
    dispatchMock.mockImplementation(() => ({
      unwrap: () => {
        calls += 1;
        return Promise.resolve([entry(`root-${calls}`, calls)]);
      },
    }));

    const { rerender } = renderWithI18n(
      <ViewFilterTree
        source={{ kind: "local", repositoryPath: REPOSITORY_PATH }}
        repository={REPOSITORY_ID}
        revision={REVISION}
      />
    );
    await waitFor(() => expect(calls).toBe(1));

    rerender(
      <I18nextProvider i18n={appI18n}>
        <ViewFilterTree
          source={{ kind: "remote", remoteUrl: REMOTE_URL }}
          repository={REPOSITORY_ID}
          revision={REVISION}
        />
      </I18nextProvider>
    );

    await waitFor(() => expect(calls).toBe(2));
  });

  it("lazily fetches a folder's children only when it's expanded", async () => {
    mockFetchesByParentNodeId({
      0: [entry("Engine", 1)],
      1: [entry("Source", 2)],
    });

    renderWithI18n(
      <ViewFilterTree
        source={{ kind: "local", repositoryPath: REPOSITORY_PATH }}
        repository={REPOSITORY_ID}
        revision={REVISION}
      />
    );
    await waitFor(() => expect(screen.getByText("Engine")).toBeTruthy());

    expect(dispatchMock).toHaveBeenCalledTimes(1);
    expect(screen.queryByText("Source")).toBeNull();

    await act(async () => {
      fireEvent.click(screen.getByText("Engine"));
    });

    await waitFor(() => expect(screen.getByText("Source")).toBeTruthy());
    expect(dispatchMock).toHaveBeenCalledTimes(2);
  });

  it("does not re-fetch a folder that's already been expanded once", async () => {
    mockFetchesByParentNodeId({
      0: [entry("Engine", 1)],
      1: [entry("Source", 2)],
    });

    renderWithI18n(
      <ViewFilterTree
        source={{ kind: "local", repositoryPath: REPOSITORY_PATH }}
        repository={REPOSITORY_ID}
        revision={REVISION}
      />
    );
    await waitFor(() => expect(screen.getByText("Engine")).toBeTruthy());

    await act(async () => {
      fireEvent.click(screen.getByText("Engine"));
    });
    await waitFor(() => expect(screen.getByText("Source")).toBeTruthy());

    await act(async () => {
      fireEvent.click(screen.getByText("Engine"));
    });
    expect(screen.queryByText("Source")).toBeNull();
    await act(async () => {
      fireEvent.click(screen.getByText("Engine"));
    });
    await waitFor(() => expect(screen.getByText("Source")).toBeTruthy());

    // Root fetch + one Engine fetch — no second Engine fetch on re-expand.
    expect(dispatchMock).toHaveBeenCalledTimes(2);
  });

  it("shows No subfolders for an empty directory", async () => {
    mockFetchesByParentNodeId({
      0: [entry("Empty", 1)],
      1: [],
    });

    renderWithI18n(
      <ViewFilterTree
        source={{ kind: "local", repositoryPath: REPOSITORY_PATH }}
        repository={REPOSITORY_ID}
        revision={REVISION}
      />
    );
    await waitFor(() => expect(screen.getByText("Empty")).toBeTruthy());

    await act(async () => {
      fireEvent.click(screen.getByText("Empty"));
    });

    await waitFor(() => expect(screen.getByText("No subfolders")).toBeTruthy());
  });

  it("shows a retry link on a failed fetch, and retrying re-fetches", async () => {
    let callCount = 0;
    dispatchMock.mockImplementation(() => ({
      unwrap: () => {
        callCount += 1;
        return callCount === 1
          ? Promise.reject(new Error("boom"))
          : Promise.resolve([entry("Engine", 1)]);
      },
    }));

    renderWithI18n(
      <ViewFilterTree
        source={{ kind: "local", repositoryPath: REPOSITORY_PATH }}
        repository={REPOSITORY_ID}
        revision={REVISION}
      />
    );

    await waitFor(() =>
      expect(screen.getByText("Could not load this folder")).toBeTruthy()
    );

    await act(async () => {
      fireEvent.click(screen.getByText("Retry"));
    });

    await waitFor(() => expect(screen.getByText("Engine")).toBeTruthy());
  });

  it("checking a folder shows it checked and reports the new selection", async () => {
    mockFetchesByParentNodeId({ 0: [entry("Engine", 1)] });
    const onSelectionChange = vi.fn();

    renderWithI18n(
      <ViewFilterTree
        source={{ kind: "local", repositoryPath: REPOSITORY_PATH }}
        repository={REPOSITORY_ID}
        revision={REVISION}
        onSelectionChange={onSelectionChange}
      />
    );
    await waitFor(() => expect(screen.getByText("Engine")).toBeTruthy());

    const checkbox = screen.getByRole("checkbox", {
      name: "Include Engine in the view",
    });
    expect(checkbox.getAttribute("aria-checked")).toBe("true");

    fireEvent.click(checkbox);

    expect(checkbox.getAttribute("aria-checked")).toBe("false");
    expect(onSelectionChange).toHaveBeenCalledWith({ Engine: false });
  });

  it("unchecking a folder then re-checking a child shows the parent as indeterminate", async () => {
    mockFetchesByParentNodeId({
      0: [entry("Plugins", 1)],
      1: [entry("GameFeatures", 2)],
      2: [entry("WeaponsCore", 3)],
    });

    renderWithI18n(
      <ViewFilterTree
        source={{ kind: "local", repositoryPath: REPOSITORY_PATH }}
        repository={REPOSITORY_ID}
        revision={REVISION}
      />
    );
    await waitFor(() => expect(screen.getByText("Plugins")).toBeTruthy());

    await act(async () => {
      fireEvent.click(screen.getByText("Plugins"));
    });
    await waitFor(() => expect(screen.getByText("GameFeatures")).toBeTruthy());
    await act(async () => {
      fireEvent.click(screen.getByText("GameFeatures"));
    });
    await waitFor(() => expect(screen.getByText("WeaponsCore")).toBeTruthy());

    fireEvent.click(
      screen.getByRole("checkbox", { name: "Include GameFeatures in the view" })
    );
    fireEvent.click(
      screen.getByRole("checkbox", { name: "Include WeaponsCore in the view" })
    );

    expect(
      screen
        .getByRole("checkbox", { name: "Include GameFeatures in the view" })
        .getAttribute("aria-checked")
    ).toBe("mixed");
    expect(
      screen
        .getByRole("checkbox", { name: "Include WeaponsCore in the view" })
        .getAttribute("aria-checked")
    ).toBe("true");
    // Plugins itself is unaffected by a choice made two levels below it.
    expect(
      screen
        .getByRole("checkbox", { name: "Include Plugins in the view" })
        .getAttribute("aria-checked")
    ).toBe("mixed");
  });

  it("treats a folder named like an Object.prototype property as a normal folder", async () => {
    mockFetchesByParentNodeId({
      0: [entry("constructor", 1)],
      1: [entry("Source", 2)],
    });

    renderWithI18n(
      <ViewFilterTree
        source={{ kind: "local", repositoryPath: REPOSITORY_PATH }}
        repository={REPOSITORY_ID}
        revision={REVISION}
      />
    );
    await waitFor(() => expect(screen.getByText("constructor")).toBeTruthy());

    // A null-proto map spread into an ordinary object would read
    // "constructor" back as Object.prototype.constructor (truthy),
    // so this folder would never fetch.
    await act(async () => {
      fireEvent.click(screen.getByText("constructor"));
    });
    await waitFor(() => expect(screen.getByText("Source")).toBeTruthy());
    expect(dispatchMock).toHaveBeenCalledTimes(2);
  });

  it("does not issue a second fetch for a folder while its first fetch is still pending", async () => {
    const rootFetch = deferred<RemoteTreeEntry[]>();
    const engineFetch = deferred<RemoteTreeEntry[]>();
    dispatchMock.mockImplementation(
      (action: { args: { parentNodeId: number } }) => ({
        unwrap: () =>
          action.args.parentNodeId === 0
            ? rootFetch.promise
            : engineFetch.promise,
      })
    );

    renderWithI18n(
      <ViewFilterTree
        source={{ kind: "local", repositoryPath: REPOSITORY_PATH }}
        repository={REPOSITORY_ID}
        revision={REVISION}
      />
    );
    await act(async () => rootFetch.resolve([entry("Engine", 1)]));
    await waitFor(() => expect(screen.getByText("Engine")).toBeTruthy());

    // Second click re-collapses the row but must not start a duplicate
    // fetch while the first is still loading.
    await act(async () => {
      fireEvent.click(screen.getByText("Engine"));
    });
    await act(async () => {
      fireEvent.click(screen.getByText("Engine"));
    });
    expect(dispatchMock).toHaveBeenCalledTimes(2);

    await act(async () => engineFetch.resolve([entry("Source", 2)]));
    expect(dispatchMock).toHaveBeenCalledTimes(2);
  });

  it("retrying a failed nested fetch keeps the folder expanded instead of collapsing it", async () => {
    const engineFetch = deferred<RemoteTreeEntry[]>();
    dispatchMock.mockImplementation(
      (action: { args: { parentNodeId: number } }) => ({
        unwrap: () =>
          action.args.parentNodeId === 0
            ? Promise.resolve([entry("Engine", 1)])
            : engineFetch.promise,
      })
    );

    renderWithI18n(
      <ViewFilterTree
        source={{ kind: "local", repositoryPath: REPOSITORY_PATH }}
        repository={REPOSITORY_ID}
        revision={REVISION}
      />
    );
    await waitFor(() => expect(screen.getByText("Engine")).toBeTruthy());

    await act(async () => {
      fireEvent.click(screen.getByText("Engine"));
      await engineFetch.reject(new Error("boom"));
    });
    await waitFor(() =>
      expect(screen.getByText("Could not load this folder")).toBeTruthy()
    );

    fireEvent.click(screen.getByText("Retry"));

    // Retry is a dedicated reload, not a re-toggle of expand/collapse: the
    // folder must still read as expanded (loading), not have snapped shut.
    await waitFor(() =>
      expect(screen.getByText("Loading folders…")).toBeTruthy()
    );
  });

  it("ignores a stale response from a superseded repository/revision pin", async () => {
    const pinAFetch = deferred<RemoteTreeEntry[]>();
    const pinBFetch = deferred<RemoteTreeEntry[]>();
    let calls = 0;
    dispatchMock.mockImplementation(() => ({
      unwrap: () => {
        calls += 1;
        return calls === 1 ? pinAFetch.promise : pinBFetch.promise;
      },
    }));

    const { rerender } = renderWithI18n(
      <ViewFilterTree
        source={{ kind: "local", repositoryPath: REPOSITORY_PATH }}
        repository={REPOSITORY_ID}
        revision="rev-a"
      />
    );

    // Switch pins (e.g. a different revision) while pin A's root fetch is
    // still in flight, then resolve pin B before pin A.
    rerender(
      <I18nextProvider i18n={appI18n}>
        <ViewFilterTree
          source={{ kind: "local", repositoryPath: REPOSITORY_PATH }}
          repository={REPOSITORY_ID}
          revision="rev-b"
        />
      </I18nextProvider>
    );
    await act(async () => pinBFetch.resolve([entry("Content", 2)]));
    await waitFor(() => expect(screen.getByText("Content")).toBeTruthy());

    // Pin A's late response must not overwrite pin B's already-rendered tree.
    await act(async () => pinAFetch.resolve([entry("Source", 1)]));
    expect(screen.queryByText("Source")).toBeNull();
    expect(screen.getByText("Content")).toBeTruthy();
  });

  it("ignores a stale response from a superseded pin for a non-root path it never re-fetched", async () => {
    const pinAEngineFetch = deferred<RemoteTreeEntry[]>();
    const pinBEngineFetch = deferred<RemoteTreeEntry[]>();
    let calls = 0;
    dispatchMock.mockImplementation(() => ({
      unwrap: () => {
        calls += 1;
        switch (calls) {
          case 1:
            return Promise.resolve([entry("Engine", 1)]); // pin A root
          case 2:
            return pinAEngineFetch.promise; // pin A's Engine, left pending
          case 3:
            return Promise.resolve([entry("Engine", 2)]); // pin B root
          case 4:
            return pinBEngineFetch.promise; // pin B's Engine
          default:
            throw new Error(`unexpected dispatch #${calls}`);
        }
      },
    }));

    const { rerender } = renderWithI18n(
      <ViewFilterTree
        source={{ kind: "local", repositoryPath: REPOSITORY_PATH }}
        repository={REPOSITORY_ID}
        revision="rev-a"
      />
    );
    await waitFor(() => expect(screen.getByText("Engine")).toBeTruthy());

    // Expand Engine under pin A and leave its fetch in flight.
    await act(async () => {
      fireEvent.click(screen.getByText("Engine"));
    });
    expect(calls).toBe(2);

    // Switch pins before pin A's Engine fetch settles. Pin B happens to
    // have a same-named, not-yet-expanded "Engine" folder at the same path.
    rerender(
      <I18nextProvider i18n={appI18n}>
        <ViewFilterTree
          source={{ kind: "local", repositoryPath: REPOSITORY_PATH }}
          repository={REPOSITORY_ID}
          revision="rev-b"
        />
      </I18nextProvider>
    );
    await waitFor(() => expect(calls).toBe(3));
    await waitFor(() => expect(screen.getByText("Engine")).toBeTruthy());

    // Pin A's Engine fetch settles late, for a path pin B hasn't touched —
    // must not seed pin B's state with pin A's child.
    await act(async () => pinAEngineFetch.resolve([entry("Content", 4)]));

    // Expanding Engine under pin B must still issue its own fetch rather
    // than treating pin A's leaked entry as already loaded.
    await act(async () => {
      fireEvent.click(screen.getByText("Engine"));
    });
    expect(calls).toBe(4);
    expect(screen.queryByText("Content")).toBeNull();

    await act(async () => pinBEngineFetch.resolve([entry("Source", 3)]));
    await waitFor(() => expect(screen.getByText("Source")).toBeTruthy());
    expect(screen.queryByText("Content")).toBeNull();
  });

  it("seeds ticks from initialSelections instead of starting from Everything", async () => {
    mockFetchesByParentNodeId({ 0: [entry("Engine", 1)] });

    renderWithI18n(
      <ViewFilterTree
        source={{ kind: "local", repositoryPath: REPOSITORY_PATH }}
        repository={REPOSITORY_ID}
        revision={REVISION}
        initialSelections={{ Engine: false }}
      />
    );
    await waitFor(() => expect(screen.getByText("Engine")).toBeTruthy());

    expect(
      screen
        .getByRole("checkbox", { name: "Include Engine in the view" })
        .getAttribute("aria-checked")
    ).toBe("false");
  });

  it("disables every checkbox when readOnly, without blocking expand/collapse", async () => {
    mockFetchesByParentNodeId({
      0: [entry("Engine", 1)],
      1: [entry("Source", 2)],
    });

    renderWithI18n(
      <ViewFilterTree
        source={{ kind: "local", repositoryPath: REPOSITORY_PATH }}
        repository={REPOSITORY_ID}
        revision={REVISION}
        readOnly
      />
    );
    await waitFor(() => expect(screen.getByText("Engine")).toBeTruthy());

    expect(
      screen
        .getByRole("checkbox", { name: "Include Engine in the view" })
        .hasAttribute("disabled")
    ).toBe(true);

    await act(async () => {
      fireEvent.click(screen.getByText("Engine"));
    });
    await waitFor(() => expect(screen.getByText("Source")).toBeTruthy());
  });

  it("re-seeds selections from initialSelections when resetToken changes, without re-fetching", async () => {
    mockFetchesByParentNodeId({ 0: [entry("Engine", 1)] });

    const { rerender } = renderWithI18n(
      <ViewFilterTree
        source={{ kind: "local", repositoryPath: REPOSITORY_PATH }}
        repository={REPOSITORY_ID}
        revision={REVISION}
        initialSelections={{}}
        resetToken={1}
      />
    );
    await waitFor(() => expect(screen.getByText("Engine")).toBeTruthy());
    expect(
      screen
        .getByRole("checkbox", { name: "Include Engine in the view" })
        .getAttribute("aria-checked")
    ).toBe("true");
    const fetchCountBeforeReset = dispatchMock.mock.calls.length;

    rerender(
      <I18nextProvider i18n={appI18n}>
        <ViewFilterTree
          source={{ kind: "local", repositoryPath: REPOSITORY_PATH }}
          repository={REPOSITORY_ID}
          revision={REVISION}
          initialSelections={{ Engine: false }}
          resetToken={2}
        />
      </I18nextProvider>
    );

    await waitFor(() =>
      expect(
        screen
          .getByRole("checkbox", { name: "Include Engine in the view" })
          .getAttribute("aria-checked")
      ).toBe("false")
    );
    // resetToken-only re-seeds selections alone — no new fetch, and Engine
    // (already fetched) must still show, not reload from scratch.
    expect(dispatchMock.mock.calls.length).toBe(fetchCountBeforeReset);
    expect(screen.getByText("Engine")).toBeTruthy();
  });
});
