import type { UploadKind } from "../Storage/types";

export interface DetectedFileType {
  kind: UploadKind;
  mime: string;
  extension: string;
}

function matches(bytes: Uint8Array, signature: number[], offset = 0): boolean {
  if (bytes.length < offset + signature.length) return false;
  return signature.every((byte, index) => bytes[offset + index] === byte);
}

function ascii(bytes: Uint8Array, offset: number, length: number): string {
  if (bytes.length < offset + length) return "";
  return String.fromCharCode(...bytes.subarray(offset, offset + length));
}

function asciiSignature(value: string): number[] {
  return [...value].map((char) => char.charCodeAt(0));
}

/**
 * Detect the file type from magic bytes, not from the header/extension the
 * client sent.
 *
 * Deliberately raster images + PDF only: SVG and HTML are rejected because
 * they can be used for XSS when the file is served back to a browser.
 */
export function detectFileType(bytes: Uint8Array): DetectedFileType | null {
  if (matches(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) {
    return { kind: "image", mime: "image/png", extension: "png" };
  }

  if (matches(bytes, [0xff, 0xd8, 0xff])) {
    return { kind: "image", mime: "image/jpeg", extension: "jpg" };
  }

  if (matches(bytes, asciiSignature("GIF87a")) || matches(bytes, asciiSignature("GIF89a"))) {
    return { kind: "image", mime: "image/gif", extension: "gif" };
  }

  if (matches(bytes, asciiSignature("RIFF")) && ascii(bytes, 8, 4) === "WEBP") {
    return { kind: "image", mime: "image/webp", extension: "webp" };
  }

  if (matches(bytes, asciiSignature("%PDF-"))) {
    return { kind: "pdf", mime: "application/pdf", extension: "pdf" };
  }

  return null;
}
