// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import {
  ArrowRightArrowLeftHorizontalIcon,
  BranchIcon,
  Button,
  ComboBox,
  EDSProvider,
  highDensityThemeClass,
  Modal,
  ModalContent,
  ModalFooter,
  ModalHeader,
  type Option,
  Text,
  TextField,
  themeVars,
} from "@epicgames/eds-react";
import { ajvResolver } from "@hookform/resolvers/ajv";
import { loreBranchCreate } from "@renderer/state/actions/loreBranchCreate";
import { useAppDispatch, useAppSelector } from "@renderer/state/hooks";
import { lastLoadedRepositoryBranchNamesSelector } from "@renderer/state/selectors/lastLoadedRepositoryCombinedBranches";
import { lastLoadedRepositoryCurrentBranchHasStagedFilesSelector } from "@renderer/state/selectors/lastLoadedRepositoryCurrentBranchHasStagedFilesSelector";
import { lastLoadedRepositorySelectedBranchNameSelector } from "@renderer/state/selectors/lastLoadedRepositorySelectedBranchSelector";
import {
  lastLoadedRepositoryIdSelector,
  lastLoadedRepositoryRepositoryPathSelector,
} from "@renderer/state/selectors/lastLoadedRepositorySelector";
import { setCreateBranchError } from "@renderer/state/slices/branchesSlice";
import { spacing } from "@renderer/theme/spacing";
import { branchCreateErrorMessage } from "@renderer/utils/branchCreateErrorMessage";
import { validateBranchName } from "@renderer/utils/branchNameValidation";
import { FIELD_LIMITS } from "@renderer/utils/fieldLimits";
import { buildBranchesUrl, safeDecode } from "@renderer/utils/urlHelpers";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { type Control, Controller, useForm, useWatch } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { useParams } from "react-router-dom";
import { push } from "redux-first-history";

import type { CssProps } from "@renderer/theme/styles";
import type { JSONSchemaType } from "ajv";
import type { DetailedHTMLProps, HTMLAttributes } from "react";

const contentContainerStyle: CssProps = {
  display: "flex",
  alignItems: "flex-start",
  gap: spacing(),
  width: "100%",
};

const branchInputStyle: CssProps = {
  flex: 1,
};

const arrowsStyle: CssProps = {
  marginTop: spacing(6),
};

const errorMessageStyle: CssProps = {
  color: themeVars.color.foreground.critical,
  paddingTop: spacing(3),
};

const comboBoxMenuProps: DetailedHTMLProps<
  HTMLAttributes<HTMLDivElement>,
  HTMLDivElement
> = {
  style: {
    maxHeight: "200px",
  },
};

const branchIcon = <BranchIcon />;

const branchNameInputProps = { maxLength: FIELD_LIMITS.BRANCH_NAME };

type NewBranchFormSchema = {
  branchBaseValue: Option<string>;
  branchNewValue: string;
};

const schema: JSONSchemaType<NewBranchFormSchema> = {
  type: "object",
  properties: {
    branchBaseValue: {
      type: "object",
      properties: {
        value: { type: "string" },
        label: { type: "string" },
        disabled: { type: "boolean", nullable: true },
      },
      required: ["label", "value"],
    },
    branchNewValue: {
      type: "string",
      maxLength: FIELD_LIMITS.BRANCH_NAME,
    },
  },
  required: ["branchNewValue"],
  additionalProperties: false,
};

type NewBranchSubmitButtonProps = {
  control: Control<NewBranchFormSchema>;
  errorMessage: string | null;
  currentBranchHasStagedFiles: boolean | null;
  formDisabled: boolean;
  onErrorCleared: () => void;
};

// Subscribes to the name below the form root, so typing never re-renders
// the root and its base-branch ComboBox.
const NewBranchSubmitButton = ({
  control,
  errorMessage,
  currentBranchHasStagedFiles,
  formDisabled,
  onErrorCleared,
}: NewBranchSubmitButtonProps) => {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const branchNewValue = useWatch({ control, name: "branchNewValue" });
  const branchBaseName = useWatch({ control, name: "branchBaseValue" })?.value;
  const branchNameError = useMemo(
    () => validateBranchName(branchNewValue ?? ""),
    [branchNewValue]
  );

  // The error names the attempted branch and parent, so editing either makes
  // it stale; clearing also re-enables Create.
  useEffect(() => {
    if (errorMessage) {
      dispatch(setCreateBranchError(null));
      onErrorCleared();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [branchNewValue, branchBaseName, dispatch]);

  return (
    <Button
      type="submit"
      form="new-branch-form"
      disabled={
        !!currentBranchHasStagedFiles ||
        !!errorMessage ||
        !branchNewValue ||
        !!branchNameError ||
        formDisabled
      }
    >
      {t("branches.dialog.button.create")}
    </Button>
  );
};

export const NewBranchFormConnected = () => {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const repositoryId = useAppSelector(lastLoadedRepositoryIdSelector);
  const repositoryPath = useAppSelector(
    lastLoadedRepositoryRepositoryPathSelector
  );
  const branchBaseNameFromURL = safeDecode(useParams()["*"]);

  const currentBranchName = useAppSelector(
    lastLoadedRepositorySelectedBranchNameSelector
  );
  const currentBranchHasStagedFiles = useAppSelector(
    lastLoadedRepositoryCurrentBranchHasStagedFilesSelector
  );

  const { control, handleSubmit, reset } = useForm<NewBranchFormSchema>({
    defaultValues: {
      branchBaseValue: {
        value: branchBaseNameFromURL || currentBranchName || "",
        label: branchBaseNameFromURL || currentBranchName || "",
      },
    },
    resolver: ajvResolver(schema),
  });

  const branchNames = useAppSelector(lastLoadedRepositoryBranchNamesSelector);
  const errorMessage = useAppSelector(
    (state) => state.branches.createBranchError
  );

  const [formDisabled, setFormDisabled] = useState<boolean>(false);

  // Base name behind the current unloaded-base error, or null when the create
  // error is something else. Identifies that one error without comparing
  // translated strings; must be cleared everywhere the error is replaced.
  const unloadedBaseNameRef = useRef<string | null>(null);

  // NewBranchSubmitButton clears the create error when the name changes.
  const handleErrorCleared = useCallback(() => {
    unloadedBaseNameRef.current = null;
    setFormDisabled(false);
  }, []);

  // The list can finish loading after the user has already submitted; drop the
  // error once the base it named is there, or the message tells the user to
  // retry while the disabled Create button never lets them.
  useEffect(() => {
    const unloadedBaseName = unloadedBaseNameRef.current;
    if (unloadedBaseName && branchNames.includes(unloadedBaseName)) {
      unloadedBaseNameRef.current = null;
      dispatch(setCreateBranchError(null));
    }
  }, [branchNames, dispatch]);

  const handleCloseDialog = useCallback(() => {
    reset();
    setFormDisabled(false);
    unloadedBaseNameRef.current = null;
    dispatch(setCreateBranchError(null));
    if (repositoryId) {
      dispatch(push(buildBranchesUrl(repositoryId)));
    }
  }, [dispatch, repositoryId, reset]);

  const onOpenChange = useCallback(
    (isOpen: boolean) => {
      if (!isOpen) {
        handleCloseDialog();
      }
    },
    [handleCloseDialog]
  );

  const handleClose = useCallback(() => {
    onOpenChange(false);
  }, [onOpenChange]);

  const onSubmit = useCallback(
    async ({ branchBaseValue, branchNewValue }: NewBranchFormSchema) => {
      // The default base is read once at mount and can name a branch the list
      // hasn't loaded yet; surface that instead of leaving the dialog inert.
      if (!branchNames.includes(branchBaseValue.value)) {
        const message = t("branches.dialog.error.baseBranchNotLoaded", {
          name: branchBaseValue.value,
        });
        unloadedBaseNameRef.current = branchBaseValue.value;
        dispatch(setCreateBranchError(message));
        return;
      }
      if (
        repositoryId &&
        repositoryPath &&
        branchNewValue &&
        !validateBranchName(branchNewValue)
      ) {
        setFormDisabled(true);
        try {
          await dispatch(
            loreBranchCreate({
              repositoryId,
              repositoryPath,
              branch: branchNewValue,
              baseBranch:
                branchBaseValue.value !== currentBranchName
                  ? branchBaseValue.value
                  : undefined,
            })
          ).unwrap();
          handleCloseDialog();
        } catch (error) {
          setFormDisabled(false);
          unloadedBaseNameRef.current = null;
          dispatch(setCreateBranchError(branchCreateErrorMessage(error, t)));
          console.error((error as Error).message ?? String(error));
        }
      }
    },
    [
      branchNames,
      currentBranchName,
      dispatch,
      handleCloseDialog,
      repositoryId,
      repositoryPath,
      t,
    ]
  );

  const branchOptions: Option<string>[] = useMemo(
    () => branchNames.map((name) => ({ label: name, value: name })),
    [branchNames]
  );

  if (!repositoryId) return null;

  return (
    <EDSProvider themeClass={highDensityThemeClass}>
      <Modal
        aria-label="new-branch-dialog"
        isOpen
        width={640}
        onOpenChange={onOpenChange}
      >
        <ModalHeader
          eyebrow={t("branches.dialog.create.title")}
          closeLabel="close-new-branch-dialog"
          close={handleClose}
        />
        <ModalContent>
          <form id="new-branch-form" onSubmit={handleSubmit(onSubmit)}>
            <div css={contentContainerStyle}>
              <Controller
                name="branchBaseValue"
                control={control}
                render={({ field: { onChange, value } }) => (
                  <ComboBox
                    disabled={!branchNames.length}
                    required
                    options={branchOptions}
                    label={t("branches.dialog.selector.parentBranch.label")}
                    startAdornment={branchIcon}
                    value={value}
                    css={branchInputStyle}
                    onChange={onChange}
                    menuProps={comboBoxMenuProps}
                    menuPlacement="bottom"
                    error={
                      currentBranchHasStagedFiles
                        ? t("branches.dialog.selector.parentBranch.error")
                        : undefined
                    }
                  />
                )}
              />
              <ArrowRightArrowLeftHorizontalIcon size={24} css={arrowsStyle} />
              <Controller
                defaultValue=""
                name="branchNewValue"
                control={control}
                render={({ field: { onChange, value } }) => {
                  const branchNameError = validateBranchName(value ?? "");
                  return (
                    <TextField
                      css={branchInputStyle}
                      required
                      label={t("branches.dialog.selector.branchName")}
                      startAdornment={branchIcon}
                      characterLimit={FIELD_LIMITS.BRANCH_NAME}
                      charactersLeftLabel={t("textField.charactersLeft")}
                      charactersExceededLabel={t(
                        "textField.charactersExceeded"
                      )}
                      inputProps={branchNameInputProps}
                      onChange={onChange}
                      value={value}
                      error={branchNameError ? t(branchNameError) : undefined}
                    />
                  );
                }}
              />
            </div>
            {errorMessage ? (
              <Text variant="paragraphMD" css={errorMessageStyle}>
                {errorMessage}
              </Text>
            ) : null}
          </form>
        </ModalContent>
        <ModalFooter
          closeButton={
            <Button variant="solid" onClick={handleCloseDialog}>
              {t("confirmationDialog.cancel")}
            </Button>
          }
          submitButton={
            <NewBranchSubmitButton
              control={control}
              errorMessage={errorMessage}
              currentBranchHasStagedFiles={currentBranchHasStagedFiles}
              formDisabled={formDisabled}
              onErrorCleared={handleErrorCleared}
            />
          }
        />
      </Modal>
    </EDSProvider>
  );
};
