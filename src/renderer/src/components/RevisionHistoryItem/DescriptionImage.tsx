// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { ImageSlashIcon, themeVars } from "@epicgames/eds-react";
import { useAppSelector } from "@renderer/state/hooks";
import { lastLoadedRepositoryIdSelector } from "@renderer/state/selectors/lastLoadedRepositorySelector";
import { spacing } from "@renderer/theme/spacing";
import { loadDescriptionImage } from "@renderer/utils/descriptionImageCache";
import { descriptionImageAddressFromSrc } from "@shared/descriptionImage";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { defaultUrlTransform } from "react-markdown";

import type { CssProps } from "@renderer/theme/styles";
import type { ComponentPropsWithoutRef } from "react";
import type { ExtraProps, UrlTransform } from "react-markdown";

const imagePlaceholderStyle: CssProps = {
  display: "inline-flex",
  alignItems: "center",
  gap: spacing(),
  padding: spacing(0.5, 2),
  border: `1px solid ${themeVars.color.border.subtle}`,
  borderRadius: spacing(),
  color: themeVars.color.foreground.secondary,
};

const imageStyle: CssProps = {
  maxWidth: "100%",
  border: `1px solid ${themeVars.color.border.subtle}`,
  borderRadius: spacing(),
};

// react-markdown's default transform blanks the crowd:// scheme; keep it for a
// well-formed image address only, so DescriptionImage can recognise it.
export const descriptionUrlTransform: UrlTransform = (url, key) =>
  key === "src" && descriptionImageAddressFromSrc(url)
    ? url
    : defaultUrlTransform(url);

function useDescriptionImageUrl(address: string | null): string | null {
  const repositoryId = useAppSelector(lastLoadedRepositoryIdSelector);
  const [url, setUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!address || !repositoryId) return;
    let cancelled = false;
    let objectUrl: string | null = null;

    void loadDescriptionImage(repositoryId, address).then((blob) => {
      if (cancelled || !blob) return;
      objectUrl = URL.createObjectURL(blob);
      setUrl(objectUrl);
    });

    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
      setUrl(null);
    };
  }, [address, repositoryId]);

  return url;
}

// Only `crowd://<address>` is loaded, through main and as a blob: URL; every
// other src (remote, data:, relative) stays a placeholder, so repository
// content can never make the app contact an arbitrary host.
export const DescriptionImage = ({
  src,
  alt,
}: ComponentPropsWithoutRef<"img"> & ExtraProps) => {
  const { t } = useTranslation();
  const url = useDescriptionImageUrl(descriptionImageAddressFromSrc(src));
  const label = alt || t("revisions.descriptionImage");

  if (url) {
    return <img src={url} alt={label} css={imageStyle} />;
  }

  return (
    <span role="img" aria-label={label} css={imagePlaceholderStyle}>
      <ImageSlashIcon size={16} aria-hidden />
      <span aria-hidden>{label}</span>
    </span>
  );
};
