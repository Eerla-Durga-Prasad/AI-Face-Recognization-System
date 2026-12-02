export const DESCRIPTOR_LENGTH = 128;

/**
 * Validates that an input is a finite 128-dimensional face descriptor.
 */
export function isValidDescriptor(values: unknown): values is number[] {
  if (!Array.isArray(values) && !(values instanceof Float32Array)) {
    return false;
  }
  const arr = Array.from(values);
  if (arr.length !== DESCRIPTOR_LENGTH) {
    return false;
  }
  let sumSq = 0;
  for (let i = 0; i < arr.length; i++) {
    const v = arr[i];
    if (typeof v !== "number" || !Number.isFinite(v)) {
      return false;
    }
    sumSq += v * v;
  }
  return sumSq > 1e-6;
}

/**
 * Encodes a 128-d Float32Array (or number[]) into a Postgres BYTEA hex string (\x...).
 */
export function encodeDescriptorToByteaHex(
  descriptor: Float32Array | number[]
): string {
  const float32 =
    descriptor instanceof Float32Array
      ? descriptor
      : new Float32Array(descriptor);

  if (float32.length !== DESCRIPTOR_LENGTH) {
    throw new Error(`Expected ${DESCRIPTOR_LENGTH}-d descriptor, got ${float32.length}`);
  }

  const bytes = new Uint8Array(
    float32.buffer,
    float32.byteOffset,
    float32.byteLength
  );

  let hex = "\\x";
  for (let i = 0; i < bytes.length; i++) {
    hex += bytes[i].toString(16).padStart(2, "0");
  }
  return hex;
}

/**
 * Decodes a Postgres BYTEA value (hex string `\x...` or JSON/number array) into a 128-d number array.
 */
export function decodeDescriptorFromBytea(raw: unknown): number[] | null {
  if (!raw) return null;

  if (Array.isArray(raw)) {
    return isValidDescriptor(raw) ? raw : null;
  }

  if (raw instanceof Float32Array) {
    const arr = Array.from(raw);
    return isValidDescriptor(arr) ? arr : null;
  }

  if (typeof raw === "string") {
    const trimmed = raw.trim();
    if (trimmed.startsWith("\\x") || trimmed.startsWith("\\X")) {
      const hex = trimmed.slice(2);
      if (hex.length === DESCRIPTOR_LENGTH * 4 * 2) {
        const bytes = new Uint8Array(hex.length / 2);
        for (let i = 0; i < bytes.length; i++) {
          bytes[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
        }
        const floats = new Float32Array(bytes.buffer);
        const arr = Array.from(floats);
        return isValidDescriptor(arr) ? arr : null;
      }
      // Fallback: check if UTF-8 JSON was previously stored as BYTEA
      try {
        const bytes = new Uint8Array(hex.length / 2);
        for (let i = 0; i < bytes.length; i++) {
          bytes[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
        }
        const text = new TextDecoder().decode(bytes);
        const parsed = JSON.parse(text);
        if (isValidDescriptor(parsed)) return parsed;
      } catch {
        return null;
      }
    }

    if (trimmed.startsWith("[")) {
      try {
        const parsed = JSON.parse(trimmed);
        if (isValidDescriptor(parsed)) return parsed;
      } catch {
        return null;
      }
    }
  }

  return null;
}

/**
 * Averages multiple 128-d descriptors and normalizes into a single representative vector.
 */
export function averageDescriptors(descriptors: number[][]): number[] {
  const valid = descriptors.filter((d) => isValidDescriptor(d));
  if (valid.length === 0) {
    throw new Error("No valid face descriptors provided to average");
  }

  const avg = new Array<number>(DESCRIPTOR_LENGTH).fill(0);
  for (const desc of valid) {
    for (let i = 0; i < DESCRIPTOR_LENGTH; i++) {
      avg[i] += desc[i];
    }
  }
  for (let i = 0; i < DESCRIPTOR_LENGTH; i++) {
    avg[i] /= valid.length;
  }
  return avg;
}

/**
 * Euclidean distance between two equal-length descriptors.
 */
export function euclideanDistance(a: ArrayLike<number>, b: ArrayLike<number>): number {
  if (a.length !== b.length) {
    throw new Error("Descriptor lengths do not match");
  }
  let sum = 0;
  for (let i = 0; i < a.length; i++) {
    const diff = a[i] - b[i];
    sum += diff * diff;
  }
  return Math.sqrt(sum);
}

/**
 * Converts Euclidean distance (typically 0.0 to ~1.2 for face-api descriptors)
 * into a 0-100 similarity score.
 */
export function distanceToConfidence(distance: number): number {
  const score = Math.max(0, Math.min(1, 1 - distance));
  return Math.round(score * 1000) / 10;
}
