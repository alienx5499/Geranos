/** Keeps secrets out of text that is stored or shown: the ledger, the report, the CLI. */

const MASK = "[redacted]";
// Shapes of common API tokens, plus any bearer header, for secrets that are not in the environment.
const TOKEN_SHAPES =
  /\b(?:sk-[\w-]{8,}|gh[pousr]_\w{20,}|github_pat_\w{20,}|sq[apu]_\w{20,}|xox[abpr]-[\w-]{10,})|Bearer\s+[\w.~+/=-]+/g;
const SECRET_NAME = /TOKEN|SECRET|PASSWORD|API_?KEY|PRIVATE_?KEY|AUTH/i;
// Shorter values would also mask ordinary words.
const MIN_SECRET = 8;

/** Values of environment variables whose names look secret. */
export const secretValues = (env: Record<string, string | undefined>): string[] =>
  Object.entries(env).flatMap(([name, value]) =>
    value && value.length >= MIN_SECRET && SECRET_NAME.test(name) ? [value] : [],
  );

export function redact(text: string, secrets: readonly string[]): string {
  let out = text;
  for (const s of secrets) if (s.length >= MIN_SECRET) out = out.replaceAll(s, MASK);
  return out.replace(TOKEN_SHAPES, MASK);
}

// Geranos's own credentials: the Worker edits files and never needs them.
const GERANOS_ONLY = /^(GITHUB_|GH_|SONAR_|OMEGA_|FI_|GERANOS_)/;

/** The environment the Worker gets: everything but the keys of the hosts Geranos talks to itself. */
export const workerEnv = (env: Record<string, string | undefined>): Record<string, string> =>
  Object.fromEntries(
    Object.entries(env).filter(
      (e): e is [string, string] => e[1] !== undefined && !GERANOS_ONLY.test(e[0]),
    ),
  );
