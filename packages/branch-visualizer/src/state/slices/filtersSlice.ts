// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { createSlice } from "@reduxjs/toolkit";

import type { IFilterData } from "../../types/platformEvents";
import type { PayloadAction } from "@reduxjs/toolkit";

export interface IFiltersState {
  showAllPersonalBranches: boolean;
  shownPersonalBranchOwners: string[];
}

const initialState: IFiltersState = {
  showAllPersonalBranches: false,
  shownPersonalBranchOwners: [],
};

const filtersSlice = createSlice({
  name: "filtersSlice",
  initialState,
  reducers: {
    setFilter: (state, action: PayloadAction<IFilterData>) => {
      state.showAllPersonalBranches = action.payload.showAllPersonalBranches;
      state.shownPersonalBranchOwners =
        action.payload.shownPersonalBranchOwners;
    },
  },
});

export const { setFilter } = filtersSlice.actions;
export default filtersSlice.reducer;
