// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Pure template generators for the plugin scaffolding CLI.
// No filesystem I/O, no prompts — safe to import from tests.

import type { HostSlotPropsMap, SlotTag } from "../slots";

export const COPYRIGHT =
  "// SPDX-FileCopyrightText: 2026 Epic Games, Inc.\n// SPDX-License-Identifier: MIT";

export const SHAPES = [
  "backend only",
  "backend + slot contribution",
  "backend + slot + page",
] as const;

export type PluginShape = (typeof SHAPES)[number];

export const SLOT_TAGS = [
  "toolbar.main",
  "toolbar.right",
  "content.header",
  "sidebar.header",
  "sidebar.footer",
  "file-row.actions",
  "branch-row.actions",
  "revision-row.actions",
] as const satisfies readonly SlotTag[];

type AssertAssignable<Target, Source extends Target> = Source;

// Guards the drift direction `satisfies` cannot: the SDK gaining a slot tag
// that the scaffolder never offers.
type _AllSlotTagsListed = AssertAssignable<(typeof SLOT_TAGS)[number], SlotTag>;

// Dot is a word delimiter, not a literal: plugin names admit it
// (@acme/my.plugin) and pascalIdentifier's output is emitted as a TypeScript
// identifier, where a dot is a syntax error.
export function pascalCase(str: string): string {
  return str
    .replace(/[-_.]+/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase())
    .replace(/\s+/g, "");
}

// TypeScript identifiers cannot start with a digit, but npm package names can
// (e.g. @acme/3d-viewer). Generated filenames must stay in sync with the import
// specifiers that reference them, so both must use this function. pascalCase is
// for human-facing labels only, where the digit prefix would be noise.
export function pascalIdentifier(str: string): string {
  const result = pascalCase(str);
  if (!result) return "Plugin";
  if (/^\d/.test(result)) return `Plugin${result}`;
  return result;
}

export function generateContract(name: string): string {
  const pascal = pascalIdentifier(name);
  return `${COPYRIGHT}

import type { PluginContract } from "@lore-vcs/desktop-plugins-sdk";

// Keys declared here become type-safe in the main and renderer entries:
//   main  → ctx.data is typed by the contract
//   renderer → ctx.data.expose("items", []) enforces the declared type
//   slots → usePluginData("items") returns the declared type
//
// Add keys as your plugin grows; remove the example when you no longer need it.
export interface ${pascal}Contract extends PluginContract {
  renderer: {
    data: {
      // Example: a list of item ids managed by this plugin.
      // Replace with your actual data shape.
      items: readonly string[];
    };
  };
}
`;
}

export function generateMainTs(name: string): string {
  const pascal = pascalIdentifier(name);
  return `${COPYRIGHT}

import { definePluginMain } from "@lore-vcs/desktop-plugins-sdk";

import type { ${pascal}Contract } from "./contract";

export default definePluginMain<${pascal}Contract>(() => ({
  register(reg) {
    reg.log.info("registered");
  },

  activate(ctx) {
    ctx.log.info("activated");
  },

  deactivate(ctx) {
    ctx.log.info("deactivated");
  },
}));
`;
}

export function generateRendererTs(
  name: string,
  slotTag: SlotTag,
  hasPage: boolean
): string {
  const pascal = pascalIdentifier(name);
  const label = pascalCase(name) || pascal;
  const componentName = `${pascal}SlotContribution`;

  const imports: string[] = [];

  if (hasPage) {
    imports.push(`import { lazySlot } from "@lore-vcs/desktop-plugins-sdk";`);
  }

  imports.push(
    `import { definePluginRenderer } from "@lore-vcs/desktop-plugins-sdk/renderer";`
  );

  const registrations: string[] = [];

  imports.push("");
  imports.push(`import { ${componentName} } from "./${componentName}";`);
  registrations.push(`    reg.provide("${slotTag}", ${componentName});`);

  if (hasPage) {
    registrations.push("");
    registrations.push(`    reg.provide(`);
    registrations.push(`      "page:${name}",`);
    registrations.push(
      `      lazySlot(() => import("./pages/${pascal}Page")),`
    );
    registrations.push(`      {`);
    registrations.push(`        nav: {`);
    registrations.push(`          scope: "repository-tabs",`);
    registrations.push(`          label: "${label}",`);
    registrations.push(`          icon: "DisplayFilledIcon",`);
    registrations.push(`          priority: 50,`);
    registrations.push(`        },`);
    registrations.push(`        keepAlive: false,`);
    registrations.push(`      }`);
    registrations.push(`    );`);
  }

  imports.push("");
  imports.push(`import type { ${pascal}Contract } from "./contract";`);

  return `${COPYRIGHT}

${imports.join("\n")}

export default definePluginRenderer<${pascal}Contract>(() => ({
  register(reg) {
${registrations.join("\n")}

    reg.log.info("renderer registered");
  },

  activate(ctx) {
    const items = ctx.data.expose("items", []);
    items.set(["example-item"]);
    ctx.log.info("renderer activated");
  },

  deactivate(ctx) {
    ctx.log.info("renderer deactivated");
  },
}));
`;
}

// Tags the host mounts once per list item, so their props carry the row's
// identifiers. Chrome tags take EmptySlotProps and are excluded by the
// `keyof … extends never` test, so adding a row tag to the SDK makes
// ROW_SLOT_PROPS a compile error rather than a silently propless contribution.
type RowSlotTag = {
  [T in SlotTag]: [keyof HostSlotPropsMap[T]] extends [never] ? never : T;
}[SlotTag];

interface RowSlotDescriptor {
  readonly propsType: string;
  readonly identifier: string;
  readonly extra: readonly string[];
}

// identifier/extra are keyed to the tag's own props, so a renamed SDK field
// breaks here instead of generating a plugin that destructures nothing.
type RowSlotDescriptorFor<T extends RowSlotTag> = {
  readonly propsType: string;
  readonly identifier: keyof HostSlotPropsMap[T] & string;
  readonly extra: readonly (keyof HostSlotPropsMap[T] & string)[];
};

const ROW_SLOT_PROPS: {
  readonly [T in RowSlotTag]: RowSlotDescriptorFor<T>;
} = {
  "file-row.actions": {
    propsType: "FileRowSlotProps",
    identifier: "filePath",
    extra: ["nodeType"],
  },
  "branch-row.actions": {
    propsType: "BranchRowSlotProps",
    identifier: "branchName",
    extra: [],
  },
  "revision-row.actions": {
    propsType: "RevisionRowSlotProps",
    identifier: "revisionHash",
    extra: ["revisionNumber"],
  },
};

function rowSlotDescriptor(tag: SlotTag): RowSlotDescriptor | undefined {
  // Widened so a chrome tag indexes to undefined; ROW_SLOT_PROPS' own key set
  // is row tags only, which no SlotTag value can be narrowed to here.
  const table: Partial<Record<SlotTag, RowSlotDescriptor>> = ROW_SLOT_PROPS;
  return table[tag];
}

const CONTAINER_STYLE = `const containerStyle: CSSProperties = {
  display: "inline-flex",
  alignItems: "center",
  padding: "2px 6px",
  fontSize: "12px",
};`;

export function generateSlotComponent(name: string, slotTag: SlotTag): string {
  const pascal = pascalIdentifier(name);
  const label = pascalCase(name) || pascal;
  const componentName = `${pascal}SlotContribution`;
  const row = rowSlotDescriptor(slotTag);

  if (!row) {
    return `${COPYRIGHT}

import { memo, type CSSProperties } from "react";

${CONTAINER_STYLE}

export const ${componentName} = memo(function ${componentName}() {
  return (
    <span style={containerStyle} data-testid="${name}-slot">
      ${label}
    </span>
  );
});
`;
  }

  const destructured = [row.identifier, ...row.extra]
    .map((field) => `  ${field},`)
    .join("\n");
  const extraExpressions = row.extra.map((field) => `{${field}}`).join(", ");
  const detail = extraExpressions
    ? `{${row.identifier}} (${extraExpressions})`
    : `{${row.identifier}}`;

  return `${COPYRIGHT}

import { memo, type CSSProperties } from "react";

import type { ${row.propsType} } from "@lore-vcs/desktop-plugins-sdk";

${CONTAINER_STYLE}

// The host mounts this once per row, so a constant data-testid collides across
// rows — derive it from the row's identifier.
export const ${componentName} = memo(function ${componentName}({
${destructured}
}: ${row.propsType}) {
  return (
    <span style={containerStyle} data-testid={\`${name}-slot-\${${row.identifier}}\`}>
      ${label}: ${detail}
    </span>
  );
});
`;
}

export function generatePageComponent(name: string): string {
  const pascal = pascalIdentifier(name);
  const label = pascalCase(name) || pascal;

  return `${COPYRIGHT}

import { createPluginDataHook } from "@lore-vcs/desktop-plugins-sdk/react";
import { memo, type CSSProperties } from "react";

import type { ${pascal}Contract } from "../contract";

const usePluginData = createPluginDataHook<${pascal}Contract>();

const pageStyle: CSSProperties = {
  display: "flex",
  flexDirection: "column",
  padding: "16px",
  gap: "8px",
};

// Inherited foreground plus opacity rather than a fixed grey: the host ships a
// light and a dark theme, and no single hex clears contrast against both.
const emptyStyle: CSSProperties = {
  color: "inherit",
  opacity: 0.7,
  fontStyle: "italic",
};

const listStyle: CSSProperties = {
  listStyle: "none",
  margin: "0",
  padding: "0",
  display: "flex",
  flexDirection: "column",
  gap: "4px",
};

const itemStyle: CSSProperties = {
  padding: "4px 8px",
  borderRadius: "4px",
  fontSize: "13px",
};

export default memo(function ${pascal}Page() {
  const [items] = usePluginData("items");

  if (!items) {
    return (
      <div style={pageStyle} data-testid="${name}-page">
        <h2>${label}</h2>
        <p style={emptyStyle} role="status">Loading…</p>
      </div>
    );
  }

  return (
    <div style={pageStyle} data-testid="${name}-page">
      <h2>${label}</h2>
      {items.length === 0 ? (
        <p style={emptyStyle} role="status">No items yet.</p>
      ) : (
        <ul style={listStyle}>
          {items.map((id) => (
            <li key={id} style={itemStyle}>
              {id}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
});
`;
}
