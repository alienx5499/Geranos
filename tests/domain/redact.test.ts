import { describe, expect, test } from "bun:test";
import { redact, secretValues, workerEnv } from "../../src/domain/redact";

describe("secretValues", () => {
  test("values of secret-looking names, long enough to be secrets", () =>
    expect(
      secretValues({
        SONAR_TOKEN: "squ_0123456789",
        GITHUB_PAT_AUTH: "abcdefghij",
        OPENAI_API_KEY: "k-123456789",
        PRIVATE_KEY: "-----BEGIN",
        DB_PASSWORD: "hunter22!",
        SHORT_TOKEN: "abc",
        PATH: "/usr/bin:/bin:/usr/local/bin",
        EMPTY_SECRET: undefined,
      }).sort(),
    ).toEqual(["-----BEGIN", "abcdefghij", "hunter22!", "k-123456789", "squ_0123456789"].sort()));
});

describe("redact", () => {
  test("known values anywhere in the text", () =>
    expect(redact("key=hunter22! and again hunter22!", ["hunter22!"])).toBe(
      "key=[redacted] and again [redacted]",
    ));
  test("values too short to be secrets are left alone", () =>
    expect(redact("a short tok", ["tok"])).toBe("a short tok"));
  test.each([
    "sk-abcdefgh12345678",
    "ghp_abcdefghijklmnopqrstuvwxyz0123",
    "github_pat_11ABCDEFG0123456789_abcdef",
    "squ_0123456789abcdef0123456789abcdef01234567",
    "xoxb-1234567890-abcdef",
    "Bearer abc.def-ghi",
  ])("token shape %p is masked", (token) =>
    expect(redact(`auth: ${token} end`, [])).toBe("auth: [redacted] end"),
  );
  test("ordinary text is unchanged", () =>
    expect(redact("error: no provider is configured", [])).toBe(
      "error: no provider is configured",
    ));
});

test("workerEnv keeps the model's settings and drops the keys Geranos uses itself", () => {
  expect(
    workerEnv({
      PATH: "/bin",
      OLLAMA_HOST: "h",
      TIRION_MODEL: "qwen",
      OPENAI_API_KEY: "k",
      GITHUB_TOKEN: "g",
      GH_TOKEN: "g",
      SONAR_TOKEN: "s",
      OMEGA_STORE_KEY: "o",
      FI_SECRET_KEY: "f",
      GERANOS_LIVE: "1",
      UNSET: undefined,
    }),
  ).toEqual({ PATH: "/bin", OLLAMA_HOST: "h", TIRION_MODEL: "qwen", OPENAI_API_KEY: "k" });
});
