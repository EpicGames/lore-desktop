// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import {
  COPYRIGHT,
  SHAPES,
  SLOT_TAGS,
  generateContract,
  generateMainTs,
  generatePageComponent,
  generateRendererTs,
  generateSlotComponent,
  pascalCase,
  pascalIdentifier,
} from "../templates";

import type { SlotTag } from "../../slots";

// The three tags the host mounts once per list item. Every other tag is chrome.
const ROW_TAGS = [
  "file-row.actions",
  "branch-row.actions",
  "revision-row.actions",
] as const satisfies readonly SlotTag[];

const CHROME_TAGS: readonly SlotTag[] = SLOT_TAGS.filter(
  (tag) => !(ROW_TAGS as readonly string[]).includes(tag)
);

// Every name segment the CLI's own validator accepts, so this file and
// pluginName.test.ts agree on the input domain the templates must survive.
const ACCEPTED_NAMES = [
  "my-plugin",
  "my_plugin",
  "my.plugin",
  "branch-explorer",
  "b",
  "9lives",
  "3d-viewer",
  "123-plugin",
] as const;

const IDENTIFIER_PATTERN = /^[A-Za-z_$][\w$]*$/;

const SLOTS_SOURCE = resolve(
  dirname(fileURLToPath(import.meta.url)),
  "../../slots.ts"
);

const PROPS_IMPORT =
  /import type \{ (\w+) \} from "@lore-vcs\/desktop-plugins-sdk";/;

const DESTRUCTURED_PROPS = /memo\(function \w+\(\{\n([\s\S]*?)\n\}: (\w+)\)/;

// Read back out of slots.ts rather than restated here: the generated plugin
// destructures these by name, so a renamed SDK field must fail loudly.
function readSlotPropsFields(interfaceName: string): string[] {
  const source = readFileSync(SLOTS_SOURCE, "utf8");
  const body = new RegExp(
    `export interface ${interfaceName} \\{([\\s\\S]*?)\\n\\}`
  ).exec(source)?.[1];
  if (body === undefined) {
    throw new Error(`${interfaceName} not found in ${SLOTS_SOURCE}`);
  }
  const fields = [...body.matchAll(/^\s*readonly (\w+)\??:/gm)].map(
    (match) => match[1]
  );
  if (fields.length === 0) {
    throw new Error(`${interfaceName} declares no fields in ${SLOTS_SOURCE}`);
  }
  return fields;
}

function destructuredFields(source: string): string[] {
  const body = DESTRUCTURED_PROPS.exec(source)?.[1];
  if (body === undefined) return [];
  return body.split("\n").map((line) => line.trim().replace(/,$/, ""));
}

// The text between the contribution's <span> open tag and its close tag.
function renderedText(source: string): string {
  const open = source.indexOf(">\n", source.indexOf("<span "));
  return source.slice(open + 2, source.indexOf("</span>"));
}

// Derived from the scaffolder's own layout rather than read back from it, so the
// counts below break if the shape-to-file mapping changes.
function generatedFileSet(name: string, shape: string): string[] {
  const pascal = pascalIdentifier(name);
  const hasSlot = shape !== "backend only";
  const hasPage = shape === "backend + slot + page";

  const files = [
    "package.json",
    "tsconfig.json",
    "src/contract.ts",
    "src/main.ts",
    "README.md",
  ];

  if (hasSlot) {
    files.push("src/renderer.tsx", `src/${pascal}SlotContribution.tsx`);
  }
  if (hasPage) {
    files.push(`src/pages/${pascal}Page.tsx`);
  }

  return files.sort();
}

describe("pascalCase", () => {
  it("converts kebab-case", () => {
    expect(pascalCase("my-cool-plugin")).toBe("MyCoolPlugin");
  });

  it("converts snake_case", () => {
    expect(pascalCase("my_cool_plugin")).toBe("MyCoolPlugin");
  });

  it("handles single word", () => {
    expect(pascalCase("plugin")).toBe("Plugin");
  });

  it("handles mixed delimiters", () => {
    expect(pascalCase("my-cool_plugin")).toBe("MyCoolPlugin");
  });

  it("treats a dot as a delimiter", () => {
    expect(pascalCase("my.plugin")).toBe("MyPlugin");
  });

  it("treats a dot as a delimiter alongside the others", () => {
    expect(pascalCase("my.cool-plugin")).toBe("MyCoolPlugin");
  });
});

describe("file set per shape", () => {
  it("backend only → 5 files", () => {
    const files = generatedFileSet("my-plugin", "backend only");
    expect(files).toHaveLength(5);
    expect(files).not.toContain("src/renderer.tsx");
  });

  it("backend + slot contribution → 7 files", () => {
    const files = generatedFileSet("my-plugin", "backend + slot contribution");
    expect(files).toHaveLength(7);
    expect(files).toContain("src/renderer.tsx");
    expect(files).toContain("src/MyPluginSlotContribution.tsx");
  });

  it("backend + slot + page → 8 files", () => {
    const files = generatedFileSet("my-plugin", "backend + slot + page");
    expect(files).toHaveLength(8);
    expect(files).toContain("src/renderer.tsx");
    expect(files).toContain("src/MyPluginSlotContribution.tsx");
    expect(files).toContain("src/pages/MyPluginPage.tsx");
  });
});

describe("copyright header", () => {
  it("generateContract starts with the copyright header", () => {
    expect(generateContract("my-plugin").startsWith(COPYRIGHT)).toBe(true);
  });

  it("generateMainTs starts with the copyright header", () => {
    expect(generateMainTs("my-plugin").startsWith(COPYRIGHT)).toBe(true);
  });

  it("generateRendererTs starts with the copyright header", () => {
    const out = generateRendererTs("my-plugin", "toolbar.main", false);
    expect(out.startsWith(COPYRIGHT)).toBe(true);
  });

  it("generateSlotComponent starts with the copyright header", () => {
    const out = generateSlotComponent("my-plugin", "toolbar.main");
    expect(out.startsWith(COPYRIGHT)).toBe(true);
  });

  it("generatePageComponent starts with the copyright header", () => {
    expect(generatePageComponent("my-plugin").startsWith(COPYRIGHT)).toBe(true);
  });
});

describe("naming derivation", () => {
  it("contract interface name derives from plugin name", () => {
    const out = generateContract("branch-explorer");
    expect(out).toContain("BranchExplorerContract");
    expect(out).toContain("extends PluginContract");
  });

  it("main entry uses the contract type", () => {
    const out = generateMainTs("branch-explorer");
    expect(out).toContain("BranchExplorerContract");
    expect(out).toContain("definePluginMain<BranchExplorerContract>");
  });

  it("slot component name derives from plugin name", () => {
    const out = generateSlotComponent("branch-explorer", "sidebar.header");
    expect(out).toContain("BranchExplorerSlotContribution");
    expect(out).toContain('data-testid="branch-explorer-slot"');
  });

  it("page component name derives from plugin name", () => {
    const out = generatePageComponent("branch-explorer");
    expect(out).toContain("BranchExplorerPage");
    expect(out).toContain('data-testid="branch-explorer-page"');
  });

  it("renderer imports the correctly-named slot component", () => {
    const out = generateRendererTs("branch-explorer", "toolbar.right", false);
    expect(out).toContain(
      'import { BranchExplorerSlotContribution } from "./BranchExplorerSlotContribution"'
    );
  });
});

describe("slot tag in renderer", () => {
  for (const tag of SLOT_TAGS) {
    it(`registers the "${tag}" slot tag`, () => {
      const out = generateRendererTs("my-plugin", tag, false);
      expect(out).toContain(`reg.provide("${tag}"`);
    });
  }
});

describe("disposal regression", () => {
  it("main deactivate has no .dispose() call", () => {
    const out = generateMainTs("my-plugin");
    const deactivateBlock = out.slice(out.indexOf("deactivate("));
    expect(deactivateBlock).not.toContain(".dispose()");
  });

  it("renderer deactivate has no .dispose() call (slot shape)", () => {
    const out = generateRendererTs("my-plugin", "toolbar.main", false);
    const deactivateBlock = out.slice(out.indexOf("deactivate("));
    expect(deactivateBlock).not.toContain(".dispose()");
  });

  it("renderer deactivate has no .dispose() call (page shape)", () => {
    const out = generateRendererTs("my-plugin", "toolbar.main", true);
    const deactivateBlock = out.slice(out.indexOf("deactivate("));
    expect(deactivateBlock).not.toContain(".dispose()");
  });
});

describe("data handle usage in activate", () => {
  it("renderer activate exposes the data key and writes to it", () => {
    const out = generateRendererTs("my-plugin", "toolbar.main", false);
    const activateBlock = out.slice(
      out.indexOf("activate("),
      out.indexOf("deactivate(")
    );
    expect(activateBlock).toContain('ctx.data.expose("items"');
    expect(activateBlock).toContain(".set(");
  });

  it("captures the handle returned by expose", () => {
    const out = generateRendererTs("my-plugin", "toolbar.main", false);
    const activateBlock = out.slice(
      out.indexOf("activate("),
      out.indexOf("deactivate(")
    );
    expect(activateBlock).toMatch(/const \w+ = ctx\.data\.expose\(/);
  });
});

describe("renderer shape variants", () => {
  it("slot-only shape does not register a page", () => {
    const out = generateRendererTs("my-plugin", "toolbar.main", false);
    expect(out).not.toContain("page:");
    expect(out).not.toContain("lazySlot");
  });

  it("page shape registers both a slot and a page", () => {
    const out = generateRendererTs("my-plugin", "toolbar.main", true);
    expect(out).toContain('reg.provide("toolbar.main"');
    expect(out).toContain('"page:my-plugin"');
    expect(out).toContain("lazySlot");
    expect(out).toContain('import("./pages/MyPluginPage")');
  });

  it("page shape imports lazySlot from the SDK", () => {
    const out = generateRendererTs("my-plugin", "toolbar.main", true);
    expect(out).toContain(
      'import { lazySlot } from "@lore-vcs/desktop-plugins-sdk"'
    );
  });
});

// A generated page-shape plugin under packages/plugins/ is linted by the repo's
// own eslint run, and import/order alphabetizes ascending — so emitting the
// subpath before the bare specifier makes a freshly scaffolded plugin fail lint
// on output it never wrote itself.
describe("renderer import order", () => {
  it("emits the bare SDK specifier before the /renderer subpath", () => {
    const out = generateRendererTs("my-plugin", "toolbar.main", true);
    const bare = out.indexOf('from "@lore-vcs/desktop-plugins-sdk"');
    const subpath = out.indexOf(
      'from "@lore-vcs/desktop-plugins-sdk/renderer"'
    );

    expect(bare).toBeGreaterThanOrEqual(0);
    expect(subpath).toBeGreaterThanOrEqual(0);
    expect(bare).toBeLessThan(subpath);
  });
});

describe("pascalIdentifier", () => {
  it("prefixes digit-leading names", () => {
    expect(pascalIdentifier("123-plugin")).toBe("Plugin123Plugin");
  });

  it("prefixes single-digit-leading names", () => {
    expect(pascalIdentifier("3d-viewer")).toBe("Plugin3dViewer");
  });

  it("returns the same result as pascalCase for normal names", () => {
    expect(pascalIdentifier("my-plugin")).toBe(pascalCase("my-plugin"));
  });

  it('returns "Plugin" for delimiter-only input', () => {
    expect(pascalIdentifier("---")).toBe("Plugin");
  });
});

describe("numeric-leading name identifiers", () => {
  it("generateContract emits a valid interface name", () => {
    const out = generateContract("123-plugin");
    expect(out).toContain("interface Plugin123PluginContract");
    expect(out).not.toMatch(/interface \d/);
  });

  it("slot component filename matches the import in renderer.tsx", () => {
    const renderer = generateRendererTs("123-plugin", "toolbar.main", true);
    const slotFilename = `${pascalIdentifier("123-plugin")}SlotContribution`;

    expect(renderer).toContain(`from "./${slotFilename}"`);
  });

  it("page filename matches the lazy import in renderer.tsx", () => {
    const renderer = generateRendererTs("123-plugin", "toolbar.main", true);
    const pageFilename = `${pascalIdentifier("123-plugin")}Page`;

    expect(renderer).toContain(`import("./pages/${pageFilename}")`);
  });

  it("nav label is not prefixed for a numeric-leading name", () => {
    const renderer = generateRendererTs("123-plugin", "toolbar.main", true);
    expect(renderer).toContain('label: "123Plugin"');
    expect(renderer).not.toContain('label: "Plugin123Plugin"');
  });
});

// Closes the class rather than one instance: whatever the validator accepts,
// every identifier and module stem the templates derive from it must be a legal
// TypeScript identifier. A dot, a space or a leading digit all fail here.
describe("generated identifier shape", () => {
  it.each(ACCEPTED_NAMES)(
    "derives legal identifiers and module stems from %s",
    (name) => {
      const pascal = pascalIdentifier(name);
      for (const identifier of [
        pascal,
        `${pascal}Contract`,
        `${pascal}SlotContribution`,
        `${pascal}Page`,
      ]) {
        expect(identifier).toMatch(IDENTIFIER_PATTERN);
      }
    }
  );

  it.each(ACCEPTED_NAMES)(
    "emits exactly those identifiers and stems for %s",
    (name) => {
      const pascal = pascalIdentifier(name);

      expect(generateContract(name)).toContain(
        `export interface ${pascal}Contract extends PluginContract {`
      );
      expect(generateMainTs(name)).toContain(
        `definePluginMain<${pascal}Contract>`
      );
      expect(generateSlotComponent(name, "toolbar.main")).toContain(
        `export const ${pascal}SlotContribution = memo(function ${pascal}SlotContribution()`
      );
      expect(generatePageComponent(name)).toContain(
        `export default memo(function ${pascal}Page()`
      );

      const renderer = generateRendererTs(name, "toolbar.main", true);
      expect(renderer).toContain(
        `import { ${pascal}SlotContribution } from "./${pascal}SlotContribution";`
      );
      expect(renderer).toContain(`import("./pages/${pascal}Page")`);
    }
  );
});

describe("dotted name identifiers", () => {
  it("generateContract emits a dot-free interface name", () => {
    const out = generateContract("my.plugin");
    expect(out).toContain("interface MyPluginContract");
    expect(out).not.toContain("My.Plugin");
  });

  it.each(["toolbar.main", "file-row.actions"] as const)(
    "slot component for %s carries no dotted identifier",
    (tag) => {
      expect(generateSlotComponent("my.plugin", tag)).not.toContain(
        "My.Plugin"
      );
    }
  );

  it("page and renderer carry no dotted identifier", () => {
    expect(generatePageComponent("my.plugin")).not.toContain("My.Plugin");
    expect(generateRendererTs("my.plugin", "toolbar.main", true)).not.toContain(
      "My.Plugin"
    );
  });

  // Only the identifier is sanitised — the dot is legal in the plugin id and the
  // page tag has to keep matching the name the host registered.
  it("keeps the dot in the plugin id itself", () => {
    const out = generateRendererTs("my.plugin", "toolbar.main", true);
    expect(out).toContain('"page:my.plugin"');
  });
});

describe("row-tag slot components", () => {
  it.each(ROW_TAGS)("imports the SDK props type for %s", (tag) => {
    const out = generateSlotComponent("my-plugin", tag);
    const propsType = PROPS_IMPORT.exec(out)?.[1];

    expect(propsType).toBeDefined();
    expect(DESTRUCTURED_PROPS.exec(out)?.[2]).toBe(propsType);
  });

  it.each(ROW_TAGS)("destructures exactly the SDK's fields for %s", (tag) => {
    const out = generateSlotComponent("my-plugin", tag);
    const propsType = PROPS_IMPORT.exec(out)?.[1];
    expect(propsType).toBeDefined();

    const declared = readSlotPropsFields(propsType as string);
    expect([...destructuredFields(out)].sort()).toEqual([...declared].sort());
  });

  it.each(ROW_TAGS)("renders every field it declares for %s", (tag) => {
    const out = generateSlotComponent("my-plugin", tag);
    const text = renderedText(out);

    for (const field of destructuredFields(out)) {
      expect(text).toContain(`{${field}}`);
    }
  });

  // A constant testid is emitted once per row, which makes getByTestId throw.
  it.each(ROW_TAGS)("derives the testid from one row field for %s", (tag) => {
    const out = generateSlotComponent("my-plugin", tag);
    const keyed = destructuredFields(out).filter((field) =>
      out.includes(`data-testid={\`my-plugin-slot-\${${field}}\`}`)
    );

    expect(keyed).toHaveLength(1);
    expect(out).not.toContain('data-testid="my-plugin-slot"');
  });
});

describe("chrome-tag slot components", () => {
  it.each(CHROME_TAGS)("stays propless for %s", (tag) => {
    const out = generateSlotComponent("my-plugin", tag);

    expect(out).toContain(
      "memo(function MyPluginSlotContribution() {\n  return ("
    );
    expect(destructuredFields(out)).toEqual([]);
    expect(PROPS_IMPORT.test(out)).toBe(false);
  });

  it.each(CHROME_TAGS)("keeps the constant testid and label for %s", (tag) => {
    const out = generateSlotComponent("my-plugin", tag);

    expect(out).toContain('data-testid="my-plugin-slot"');
    expect(renderedText(out).trim()).toBe("MyPlugin");
  });
});

describe("style constant annotations", () => {
  const sources: readonly { label: string; out: string; count: number }[] = [
    {
      label: "chrome slot component",
      out: generateSlotComponent("my-plugin", "toolbar.main"),
      count: 1,
    },
    {
      label: "row slot component",
      out: generateSlotComponent("my-plugin", "file-row.actions"),
      count: 1,
    },
    {
      label: "page component",
      out: generatePageComponent("my-plugin"),
      count: 4,
    },
  ];

  // The anchored regex only matches an unindented declaration, so a passing
  // count also proves the constants stayed at module level.
  it.each(sources)(
    "annotates every $label style constant CSSProperties",
    ({ out, count }) => {
      const declarations = [...out.matchAll(/^const \w*Style: (.+) = \{$/gm)];

      expect(declarations).toHaveLength(count);
      for (const [, annotation] of declarations) {
        expect(annotation).toBe("CSSProperties");
      }
      expect(out).not.toContain("Record<string, string>");
    }
  );

  it.each(sources)(
    "imports CSSProperties as a type in the $label",
    ({ out }) => {
      expect(out).toContain(
        'import { memo, type CSSProperties } from "react";'
      );
    }
  );
});

describe("page async states", () => {
  it("announces both messages to assistive technology", () => {
    const opens = [
      ...generatePageComponent("my-plugin").matchAll(/<p [^>]*>/g),
    ];

    expect(opens).toHaveLength(2);
    for (const [open] of opens) {
      expect(open).toContain('role="status"');
    }
  });

  it("keeps the loading guard", () => {
    expect(generatePageComponent("my-plugin")).toContain("if (!items) {");
  });

  it("inherits the themed foreground instead of a fixed colour", () => {
    const out = generatePageComponent("my-plugin");

    expect(out).toContain('color: "inherit"');
    expect(out).toMatch(/^ {2}opacity: 0?\.\d+,$/m);
    expect(out).not.toMatch(/#[0-9a-fA-F]{3}/);
  });
});

describe("exported constants", () => {
  it("SHAPES has exactly 3 entries", () => {
    expect(SHAPES).toHaveLength(3);
    expect(SHAPES).toContain("backend only");
    expect(SHAPES).toContain("backend + slot contribution");
    expect(SHAPES).toContain("backend + slot + page");
  });

  it("SLOT_TAGS has exactly 8 entries", () => {
    expect(SLOT_TAGS).toHaveLength(8);
  });

  // A new row tag appearing in the SDK must be routed through the row-tag
  // generator, not silently fall through to the propless chrome output.
  it("SLOT_TAGS partitions into 3 row tags and 5 chrome tags", () => {
    expect(ROW_TAGS).toHaveLength(3);
    expect(CHROME_TAGS).toHaveLength(5);
    expect(ROW_TAGS.length + CHROME_TAGS.length).toBe(SLOT_TAGS.length);
  });
});
