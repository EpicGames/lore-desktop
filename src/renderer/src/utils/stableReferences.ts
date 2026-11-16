// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Stable object to be used in cases of ?? {} in selectors or anywhere a new object
// causes rerenders. Null-proto: it stands in for user-keyed maps (file paths,
// branch names), where a plain {} would resolve prototype-name lookups like
// "constructor" to truthy values.
export const STABLE_EMPTY_OBJECT: Record<string, never> = Object.create(null);

// Same purpose for `?? []`: a fresh [] per call defeats downstream memoisation.
// `readonly`, not a cast to string[]: the instance is shared, so push/sort/splice
// would corrupt every other holder. Typing it honestly makes that a compile
// error instead of a strict-mode throw at runtime.
export const STABLE_EMPTY_ARRAY: readonly string[] = Object.freeze([]);
