// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Normalizes parser input into a { view, bytes } pair. Node Buffers are often
// views into a pooled ArrayBuffer with a nonzero byteOffset — so honor
// byteOffset/byteLength, don't wrap the whole buffer.

export interface UassetBufferView {
  view: DataView;
  bytes: Uint8Array;
}

export const toUassetBufferView = (
  input: ArrayBuffer | ArrayBufferView
): UassetBufferView => {
  if (input instanceof ArrayBuffer) {
    return { view: new DataView(input), bytes: new Uint8Array(input) };
  }
  const { buffer, byteOffset, byteLength } = input;
  return {
    view: new DataView(buffer, byteOffset, byteLength),
    bytes: new Uint8Array(buffer, byteOffset, byteLength),
  };
};
