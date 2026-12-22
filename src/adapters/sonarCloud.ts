import type { PullRequestAnalysis, Sonar, SonarRef } from "../application/ports";
import type { GateCondition, GateStatus, QualityGate, SonarIssue } from "../domain/sonar";
import { projectKey } from "../domain/sonarSetup";
import { FETCH_TIMEOUT_MS } from "./http";

export type SonarError =
  | { kind: "unauthorized"; status: number }
  | { kind: "not-found"; message: string }
  | { kind: "http"; status: number }
  | { kind: "network"; message: string }
  | { kind: "bad-json" };

export interface SonarConfig {
  token: string;
  organization: string;
  projectKeyFor(repo: string): string;
  baseUrl?: string;
  fetch?: typeof fetch;
  pageSize?: number;
}

const BASE_URL = "https://sonarcloud.io";
// issues/search serves at most 500 per page and only the first 10,000 results of a query.
const MAX_PAGE_SIZE = 500;
const RESULT_WINDOW = 10_000;
const GATE_STATUSES: ReadonlySet<string> = new Set(["OK", "WARN", "ERROR", "NONE"]);

const obj = (v: unknown): Record<string, unknown> =>
  typeof v === "object" && v !== null ? (v as Record<string, unknown>) : {};
const str = (v: unknown) => (typeof v === "string" ? v : null);
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

/** `component` is `projectKey:path`; a bare project key has no file. */
const fileOf = (component: string | null) => {
  const colon = component?.indexOf(":") ?? -1;
  return component && colon !== -1 ? component.slice(colon + 1) : null;
};

/** Tolerant: entries without a key are dropped, missing fields become null or empty. */
export function parseIssues(json: unknown): { issues: SonarIssue[]; total: number } {
  const body = obj(json);
  const issues = list(body.issues).flatMap((raw): SonarIssue[] => {
    const i = obj(raw);
    const key = str(i.key);
    if (key === null) return [];
    return [
      {
        key,
        rule: str(i.rule) ?? "",
        severity: str(i.severity),
        type: str(i.type),
        file: fileOf(str(i.component)),
        line: num(i.line),
        message: str(i.message) ?? "",
      },
    ];
  });
  return { issues, total: num(obj(body.paging).total) ?? num(body.total) ?? issues.length };
}

/** An unknown or missing status reads as NONE, which never passes. */
export function parseGate(json: unknown): QualityGate {
  const status = obj(json).projectStatus;
  const raw = str(obj(status).status) ?? "NONE";
  const conditions = list(obj(status).conditions).map(
    (c): GateCondition => ({
      metric: str(obj(c).metricKey) ?? "",
      status: str(obj(c).status) ?? "",
      actual: str(obj(c).actualValue),
      threshold: str(obj(c).errorThreshold),
    }),
  );
  return { status: GATE_STATUSES.has(raw) ? (raw as GateStatus) : "NONE", conditions };
}

/** The PR's last analysis from `project_pull_requests/list`; null when SonarQube has none for it. */
export function parsePullRequest(json: unknown, pr: string): PullRequestAnalysis | null {
  const found = list(obj(json).pullRequests)
    .map(obj)
    .find((p) => str(p.key) === pr);
  const analysedAt = str(found?.analysisDate);
  if (!found || analysedAt === null) return null;
  return { sha: str(obj(found.commit).sha), analysedAt };
}

const fail = (error: SonarError): never => {
  const why = "message" in error && error.message ? `: ${error.message}` : "";
  throw new Error(`sonar: ${error.kind}${why}`, { cause: error });
};

const refParams = (ref: SonarRef): Record<string, string> =>
  "branch" in ref ? { branch: ref.branch } : { pullRequest: ref.pullRequest };

/** SonarQube Cloud Web API, read-only: GET requests only. */
export function sonarCloud(config: SonarConfig): Sonar {
  const { baseUrl = BASE_URL, fetch: get = fetch, organization } = config;
  const pageSize = Math.min(config.pageSize ?? MAX_PAGE_SIZE, MAX_PAGE_SIZE);

  async function call(path: string, params: Record<string, string>): Promise<unknown> {
    const url = `${baseUrl}${path}?${new URLSearchParams(params)}`;
    let res: Response;
    try {
      res = await get(url, {
        headers: { Authorization: `Bearer ${config.token}` },
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      });
    } catch (e) {
      return fail({ kind: "network", message: e instanceof Error ? e.message : String(e) });
    }
    if (res.status === 401 || res.status === 403)
      fail({ kind: "unauthorized", status: res.status });
    if (res.status === 404) {
      const body = await res.json().catch(() => null);
      fail({ kind: "not-found", message: str(obj(list(obj(body).errors)[0]).msg) ?? "" });
    }
    if (!res.ok) fail({ kind: "http", status: res.status });
    return res.json().catch(() => fail({ kind: "bad-json" }));
  }

  return {
    async issues(repo, ref) {
      const params = {
        componentKeys: config.projectKeyFor(repo),
        organization,
        ...refParams(ref),
        resolved: "false",
        ps: String(pageSize),
      };
      const page = async (p: number) =>
        parseIssues(await call("/api/issues/search", { ...params, p: String(p) }));
      const first = await page(1);
      const pages = Math.ceil(Math.min(first.total, RESULT_WINDOW) / pageSize);
      // page 1 gives the total; the rest are independent, so they go out together
      const rest = await Promise.all(
        Array.from({ length: Math.max(pages - 1, 0) }, (_, i) => page(i + 2)),
      );
      return [first, ...rest].flatMap((p) => p.issues);
    },
    async gate(repo, ref) {
      return parseGate(
        await call("/api/qualitygates/project_status", {
          projectKey: config.projectKeyFor(repo),
          ...refParams(ref),
        }),
      );
    },
    async pullRequestAnalysis(repo, pr) {
      return parsePullRequest(
        await call("/api/project_pull_requests/list", { project: config.projectKeyFor(repo) }),
        pr,
      );
    },
  };
}

/** Reads SONAR_TOKEN, SONAR_ORGANIZATION and optional SONAR_PROJECT_KEY; null when there is no token. */
export function sonarConfigFromEnv(env: Record<string, string | undefined>): SonarConfig | null {
  const token = env.SONAR_TOKEN;
  if (!token) return null;
  const organization = env.SONAR_ORGANIZATION;
  if (!organization) throw new Error("sonar: SONAR_TOKEN is set but SONAR_ORGANIZATION is not");
  const fixed = env.SONAR_PROJECT_KEY;
  const projectKeyFor = (repo: string) => fixed || projectKey(organization, repo);
  return { token, organization, projectKeyFor };
}

/** Used when no token is set: no issues and no gate result, so the Warden never merges. */
export const sonarStub: Sonar = {
  issues: async () => [],
  gate: async () => ({ status: "NONE", conditions: [] }),
  pullRequestAnalysis: async () => null,
};
