import { readdir } from 'node:fs/promises';
import { readContainedFile } from '../../platform/contained-read.js';

/**
 * Reads of a clone on disk. A cloned repo is untrusted: every file goes
 * through `readContainedFile`, which refuses symlinks that leave the clone.
 */
export const checkoutFiles = {
  /** Names in the clone root; a missing or unreadable directory gives []. */
  async listRoot(cloneRoot: string): Promise<string[]> {
    try {
      return await readdir(cloneRoot);
    } catch {
      return [];
    }
  },

  read(cloneRoot: string, rel: string): Promise<string | null> {
    return readContainedFile(cloneRoot, rel);
  },
};
