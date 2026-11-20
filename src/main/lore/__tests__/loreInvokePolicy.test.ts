// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Both halves of a LORE_INVOKE arrive from the renderer — which command to run
// and which repository to run it against — and plugins share the renderer's
// window.api. So each case below is a containment check: what a compromised
// caller gets when it names a command we never exposed, or aims one we did at a
// repository main never opened.

import { mkdir, mkdtemp, rm, symlink } from "fs/promises";
import { tmpdir } from "os";
import path from "path";

import log from "electron-log";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { InvokeArguments } from "@shared/invoke";

vi.mock("electron-log", () => ({
  default: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

const { enforceLoreInvokePolicy, loreRootClass } =
  await import("../loreInvokePolicy");

let work: string;
let loaded: string;
let other: string;
let plain: string;

function makeArgs(overrides: Partial<InvokeArguments> = {}): InvokeArguments {
  return {
    commandId: "cmd-1",
    loreLibCall: "fileStage" as InvokeArguments["loreLibCall"],
    loreLibArgs: {},
    repositoryPath: loaded,
    ...overrides,
  };
}

const policed = (
  overrides: Partial<InvokeArguments>,
  loadedRoot = loaded
): InvokeArguments => enforceLoreInvokePolicy(makeArgs(overrides), loadedRoot);

beforeEach(async () => {
  vi.clearAllMocks();
  work = await mkdtemp(path.join(tmpdir(), "lore-invoke-policy-"));
  loaded = path.join(work, "Loaded");
  other = path.join(work, "Other");
  plain = path.join(work, "notes");
  await mkdir(path.join(loaded, ".lore"), { recursive: true });
  await mkdir(path.join(other, ".urc"), { recursive: true });
  await mkdir(plain, { recursive: true });
});

afterEach(async () => {
  await rm(work, { recursive: true, force: true });
});

describe("loreRootClass", () => {
  it.each([
    "fileStage",
    "fileUnstage",
    "fileReset",
    "fileObliterate",
    "fileWrite",
    "fileDirty",
    "revisionCommit",
    "revisionAmend",
    "revisionRevert",
    "revisionSync",
    "branchReset",
    "branchSwitch",
    "branchPush",
    "branchMergeStart",
    "lockFileAcquire",
    "lockFileRelease",
    "lockFileQuery",
  ])("pins %s to the loaded repository", (call) => {
    expect(loreRootClass(call)).toBe("repository-pinned");
  });

  // Enumerated, not inferred: every one of these is issued by a flow that runs
  // before main has been told about the repository, or with no repository at
  // all. Adding to this list widens what a compromised renderer can reach.
  it.each([
    "repositoryConfigGet",
    "repositoryStatus",
    "repositoryInfo",
    "repositoryList",
    "revisionInfo",
    "authClear",
    "authList",
    "authLocalUserInfo",
    "authLoginInteractive",
    "authLoginWithToken",
    "authLogout",
    "authUserInfo",
  ])("lets %s name its own repository", (call) => {
    expect(loreRootClass(call)).toBe("renderer-targeted");
  });

  it.each(["repositoryClone", "repositoryCreate"])(
    "leaves %s to create its own target",
    (call) => {
      expect(loreRootClass(call)).toBe("target-creating");
    }
  );

  it.each([
    "storageOpen",
    "storageClose",
    "storageGet",
    "revisionTreeLoad",
    "revisionTreeListChildren",
    "revisionTreeNodeInfo",
    "revisionTreeResolvePath",
    "revisionTreeClose",
  ])("pins %s, or limits it to a remote store with no root", (call) => {
    expect(loreRootClass(call)).toBe("pinned-or-remote");
  });
});

describe("the command gate", () => {
  it.each([
    "__proto__",
    "constructor",
    "toString",
    "hasOwnProperty",
    "notARealLoreCommand",
    "",
  ])("refuses %s", (call) => {
    expect(() =>
      policed({ loreLibCall: call as InvokeArguments["loreLibCall"] })
    ).toThrow(`unknown command "${call}"`);
  });

  // A real SDK command, deliberately not exposed: the gate is an allow-list of
  // what this app uses, not a deny-list of what is dangerous.
  it("refuses an SDK command the app does not expose", () => {
    expect(() =>
      policed({
        loreLibCall: "repositoryDelete" as InvokeArguments["loreLibCall"],
      })
    ).toThrow('unknown command "repositoryDelete"');
  });

  it("refuses a loreLibCall that is not a string", () => {
    expect(() =>
      policed({ loreLibCall: { toString: () => "fileStage" } as never })
    ).toThrow("unknown command");
  });
});

// Refused, never redirected: running a call aimed at another repository
// against the loaded one would apply the caller's intent to a repository it
// never named.
describe("repository-pinned calls", () => {
  it("passes a call naming the loaded repository", () => {
    expect(policed({ repositoryPath: loaded }).repositoryPath).toBe(loaded);
  });

  // The CLI startup root is stored raw, so a differently spelled root must
  // still be recognised — and the SDK gets main's spelling.
  it("passes the loaded repository spelled differently, as main's root", () => {
    const sameRoot = `${loaded}${path.sep}.`;

    expect(policed({ repositoryPath: sameRoot }).repositoryPath).toBe(loaded);
  });

  it("refuses a call naming another repository", () => {
    expect(() => policed({ repositoryPath: other })).toThrow(
      "fileStage: repository is not the one loaded"
    );
  });

  it("refuses a call naming no repository", () => {
    expect(() => policed({ repositoryPath: "" })).toThrow(
      "fileStage: repository is not the one loaded"
    );
  });

  it("refuses a repository that is not even a path", () => {
    expect(() => policed({ repositoryPath: 42 as never })).toThrow(
      "fileStage: repository is not the one loaded"
    );
  });

  it("refuses the call when main has no repository loaded", () => {
    expect(() => policed({ repositoryPath: other }, "")).toThrow(
      "fileStage: no repository is loaded"
    );
  });

  it("leaves the rest of the call untouched", () => {
    const args = makeArgs({
      loreLibArgs: { paths: ["a.txt"] },
      metadata: { repositoryId: "r1" },
    });

    expect(enforceLoreInvokePolicy(args, loaded)).toEqual(args);
  });
});

// A root reaches the gate spelled either way: macOS's own /tmp is a symlink,
// the renderer hands back whatever it was given, and main's CLI startup path is
// stored raw. isLoadedRepository canonicalizes both sides on a string miss, so
// either spelling is recognised as the same repository and the SDK still gets
// MAIN's spelling. What must never hold is a link being followed to a DIFFERENT
// repository.
describe("symlinked roots", () => {
  it("accepts a symlink to the loaded repository, dispatching main's root", async () => {
    const link = path.join(work, "LoadedLink");
    await symlink(loaded, link, "dir");

    expect(policed({ repositoryPath: link }).repositoryPath).toBe(loaded);
  });

  // The reverse spelling, and the shape a CLI-started session has when the user
  // typed the linked path: main's root is the link, the renderer sends the real
  // one back.
  it("accepts the real path when the loaded root is a symlink, dispatching main's linked root", async () => {
    const real = path.join(work, "RealRepo");
    await mkdir(path.join(real, ".lore"), { recursive: true });
    const linkedRoot = path.join(work, "LinkedRoot");
    await symlink(real, linkedRoot, "dir");

    expect(policed({ repositoryPath: real }, linkedRoot).repositoryPath).toBe(
      linkedRoot
    );
  });

  // The containment this whole describe exists for: a link is resolved to
  // decide WHETHER the roots match, never to decide which repository runs.
  it("refuses a symlink pointing at another repository", async () => {
    const link = path.join(work, "OtherLink");
    await symlink(other, link, "dir");

    expect(() => policed({ repositoryPath: link })).toThrow(
      "fileStage: repository is not the one loaded"
    );
  });

  // The same recognition in the renderer-targeted lane, where it decides
  // whether a state-persisting status flag is allowed at all.
  it("allows checkDirty through a symlink to the loaded repository", async () => {
    const link = path.join(work, "LoadedLink");
    await symlink(loaded, link, "dir");

    expect(
      policed({
        loreLibCall: "repositoryStatus" as InvokeArguments["loreLibCall"],
        repositoryPath: link,
        loreLibArgs: { checkDirty: true },
      }).repositoryPath
    ).toBe(link);
  });
});

// Two string-level traps in a root compare, in opposite directions: a sibling
// that merely starts with the loaded root's name is a DIFFERENT repository (a
// "repo-copy" backup beside the repo), while the loaded root wearing a trailing
// separator is the SAME one.
describe("look-alike roots", () => {
  it("refuses a sibling whose name starts with the loaded root's name", async () => {
    const lookAlike = `${loaded}-copy`;
    await mkdir(path.join(lookAlike, ".lore"), { recursive: true });

    expect(() => policed({ repositoryPath: lookAlike })).toThrow(
      "fileStage: repository is not the one loaded"
    );
  });

  it("accepts the loaded root with a trailing separator, as main's root", () => {
    expect(
      policed({ repositoryPath: `${loaded}${path.sep}` }).repositoryPath
    ).toBe(loaded);
  });
});

describe("renderer-targeted calls", () => {
  const status = (
    repositoryPath: unknown,
    loadedRoot = loaded
  ): InvokeArguments =>
    policed(
      {
        loreLibCall: "repositoryStatus" as InvokeArguments["loreLibCall"],
        repositoryPath: repositoryPath as string,
      },
      loadedRoot
    );

  // loreLoadRepository reads the repository it is opening before main has been
  // told about it, so this is the case that cannot be pinned.
  it("keeps a repository main has not loaded", () => {
    expect(status(other).repositoryPath).toBe(other);
  });

  it("keeps an empty repository as no repository, whatever is loaded", () => {
    expect(status("").repositoryPath).toBe("");
    expect(status(undefined).repositoryPath).toBe("");
  });

  it("is allowed with no repository loaded", () => {
    expect(status(other, "").repositoryPath).toBe(other);
  });

  // Thunks: the cases are built at collection time, before beforeEach has made
  // the directories.
  it.each<[string, () => string]>([
    ["a directory carrying no repository marker", () => plain],
    ["a path that does not exist", () => path.join(work, "gone")],
  ])("refuses %s", (_label, candidate) => {
    expect(() => status(candidate())).toThrow(
      "repositoryStatus: not a repository"
    );
  });

  it.each([
    ["a relative path", "Loaded"],
    ["a traversal segment", "/repos/../Loaded"],
    ["a NUL byte", "/repos/Loaded\0/etc"],
    ["a non-string", 42],
  ])("refuses %s", (_label, candidate) => {
    expect(() => status(candidate)).toThrow(
      "repositoryStatus: invalid repository path"
    );
  });
});

describe("target-creating calls", () => {
  it.each(["repositoryClone", "repositoryCreate"])(
    "leaves %s pointing at the caller's target",
    (call) => {
      const target = path.join(work, "brand-new");

      const args = policed({
        loreLibCall: call as InvokeArguments["loreLibCall"],
        repositoryPath: target,
      });

      expect(args.repositoryPath).toBe(target);
    }
  );

  // The leaf is a name the server chose; lorelib creates whatever it is given.
  it.each([
    ["a traversal segment", "../../.target"],
    ["a trailing separator", "repo/"],
    ["a trailing backslash", "repo\\"],
    ["a backslash in the leaf", "..\\..\\outside"],
    ["a dot leaf", "."],
    ["a control character", "re\u0007po"],
  ])("refuses a target with %s", (_label, leaf) => {
    for (const call of ["repositoryClone", "repositoryCreate"]) {
      expect(() =>
        policed({
          loreLibCall: call as InvokeArguments["loreLibCall"],
          repositoryPath: `${work}/${leaf}`,
        })
      ).toThrow(`${call}: invalid target path`);
    }
  });

  it.each([
    ["a relative target", "brand-new"],
    ["an empty target", ""],
    ["a filesystem root", path.parse(process.cwd()).root],
    ["a non-string", 42],
  ])("refuses %s", (_label, target) => {
    expect(() =>
      policed({
        loreLibCall: "repositoryClone" as InvokeArguments["loreLibCall"],
        repositoryPath: target as string,
      })
    ).toThrow("repositoryClone: invalid target path");
  });

  it("allows a clone with no repository loaded", () => {
    const target = path.join(work, "brand-new");

    expect(
      policed(
        {
          loreLibCall: "repositoryClone" as InvokeArguments["loreLibCall"],
          repositoryPath: target,
        },
        ""
      ).repositoryPath
    ).toBe(target);
  });
});

// workingDirectory is where lorelib resolves a call's relative paths, and with
// no repositoryPath it is also where it goes looking for a repository — so a
// forwarded one is repositoryPath under another name.
describe("pinned-or-remote calls", () => {
  const remoteStore = {
    inMemory: true,
    hasRemoteConfig: true,
    remoteConfig: { remoteUrl: "lores://server.example/team/game" },
  };
  const remoteOpen = (loreLibArgs: Record<string, unknown> = remoteStore) => ({
    loreLibCall: "storageOpen" as InvokeArguments["loreLibCall"],
    repositoryPath: "",
    loreLibArgs,
  });

  it("opens an in-memory remote store with no root, whatever is loaded", () => {
    expect(policed(remoteOpen()).repositoryPath).toBe("");
    expect(policed(remoteOpen(), "").repositoryPath).toBe("");
  });

  it.each(["lores://localhost", "urc://server.example:9000/team/game"])(
    "accepts the Lore remote %s, repository path included",
    (remoteUrl) => {
      const loreLibArgs = { ...remoteStore, remoteConfig: { remoteUrl } };
      expect(policed(remoteOpen(loreLibArgs)).loreLibArgs).toEqual(loreLibArgs);
    }
  );

  it.each<[string, Record<string, unknown>]>([
    ["is not in-memory", { ...remoteStore, inMemory: false }],
    ["names a local repository", { ...remoteStore, repositoryPath: "/x" }],
    ["has no remote binding", { ...remoteStore, hasRemoteConfig: false }],
    ["has an empty remote URL", { ...remoteStore, remoteConfig: {} }],
    ["passes a non-boolean flag", { ...remoteStore, inMemory: "true" }],
    [
      "names a non-Lore scheme",
      { ...remoteStore, remoteConfig: { remoteUrl: "https://server/team" } },
    ],
    [
      "names a file URL",
      { ...remoteStore, remoteConfig: { remoteUrl: "file:///etc/passwd" } },
    ],
    [
      "names a URL with no host",
      { ...remoteStore, remoteConfig: { remoteUrl: "lores:server" } },
    ],
    [
      "names something that is not a URL",
      { ...remoteStore, remoteConfig: { remoteUrl: "not a url" } },
    ],
  ])("refuses a no-root storageOpen that %s", (_label, loreLibArgs) => {
    expect(() => policed(remoteOpen(loreLibArgs))).toThrow(
      /may only open an in-memory store bound to a remote/
    );
  });

  it.each([
    "storageGet",
    "storageClose",
    "revisionTreeLoad",
    "revisionTreeNodeInfo",
    "revisionTreeResolvePath",
    "revisionTreeClose",
  ])("lets %s act on a handle with no root", (call) => {
    const loreLibArgs = { handle: { handleId: 7 }, path: "views/team.json" };
    const result = policed(
      {
        loreLibCall: call as InvokeArguments["loreLibCall"],
        repositoryPath: "",
        loreLibArgs,
      },
      ""
    );
    expect(result.repositoryPath).toBe("");
    expect(result.loreLibArgs).toEqual(loreLibArgs);
  });

  it("opens the loaded repository's store, as main's root", () => {
    const result = policed({
      loreLibCall: "storageOpen" as InvokeArguments["loreLibCall"],
      repositoryPath: loaded,
      loreLibArgs: { repositoryPath: `${loaded}${path.sep}` },
    });
    expect(result.repositoryPath).toBe(loaded);
    expect(result.loreLibArgs).toEqual({ repositoryPath: loaded });
  });

  it("refuses opening another repository's store from the loaded root", () => {
    expect(() =>
      policed({
        loreLibCall: "storageOpen" as InvokeArguments["loreLibCall"],
        repositoryPath: loaded,
        loreLibArgs: { repositoryPath: other },
      })
    ).toThrow(/may only open the loaded repository/);
  });

  it("refuses an in-memory store under a non-empty root", () => {
    expect(() => policed({ ...remoteOpen(), repositoryPath: loaded })).toThrow(
      /may only open the loaded repository/
    );
  });

  it("refuses a handle call naming another repository", () => {
    expect(() =>
      policed({
        loreLibCall:
          "revisionTreeListChildren" as InvokeArguments["loreLibCall"],
        repositoryPath: other,
        loreLibArgs: { handle: { handleId: 3 } },
      })
    ).toThrow(/repository is not the one loaded/);
  });

  it("refuses a handle call naming a repository when none is loaded", () => {
    expect(() =>
      policed(
        {
          loreLibCall:
            "revisionTreeListChildren" as InvokeArguments["loreLibCall"],
          repositoryPath: loaded,
          loreLibArgs: { handle: { handleId: 3 } },
        },
        ""
      )
    ).toThrow(/no repository is loaded/);
  });

  it("drops skipVerify from a remote and a pinned storageOpen, and logs it", () => {
    const remote = policed(remoteOpen({ ...remoteStore, skipVerify: true }));
    const pinned = policed({
      loreLibCall: "storageOpen" as InvokeArguments["loreLibCall"],
      repositoryPath: loaded,
      loreLibArgs: { repositoryPath: loaded, skipVerify: false },
    });
    expect(remote.loreLibArgs).toEqual(remoteStore);
    expect(pinned.loreLibArgs).toEqual({ repositoryPath: loaded });
    expect(log.warn).toHaveBeenCalledWith(
      expect.stringContaining("skipVerify")
    );
  });

  it("leaves a storageOpen without skipVerify by reference", () => {
    const result = policed(remoteOpen());
    expect(result.loreLibArgs).toBe(remoteStore);
  });
});

describe("global args", () => {
  it("drops workingDirectory and keeps the rest", () => {
    const args = policed({
      loreGlobalArgs: {
        workingDirectory: other,
        force: true,
        offline: true,
      } as InvokeArguments["loreGlobalArgs"],
    });

    expect(args.loreGlobalArgs).toEqual({ force: true, offline: true });
  });

  it("drops it from a renderer-targeted call as well", () => {
    const args = policed({
      loreLibCall: "repositoryList" as InvokeArguments["loreLibCall"],
      repositoryPath: "",
      loreGlobalArgs: {
        workingDirectory: other,
      } as InvokeArguments["loreGlobalArgs"],
    });

    expect(args.loreGlobalArgs).toEqual({});
  });

  it("drops it from a clone too", () => {
    const args = policed({
      loreLibCall: "repositoryClone" as InvokeArguments["loreLibCall"],
      repositoryPath: path.join(work, "brand-new"),
      loreGlobalArgs: {
        workingDirectory: other,
      } as InvokeArguments["loreGlobalArgs"],
    });

    expect(args.loreGlobalArgs).toEqual({});
  });

  it("leaves args with no global args alone", () => {
    expect(policed({}).loreGlobalArgs).toBeUndefined();
  });
});

// Beyond workingDirectory: two more globals the renderer may not choose.
// `trustRemote` makes every payload fetched from the remote skip hashing, and
// `identityToken`/`accessToken` run the call with a credential the caller
// supplied instead of the one in the secure token store. Nothing in the app or
// in packages/ sets any of them.
describe("untrusted global args", () => {
  const globals = (
    loreGlobalArgs: Record<string, unknown>,
    overrides: Partial<InvokeArguments> = {}
  ): unknown =>
    policed({
      loreGlobalArgs: loreGlobalArgs as InvokeArguments["loreGlobalArgs"],
      ...overrides,
    }).loreGlobalArgs;

  // The lane a call lands on is decided after the policy, so each field has to
  // be gone for the in-process path (fileStage, a pinned write), the
  // worker-routed reads (repositoryList, repositoryStatus) and the clone.
  const lanes: [string, Partial<InvokeArguments>][] = [
    ["an in-process pinned write", {}],
    [
      "a worker-routed renderer-targeted read",
      {
        loreLibCall: "repositoryList" as InvokeArguments["loreLibCall"],
        repositoryPath: "",
      },
    ],
    [
      "a worker-routed status read",
      {
        loreLibCall: "repositoryStatus" as InvokeArguments["loreLibCall"],
        repositoryPath: "",
      },
    ],
  ];

  describe.each(lanes)("on %s", (_label, overrides) => {
    it.each(["trustRemote", "identityToken", "accessToken"])(
      "drops %s",
      (key) => {
        const value = key === "trustRemote" ? true : "secret";

        expect(globals({ [key]: value }, overrides)).toEqual({});
      }
    );

    it("drops all of them at once, keeping the unrelated globals", () => {
      expect(
        globals(
          {
            workingDirectory: other,
            trustRemote: true,
            identityToken: "id-token",
            accessToken: "access-token",
            identity: "u-me",
            force: true,
            offline: true,
            local: true,
            dryRun: true,
            maxConnections: 4,
            cache: true,
            stats: 1,
            eventIntervalMs: 250,
            storeKeepAlive: true,
          },
          overrides
        )
      ).toEqual({
        identity: "u-me",
        force: true,
        offline: true,
        local: true,
        dryRun: true,
        maxConnections: 4,
        cache: true,
        stats: 1,
        eventIntervalMs: 250,
        storeKeepAlive: true,
      });
    });
  });

  // A clone takes the caller's target verbatim, so its globals are the one
  // place the strip could have been skipped.
  it("drops them from a clone, leaving its own loreLibArgs alone", () => {
    const args = policed({
      loreLibCall: "repositoryClone" as InvokeArguments["loreLibCall"],
      repositoryPath: path.join(work, "brand-new"),
      loreGlobalArgs: {
        trustRemote: true,
        identityToken: "id-token",
        accessToken: "access-token",
        offline: true,
      } as InvokeArguments["loreGlobalArgs"],
      loreLibArgs: {
        repositoryUrl: "lores://host/repo",
        sharedStorePath: "/Volumes/Store",
        useSharedStore: 1,
      },
    });

    expect(args.loreGlobalArgs).toEqual({ offline: true });
    expect(args.loreLibArgs).toEqual({
      repositoryUrl: "lores://host/repo",
      sharedStorePath: "/Volumes/Store",
      useSharedStore: 1,
    });
  });

  // A falsy value still has to go: the SDK trusts the remote on "any non-zero
  // value", and leaving the key in place would let the meaning of a
  // zero-initialized struct drift.
  it("drops a field that was set to a falsy value", () => {
    expect(globals({ trustRemote: false, identityToken: "" })).toEqual({});
  });

  it.each(["trustRemote", "identityToken", "accessToken", "workingDirectory"])(
    "logs the drop of %s, since nothing in the app sets one",
    (key) => {
      globals({ [key]: "x" });

      expect(log.warn).toHaveBeenCalledWith(
        expect.stringContaining(`supplied ${key}`)
      );
    }
  );

  it("names every dropped field in one log line", () => {
    globals({ trustRemote: true, accessToken: "a", force: true });

    expect(log.warn).toHaveBeenCalledWith(
      expect.stringContaining("supplied trustRemote, accessToken")
    );
  });

  it("leaves untouched globals by reference, and logs nothing", () => {
    const loreGlobalArgs = {
      identity: "u-me",
      force: true,
    } as InvokeArguments["loreGlobalArgs"];

    expect(
      enforceLoreInvokePolicy(makeArgs({ loreGlobalArgs }), loaded)
        .loreGlobalArgs
    ).toBe(loreGlobalArgs);
    expect(log.warn).not.toHaveBeenCalled();
  });
});

// The SDK returns the DECRYPTED cached token when asked, in events that are
// forwarded to the renderer that made the call — and plugins share that
// renderer's window.api. So a flag whose only effect is to put a credential in
// the stream is dropped, and the one flag the app genuinely needs keeps
// working.
describe("credential-returning flags", () => {
  const auth = (
    loreLibCall: string,
    loreLibArgs: Record<string, unknown>
  ): unknown =>
    policed({
      loreLibCall: loreLibCall as InvokeArguments["loreLibCall"],
      loreLibArgs,
    }).loreLibArgs;

  it("drops authList's withToken", () => {
    expect(auth("authList", { withToken: true })).toEqual({});
  });

  it("drops authLocalUserInfo's withAccessToken, keeping the rest", () => {
    expect(
      auth("authLocalUserInfo", {
        withAccessToken: true,
        authEndpoint: "https://auth.example.com",
      })
    ).toEqual({ authEndpoint: "https://auth.example.com" });
  });

  // Not a token flag by accident: loreLoadRepository, the clone flow and the
  // create flow all read preferredUsername / expires off the AUTH_USER_TOKEN
  // event this emits, and the SDK emits nothing without it.
  it("keeps authLocalUserInfo's withIdentityToken", () => {
    expect(
      auth("authLocalUserInfo", {
        withIdentityToken: true,
        withAccessToken: true,
      })
    ).toEqual({ withIdentityToken: true });
  });

  it("drops a flag set to any truthy or falsy value", () => {
    expect(auth("authList", { withToken: false })).toEqual({});
    expect(auth("authList", { withToken: 1 })).toEqual({});
  });

  it("logs the drop, since no call site in the app asks for one", () => {
    auth("authList", { withToken: true });

    expect(log.warn).toHaveBeenCalledWith(
      expect.stringContaining("asked for withToken")
    );
  });

  it("leaves args without a token flag by reference", () => {
    const loreLibArgs = { paths: ["a.txt"] };

    expect(
      enforceLoreInvokePolicy(makeArgs({ loreLibArgs }), loaded).loreLibArgs
    ).toBe(loreLibArgs);
  });

  it("leaves a non-object loreLibArgs alone", () => {
    expect(auth("authList", undefined as never)).toBeUndefined();
  });
});

// repositoryStatus has to stay renderer-targeted (the load flow reads it
// before main knows the repository), but checkDirty and reset persist what
// they find in the staged state — a write to whichever repository the caller
// named. Refused for any root but the loaded one. scan persists too, but the
// delete dialog must scan a repository that is not loaded, so it is allowed
// against any marked repository.
describe("repositoryStatus state-persisting flags", () => {
  const status = (
    loreLibArgs: Record<string, unknown>,
    repositoryPath: string = other
  ): InvokeArguments =>
    policed({
      loreLibCall: "repositoryStatus" as InvokeArguments["loreLibCall"],
      repositoryPath,
      loreLibArgs,
    });

  it.each(["checkDirty", "reset"])(
    "refuses %s against a repository main has not loaded",
    (flag) => {
      expect(() => status({ staged: true, [flag]: true })).toThrow(
        `repositoryStatus: state-persisting flags (${flag})`
      );
    }
  );

  it("names every offending flag in one refusal", () => {
    expect(() => status({ scan: true, checkDirty: true, reset: true })).toThrow(
      "state-persisting flags (checkDirty, reset)"
    );
  });

  // What the delete dialog sends to warn about uncommitted work.
  it("allows a scan of a repository main has not loaded", () => {
    expect(status({ staged: true, scan: true }).repositoryPath).toBe(other);
  });

  it("allows a scan with no repository loaded", () => {
    expect(
      enforceLoreInvokePolicy(
        makeArgs({
          loreLibCall: "repositoryStatus" as InvokeArguments["loreLibCall"],
          repositoryPath: other,
          loreLibArgs: { staged: true, scan: true },
        }),
        ""
      ).repositoryPath
    ).toBe(other);
  });

  // What loreLoadRepository sends when opening or importing a repository main
  // has not loaded. Refusing this would break opening a repository.
  it("allows the read-only open flags", () => {
    expect(status({ staged: true, scan: false }).repositoryPath).toBe(other);
  });

  it.each([
    ["the repositories-list count", { count: true }],
    ["a revision-only read", { revisionOnly: true, syncPoint: true }],
    ["a scoped read", { staged: true, paths: ["a.txt"] }],
  ])("allows %s", (_label, loreLibArgs) => {
    expect(status(loreLibArgs).repositoryPath).toBe(other);
  });

  it.each(["scan", "checkDirty", "reset"])(
    "allows %s against the loaded repository",
    (flag) => {
      expect(status({ [flag]: true }, loaded).repositoryPath).toBe(loaded);
    }
  );

  it("allows checkDirty when the loaded root is spelled differently", () => {
    const sameRoot = `${loaded}${path.sep}.`;

    expect(status({ checkDirty: true }, sameRoot).repositoryPath).toBe(
      sameRoot
    );
  });

  // "" is "no repository": lorelib would look for one from the process cwd,
  // so a scan has nothing legitimate to walk.
  it("refuses a scan with no repository named", () => {
    expect(() => status({ scan: true }, "")).toThrow(
      "repositoryStatus: a scan needs a repository"
    );
  });

  it.each(["checkDirty", "reset"])(
    "refuses %s with no repository named",
    (flag) => {
      expect(() => status({ [flag]: true }, "")).toThrow(
        "state-persisting flags"
      );
    }
  );

  // The flag name is only special on repositoryStatus: fileStage's own `scan`
  // asks for a recursive filesystem walk of the paths it was given, and the
  // call is pinned to the loaded repository anyway.
  it("leaves a pinned command's own scan flag alone", () => {
    const args = policed({ loreLibArgs: { paths: ["a.txt"], scan: true } });

    expect(args.loreLibArgs).toEqual({ paths: ["a.txt"], scan: true });
  });
});
