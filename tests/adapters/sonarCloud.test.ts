import { describe, expect, test } from "bun:test";
import {
  parseGate,
  parseIssues,
  parsePullRequest,
  sonarCloud,
  sonarConfigFromEnv,
  sonarStub,
} from "../../src/adapters/sonarCloud";

// Real responses: public project SonarSource_sonar-scanner-npm, read anonymously from sonarcloud.io.
const fixture = (name: string) => Bun.file(`${import.meta.dir}/../fixtures/sonar/${name}`).json();
const PROJECT = "SonarSource_sonar-scanner-npm";

type Call = { url: URL; auth: string | null };
function fakeFetch(respond: (url: URL) => Response | Promise<Response>) {
  const calls: Call[] = [];
  const f = (async (input: string | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    calls.push({ url, auth: new Headers(init?.headers).get("authorization") });
    return respond(url);
  }) as unknown as typeof fetch;
  return { f, calls };
}
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const client = (f: typeof fetch, pageSize = 2) =>
  sonarCloud({
    token: "t0k",
    organization: "sonarsource",
    projectKeyFor: () => PROJECT,
    fetch: f,
    pageSize,
  });

describe("parseIssues", () => {
  test("reads key, rule, severity, type, file, line and message from a real page", async () => {
    const { issues, total } = parseIssues(await fixture("issues-page1.json"));
    expect(total).toBe(4);
    expect(issues[0]).toEqual({
      key: "AaDvwZ1dbODfAelY-wq1",
      rule: "typescript:S7503",
      severity: "MINOR",
      type: "CODE_SMELL",
      file: "src/file.ts",
      line: 61,
      message: "Review this async function: it has no await expression.",
    });
  });
  test("tolerant: drops entries without a key, missing fields become null", () =>
    expect(
      parseIssues({ issues: [{ rule: "r" }, { key: "K", component: "proj" }, 7], total: "x" }),
    ).toEqual({
      issues: [
        { key: "K", rule: "", severity: null, type: null, file: null, line: null, message: "" },
      ],
      total: 1,
    }));
  test("not an object: no issues", () =>
    expect(parseIssues(null)).toEqual({ issues: [], total: 0 }));
});

describe("parseGate", () => {
  test("a real ERROR gate keeps every condition", async () => {
    const gate = parseGate(await fixture("gate-error.json"));
    expect(gate.status).toBe("ERROR");
    expect(gate.conditions.filter((c) => c.status === "ERROR").map((c) => c.metric)).toEqual([
      "new_sca_severity_vulnerability",
      "sca_severity_vulnerability",
    ]);
    expect(gate.conditions[2]).toEqual({
      metric: "new_coverage",
      status: "OK",
      actual: "96.5",
      threshold: "80",
    });
  });
  test("an unknown or missing status never reads as OK", () => {
    expect(parseGate({ projectStatus: { status: "GREEN" } })).toEqual({
      status: "NONE",
      conditions: [],
    });
    expect(parseGate({})).toEqual({ status: "NONE", conditions: [] });
  });
});

describe("sonarCloud", () => {
  test("every request carries a timeout, so a hung server cannot hold the night", async () => {
    const signals: (AbortSignal | null | undefined)[] = [];
    const f = (async (_: string, init?: RequestInit) => {
      signals.push(init?.signal);
      return json({ projectStatus: { status: "OK", conditions: [] } });
    }) as unknown as typeof fetch;
    await client(f).gate("acme/api", { branch: "main" });
    expect(signals).toEqual([expect.any(AbortSignal)]);
  });

  test("issues: bearer token, project, branch, unresolved, and every page", async () => {
    const pages = [await fixture("issues-page1.json"), await fixture("issues-page2.json")];
    const { f, calls } = fakeFetch((url) => json(pages[Number(url.searchParams.get("p")) - 1]));
    const issues = await client(f).issues("acme/api", { branch: "main" });
    expect(issues.map((i) => i.key)).toEqual([
      "AaDvwZ1dbODfAelY-wq1",
      "AaDvwZ1dbODfAelY-wq2",
      "AaDvwZyCbODfAelY-wqz",
      "AaDvwZ0mbODfAelY-wq0",
    ]);
    expect(calls).toHaveLength(2);
    const first = calls[0]!;
    expect(first.auth).toBe("Bearer t0k");
    expect(first.url.origin + first.url.pathname).toBe("https://sonarcloud.io/api/issues/search");
    expect(Object.fromEntries(first.url.searchParams)).toEqual({
      componentKeys: PROJECT,
      organization: "sonarsource",
      branch: "main",
      resolved: "false",
      ps: "2",
      p: "1",
    });
  });
  test("issues for a pull request ask by pullRequest", async () => {
    const { f, calls } = fakeFetch(() => json({ issues: [], total: 0 }));
    await client(f).issues("acme/api", { pullRequest: "7" });
    expect(calls[0]?.url.searchParams.get("pullRequest")).toBe("7");
    expect(calls[0]?.url.searchParams.has("branch")).toBe(false);
  });
  test("stops at the 10,000-issue window the API serves", async () => {
    const { f, calls } = fakeFetch(() => json({ issues: [], total: 50_000 }));
    await client(f, 500).issues("acme/api", { branch: "main" });
    expect(calls).toHaveLength(20);
  });
  test("gate reads project_status for the ref", async () => {
    const body = await fixture("gate-error.json");
    const { f, calls } = fakeFetch(() => json(body));
    expect((await client(f).gate("acme/api", { pullRequest: "7" })).status).toBe("ERROR");
    expect(calls[0]?.url.pathname).toBe("/api/qualitygates/project_status");
    expect(Object.fromEntries(calls[0]!.url.searchParams)).toEqual({
      projectKey: PROJECT,
      pullRequest: "7",
    });
  });
  const failsWith = async (respond: () => Response | Promise<Response>) => {
    const { f } = fakeFetch(respond);
    try {
      await client(f).gate("acme/api", { branch: "main" });
    } catch (e) {
      return (e as Error).cause;
    }
    throw new Error("expected a throw");
  };
  test("401 and 403 are unauthorized", async () => {
    expect(await failsWith(() => new Response("", { status: 401 }))).toEqual({
      kind: "unauthorized",
      status: 401,
    });
    expect(await failsWith(() => new Response("", { status: 403 }))).toEqual({
      kind: "unauthorized",
      status: 403,
    });
  });
  test("404 is not-found with the API's message (real body)", async () => {
    const body = await fixture("not-found.json");
    expect(await failsWith(() => json(body, 404))).toEqual({
      kind: "not-found",
      message: "Component key 'nope_nope_zz' not found",
    });
  });
  test("the thrown message carries the API's reason, so a fork with no project says so", async () => {
    const body = await fixture("not-found.json");
    const c = client(fakeFetch(() => json(body, 404)).f);
    await expect(c.pullRequestAnalysis("acme/api", "1")).rejects.toThrow(
      "sonar: not-found: Component key 'nope_nope_zz' not found",
    );
  });
  test("other statuses, bad JSON and network failures are typed", async () => {
    expect(await failsWith(() => new Response("", { status: 503 }))).toEqual({
      kind: "http",
      status: 503,
    });
    expect(await failsWith(() => new Response("<html>"))).toEqual({ kind: "bad-json" });
    expect(
      await failsWith(() => {
        throw new TypeError("connect ECONNREFUSED");
      }),
    ).toEqual({ kind: "network", message: "connect ECONNREFUSED" });
  });
  test("the token never appears in an error", async () => {
    const { f } = fakeFetch(() => new Response("", { status: 401 }));
    const err = await client(f)
      .gate("acme/api", { branch: "main" })
      .catch((e: Error) => e);
    expect(JSON.stringify({ m: (err as Error).message, c: (err as Error).cause })).not.toContain(
      "t0k",
    );
  });
});

describe("sonarConfigFromEnv", () => {
  test("no token: null, so the caller picks the stub", () =>
    expect(sonarConfigFromEnv({ SONAR_ORGANIZATION: "o" })).toBeNull());
  test("token without organization is an error", () =>
    expect(() => sonarConfigFromEnv({ SONAR_TOKEN: "t" })).toThrow("SONAR_ORGANIZATION"));
  test("project key defaults to the SonarQube Cloud import name org_repo", () => {
    const c = sonarConfigFromEnv({ SONAR_TOKEN: "t", SONAR_ORGANIZATION: "night" });
    expect(c?.projectKeyFor("someone/express-typescript")).toBe("night_express-typescript");
  });
  test("SONAR_PROJECT_KEY overrides it", () => {
    const c = sonarConfigFromEnv({
      SONAR_TOKEN: "t",
      SONAR_ORGANIZATION: "o",
      SONAR_PROJECT_KEY: "k",
    });
    expect(c?.projectKeyFor("a/b")).toBe("k");
  });
});

describe("pull request analysis", () => {
  test("real list: the PR's analysis date and analysed commit", async () =>
    expect(parsePullRequest(await fixture("pull-requests.json"), "831")).toEqual({
      sha: "1337637a84e645e7c6e16181d0d6951881d56150",
      analysedAt: "2026-12-15T14:53:52+0000",
    }));
  test("a PR SonarQube never analysed is null", async () => {
    expect(parsePullRequest(await fixture("pull-requests.json"), "999999")).toBeNull();
    expect(parsePullRequest({ pullRequests: [{ key: "5" }] }, "5")).toBeNull();
    expect(parsePullRequest(null, "5")).toBeNull();
  });
  test("no commit block keeps the date, with no sha", () =>
    expect(parsePullRequest({ pullRequests: [{ key: "5", analysisDate: "d" }] }, "5")).toEqual({
      sha: null,
      analysedAt: "d",
    }));
  test("asks project_pull_requests/list for the project", async () => {
    const { f, calls } = fakeFetch(async () => json(await fixture("pull-requests.json")));
    expect((await client(f).pullRequestAnalysis("acme/api", "830"))?.sha).toBe(
      "487038df670231bfccc3a2e1f7f54a847e9d3e54",
    );
    const url = calls[0]!.url;
    expect(url.pathname).toBe("/api/project_pull_requests/list");
    expect(Object.fromEntries(url.searchParams)).toEqual({ project: PROJECT });
  });
  test("the real 404 for a PR gate that was never analysed is a typed not-found", async () => {
    const { f } = fakeFetch(async () => json(await fixture("pr-not-analysed.json"), 404));
    const err = await client(f)
      .gate("acme/api", { pullRequest: "999999" })
      .catch((e: Error) => e);
    expect((err as Error).cause).toEqual({
      kind: "not-found",
      message: "Component 'SonarSource_sonar-scanner-npm' of pull request '999999' not found",
    });
  });
});

describe("sonarStub", () => {
  test("no analysis ever, so the Warden never waits on it for a result", async () =>
    expect(await sonarStub.pullRequestAnalysis("a/b", "1")).toBeNull());
  test("no issues and no gate result, so nothing can merge", async () => {
    expect(await sonarStub.issues("a/b", { branch: "main" })).toEqual([]);
    expect(await sonarStub.gate("a/b", { pullRequest: "1" })).toEqual({
      status: "NONE",
      conditions: [],
    });
  });
});
