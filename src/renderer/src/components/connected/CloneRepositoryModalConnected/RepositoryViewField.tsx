// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// The clone dialog's "Repository view" row: a dropdown of Everything / named
// view files / Choose folders..., and a Load file... button beside it.
// Picking "Choose folders..." hands control to the parent (onChooseFolders)
// instead of rendering the tree itself — the parent already owns the
// dialog's phase and footer buttons, and the tree phase swaps both the same
// way the existing error phase does.

import { Button, Link, Select, Text } from "@epicgames/eds-react";
import { loreRemoteReadViewFile } from "@renderer/state/actions/loreRemoteReadViewFile";
import { useAppDispatch } from "@renderer/state/hooks";
import { spacing } from "@renderer/theme/spacing";
import { findUnsafeViewFilterLine } from "@renderer/utils/viewFilterPathspec";
import { useCallback, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";

import type { RemoteNamedView } from "@renderer/state/actions/loreRemoteListNamedViews";
import type { CssProps } from "@renderer/theme/styles";

export type RepositoryViewSelection =
  | { readonly kind: "everything" }
  | {
      readonly kind: "namedView";
      readonly fileName: string;
      readonly nodeId: number;
      readonly viewRules: readonly string[];
    }
  | { readonly kind: "custom"; readonly viewRules: readonly string[] };

export type RepositoryReadStatus = "idle" | "reading" | "ready" | "failed";

export interface RepositoryViewFieldProps {
  readonly remoteUrl: string;
  readonly pin: { repository: string; revision: string } | undefined;
  readonly readStatus: RepositoryReadStatus;
  readonly readError?: string;
  readonly namedViews: readonly RemoteNamedView[];
  readonly onRetryRead: () => void;
  readonly value: RepositoryViewSelection;
  // Why the parent changed `value` on its own, e.g. after a re-read.
  readonly notice?: string;
  readonly onChange: (value: RepositoryViewSelection) => void;
  readonly onChooseFolders: () => void;
}

const rowStyle: CssProps = {
  display: "flex",
  gap: spacing(),
  alignItems: "flex-end",
};

const fieldWrapperStyle: CssProps = {
  display: "flex",
  flexDirection: "column",
  gap: spacing(),
  marginTop: spacing(2),
};

const selectStyle: CssProps = { flex: 1 };
const loadFileButtonStyle: CssProps = { minWidth: 96 };

const EVERYTHING_VALUE = "everything";
const CHOOSE_FOLDERS_VALUE = "chooseFolders";
const NAMED_VIEW_PREFIX = "namedView:";

function selectedOptionValue(value: RepositoryViewSelection): string {
  if (value.kind === "everything") return EVERYTHING_VALUE;
  if (value.kind === "namedView")
    return `${NAMED_VIEW_PREFIX}${value.fileName}`;
  return CHOOSE_FOLDERS_VALUE;
}

export function RepositoryViewField({
  remoteUrl,
  pin,
  readStatus,
  readError,
  namedViews,
  onRetryRead,
  value,
  notice,
  onChange,
  onChooseFolders,
}: RepositoryViewFieldProps) {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();

  const [isFetchingNamedView, setIsFetchingNamedView] = useState(false);
  const [rowError, setRowError] = useState<string>();

  const options = useMemo(() => {
    const customLabel =
      value.kind === "custom"
        ? t("clone.modal.repositoryView.customView", {
            count: value.viewRules.length,
          })
        : t("clone.modal.repositoryView.chooseFolders");
    return [
      {
        value: EVERYTHING_VALUE,
        label: t("clone.modal.repositoryView.everything"),
      },
      ...namedViews.map((namedView) => ({
        value: `${NAMED_VIEW_PREFIX}${namedView.fileName}`,
        label: namedView.fileName,
      })),
      { value: CHOOSE_FOLDERS_VALUE, label: customLabel },
    ];
  }, [namedViews, value, t]);

  const selectedOption =
    options.find((o) => o.value === selectedOptionValue(value)) ?? null;

  const handleSelectChange = useCallback(
    async (opt: { value: unknown }) => {
      const raw = String(opt.value);
      setRowError(undefined);

      if (raw === EVERYTHING_VALUE) {
        onChange({ kind: "everything" });
        return;
      }
      if (raw === CHOOSE_FOLDERS_VALUE) {
        onChooseFolders();
        return;
      }
      if (!raw.startsWith(NAMED_VIEW_PREFIX) || !pin) return;

      const fileName = raw.slice(NAMED_VIEW_PREFIX.length);
      const namedView = namedViews.find((v) => v.fileName === fileName);
      if (!namedView) return;

      setIsFetchingNamedView(true);
      try {
        const viewRules = await dispatch(
          loreRemoteReadViewFile({
            remoteUrl,
            repository: pin.repository,
            revision: pin.revision,
            nodeId: namedView.nodeId,
          })
        ).unwrap();
        const unsafeLine = findUnsafeViewFilterLine(viewRules);
        if (unsafeLine !== undefined) {
          setRowError(
            t("clone.modal.repositoryView.unsafePattern", {
              line: unsafeLine,
            })
          );
          return;
        }
        onChange({
          kind: "namedView",
          fileName,
          nodeId: namedView.nodeId,
          viewRules,
        });
      } catch (err) {
        console.error(`Failed to read named view "${fileName}":`, err);
        setRowError(
          t("clone.modal.repositoryView.namedViewError", { fileName })
        );
      } finally {
        setIsFetchingNamedView(false);
      }
    },
    [dispatch, namedViews, onChange, onChooseFolders, pin, remoteUrl, t]
  );

  const handleLoadFile = useCallback(async () => {
    setRowError(undefined);
    const result = await window.api.openViewFile();
    if (result.canceled) return;
    if (result.error) {
      setRowError(
        t("clone.modal.repositoryView.loadFileError", { message: result.error })
      );
      return;
    }
    const viewRules = result.viewRules ?? [];
    const unsafeLine = findUnsafeViewFilterLine(viewRules);
    if (unsafeLine !== undefined) {
      setRowError(
        t("clone.modal.repositoryView.unsafePattern", { line: unsafeLine })
      );
      return;
    }
    onChange({ kind: "custom", viewRules });
  }, [onChange, t]);

  const isReading = readStatus === "reading";
  const isFailed = readStatus === "failed";
  // Nothing to browse yet (reading, or no remote data to pin against) — the
  // degraded fallback is just Everything + Load file..., no named views or
  // folder tree.
  const effectiveOptions =
    isFailed || isReading ? options.slice(0, 1) : options;

  return (
    <div css={fieldWrapperStyle}>
      <div css={rowStyle}>
        <Select
          css={selectStyle}
          label={t("clone.modal.repositoryView.label")}
          options={effectiveOptions}
          value={selectedOption}
          onChange={handleSelectChange}
          disabled={isReading || isFetchingNamedView}
          size="sm"
          required
        />
        <Button
          variant="solid"
          onClick={handleLoadFile}
          css={loadFileButtonStyle}
        >
          {t("clone.modal.repositoryView.loadFile")}
        </Button>
      </div>
      {isFailed ? (
        <Text variant="uiSM" color="critical">
          {t("clone.modal.repositoryView.readFailed", { message: readError })}{" "}
          <Link onClick={onRetryRead}>{t("clone.modal.retry")}</Link>
        </Text>
      ) : rowError ? (
        <Text variant="uiSM" color="critical">
          {rowError}
        </Text>
      ) : notice ? (
        // Information about what the dialog changed, not an error.
        <Text variant="uiSM" color="secondary">
          {notice}
        </Text>
      ) : (
        <Text variant="uiSM" color="secondary">
          {t("clone.modal.repositoryView.hint")}
        </Text>
      )}
    </div>
  );
}
