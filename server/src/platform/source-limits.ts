/**
 * Limits shared by the code-parsing adapters and the repo-intel indexer. They
 * live here because adapters must not import from modules.
 */

/** File extensions we parse. */
export const SUPPORTED_EXT = ['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs'] as const;

/** Signatures are trimmed to this many chars in the parse phase (cache stability). */
export const MAX_SIGNATURE_CHARS = 120;
