// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

// Plugins must not reach trademark/brand icons: the icons the
// internal @eds/react 3.5.0 shipped that the public EDS removed.
const BRAND_ICON_NAMES = [
  "AdobeIllustratorIcon",
  "AdobePhotoshopIcon",
  "AdobeSubstance3DModelerIcon",
  "AdobeSubstance3DPainterIcon",
  "AndroidIcon",
  "AppleIcon",
  "ArtStationIcon",
  "AutodeskIcon",
  "BehanceIcon",
  "BlenderIcon",
  "Cinema4DIcon",
  "DeviantArtIcon",
  "DiscordIcon",
  "DropboxIcon",
  "EpicGamesIcon",
  "EpicIcon",
  "EpicRewardsFilledIcon",
  "EpicRewardsIcon",
  "FabIcon",
  "FacebookIcon",
  "FallGuysIcon",
  "FigmaIcon",
  "FortniteCreativeIcon",
  "FortniteIcon",
  "GithubIcon",
  "GoogleIcon",
  "HoudiniIcon",
  "IMDbIcon",
  "InstagramIcon",
  "KidsWebServicesIcon",
  "LegoBrickFilledIcon",
  "LegoBrickIcon",
  "LegoHeadFilledIcon",
  "LegoHeadIcon",
  "LegoIcon",
  "LinkedInIcon",
  "LinuxIcon",
  "MacOSIcon",
  "MaterialXIcon",
  "MetahumanIcon",
  "MinecraftIcon",
  "MixerIcon",
  "MyDisneyIcon",
  "NaverIcon",
  "NintendoIcon",
  "NintendoSwitchIcon",
  "PinterestIcon",
  "PlayStationIcon",
  "PlayStationNetworkIcon",
  "PostpartyIcon",
  "QuixelIcon",
  "RealityCaptureIcon",
  "RealityScanIcon",
  "RedditIcon",
  "RobloxIcon",
  "RocketLeagueIcon",
  "RocketLeagueSideswipeIcon",
  "SalesForceIcon",
  "SamsungIcon",
  "SketchfabIcon",
  "SlackIcon",
  "SnapchatIcon",
  "SteamIcon",
  "ThreeLateralIcon",
  "TikTokIcon",
  "TrelloIcon",
  "TumblrIcon",
  "TwinmotionIcon",
  "TwitchIcon",
  "TwitterXIcon",
  "UnityIcon",
  "UnrealEngineIcon",
  "UplayIcon",
  "VBucksFilledIcon",
  "VBucksIcon",
  "VKIcon",
  "VRayIcon",
  "VerseIcon",
  "VimeoIcon",
  "WeGameIcon",
  "WeiboIcon",
  "WindowsIcon",
  "XboxIcon",
  "YKIcon",
  "YouTubeIcon",
  "ZBrushIcon",
];

const REPO_ROOT = path.resolve(__dirname, "..", "..");
// EDS's exports map has no "require" condition, so require.resolve on the
// bare specifier throws; resolve the directory the way pnpm lays it out.
const EDS_DIR = path.join(REPO_ROOT, "node_modules", "@epicgames/eds-react");

// Only reads `export { ... }` clauses. A star re-export would hide names from
// this parse and let a brand icon through silently, so fail on one instead.
const exportedNames = (file: string): Set<string> => {
  const source = readFileSync(file, "utf8");
  expect(source, `${file} uses export *`).not.toMatch(/\bexport\s*\*/);
  const names = new Set<string>();
  for (const clause of source.matchAll(/\bexport\s*\{([^}]*)\}/g)) {
    for (const entry of clause[1].split(",")) {
      const name = entry
        .split(/\bas\b/)
        .pop()
        ?.trim();
      if (name) names.add(name);
    }
  }
  return names;
};

const brandNamesIn = (names: Iterable<string>): string[] => {
  const installed = new Set(names);
  return BRAND_ICON_NAMES.filter((name) => installed.has(name));
};

describe("installed EDS ships no trademark icons", () => {
  it("resolves the installed EDS package", () => {
    expect(existsSync(path.join(EDS_DIR, "package.json"))).toBe(true);
  });

  // Route 1: a page tab's `nav.icon` name and the SDK's
  // `@epicgames/eds-react/icons/<Name>` imports both key off these files.
  it("has no brand icon file under dist/icons", () => {
    const stems = readdirSync(path.join(EDS_DIR, "dist", "icons"))
      .filter((f) => f.endsWith(".js"))
      .map((f) => f.slice(0, -3));
    // Guards the lookup itself: an empty or relocated icons directory would
    // otherwise pass vacuously.
    expect(stems.length).toBeGreaterThan(500);
    expect(stems).toContain("QuestionCircleIcon");
    expect(brandNamesIn(stems)).toEqual([]);
  });

  // Route 2: the main barrel is the module handed to plugins at runtime, so
  // `import { XIcon } from "@epicgames/eds-react"` sees exactly these names.
  it("exports no brand icon from the main barrel", () => {
    const names = exportedNames(path.join(EDS_DIR, "dist", "index.js"));
    expect(names.has("CheckIcon")).toBe(true);
    expect(brandNamesIn(names)).toEqual([]);
  });

  it("exports no brand icon from the icons barrel", () => {
    const names = exportedNames(
      path.join(EDS_DIR, "dist", "icons", "index.js")
    );
    expect(names.has("CheckIcon")).toBe(true);
    expect(brandNamesIn(names)).toEqual([]);
  });
});
