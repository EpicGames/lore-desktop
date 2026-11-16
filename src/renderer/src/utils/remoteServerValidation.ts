// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { ajvResolver } from "@hookform/resolvers/ajv";
import { FIELD_LIMITS } from "@renderer/utils/fieldLimits";

import type { JSONSchemaType } from "ajv";
import type { Resolver } from "react-hook-form";

// Shared by the Add/Modify forms so they can't drift.
export type RemoteServerFormSchema = {
  name: string;
  url: string;
};

const URL_SCHEME_PATTERN = "^[A-Za-z][A-Za-z0-9+.-]*://";

// Schemes the Lore server supports; grpc(s) is the only option behind
// UDP-blocking firewalls. Legacy urc(s) is dropped. new URL() yields "lores:".
const ALLOWED_URL_SCHEMES = ["lore:", "lores:", "grpc:", "grpcs:"];

const schema: JSONSchemaType<RemoteServerFormSchema> = {
  type: "object",
  properties: {
    name: {
      type: "string",
      minLength: 1,
      maxLength: FIELD_LIMITS.REMOTE_NAME,
      not: { pattern: URL_SCHEME_PATTERN },
      errorMessage: { not: "addRemoteServer.error.nameIsUrl" },
    },
    // Deep URL checks live in serverFormResolver; JSON Schema can't express them.
    url: { type: "string", minLength: 1 },
  },
  required: ["name", "url"],
  additionalProperties: false,
};

// No path/query/fragment: the repository is picked later. Returns an i18n key.
export function validateServerUrl(value: string): string | null {
  let url: URL;
  try {
    url = new URL(value.trim());
  } catch {
    return "addRemoteServer.error.urlInvalid";
  }
  if (!ALLOWED_URL_SCHEMES.includes(url.protocol)) {
    return "addRemoteServer.error.urlScheme";
  }
  // Opaque inputs like "lore:foo" parse but have no host.
  if (!url.hostname) {
    return "addRemoteServer.error.urlInvalid";
  }
  if (url.pathname !== "" && url.pathname !== "/") {
    return "addRemoteServer.error.urlHasPath";
  }
  if (url.search || url.hash) {
    return "addRemoteServer.error.urlInvalid";
  }
  return null;
}

const baseResolver = ajvResolver(schema);

// Adds the URL parse and a blank-name guard (minLength passes "   ") on top of
// ajv. Messages are i18n keys.
export const serverFormResolver: Resolver<RemoteServerFormSchema> = async (
  values,
  context,
  options
) => {
  const result = await baseResolver(values, context, options);
  const errors = { ...result.errors };

  if (!errors.name && !(values.name ?? "").trim()) {
    errors.name = {
      type: "validate",
      message: "addRemoteServer.error.nameBlank",
    };
  }

  if (!errors.url) {
    const urlError = validateServerUrl(values.url ?? "");
    if (urlError) {
      errors.url = { type: "validate", message: urlError };
    }
  }

  // ajvResolver clears `values` on failure; mirror that for our added errors.
  if (Object.keys(errors).length > 0) {
    return { values: {}, errors };
  }
  return result;
};
