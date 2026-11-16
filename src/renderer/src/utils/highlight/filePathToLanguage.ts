// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

const languagesMap: { rgx: RegExp; language: string }[] = [
  { rgx: /\.tsx?$/i, language: "typescript" },
  { rgx: /\.jsx?$/i, language: "javascript" },
  { rgx: /\.json$/i, language: "json" },
  { rgx: /\.md$/i, language: "markdown" },
  { rgx: /\.bat$/i, language: "dos" },
  { rgx: /\.proto$/i, language: "protobuf" },
  { rgx: /\.(yaml|yml)$/i, language: "yaml" },
  { rgx: /\.(xml|svg)$/i, language: "xml" },
  { rgx: /\.html?$/i, language: "xml" },
  { rgx: /\.css$/i, language: "css" },
  { rgx: /\.sh$/i, language: "bash" },
  { rgx: /\.(c|cpp|h)$/i, language: "cpp" },
  { rgx: /\.cs$/i, language: "csharp" },
  { rgx: /\.verse$/i, language: "verse" },
  { rgx: /\.py$/i, language: "python" },
  { rgx: /\.rs$/i, language: "rust" },
  { rgx: /\.(ini|toml)$/i, language: "ini" },
  { rgx: /\.(txt|log|cfg|conf|config|env)$/i, language: "text" },
  // 3D/asset formats: often large ASCII files that no grammar recognizes, which
  // would otherwise trigger a slow highlightAuto pass. Map to plain text.
  { rgx: /\.(fbx|obj|gltf|mtl|ply|stl)$/i, language: "text" },
];

export const filePathToLanguage = (filePath: string) =>
  languagesMap.find((lang) => lang.rgx.test(filePath))?.language ?? "";
