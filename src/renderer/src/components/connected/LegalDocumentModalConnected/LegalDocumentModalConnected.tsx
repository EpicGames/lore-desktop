// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import {
  Button,
  EDSProvider,
  ExclamationCircleIcon,
  highDensityThemeClass,
  Modal,
  ModalContent,
  ModalFooter,
  ModalHeader,
  ProgressIndicator,
  Text,
  themeVars,
} from "@epicgames/eds-react";
import { spacing } from "@renderer/theme/spacing";
import { markdownContentStyle } from "@renderer/theme/styles";
import { memo, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

import type { CssProps } from "@renderer/theme/styles";

const modalContentStyle: CssProps = {
  height: "600px",
  // Always reserve the scrollbar gutter so the content doesn't shift sideways
  // when the (scrollable) document replaces the short loading/error state.
  scrollbarGutter: "stable",
};

// Plain-text documents (e.g. the licenses dump) render verbatim in a monospace
// block; markdown documents (e.g. the license notice) render formatted. They
// use uiSM so the LICENSE file's longest lines fit the dialog without wrapping
// a second time.
const plainTextStyle: CssProps = {
  whiteSpace: "pre-wrap",
  wordBreak: "break-word",
  fontFamily: "monospace",
};

const stateBoxStyle: CssProps = {
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  gap: spacing(2),
  height: "100%",
  padding: spacing(2),
};

const remarkPlugins = [remarkGfm];

// markdownContentStyle is tuned for the full-page file viewer; its headings are
// oversized inside an 800px modal. Scope down the heading sizes / top margins
// for a document-in-a-dialog while keeping the shared body conventions.
const compactMarkdownStyle: CssProps = {
  "& h1": {
    fontSize: themeVars.typography.heading.size.lg,
    marginTop: 0,
    marginBottom: themeVars.size.dimension[12],
  },
  "& h2": {
    fontSize: themeVars.typography.heading.size.md,
    marginTop: themeVars.size.dimension[16],
    marginBottom: themeVars.size.dimension[8],
  },
  "& h3, & h4, & h5, & h6": {
    fontSize: themeVars.typography.heading.size.sm,
    marginTop: themeVars.size.dimension[12],
    marginBottom: themeVars.size.dimension[8],
  },
};

interface Props {
  open: boolean;
  onClose: () => void;
  // Modal title (eyebrow).
  title: string;
  // Fetches the document text; called lazily on first open.
  fetchDocument: () => Promise<string>;
  // When true, render the text as markdown; otherwise as a plain monospace block.
  markdown?: boolean;
}

// Shows a bundled legal document (license notice, third-party licenses). The text
// is fetched lazily on first open and kept in local state — not in Redux.
export const LegalDocumentModalConnected = memo(
  function LegalDocumentModalConnected({
    open,
    onClose,
    title,
    fetchDocument,
    markdown = false,
  }: Props) {
    const { t } = useTranslation();
    const [text, setText] = useState<string | null>(null);
    const [isLoading, setIsLoading] = useState(false);
    const [hasError, setHasError] = useState(false);

    useEffect(() => {
      // Fetch once, the first time the modal opens.
      if (!open || text !== null || isLoading) return;
      setIsLoading(true);
      setHasError(false);
      fetchDocument()
        .then(setText)
        .catch((error) => {
          console.error("Failed to load legal document:", error);
          setHasError(true);
        })
        .finally(() => setIsLoading(false));
    }, [open, text, isLoading, fetchDocument]);

    const renderContent = () => {
      if (isLoading) {
        return (
          <div css={stateBoxStyle}>
            <ProgressIndicator label={t("legal.loading")} />
          </div>
        );
      }
      if (hasError) {
        return (
          <div css={stateBoxStyle}>
            <ExclamationCircleIcon size={16} color="critical" />
            <Text variant="uiMD" color="critical">
              {t("legal.error")}
            </Text>
          </div>
        );
      }
      if (markdown) {
        return (
          <div css={[markdownContentStyle, compactMarkdownStyle]}>
            <ReactMarkdown remarkPlugins={remarkPlugins}>{text}</ReactMarkdown>
          </div>
        );
      }
      return (
        <Text variant="uiSM" css={plainTextStyle} color="secondary">
          {text}
        </Text>
      );
    };

    return (
      <EDSProvider themeClass={highDensityThemeClass}>
        <Modal
          aria-label="legal-document-modal"
          isOpen={open}
          width={800}
          onOpenChange={onClose}
        >
          <ModalHeader
            eyebrow={title}
            closeLabel="close-legal-document-modal"
            close={onClose}
          />
          <ModalContent css={modalContentStyle}>{renderContent()}</ModalContent>
          <ModalFooter
            closeButton={
              <Button variant="solid" onClick={onClose}>
                {t("close")}
              </Button>
            }
          />
        </Modal>
      </EDSProvider>
    );
  }
);
