// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { setFilesTreeFilters } from "@renderer/state/slices/filesTreeSlice";
import { setOutOfViewPaths } from "@renderer/state/slices/repositoriesSlice";
import { hashRepositoryPath } from "@renderer/utils/hashRepositoryPath";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { FilesTreeOutOfViewBannerConnected } from "../FilesTreeOutOfViewBannerConnected";

import type * as LastLoadedRepositorySelectorModule from "@renderer/state/selectors/lastLoadedRepositorySelector";

// Selector values are driven per-test; the component only reads them.
const selectorValues: Record<string, unknown> = {};
const dispatchMock = vi.fn();
const recoverThunkMock = vi.fn((args: unknown) => ({
  type: "mock-recover-out-of-view-paths",
  args,
}));
const ensureAncestorsThunkMock = vi.fn((args: unknown) => ({
  type: "mock-ensure-out-of-view-ancestors-loaded",
  args,
}));

vi.mock("@renderer/state/hooks", () => ({
  useAppDispatch: () => dispatchMock,
  // Tagged selectors read by _key; inline filters/view selectors get a
  // fake state built from selectorValues.
  useAppSelector: (
    selector: ((state: unknown) => unknown) & { _key?: string }
  ) =>
    selector._key !== undefined
      ? selectorValues[selector._key]
      : selector({
          filesTree: { filters: selectorValues.filters ?? {} },
          repositoryView: {
            byRepositoryPath: selectorValues.repositoryViewByPath ?? {},
          },
        }),
}));

vi.mock(
  "@renderer/state/selectors/lastLoadedRepositoryHiddenFolderCountSelector",
  () => {
    const tag = (key: string) => Object.assign(() => undefined, { _key: key });
    return {
      lastLoadedRepositoryHiddenFolderCountSelector: tag("hiddenFolderCount"),
    };
  }
);

vi.mock(
  "@renderer/state/selectors/lastLoadedRepositoryHasOutOfViewSelector",
  () => {
    const tag = (key: string) => Object.assign(() => undefined, { _key: key });
    return {
      lastLoadedRepositoryHasOutOfViewSelector: tag("hasOutOfView"),
    };
  }
);

vi.mock(
  "@renderer/state/selectors/lastLoadedRepositorySelector",
  async (importOriginal) => {
    const actual =
      await importOriginal<typeof LastLoadedRepositorySelectorModule>();
    const tag = (key: string) => Object.assign(() => undefined, { _key: key });
    return {
      ...actual,
      repositoryPathSelector: tag("repositoryPath"),
      lastLoadedRepositoryOutOfViewPathsSelector: tag("outOfViewPaths"),
    };
  }
);

vi.mock(
  "@renderer/state/selectors/lastLoadedRepositoryHasLoadedTreeSelector",
  () => {
    const tag = (key: string) => Object.assign(() => undefined, { _key: key });
    return { lastLoadedRepositoryHasLoadedTreeSelector: tag("hasLoadedTree") };
  }
);

vi.mock(
  "@renderer/state/actions/loreRecoverOutOfViewPathsFromViewFile",
  () => ({
    loreRecoverOutOfViewPathsFromViewFile: (args: unknown) =>
      recoverThunkMock(args),
  })
);

vi.mock("@renderer/state/actions/ensureOutOfViewAncestorsLoaded", () => ({
  ensureOutOfViewAncestorsLoaded: (args: unknown) =>
    ensureAncestorsThunkMock(args),
}));

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, opts?: { count?: number }) =>
      opts?.count !== undefined ? `${key}:${opts.count}` : key,
  }),
}));

// The real dialog is a whole Redux-connected feature; this file only cares
// that the bar opens/closes it, not what's inside.
const repositoryViewModalProps: { isOpen?: boolean; onClose?: () => void } = {};
vi.mock("@renderer/components/connected/RepositoryViewModalConnected", () => ({
  RepositoryViewModalConnected: (props: {
    isOpen: boolean;
    onClose: () => void;
  }) => {
    repositoryViewModalProps.isOpen = props.isOpen;
    repositoryViewModalProps.onClose = props.onClose;
    return null;
  },
}));

beforeEach(() => {
  selectorValues.hasOutOfView = false;
  selectorValues.hiddenFolderCount = 0;
  selectorValues.filters = { onlyModifiedFiles: false, showOutOfView: false };
  // No view recorded by default: repositoryViewSelector resolves to
  // undefined, so the recovery effect's own tests opt in explicitly.
  selectorValues.repositoryPath = "/repos/lore-view-dialog-test";
  selectorValues.repositoryViewByPath = {};
  selectorValues.hasLoadedTree = true;
  // Decoupled from hasOutOfView here (the real selectors agree in
  // production): tests that only care about the other effect leave this
  // empty so ensureOutOfViewAncestorsLoaded's own assertions stay isolated.
  selectorValues.outOfViewPaths = [];
  dispatchMock.mockReset();
  recoverThunkMock.mockClear();
  ensureAncestorsThunkMock.mockClear();
});

describe("FilesTreeOutOfViewBannerConnected", () => {
  it("renders nothing when nothing is out of view", () => {
    selectorValues.hasOutOfView = false;
    selectorValues.hiddenFolderCount = 0;

    const { container } = render(<FilesTreeOutOfViewBannerConnected />);

    expect(container.firstChild).toBeNull();
  });

  it("shows the hidden-folder count and an edit action", () => {
    selectorValues.hasOutOfView = true;
    selectorValues.hiddenFolderCount = 3;

    render(<FilesTreeOutOfViewBannerConnected />);

    expect(
      screen.getByText("filesTree.outOfView.hiddenFolders:3")
    ).toBeTruthy();
    expect(screen.getByText("filesTree.outOfView.editAction")).toBeTruthy();
  });

  // A view excluding only files has no
  // folder to count, but must still show the toggle — otherwise those
  // files have no way to be revealed or added back to the view.
  it("shows the toggle without a count message or Edit when only files are hidden", () => {
    selectorValues.hasOutOfView = true;
    selectorValues.hiddenFolderCount = 0;

    render(<FilesTreeOutOfViewBannerConnected />);

    expect(screen.queryByText(/hiddenFolders/)).toBeNull();
    expect(screen.queryByText("filesTree.outOfView.editAction")).toBeNull();
    expect(
      screen.getByRole("checkbox", {
        name: "filesTree.filters.show-out-of-view",
      })
    ).toBeTruthy();
  });

  it("opens the switch dialog on Edit", () => {
    selectorValues.hasOutOfView = true;
    selectorValues.hiddenFolderCount = 1;

    render(<FilesTreeOutOfViewBannerConnected />);
    fireEvent.click(screen.getByText("filesTree.outOfView.editAction"));

    expect(repositoryViewModalProps.isOpen).toBe(true);
  });

  it("closes the switch dialog via its own onClose", () => {
    selectorValues.hasOutOfView = true;
    selectorValues.hiddenFolderCount = 1;

    render(<FilesTreeOutOfViewBannerConnected />);
    fireEvent.click(screen.getByText("filesTree.outOfView.editAction"));
    expect(repositoryViewModalProps.isOpen).toBe(true);

    act(() => {
      repositoryViewModalProps.onClose?.();
    });

    expect(repositoryViewModalProps.isOpen).toBe(false);
  });

  it("shows the show-out-of-view checkbox unchecked by default, below a divider", () => {
    selectorValues.hasOutOfView = true;
    selectorValues.hiddenFolderCount = 1;

    render(<FilesTreeOutOfViewBannerConnected />);

    const checkbox = screen.getByRole("checkbox", {
      name: "filesTree.filters.show-out-of-view",
    });
    expect(checkbox.getAttribute("aria-checked")).toBe("false");
  });

  it("reflects showOutOfView: true from the filters slice", () => {
    selectorValues.hasOutOfView = true;
    selectorValues.hiddenFolderCount = 1;
    selectorValues.filters = { onlyModifiedFiles: false, showOutOfView: true };

    render(<FilesTreeOutOfViewBannerConnected />);

    const checkbox = screen.getByRole("checkbox", {
      name: "filesTree.filters.show-out-of-view",
    });
    expect(checkbox.getAttribute("aria-checked")).toBe("true");
  });

  it("dispatches setFilesTreeFilters with showOutOfView flipped, keeping other filters", () => {
    selectorValues.hasOutOfView = true;
    selectorValues.hiddenFolderCount = 1;
    selectorValues.filters = { onlyModifiedFiles: true, showOutOfView: false };

    render(<FilesTreeOutOfViewBannerConnected />);
    fireEvent.click(
      screen.getByRole("checkbox", {
        name: "filesTree.filters.show-out-of-view",
      })
    );

    expect(dispatchMock).toHaveBeenCalledWith(
      setFilesTreeFilters({ onlyModifiedFiles: true, showOutOfView: true })
    );
  });

  // onClick lives on the row container, not the Checkbox, so clicking the
  // row itself (not just the control bubbling up to it) must still toggle.
  it("toggles when clicking the row container directly", () => {
    selectorValues.hasOutOfView = true;
    selectorValues.hiddenFolderCount = 1;
    selectorValues.filters = { onlyModifiedFiles: false, showOutOfView: false };

    render(<FilesTreeOutOfViewBannerConnected />);
    fireEvent.click(screen.getByTestId("out-of-view-toggle-row"));

    expect(dispatchMock).toHaveBeenCalledWith(
      setFilesTreeFilters({ onlyModifiedFiles: false, showOutOfView: true })
    );
  });

  // Regression: Checkbox's `label` prop uses a native <label>, which
  // double-fires a click with this row's onClick (net-zero toggle).
  it("dispatches exactly once when clicking the visible label text", () => {
    selectorValues.hasOutOfView = true;
    selectorValues.hiddenFolderCount = 1;
    selectorValues.filters = { onlyModifiedFiles: false, showOutOfView: false };

    render(<FilesTreeOutOfViewBannerConnected />);
    fireEvent.click(screen.getByText("filesTree.filters.show-out-of-view"));

    expect(dispatchMock).toHaveBeenCalledTimes(1);
    expect(dispatchMock).toHaveBeenCalledWith(
      setFilesTreeFilters({ onlyModifiedFiles: false, showOutOfView: true })
    );
  });

  // ref 25827: outOfViewPaths can be empty or partially wrong even with a
  // genuinely active view. Covers when the .lore/view recovery should
  // (and shouldn't) fire.
  describe("outOfViewPaths recovery", () => {
    const setActiveView = (rules = ["/Content", "/assets", "/docs"]) => {
      selectorValues.repositoryViewByPath = {
        [hashRepositoryPath(selectorValues.repositoryPath as string)]: {
          kind: "custom",
          name: null,
          rules,
        },
      };
    };

    it("dispatches the recovery thunk when a view is active, nothing is known excluded yet, and the tree has loaded", () => {
      selectorValues.hasOutOfView = false;
      setActiveView();
      selectorValues.hasLoadedTree = true;

      render(<FilesTreeOutOfViewBannerConnected />);

      expect(recoverThunkMock).toHaveBeenCalledWith({
        repositoryPath: "/repos/lore-view-dialog-test",
      });
    });

    // Regression: a sporadic real FILTER_EXCLUDE report can populate one
    // path out of several — gating on "outOfViewPaths is non-empty" would
    // read that as "already known" and never correct it.
    it("still dispatches when hasOutOfView is already true from a stale partial report", () => {
      selectorValues.hasOutOfView = true;
      selectorValues.hiddenFolderCount = 1;
      setActiveView();
      selectorValues.hasLoadedTree = true;

      render(<FilesTreeOutOfViewBannerConnected />);

      expect(recoverThunkMock).toHaveBeenCalledWith({
        repositoryPath: "/repos/lore-view-dialog-test",
      });
    });

    it("does not dispatch when no view is active (kind: whole, or no view recorded)", () => {
      selectorValues.hasOutOfView = false;
      selectorValues.repositoryViewByPath = {};
      selectorValues.hasLoadedTree = true;

      render(<FilesTreeOutOfViewBannerConnected />);

      expect(recoverThunkMock).not.toHaveBeenCalled();
    });

    it("does not dispatch until the root tree has loaded", () => {
      selectorValues.hasOutOfView = false;
      setActiveView();
      selectorValues.hasLoadedTree = false;

      render(<FilesTreeOutOfViewBannerConnected />);

      expect(recoverThunkMock).not.toHaveBeenCalled();
    });

    it("does not re-dispatch on a re-render with the same view (one-shot per view)", () => {
      selectorValues.hasOutOfView = false;
      setActiveView();
      selectorValues.hasLoadedTree = true;

      const { rerender } = render(<FilesTreeOutOfViewBannerConnected />);
      expect(recoverThunkMock).toHaveBeenCalledTimes(1);

      rerender(<FilesTreeOutOfViewBannerConnected />);

      expect(recoverThunkMock).toHaveBeenCalledTimes(1);
    });

    it("dispatches again when the view's rules change (switching views)", () => {
      selectorValues.hasOutOfView = false;
      setActiveView(["/Content"]);
      selectorValues.hasLoadedTree = true;

      const { rerender } = render(<FilesTreeOutOfViewBannerConnected />);
      expect(recoverThunkMock).toHaveBeenCalledTimes(1);

      setActiveView(["/Engine"]);
      rerender(<FilesTreeOutOfViewBannerConnected />);

      expect(recoverThunkMock).toHaveBeenCalledTimes(2);
    });

    // Regression: navigating away and back re-runs a fresh, non-dirty
    // status read that can reset outOfViewPaths without the view
    // changing — a memo keyed only on the view would never re-fire.
    it("dispatches again when outOfViewPaths resets to empty without the view changing (navigating away and back)", () => {
      selectorValues.hasOutOfView = false;
      setActiveView();
      selectorValues.hasLoadedTree = true;

      const { rerender } = render(<FilesTreeOutOfViewBannerConnected />);
      expect(recoverThunkMock).toHaveBeenCalledTimes(1);

      // Recovery lands (hasOutOfView: false->true) — a harmless extra
      // call, since hasOutOfView is a dependency, not a gate being bypassed.
      selectorValues.hasOutOfView = true;
      rerender(<FilesTreeOutOfViewBannerConnected />);
      expect(recoverThunkMock).toHaveBeenCalledTimes(2);

      // The transition this test exists to cover: reset without a view change.
      selectorValues.hasOutOfView = false;
      rerender(<FilesTreeOutOfViewBannerConnected />);

      expect(recoverThunkMock).toHaveBeenCalledTimes(3);
    });

    // ref 25827, symmetric direction: switching to "Everything" leaves no
    // rule to re-derive from, so a stale exclusion needs a direct clear.
    describe("clearing a stale report when the view becomes whole", () => {
      const setWholeView = () => {
        selectorValues.repositoryViewByPath = {
          [hashRepositoryPath(selectorValues.repositoryPath as string)]: {
            kind: "whole",
            name: null,
            rules: [],
          },
        };
      };

      it("clears outOfViewPaths when the view is whole but something is still reported excluded", () => {
        selectorValues.hasOutOfView = true;
        selectorValues.hiddenFolderCount = 1;
        setWholeView();

        render(<FilesTreeOutOfViewBannerConnected />);

        expect(dispatchMock).toHaveBeenCalledWith(
          setOutOfViewPaths({
            repositoryPath: "/repos/lore-view-dialog-test",
            outOfViewPaths: [],
          })
        );
      });

      it("does nothing when the view is whole and nothing is reported excluded", () => {
        selectorValues.hasOutOfView = false;
        setWholeView();

        render(<FilesTreeOutOfViewBannerConnected />);

        expect(dispatchMock).not.toHaveBeenCalledWith(
          expect.objectContaining({ type: setOutOfViewPaths.type })
        );
        expect(recoverThunkMock).not.toHaveBeenCalled();
      });

      it("does not re-dispatch the clear on a re-render with the same whole view", () => {
        selectorValues.hasOutOfView = true;
        selectorValues.hiddenFolderCount = 1;
        setWholeView();

        const { rerender } = render(<FilesTreeOutOfViewBannerConnected />);
        expect(dispatchMock).toHaveBeenCalledTimes(1);

        rerender(<FilesTreeOutOfViewBannerConnected />);

        expect(dispatchMock).toHaveBeenCalledTimes(1);
      });
    });
  });

  // The hidden-folder count miscounts a file as a folder until its parent
  // directory has been loaded into the tree.
  describe("eagerly loading out-of-view ancestors for the count", () => {
    it("dispatches when there are out-of-view paths", () => {
      selectorValues.hasOutOfView = true;
      selectorValues.hiddenFolderCount = 1;
      selectorValues.outOfViewPaths = ["src/legacy/old.ts"];

      render(<FilesTreeOutOfViewBannerConnected />);

      expect(ensureAncestorsThunkMock).toHaveBeenCalledWith({
        outOfViewPaths: ["src/legacy/old.ts"],
      });
    });

    it("does not dispatch when there is nothing out of view", () => {
      selectorValues.hasOutOfView = false;
      selectorValues.outOfViewPaths = [];

      render(<FilesTreeOutOfViewBannerConnected />);

      expect(ensureAncestorsThunkMock).not.toHaveBeenCalled();
    });

    it("does not re-dispatch on a re-render with the same out-of-view paths", () => {
      selectorValues.hasOutOfView = true;
      selectorValues.hiddenFolderCount = 1;
      selectorValues.outOfViewPaths = ["src/legacy/old.ts"];

      const { rerender } = render(<FilesTreeOutOfViewBannerConnected />);
      expect(ensureAncestorsThunkMock).toHaveBeenCalledTimes(1);

      rerender(<FilesTreeOutOfViewBannerConnected />);

      expect(ensureAncestorsThunkMock).toHaveBeenCalledTimes(1);
    });

    it("dispatches again when outOfViewPaths changes", () => {
      selectorValues.hasOutOfView = true;
      selectorValues.hiddenFolderCount = 1;
      selectorValues.outOfViewPaths = ["src/legacy/old.ts"];

      const { rerender } = render(<FilesTreeOutOfViewBannerConnected />);
      expect(ensureAncestorsThunkMock).toHaveBeenCalledTimes(1);

      selectorValues.outOfViewPaths = ["src/legacy/old.ts", "docs/old.md"];
      rerender(<FilesTreeOutOfViewBannerConnected />);

      expect(ensureAncestorsThunkMock).toHaveBeenCalledTimes(2);
    });
  });
});
