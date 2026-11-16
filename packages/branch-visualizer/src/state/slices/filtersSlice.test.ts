// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import filtersSlice, { setFilter } from "./filtersSlice";
import { sliceTester } from "../../utils/sliceTester";

import type { IFiltersState } from "./filtersSlice";
import type { SliceTester, Tester } from "../../utils/sliceTester";

const initialState: IFiltersState = {
  showAllPersonalBranches: false,
  shownPersonalBranchOwners: [],
};

describe("filtersSlice", () => {
  let filtersSliceTester: Tester<IFiltersState>;

  beforeAll(() => {
    filtersSliceTester = (sliceTester as SliceTester<IFiltersState>)(
      filtersSlice
    );
  });

  describe("initial state", () => {
    it("Should default to showAllPersonalBranches false and empty owners", () => {
      filtersSliceTester(
        undefined as unknown as IFiltersState,
        { type: "" },
        initialState
      );
    });
  });

  describe("setFilter", () => {
    it("Should set showAllPersonalBranches to true", () => {
      filtersSliceTester(
        initialState,
        setFilter({
          showAllPersonalBranches: true,
          shownPersonalBranchOwners: [],
        }),
        {
          showAllPersonalBranches: true,
          shownPersonalBranchOwners: [],
        }
      );
    });

    it("Should set shownPersonalBranchOwners", () => {
      filtersSliceTester(
        initialState,
        setFilter({
          showAllPersonalBranches: false,
          shownPersonalBranchOwners: ["user-1", "user-2"],
        }),
        {
          showAllPersonalBranches: false,
          shownPersonalBranchOwners: ["user-1", "user-2"],
        }
      );
    });

    it("Should replace entire filter state", () => {
      const previousState: IFiltersState = {
        showAllPersonalBranches: true,
        shownPersonalBranchOwners: ["user-1"],
      };

      filtersSliceTester(
        previousState,
        setFilter({
          showAllPersonalBranches: false,
          shownPersonalBranchOwners: ["user-2", "user-3"],
        }),
        {
          showAllPersonalBranches: false,
          shownPersonalBranchOwners: ["user-2", "user-3"],
        }
      );
    });
  });
});
