// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

export interface IBranch {
  name: string;
  id: string;
  parentId: string;
  latest: string;
  latestRemote: string;
  branchPoint: string;
  category: string;
  createdAt: number;
  createdBy: {
    id: string;
  };
  isCurrent: boolean;
  currentRevisionOverride?: string;
  isArchived?: boolean;
  // Path 3 fixture: emit to LOCAL stream only (simulates "archived on remote
  // by another user, this user still has it locally").
  isRemoteArchived?: boolean;
  // Value the dev BRANCH_INFO mock returns in the `deleted` field. Defaults
  // to false; set true to simulate engine-confirmed remote archive.
  deleted?: boolean;
}

export interface IRevision {
  id: string;
  branchId: string;
  message: string;
  parentIdSelf: string;
  parentIdMerge: string;
  createdAt: number;
  createdBy: {
    id: string;
  };
  number: number;
}

export interface IUser {
  id: string;
  name: string;
}

export const mockBranches: Record<string, IBranch> = {
  "01800000000000000000000000000001": {
    name: "main",
    id: "01800000000000000000000000000001",
    parentId: "",
    category: "",
    latest: "9aacce1b3fcc7779fa0059c927f326854254b43bd5c434b6f975eb6d2a681f88",
    latestRemote:
      "9aacce1b3fcc7779fa0059c927f326854254b43bd5c434b6f975eb6d2a681f88",
    branchPoint: "",
    createdAt: 1760424034000,
    createdBy: {
      id: "01900000000000000000000000000518",
    },
    isCurrent: false,
  },
  // A personal merge bridge off main, deleted after merging back: unlisted, but BRANCH_INFO still answers for it.
  "01800000000000000000000000000011": {
    name: "main-personal",
    id: "01800000000000000000000000000011",
    parentId: "01800000000000000000000000000001",
    category: "personal",
    latest: "788ecf439624acb3c5a24d25dff916c03d5c8edca758bf0cc74fdacb17b89e11",
    latestRemote: "",
    branchPoint:
      "3bacce1b3fcc7779fa0059c927f326854254b43bd5c434b6f975eb6d2a681f3a",
    createdAt: 1760424034000,
    createdBy: {
      id: "01900000000000000000000000000518",
    },
    isCurrent: false,
    isArchived: true,
  },
  "01800000000000000000000000000005": {
    name: "release-38",
    id: "01800000000000000000000000000005",
    parentId: "01800000000000000000000000000001",
    category: "",
    latest: "",
    latestRemote:
      "aff090199ab757679bd5e6351f695704787d3d87a710c74524e76c8af50dc8c7",
    branchPoint:
      "c6714cd2ce069c9140bea9a7d6b0a537831b9afe47c47ea36821d46d5fdcfff5",
    createdAt: 1760424325000,
    createdBy: {
      id: "01900000000000000000000000000514",
    },
    isCurrent: false,
  },
  "67e1e1e5504e7643ad12aba79e8974ac": {
    name: "release-38-empty",
    id: "67e1e1e5504e7643ad12aba79e8974ac",
    parentId: "01800000000000000000000000000005",
    category: "",
    latest: "1d267a3dbf20498018ac99c0e78593a4504b783e823a6df02044323f18853936",
    latestRemote:
      "1d267a3dbf20498018ac99c0e78593a4504b783e823a6df02044323f18853936",
    branchPoint:
      "1d267a3dbf20498018ac99c0e78593a4504b783e823a6df02044323f18853936",
    createdAt: 1760424925000,
    createdBy: {
      id: "01900000000000000000000000000514",
    },
    isCurrent: false,
  },
  "01800000000000000000000000000003": {
    name: "monster-branch",
    id: "01800000000000000000000000000003",
    parentId: "01800000000000000000000000000004",
    category: "personal",
    latest: "6cab686e8dd4e848c8da2ff01b7e67b82b8d48daed103c40fcac9de5040f7ba1",
    latestRemote:
      "6cab686e8dd4e848c8da2ff01b7e67b82b8d48daed103c40fcac9de5040f7ba1",
    branchPoint:
      "57eaae79c27694f9f878b272e6781fa4fe141af3485de7cf66304a020765063a",
    createdAt: 1760605480000,
    createdBy: {
      id: "01900000000000000000000000000515",
    },
    isCurrent: false,
  },
  "01800000000000000000000000000002": {
    name: "dev",
    id: "01800000000000000000000000000002",
    parentId: "01800000000000000000000000000001",
    category: "",
    latest: "458ecf439624acb3c5a24d25dff916c03d5c8edca758bf0cc74fdacb17b89e83",
    latestRemote:
      "458ecf439624acb3c5a24d25dff916c03d5c8edca758bf0cc74fdacb17b89e83",
    branchPoint:
      "44eb78aa32601923c8691689c00a23ee5e878c78dd56408fbc9f92a711c0819f",
    createdAt: 1760424700000,
    createdBy: {
      id: "01900000000000000000000000000514",
    },
    isCurrent: false,
  },
  "0199e1f01a837be3a5e8d84d2f9d6a6e": {
    name: "dev-no-commit",
    id: "0199e1f01a837be3a5e8d84d2f9d6a6e",
    parentId: "01800000000000000000000000000002",
    category: "",
    latest: "14a8062ab3d36305db1846b5b1fec7d2761d3de46209fa298ed6bc461bac08c5",
    latestRemote:
      "14a8062ab3d36305db1846b5b1fec7d2761d3de46209fa298ed6bc461bac08c5",
    branchPoint:
      "14a8062ab3d36305db1846b5b1fec7d2761d3de46209fa298ed6bc461bac08c5",
    createdAt: 1760425033000,
    createdBy: {
      id: "01900000000000000000000000000514",
    },
    isCurrent: false,
  },
  "01800000000000000000000000000004": {
    name: "unpushed",
    id: "01800000000000000000000000000004",
    parentId: "0199e1f01a837be3a5e8d84d2f9d6a6e",
    category: "",
    latest: "a33aae79c27694f9f878b272e6781fa4fe731af3485de7cf66304a020765077b",
    latestRemote: "",
    branchPoint:
      "458ecf439624acb3c5a24d25dff916c03d5c8edca758bf0cc74fdacb17b89e83",
    createdAt: 1760503434000,
    createdBy: {
      id: "01900000000000000000000000000515",
    },
    isCurrent: false,
  },
  "7453e69c69527720a20046a2842fdc50": {
    name: "dev-personal",
    id: "7453e69c69527720a20046a2842fdc50",
    parentId: "01800000000000000000000000000002",
    category: "personal",
    latest: "2feb686e8dd4e848c8da2ff01b7e67b82b8d48daed103c40fcac9de5040f7aa7",
    latestRemote:
      "2feb686e8dd4e848c8da2ff01b7e67b82b8d48daed103c40fcac9de5040f7aa7",
    branchPoint:
      "14a8062ab3d36305db1846b5b1fec7d2761d3de46209fa298ed6bc461bac08c5",
    createdAt: 1760605450000,
    createdBy: {
      id: "01900000000000000000000000000515",
    },
    isCurrent: false,
  },
  "01a0000000000000000000000000aa01": {
    name: "feature-x",
    id: "01a0000000000000000000000000aa01",
    parentId: "01800000000000000000000000000002",
    category: "default",
    latest: "01b0000000000000000000000000aa02",
    latestRemote: "01b0000000000000000000000000aa02",
    branchPoint:
      "458ecf439624acb3c5a24d25dff916c03d5c8edca758bf0cc74fdacb17b89e83",
    createdAt: 1760600000000,
    createdBy: {
      id: "01900000000000000000000000000514",
    },
    isCurrent: true,
    currentRevisionOverride: "01b0000000000000000000000000aa02",
    isRemoteArchived: true,
    deleted: true,
  },
  "01a0000000000000000000000000bb01": {
    name: "feature-y",
    id: "01a0000000000000000000000000bb01",
    parentId: "01800000000000000000000000000002",
    category: "default",
    latest: "01b0000000000000000000000000bb02",
    latestRemote: "01b0000000000000000000000000bb02",
    branchPoint:
      "44eb78aa32601923c8691689c00a23ee5e878c78dd56408fbc9f92a711c0819f",
    createdAt: 1760601000000,
    createdBy: {
      id: "01900000000000000000000000000514",
    },
    isCurrent: false,
    isArchived: true,
  },
  "01a0000000000000000000000000dd01": {
    name: "archive-me",
    id: "01a0000000000000000000000000dd01",
    parentId: "01800000000000000000000000000002",
    category: "default",
    latest: "01c0000000000000000000000000dd02",
    latestRemote: "01c0000000000000000000000000dd02",
    branchPoint:
      "14a8062ab3d36305db1846b5b1fec7d2761d3de46209fa298ed6bc461bac08c5",
    createdAt: 1760603000000,
    createdBy: {
      id: "01900000000000000000000000000514",
    },
    isCurrent: false,
  },
  "01a0000000000000000000000000ee01": {
    name: "feature-remote-archived",
    id: "01a0000000000000000000000000ee01",
    parentId: "01800000000000000000000000000002",
    category: "default",
    latest: "01b0000000000000000000000000ee02",
    latestRemote: "01b0000000000000000000000000ee02",
    branchPoint:
      "458ecf439624acb3c5a24d25dff916c03d5c8edca758bf0cc74fdacb17b89e83",
    createdAt: 1760602000000,
    createdBy: {
      id: "01900000000000000000000000000514",
    },
    isCurrent: false,
    isRemoteArchived: true,
    deleted: true,
  },
  // Linear chain length 2: linear-chain-A → linear-chain-B → linear-chain-C.
  "01a0000000000000000000000000c001": {
    name: "linear-chain-A",
    id: "01a0000000000000000000000000c001",
    parentId: "01800000000000000000000000000002",
    category: "default",
    latest: "01c0000000000000000000000000c01a",
    latestRemote: "01c0000000000000000000000000c01a",
    branchPoint:
      "14a8062ab3d36305db1846b5b1fec7d2761d3de46209fa298ed6bc461bac08c5",
    createdAt: 1760610000000,
    createdBy: {
      id: "01900000000000000000000000000514",
    },
    isCurrent: false,
    isArchived: true,
  },
  "01a0000000000000000000000000c002": {
    name: "linear-chain-B",
    id: "01a0000000000000000000000000c002",
    parentId: "01a0000000000000000000000000c001",
    category: "default",
    latest: "01c0000000000000000000000000c02a",
    latestRemote: "01c0000000000000000000000000c02a",
    branchPoint: "01c0000000000000000000000000c01a",
    createdAt: 1760610100000,
    createdBy: {
      id: "01900000000000000000000000000514",
    },
    isCurrent: false,
    isArchived: true,
  },
  "01a0000000000000000000000000c003": {
    name: "linear-chain-C",
    id: "01a0000000000000000000000000c003",
    parentId: "01a0000000000000000000000000c002",
    category: "default",
    latest: "01c0000000000000000000000000c03a",
    latestRemote: "01c0000000000000000000000000c03a",
    branchPoint: "01c0000000000000000000000000c02a",
    createdAt: 1760610200000,
    createdBy: {
      id: "01900000000000000000000000000514",
    },
    isCurrent: false,
  },
  // Tree chain: tree-A forks into tree-B1 and tree-B2, each with an active leaf.
  "01a0000000000000000000000000d001": {
    name: "tree-A",
    id: "01a0000000000000000000000000d001",
    parentId: "01800000000000000000000000000002",
    category: "default",
    latest: "01c0000000000000000000000000d01a",
    latestRemote: "01c0000000000000000000000000d01a",
    branchPoint:
      "9d2b484907cfd6976d1ab55180fd11fc1c08c32be43fdadca2ab0a77bb45bad5",
    createdAt: 1760611000000,
    createdBy: {
      id: "01900000000000000000000000000514",
    },
    isCurrent: false,
    isArchived: true,
  },
  "01a0000000000000000000000000d002": {
    name: "tree-B1",
    id: "01a0000000000000000000000000d002",
    parentId: "01a0000000000000000000000000d001",
    category: "default",
    latest: "01c0000000000000000000000000d02a",
    latestRemote: "01c0000000000000000000000000d02a",
    branchPoint: "01c0000000000000000000000000d01a",
    createdAt: 1760611100000,
    createdBy: {
      id: "01900000000000000000000000000514",
    },
    isCurrent: false,
    isArchived: true,
  },
  "01a0000000000000000000000000d003": {
    name: "tree-B2",
    id: "01a0000000000000000000000000d003",
    parentId: "01a0000000000000000000000000d001",
    category: "default",
    latest: "01c0000000000000000000000000d03a",
    latestRemote: "01c0000000000000000000000000d03a",
    branchPoint: "01c0000000000000000000000000d01a",
    createdAt: 1760611200000,
    createdBy: {
      id: "01900000000000000000000000000515",
    },
    isCurrent: false,
    isArchived: true,
  },
  "01a0000000000000000000000000d004": {
    name: "tree-C1",
    id: "01a0000000000000000000000000d004",
    parentId: "01a0000000000000000000000000d002",
    category: "default",
    latest: "01c0000000000000000000000000d04a",
    latestRemote: "01c0000000000000000000000000d04a",
    branchPoint: "01c0000000000000000000000000d02a",
    createdAt: 1760611300000,
    createdBy: {
      id: "01900000000000000000000000000514",
    },
    isCurrent: false,
  },
  "01a0000000000000000000000000d005": {
    name: "tree-C2",
    id: "01a0000000000000000000000000d005",
    parentId: "01a0000000000000000000000000d003",
    category: "default",
    latest: "01c0000000000000000000000000d05a",
    latestRemote: "01c0000000000000000000000000d05a",
    branchPoint: "01c0000000000000000000000000d03a",
    createdAt: 1760611400000,
    createdBy: {
      id: "01900000000000000000000000000515",
    },
    isCurrent: false,
  },
  // Sibling pair sharing one branchPoint on dev; each has its own active leaf.
  "01a0000000000000000000000000f001": {
    name: "sibling-pair-a",
    id: "01a0000000000000000000000000f001",
    parentId: "01800000000000000000000000000002",
    category: "default",
    latest: "01c0000000000000000000000000f01a",
    latestRemote: "01c0000000000000000000000000f01a",
    branchPoint:
      "f4ad2c3f9952c87afb452f1fcef5affea6fb0f07211f4536960d6dea07e42042",
    createdAt: 1760612000000,
    createdBy: {
      id: "01900000000000000000000000000514",
    },
    isCurrent: false,
    isArchived: true,
  },
  "01a0000000000000000000000000f002": {
    name: "sibling-pair-b",
    id: "01a0000000000000000000000000f002",
    parentId: "01800000000000000000000000000002",
    category: "default",
    latest: "01c0000000000000000000000000f02a",
    latestRemote: "01c0000000000000000000000000f02a",
    branchPoint:
      "f4ad2c3f9952c87afb452f1fcef5affea6fb0f07211f4536960d6dea07e42042",
    createdAt: 1760612100000,
    createdBy: {
      id: "01900000000000000000000000000514",
    },
    isCurrent: false,
    isArchived: true,
  },
  "01a0000000000000000000000000f003": {
    name: "sibling-leaf-a",
    id: "01a0000000000000000000000000f003",
    parentId: "01a0000000000000000000000000f001",
    category: "default",
    latest: "01c0000000000000000000000000f03a",
    latestRemote: "01c0000000000000000000000000f03a",
    branchPoint: "01c0000000000000000000000000f01a",
    createdAt: 1760612200000,
    createdBy: {
      id: "01900000000000000000000000000514",
    },
    isCurrent: false,
  },
  "01a0000000000000000000000000f004": {
    name: "sibling-leaf-b",
    id: "01a0000000000000000000000000f004",
    parentId: "01a0000000000000000000000000f002",
    category: "default",
    latest: "01c0000000000000000000000000f04a",
    latestRemote: "01c0000000000000000000000000f04a",
    branchPoint: "01c0000000000000000000000000f02a",
    createdAt: 1760612300000,
    createdBy: {
      id: "01900000000000000000000000000515",
    },
    isCurrent: false,
  },
  // Synced-in-middle: dev → A → B (synced) → C → D.
  "01a0000000000000000000000000mm01": {
    name: "synced-mid-A",
    id: "01a0000000000000000000000000mm01",
    parentId: "01800000000000000000000000000002",
    category: "default",
    latest: "01c0000000000000000000000000m01a",
    latestRemote: "01c0000000000000000000000000m01a",
    branchPoint:
      "14a8062ab3d36305db1846b5b1fec7d2761d3de46209fa298ed6bc461bac08c5",
    createdAt: 1760620000000,
    createdBy: {
      id: "01900000000000000000000000000514",
    },
    isCurrent: false,
    isArchived: true,
  },
  "01a0000000000000000000000000mm02": {
    name: "synced-mid-B",
    id: "01a0000000000000000000000000mm02",
    parentId: "01a0000000000000000000000000mm01",
    category: "default",
    latest: "01c0000000000000000000000000m02a",
    latestRemote: "01c0000000000000000000000000m02a",
    branchPoint: "01c0000000000000000000000000m01a",
    createdAt: 1760620100000,
    createdBy: {
      id: "01900000000000000000000000000514",
    },
    isCurrent: true,
    currentRevisionOverride: "01c0000000000000000000000000m02a",
    isArchived: true,
  },
  "01a0000000000000000000000000mm03": {
    name: "synced-mid-C",
    id: "01a0000000000000000000000000mm03",
    parentId: "01a0000000000000000000000000mm02",
    category: "default",
    latest: "01c0000000000000000000000000m03a",
    latestRemote: "01c0000000000000000000000000m03a",
    branchPoint: "01c0000000000000000000000000m02a",
    createdAt: 1760620200000,
    createdBy: {
      id: "01900000000000000000000000000514",
    },
    isCurrent: false,
    isArchived: true,
  },
  "01a0000000000000000000000000mm04": {
    name: "synced-mid-D",
    id: "01a0000000000000000000000000mm04",
    parentId: "01a0000000000000000000000000mm03",
    category: "default",
    latest: "01c0000000000000000000000000m04a",
    latestRemote: "01c0000000000000000000000000m04a",
    branchPoint: "01c0000000000000000000000000m03a",
    createdAt: 1760620300000,
    createdBy: {
      id: "01900000000000000000000000000515",
    },
    isCurrent: false,
  },
};

export const mockRevisions: Record<string, IRevision> = {
  "9aacce1b3fcc7779fa0059c927f326854254b43bd5c434b6f975eb6d2a681f88": {
    id: "9aacce1b3fcc7779fa0059c927f326854254b43bd5c434b6f975eb6d2a681f88",
    branchId: "01800000000000000000000000000001",
    message: "MMerged dev into main",
    parentIdSelf:
      "3bacce1b3fcc7779fa0059c927f326854254b43bd5c434b6f975eb6d2a681f3a",
    parentIdMerge:
      "123ecf439624acb3c5a24d25dff916c03d5c8edca758bf0cc74fdacb17b89b65",
    createdAt: 1760424890000,
    createdBy: {
      id: "01900000000000000000000000000514",
    },
    number: 10,
  },
  "3bacce1b3fcc7779fa0059c927f326854254b43bd5c434b6f975eb6d2a681f3a": {
    id: "3bacce1b3fcc7779fa0059c927f326854254b43bd5c434b6f975eb6d2a681f3a",
    branchId: "01800000000000000000000000000001",
    message: "Moved plant.",
    parentIdSelf:
      "44eb78aa32601923c8691689c00a23ee5e878c78dd56408fbc9f92a711c0819f",
    parentIdMerge: "",
    createdAt: 1760424180000,
    createdBy: {
      id: "01900000000000000000000000000514",
    },
    number: 5,
  },
  "44eb78aa32601923c8691689c00a23ee5e878c78dd56408fbc9f92a711c0819f": {
    id: "44eb78aa32601923c8691689c00a23ee5e878c78dd56408fbc9f92a711c0819f",
    branchId: "01800000000000000000000000000001",
    message: "Added lamp.",
    parentIdSelf:
      "c6714cd2ce069c9140bea9a7d6b0a537831b9afe47c47ea36821d46d5fdcfff5",
    parentIdMerge: "",
    createdAt: 1760424155000,
    createdBy: {
      id: "01900000000000000000000000000514",
    },
    number: 3,
  },
  c6714cd2ce069c9140bea9a7d6b0a537831b9afe47c47ea36821d46d5fdcfff5: {
    id: "c6714cd2ce069c9140bea9a7d6b0a537831b9afe47c47ea36821d46d5fdcfff5",
    branchId: "01800000000000000000000000000001",
    message: "Added cabinet.",
    parentIdSelf:
      "1fcae0f14ddc3eb834789fb26caef47b07c6e5725c78529b23a48f7d934de201",
    parentIdMerge: "",
    createdAt: 1760424123000,
    createdBy: {
      id: "01900000000000000000000000000514",
    },
    number: 2,
  },
  "1fcae0f14ddc3eb834789fb26caef47b07c6e5725c78529b23a48f7d934de201": {
    id: "1fcae0f14ddc3eb834789fb26caef47b07c6e5725c78529b23a48f7d934de201",
    branchId: "01800000000000000000000000000001",
    message: "Initial snapshot",
    parentIdSelf:
      "0000000000000000000000000000000000000000000000000000000000000000",
    parentIdMerge:
      "0000000000000000000000000000000000000000000000000000000000000000",
    createdAt: 1760424063000,
    createdBy: {
      id: "01900000000000000000000000000518",
    },
    number: 1,
  },
  aff090199ab757679bd5e6351f695704787d3d87a710c74524e76c8af50dc8c7: {
    id: "aff090199ab757679bd5e6351f695704787d3d87a710c74524e76c8af50dc8c7",
    branchId: "01800000000000000000000000000005",
    message: "Added office chair.",
    parentIdSelf:
      "1d267a3dbf20498018ac99c0e78593a4504b783e823a6df02044323f18853936",
    parentIdMerge: "",
    createdAt: 1760424513000,
    createdBy: {
      id: "01900000000000000000000000000514",
    },
    number: 4,
  },
  "1d267a3dbf20498018ac99c0e78593a4504b783e823a6df02044323f18853936": {
    id: "1d267a3dbf20498018ac99c0e78593a4504b783e823a6df02044323f18853936",
    branchId: "01800000000000000000000000000005",
    message: "Added desk.",
    parentIdSelf:
      "c6714cd2ce069c9140bea9a7d6b0a537831b9afe47c47ea36821d46d5fdcfff5",
    parentIdMerge: "",
    createdAt: 1760424472000,
    createdBy: {
      id: "01900000000000000000000000000514",
    },
    number: 3,
  },
  "123ecf439624acb3c5a24d25dff916c03d5c8edca758bf0cc74fdacb17b89b65": {
    id: "123ecf439624acb3c5a24d25dff916c03d5c8edca758bf0cc74fdacb17b89b65",
    branchId: "01800000000000000000000000000011",
    message: "Extra commit on main personal branch",
    parentIdSelf:
      "788ecf439624acb3c5a24d25dff916c03d5c8edca758bf0cc74fdacb17b89e11",
    parentIdMerge:
      "aff090199ab757679bd5e6351f695704787d3d87a710c74524e76c8af50dc8c7",
    createdAt: 1760424835000,
    createdBy: {
      id: "01900000000000000000000000000514",
    },
    number: 9,
  },
  "788ecf439624acb3c5a24d25dff916c03d5c8edca758bf0cc74fdacb17b89e11": {
    id: "788ecf439624acb3c5a24d25dff916c03d5c8edca758bf0cc74fdacb17b89e11",
    branchId: "01800000000000000000000000000011",
    message: "Merged dev into main personal branch",
    parentIdSelf:
      "3bacce1b3fcc7779fa0059c927f326854254b43bd5c434b6f975eb6d2a681f3a",
    parentIdMerge:
      "458ecf439624acb3c5a24d25dff916c03d5c8edca758bf0cc74fdacb17b89e83",
    createdAt: 1760424835000,
    createdBy: {
      id: "01900000000000000000000000000514",
    },
    number: 8,
  },
  "458ecf439624acb3c5a24d25dff916c03d5c8edca758bf0cc74fdacb17b89e83": {
    id: "458ecf439624acb3c5a24d25dff916c03d5c8edca758bf0cc74fdacb17b89e83",
    branchId: "01800000000000000000000000000002",
    message: "Added pink tree.",
    parentIdSelf:
      "14a8062ab3d36305db1846b5b1fec7d2761d3de46209fa298ed6bc461bac08c5",
    // Cross-merge from the archived leaf — triggers detection.
    parentIdMerge: "01b0000000000000000000000000aa02",
    createdAt: 1760424834000,
    createdBy: {
      id: "01900000000000000000000000000514",
    },
    number: 7,
  },
  "14a8062ab3d36305db1846b5b1fec7d2761d3de46209fa298ed6bc461bac08c5": {
    id: "14a8062ab3d36305db1846b5b1fec7d2761d3de46209fa298ed6bc461bac08c5",
    branchId: "01800000000000000000000000000002",
    message: "Added yellow tree.",
    parentIdSelf:
      "9d2b484907cfd6976d1ab55180fd11fc1c08c32be43fdadca2ab0a77bb45bad5",
    parentIdMerge: "",
    createdAt: 1760424813000,
    createdBy: {
      id: "01900000000000000000000000000516",
    },
    number: 6,
  },
  "9d2b484907cfd6976d1ab55180fd11fc1c08c32be43fdadca2ab0a77bb45bad5": {
    id: "9d2b484907cfd6976d1ab55180fd11fc1c08c32be43fdadca2ab0a77bb45bad5",
    branchId: "01800000000000000000000000000002",
    message: "Added orange tree.",
    parentIdSelf:
      "f4ad2c3f9952c87afb452f1fcef5affea6fb0f07211f4536960d6dea07e42042",
    parentIdMerge: "",
    createdAt: 1760424792000,
    createdBy: {
      id: "01900000000000000000000000000516",
    },
    number: 5,
  },
  f4ad2c3f9952c87afb452f1fcef5affea6fb0f07211f4536960d6dea07e42042: {
    id: "f4ad2c3f9952c87afb452f1fcef5affea6fb0f07211f4536960d6dea07e42042",
    branchId: "01800000000000000000000000000002",
    message: "Added green tree.",
    parentIdSelf:
      "44eb78aa32601923c8691689c00a23ee5e878c78dd56408fbc9f92a711c0819f",
    parentIdMerge: "",
    createdAt: 1760424771000,
    createdBy: {
      id: "01900000000000000000000000000514",
    },
    number: 4,
  },
  "57eaae79c27694f9f878b272e6781fa4fe731af3485de7cf66304a020765063a": {
    id: "57eaae79c27694f9f878b272e6781fa4fe731af3485de7cf66304a020765063a",
    branchId: "01800000000000000000000000000004",
    message: "Updated documentation.",
    parentIdSelf:
      "57eaae79c27694f9f878b272e6781fa4fe141af3485de7cf66304a020765063a",
    parentIdMerge: "",
    createdAt: 1760605455000,
    createdBy: {
      id: "01900000000000000000000000000515",
    },
    number: 10,
  },
  a33aae79c27694f9f878b272e6781fa4fe731af3485de7cf66304a020765077b: {
    id: "a33aae79c27694f9f878b272e6781fa4fe731af3485de7cf66304a020765077b",
    branchId: "01800000000000000000000000000004",
    message: "Updated documentation.",
    parentIdSelf:
      "57eaae79c27694f9f878b272e6781fa4fe731af3485de7cf66304a020765063a",
    parentIdMerge: "",
    createdAt: 1760605457000,
    createdBy: {
      id: "01900000000000000000000000000515",
    },
    number: 11,
  },
  "57eaae79c27694f9f878b272e6781fa4fe141af3485de7cf66304a020765063a": {
    id: "57eaae79c27694f9f878b272e6781fa4fe141af3485de7cf66304a020765063a",
    branchId: "01800000000000000000000000000004",
    message: "Updated documentation.",
    parentIdSelf:
      "4dab686e8dd4e848c8da2ff01b7e99b82b8d48daed103c40fcac9de5040f7bd5",
    parentIdMerge: "",
    createdAt: 1760503478000,
    createdBy: {
      id: "01900000000000000000000000000515",
    },
    number: 9,
  },
  "4dab686e8dd4e848c8da2ff01b7e99b82b8d48daed103c40fcac9de5040f7bd5": {
    id: "4dab686e8dd4e848c8da2ff01b7e99b82b8d48daed103c40fcac9de5040f7bd5",
    branchId: "01800000000000000000000000000004",
    message: "Added documentation.",
    parentIdSelf:
      "458ecf439624acb3c5a24d25dff916c03d5c8edca758bf0cc74fdacb17b89e83",
    parentIdMerge: "",
    createdAt: 1760503459000,
    createdBy: {
      id: "01900000000000000000000000000515",
    },
    number: 8,
  },
  "4dab686e8dd4e848c8da2f641b7e99b82b8d48daed103c40fcac9de5040f7bd5": {
    id: "4dab686e8dd4e848c8da2f641b7e99b82b8d48daed103c40fcac9de5040f7bd5",
    branchId: "01800000000000000000000000000004",
    message: "Added documentation.",
    parentIdSelf:
      "a33aae79c27694f9f878b272e6781fa4fe731af3485de7cf66304a020765077b",
    parentIdMerge:
      "6cab686e8dd4e848c8da2ff01b7e67b82b8d48daed103c40fcac9de5040f7ba1",
    createdAt: 1760605465000,
    createdBy: {
      id: "01900000000000000000000000000515",
    },
    number: 17,
  },
  "6cab686e8dd4e848c8da2ff01b7e67b82b8d48daed103c40fcac9de5040f7ba1": {
    id: "6cab686e8dd4e848c8da2ff01b7e67b82b8d48daed103c40fcac9de5040f7ba1",
    branchId: "01800000000000000000000000000003",
    message: "Added documentation.",
    parentIdSelf:
      "4dab686e8dd4e848c8da2ff56b7e67b82b8d48daed103c40fcac9de5040f7bd5",
    parentIdMerge:
      "a33aae79c27694f9f878b272e6781fa4fe731af3485de7cf66304a020765077b",
    createdAt: 1760605460000,
    createdBy: {
      id: "01900000000000000000000000000515",
    },
    number: 16,
  },
  "4dab686e8dd4e848c8da2ff56b7e67b82b8d48daed103c40fcac9de5040f7bd5": {
    id: "4dab686e8dd4e848c8da2ff56b7e67b82b8d48daed103c40fcac9de5040f7bd5",
    branchId: "01800000000000000000000000000003",
    message: "Added documentation.",
    parentIdSelf:
      "4dab686e8dd4e848c8da2ff01b7e67b82b8d48daed103c40fcac9de5040a7bd5",
    parentIdMerge: "",
    createdAt: 1760605459000,
    createdBy: {
      id: "01900000000000000000000000000515",
    },
    number: 15,
  },
  "4dab686e8dd4e848c8da2ff01b7e67b82b8d48daed103c40fcac9de5040a7bd5": {
    id: "4dab686e8dd4e848c8da2ff01b7e67b82b8d48daed103c40fcac9de5040a7bd5",
    branchId: "01800000000000000000000000000003",
    message: "Added documentation.",
    parentIdSelf:
      "4dab686e8dd4e848c8cb2ff01b7e67b82b8d48daed103c40fcac9de5040a7bd5",
    parentIdMerge: "",
    createdAt: 1760605458000,
    createdBy: {
      id: "01900000000000000000000000000515",
    },
    number: 14,
  },
  "4dab686e8dd4e848c8cb2ff01b7e67b82b8d48daed103c40fcac9de5040a7bd5": {
    id: "4dab686e8dd4e848c8cb2ff01b7e67b82b8d48daed103c40fcac9de5040a7bd5",
    branchId: "01800000000000000000000000000003",
    message: "Added documentation.",
    parentIdSelf:
      "4dab686e8dd4e128c8cb2ff01b7e67b82b8d48daed103c40fcac9de5040a7bd5",
    parentIdMerge:
      "57eaae79c27694f9f878b272e6781fa4fe731af3485de7cf66304a020765063a",
    createdAt: 1760605457000,
    createdBy: {
      id: "01900000000000000000000000000515",
    },
    number: 13,
  },
  "4dab686e8dd4e128c8cb2ff01b7e67b82b8d48daed103c40fcac9de5040a7bd5": {
    id: "4dab686e8dd4e128c8cb2ff01b7e67b82b8d48daed103c40fcac9de5040a7bd5",
    branchId: "01800000000000000000000000000003",
    message: "Added documentation.",
    parentIdSelf:
      "4dab686e8dd4e128c8cb2ff01b7e67b82b8d48d12d103c40fcac9de5040a7bd5",
    parentIdMerge: "",
    createdAt: 1760605451000,
    createdBy: {
      id: "01900000000000000000000000000515",
    },
    number: 12,
  },
  "4dab686e8dd4e128c8cb2ff01b7e67b82b8d48d12d103c40fcac9de5040a7bd5": {
    id: "4dab686e8dd4e128c8cb2ff01b7e67b82b8d48d12d103c40fcac9de5040a7bd5",
    branchId: "01800000000000000000000000000003",
    message: "Added documentation.",
    parentIdSelf:
      "4dab246e8dd4e848c8da2ff01b7e67b82b8d48daed103c40fcac9de5040f7bd5",
    parentIdMerge: "",
    createdAt: 1760605450000,
    createdBy: {
      id: "01900000000000000000000000000515",
    },
    number: 11,
  },
  "4dab246e8dd4e848c8da2ff01b7e67b82b8d48daed103c40fcac9de5040f7bd5": {
    id: "4dab246e8dd4e848c8da2ff01b7e67b82b8d48daed103c40fcac9de5040f7bd5",
    branchId: "01800000000000000000000000000003",
    message: "Added documentation.",
    parentIdSelf:
      "57eaae79c27694f9f878b272e6781fa4fe141af3485de7cf66304a020765063a",
    parentIdMerge: "",
    createdAt: 1760505459000,
    createdBy: {
      id: "01900000000000000000000000000515",
    },
    number: 10,
  },
  "2feb686e8dd4e848c8da2ff01b7e67b82b8d48daed103c40fcac9de5040f7aa7": {
    id: "2feb686e8dd4e848c8da2ff01b7e67b82b8d48daed103c40fcac9de5040f7aa7",
    branchId: "7453e69c69527720a20046a2842fdc50",
    message: "Added documentation.",
    parentIdSelf:
      "14a8062ab3d36305db1846b5b1fec7d2761d3de46209fa298ed6bc461bac08c5",
    parentIdMerge: "",
    createdAt: 1760505470000,
    createdBy: {
      id: "01900000000000000000000000000515",
    },
    number: 7,
  },
  "01b0000000000000000000000000aa02": {
    id: "01b0000000000000000000000000aa02",
    branchId: "01a0000000000000000000000000aa01",
    message: "Archived leaf revision.",
    parentIdSelf:
      "458ecf439624acb3c5a24d25dff916c03d5c8edca758bf0cc74fdacb17b89e83",
    parentIdMerge: "",
    createdAt: 1760600100000,
    createdBy: {
      id: "01900000000000000000000000000514",
    },
    number: 20,
  },
  "01b0000000000000000000000000bb02": {
    id: "01b0000000000000000000000000bb02",
    branchId: "01a0000000000000000000000000bb01",
    message: "Archived intermediate revision.",
    parentIdSelf:
      "44eb78aa32601923c8691689c00a23ee5e878c78dd56408fbc9f92a711c0819f",
    parentIdMerge: "",
    createdAt: 1760601100000,
    createdBy: {
      id: "01900000000000000000000000000514",
    },
    number: 21,
  },
  "01c0000000000000000000000000dd02": {
    id: "01c0000000000000000000000000dd02",
    branchId: "01a0000000000000000000000000dd01",
    message: "Demo branch awaiting manual archive.",
    parentIdSelf:
      "14a8062ab3d36305db1846b5b1fec7d2761d3de46209fa298ed6bc461bac08c5",
    parentIdMerge: "",
    createdAt: 1760603100000,
    createdBy: {
      id: "01900000000000000000000000000514",
    },
    number: 22,
  },
  "01b0000000000000000000000000ee02": {
    id: "01b0000000000000000000000000ee02",
    branchId: "01a0000000000000000000000000ee01",
    message: "Remote-archived leaf revision.",
    parentIdSelf:
      "458ecf439624acb3c5a24d25dff916c03d5c8edca758bf0cc74fdacb17b89e83",
    parentIdMerge: "",
    createdAt: 1760602100000,
    createdBy: {
      id: "01900000000000000000000000000514",
    },
    number: 23,
  },
  // Linear-chain revisions — parentIdSelf chain surfaces both archives via Path 2.
  "01c0000000000000000000000000c01a": {
    id: "01c0000000000000000000000000c01a",
    branchId: "01a0000000000000000000000000c001",
    message: "Linear chain A — pre-archive snapshot.",
    parentIdSelf:
      "14a8062ab3d36305db1846b5b1fec7d2761d3de46209fa298ed6bc461bac08c5",
    parentIdMerge: "",
    createdAt: 1760610050000,
    createdBy: {
      id: "01900000000000000000000000000514",
    },
    number: 30,
  },
  "01c0000000000000000000000000c02a": {
    id: "01c0000000000000000000000000c02a",
    branchId: "01a0000000000000000000000000c002",
    message: "Linear chain B — derived from A.",
    parentIdSelf: "01c0000000000000000000000000c01a",
    parentIdMerge: "",
    createdAt: 1760610150000,
    createdBy: {
      id: "01900000000000000000000000000514",
    },
    number: 31,
  },
  "01c0000000000000000000000000c03a": {
    id: "01c0000000000000000000000000c03a",
    branchId: "01a0000000000000000000000000c003",
    message: "Linear chain C — active descendant of B.",
    parentIdSelf: "01c0000000000000000000000000c02a",
    parentIdMerge: "",
    createdAt: 1760610250000,
    createdBy: {
      id: "01900000000000000000000000000514",
    },
    number: 32,
  },
  // Tree-chain revisions — B1 and B2 share A's tip as their branchPoint.
  "01c0000000000000000000000000d01a": {
    id: "01c0000000000000000000000000d01a",
    branchId: "01a0000000000000000000000000d001",
    message: "Tree A — pre-fork snapshot.",
    parentIdSelf:
      "9d2b484907cfd6976d1ab55180fd11fc1c08c32be43fdadca2ab0a77bb45bad5",
    parentIdMerge: "",
    createdAt: 1760611050000,
    createdBy: {
      id: "01900000000000000000000000000514",
    },
    number: 40,
  },
  "01c0000000000000000000000000d02a": {
    id: "01c0000000000000000000000000d02a",
    branchId: "01a0000000000000000000000000d002",
    message: "Tree B1 — first fork off A.",
    parentIdSelf: "01c0000000000000000000000000d01a",
    parentIdMerge: "",
    createdAt: 1760611150000,
    createdBy: {
      id: "01900000000000000000000000000514",
    },
    number: 41,
  },
  "01c0000000000000000000000000d03a": {
    id: "01c0000000000000000000000000d03a",
    branchId: "01a0000000000000000000000000d003",
    message: "Tree B2 — second fork off A.",
    parentIdSelf: "01c0000000000000000000000000d01a",
    parentIdMerge: "",
    createdAt: 1760611250000,
    createdBy: {
      id: "01900000000000000000000000000515",
    },
    number: 42,
  },
  "01c0000000000000000000000000d04a": {
    id: "01c0000000000000000000000000d04a",
    branchId: "01a0000000000000000000000000d004",
    message: "Tree C1 — active descendant of B1.",
    parentIdSelf: "01c0000000000000000000000000d02a",
    parentIdMerge: "",
    createdAt: 1760611350000,
    createdBy: {
      id: "01900000000000000000000000000514",
    },
    number: 43,
  },
  "01c0000000000000000000000000d05a": {
    id: "01c0000000000000000000000000d05a",
    branchId: "01a0000000000000000000000000d005",
    message: "Tree C2 — active descendant of B2.",
    parentIdSelf: "01c0000000000000000000000000d03a",
    parentIdMerge: "",
    createdAt: 1760611450000,
    createdBy: {
      id: "01900000000000000000000000000515",
    },
    number: 44,
  },
  // Sibling-pair revisions — both archives share one branchPoint on dev.
  "01c0000000000000000000000000f01a": {
    id: "01c0000000000000000000000000f01a",
    branchId: "01a0000000000000000000000000f001",
    message: "Sibling-pair A — pre-archive snapshot.",
    parentIdSelf:
      "f4ad2c3f9952c87afb452f1fcef5affea6fb0f07211f4536960d6dea07e42042",
    parentIdMerge: "",
    createdAt: 1760612050000,
    createdBy: {
      id: "01900000000000000000000000000514",
    },
    number: 50,
  },
  "01c0000000000000000000000000f02a": {
    id: "01c0000000000000000000000000f02a",
    branchId: "01a0000000000000000000000000f002",
    message: "Sibling-pair B — pre-archive snapshot.",
    parentIdSelf:
      "f4ad2c3f9952c87afb452f1fcef5affea6fb0f07211f4536960d6dea07e42042",
    parentIdMerge: "",
    createdAt: 1760612150000,
    createdBy: {
      id: "01900000000000000000000000000514",
    },
    number: 51,
  },
  "01c0000000000000000000000000f03a": {
    id: "01c0000000000000000000000000f03a",
    branchId: "01a0000000000000000000000000f003",
    message: "Sibling-leaf A — active descendant of pair-a.",
    parentIdSelf: "01c0000000000000000000000000f01a",
    parentIdMerge: "",
    createdAt: 1760612250000,
    createdBy: {
      id: "01900000000000000000000000000514",
    },
    number: 52,
  },
  "01c0000000000000000000000000f04a": {
    id: "01c0000000000000000000000000f04a",
    branchId: "01a0000000000000000000000000f004",
    message: "Sibling-leaf B — active descendant of pair-b.",
    parentIdSelf: "01c0000000000000000000000000f02a",
    parentIdMerge: "",
    createdAt: 1760612350000,
    createdBy: {
      id: "01900000000000000000000000000515",
    },
    number: 53,
  },
  "01c0000000000000000000000000m01a": {
    id: "01c0000000000000000000000000m01a",
    branchId: "01a0000000000000000000000000mm01",
    message: "Synced-mid A — outermost archived ancestor.",
    parentIdSelf:
      "14a8062ab3d36305db1846b5b1fec7d2761d3de46209fa298ed6bc461bac08c5",
    parentIdMerge: "",
    createdAt: 1760620050000,
    createdBy: {
      id: "01900000000000000000000000000514",
    },
    number: 60,
  },
  "01c0000000000000000000000000m02a": {
    id: "01c0000000000000000000000000m02a",
    branchId: "01a0000000000000000000000000mm02",
    message: "Synced-mid B — user is synced here.",
    parentIdSelf: "01c0000000000000000000000000m01a",
    parentIdMerge: "",
    createdAt: 1760620150000,
    createdBy: {
      id: "01900000000000000000000000000514",
    },
    number: 61,
  },
  "01c0000000000000000000000000m03a": {
    id: "01c0000000000000000000000000m03a",
    branchId: "01a0000000000000000000000000mm03",
    message: "Synced-mid C — archived descendant of B.",
    parentIdSelf: "01c0000000000000000000000000m02a",
    parentIdMerge: "",
    createdAt: 1760620250000,
    createdBy: {
      id: "01900000000000000000000000000514",
    },
    number: 62,
  },
  "01c0000000000000000000000000m04a": {
    id: "01c0000000000000000000000000m04a",
    branchId: "01a0000000000000000000000000mm04",
    message: "Synced-mid D — active descendant past hidden archives.",
    parentIdSelf: "01c0000000000000000000000000m03a",
    parentIdMerge: "",
    createdAt: 1760620350000,
    createdBy: {
      id: "01900000000000000000000000000515",
    },
    number: 63,
  },
};

export const mockUsers: Record<string, IUser> = {
  "01900000000000000000000000000515": {
    id: "01900000000000000000000000000515",
    name: "Cliff Hanger",
  },
  "01900000000000000000000000000514": {
    id: "01900000000000000000000000000514",
    name: "Chip Munk",
  },
  "01900000000000000000000000000516": {
    id: "01900000000000000000000000000516",
    name: "Justin Time",
  },
  "01900000000000000000000000000518": {
    id: "01900000000000000000000000000518",
    name: "Artie Choke",
  },
};
