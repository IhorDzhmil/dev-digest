import { Unzip, UnzipInflate, unzipSync } from 'fflate';
import type { ArchiveReader } from '@devdigest/shared';
import { ValidationError } from '../../platform/errors.js';

/** Small steps, so a zip bomb is stopped after about 1 MB instead of gigabytes. */
const STEP_BYTES = 1024;

/** `.zip` reader (fflate). Works in memory only and never writes to disk. */
export class ZipArchiveReader implements ArchiveReader {
  list(data: Uint8Array): string[] {
    const names: string[] = [];
    try {
      unzipSync(data, {
        filter: (file) => {
          names.push(file.name);
          return false;
        },
      });
    } catch {
      throw new ValidationError('The archive is damaged or is not a .zip file');
    }
    return names.filter((name) => !name.endsWith('/'));
  }

  read(data: Uint8Array, path: string, maxBytes: number): Uint8Array {
    const chunks: Uint8Array[] = [];
    let size = 0;
    let finished = false;
    let failed = false;
    // The size in the header can be false, so the limit counts real output.
    const unzip = new Unzip((file) => {
      if (file.name !== path || finished) return;
      file.ondata = (err, chunk, final) => {
        if (err) {
          failed = true;
          return;
        }
        size += chunk.length;
        if (size <= maxBytes) chunks.push(chunk);
        if (final) finished = true;
      };
      file.start();
    });
    unzip.register(UnzipInflate);
    try {
      for (let i = 0; i < data.length && !finished && !failed && size <= maxBytes; i += STEP_BYTES) {
        unzip.push(data.subarray(i, i + STEP_BYTES), i + STEP_BYTES >= data.length);
      }
    } catch {
      failed = true;
    }
    if (size > maxBytes) {
      throw new ValidationError(`"${path}" is larger than ${Math.floor(maxBytes / 1024)} KB`);
    }
    if (failed || !finished) throw new ValidationError(`Could not unpack "${path}"`);
    return Buffer.concat(chunks);
  }
}
