// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { spacing } from "@renderer/theme/spacing";
import { markdownContentStyle } from "@renderer/theme/styles";
import { MAX_HIGHLIGHT_CHARS } from "@renderer/utils/highlight/highlightToHastLines";
import { isRegistered, lowlight } from "@renderer/utils/highlight/lowlight";
import { darkerGreen, darkerRed } from "@renderer/utils/highlight/theme";
import { toJsxRuntime } from "hast-util-to-jsx-runtime";
import {
  Children,
  type ComponentProps,
  type ComponentPropsWithoutRef,
  type ReactElement,
  type ReactNode,
  isValidElement,
  memo,
  useMemo,
} from "react";
import { Fragment, jsx, jsxs } from "react/jsx-runtime";
import { useTranslation } from "react-i18next";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

import { MARKDOWN_ROOT_ATTR, MarkdownLink } from "../MarkdownLink";
import { safeMarkdownComponents } from "../RevisionHistoryItem/safeMarkdownLink";

import type { CssProps } from "@renderer/theme/styles";
import type { Components, ExtraProps } from "react-markdown";

const rootStyle: CssProps = {
  padding: spacing(8),
  overflowY: "auto",
  height: "100%",
  scrollBehavior: "smooth",
  "& :is(h1, h2, h3, h4, h5, h6)": {
    scrollMarginTop: spacing(4),
  },
};

type PluginList = NonNullable<
  ComponentProps<typeof ReactMarkdown>["remarkPlugins"]
>;
const remarkPlugins: PluginList = [remarkGfm];

// Custom <pre> adapter — react-markdown only emits <pre> for fenced code
// blocks, so this is a safe place to apply syntax highlighting without
// touching inline `code` spans. Runs the block through the project's
// existing lowlight instance so markdown and the diff viewer share the
// same language set (including the custom `verse` language) and emit the
// same hljs-* class names that the global github-dark CSS styles.
// highlightAuto runs every grammar synchronously, so large unlabelled code
// (generated output pasted into a README) freezes the window. The cap is on the
// whole document, not per block, since many blocks under a per-block cap add
// up; past it unlabelled blocks are shown plain. A labelled block runs one
// grammar.
export const MAX_AUTO_HIGHLIGHT_CHARS = 20_000;

const renderPreBlock = (
  { children, ...rest }: ComponentPropsWithoutRef<"pre">,
  allowAutoDetect: boolean
) => {
  const child = Children.toArray(children)[0];

  if (
    !isValidElement(child) ||
    (child as ReactElement<{ children?: unknown }>).type !== "code"
  ) {
    return <pre {...rest}>{children}</pre>;
  }

  const codeEl = child as ReactElement<{
    className?: string;
    children?: unknown;
  }>;
  const { className, children: codeChildren } = codeEl.props;
  const langMatch = /language-([\w-]+)/.exec(className ?? "");
  const requestedLang = langMatch?.[1];

  const code = String(codeChildren ?? "").replace(/\n$/, "");
  const tree =
    code.length > MAX_HIGHLIGHT_CHARS
      ? null
      : isRegistered(requestedLang)
        ? lowlight.highlight(requestedLang, code)
        : allowAutoDetect
          ? lowlight.highlightAuto(code)
          : null;
  if (!tree) {
    return (
      <pre {...rest}>
        <code className={requestedLang ? `language-${requestedLang}` : ""}>
          {code}
        </code>
      </pre>
    );
  }
  const detectedLang = tree.data?.language ?? requestedLang;

  return (
    <pre {...rest}>
      <code className={detectedLang ? `hljs language-${detectedLang}` : "hljs"}>
        {toJsxRuntime(tree, { Fragment, jsx, jsxs })}
      </code>
    </pre>
  );
};

const makePreBlock = (allowAutoDetect: boolean) => {
  const PreBlock = (props: ComponentPropsWithoutRef<"pre">) =>
    renderPreBlock(props, allowAutoDetect);
  PreBlock.displayName = allowAutoDetect
    ? "Markdown_pre"
    : "Markdown_pre_noAutoDetect";
  return PreBlock;
};

// Plain text of a heading's (possibly nested) children, for slug generation.
const nodeText = (node: ReactNode): string => {
  if (node === null || node === undefined || typeof node === "boolean") {
    return "";
  }
  if (typeof node === "string" || typeof node === "number") {
    return String(node);
  }
  if (Array.isArray(node)) {
    return node.map(nodeText).join("");
  }
  if (isValidElement(node)) {
    return nodeText((node.props as { children?: ReactNode }).children);
  }
  return "";
};

// Slug rules matching common renderers so in-file anchors like `[Setup](#setup)`
// resolve to a heading id.
const slugify = (text: string): string =>
  text
    .trim()
    .toLowerCase()
    .replace(/[^\w\s-]/g, "")
    .replace(/\s+/g, "-");

type HeadingTag = "h1" | "h2" | "h3" | "h4" | "h5" | "h6";

// react-markdown emits headings without ids; add slugged ids so anchors resolve.
const makeHeading = (Tag: HeadingTag) => {
  const Heading = ({
    node: _node,
    children,
    ...rest
  }: ComponentPropsWithoutRef<HeadingTag> & ExtraProps) => (
    <Tag id={slugify(nodeText(children))} {...rest}>
      {children}
    </Tag>
  );
  Heading.displayName = `Markdown_${Tag}`;
  return Heading;
};

const components: Components = {
  pre: makePreBlock(true),
  a: MarkdownLink,
  // Repository markdown is untrusted. The packaged app runs on a file: page,
  // where an image like `//host/share/a.png` loads from a network share as soon
  // as the file is previewed, which on Windows sends the user's NTLM hash.
  img: safeMarkdownComponents.img,
  h1: makeHeading("h1"),
  h2: makeHeading("h2"),
  h3: makeHeading("h3"),
  h4: makeHeading("h4"),
  h5: makeHeading("h5"),
  h6: makeHeading("h6"),
};

const componentsWithoutAutoDetect: Components = {
  ...components,
  pre: makePreBlock(false),
};

const decoder = new TextDecoder();

const highlightBackground: Record<"added" | "deleted", string> = {
  added: darkerGreen,
  deleted: darkerRed,
};

export interface IFilesTreeMarkdownFileProps {
  content: ArrayBuffer | string;
  // Whole-container tint for added/deleted files.
  highlight?: "added" | "deleted";
}

// Parsing and rendering run synchronously on the UI thread, and a repository's
// README is opened automatically, so a huge one would freeze the app with no
// user action. Same bound as the code view's highlighting.
export const MAX_MARKDOWN_PREVIEW_CHARS = MAX_HIGHLIGHT_CHARS;

export const FilesTreeMarkdownFile = memo(function FilesTreeMarkdownFile({
  content,
  highlight,
}: IFilesTreeMarkdownFileProps) {
  const { t } = useTranslation();
  const markdown = useMemo(
    () => (typeof content === "string" ? content : decoder.decode(content)),
    [content]
  );
  const tooLarge = markdown.length > MAX_MARKDOWN_PREVIEW_CHARS;

  return (
    <div
      css={rootStyle}
      style={
        highlight ? { background: highlightBackground[highlight] } : undefined
      }
      {...{ [MARKDOWN_ROOT_ATTR]: "" }}
    >
      <div css={markdownContentStyle}>
        {tooLarge ? (
          <p role="status">{t("filesTree.files.markdownTooLarge")}</p>
        ) : (
          <ReactMarkdown
            remarkPlugins={remarkPlugins}
            components={
              markdown.length > MAX_AUTO_HIGHLIGHT_CHARS
                ? componentsWithoutAutoDetect
                : components
            }
          >
            {markdown}
          </ReactMarkdown>
        )}
      </div>
    </div>
  );
});
