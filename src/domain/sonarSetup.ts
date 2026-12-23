import { WORKFLOW_FILE } from "./parsers";

/** The two files that give a repo SonarQube Cloud analysis on its PRs, when it has none. */

export const SONAR_WORKFLOW = ".github/workflows/sonarqube.yml";
export const SONAR_PROPERTIES = "sonar-project.properties";
export const SONAR_SETUP_PATHS = [SONAR_WORKFLOW, SONAR_PROPERTIES] as const;

const COVERAGE_DIR = "sonar-coverage";
const MENTIONS_SONAR = /sonar/i;
const TEST_FILES = [
  "**/test/**",
  "**/tests/**",
  "**/__test__/**",
  "**/__tests__/**",
  "**/*.test.*",
  "**/*.spec.*",
];

/** SonarQube Cloud names an imported GitHub repo `<organization>_<repo name>`. */
export const projectKey = (organization: string, repo: string) =>
  `${organization}_${repo.split("/").at(-1)}`;

/** Files worth reading to tell whether the repo already runs SonarQube. */
export const mayHoldSonarSetup = (path: string) =>
  path === SONAR_PROPERTIES || WORKFLOW_FILE.test(path);

/** A properties file, or a workflow that mentions sonar, means the repo already has analysis. */
export const isSonarSetup = (path: string, content: string) =>
  path === SONAR_PROPERTIES || (WORKFLOW_FILE.test(path) && MENTIONS_SONAR.test(content));

/**
 * Scan on pushes to the default branch and on PRs; on the free plan those are the only analyses there are.
 * The repo's own tests run first under c8, which reads V8's coverage and so works with any runner. They
 * install with scripts off, as in the Verifier, and run in their own job, so no package or test ever shares a machine with the Sonar token.
 */
export function sonarSetupFiles(
  organization: string,
  repo: string,
  node: number,
): { path: string; content: string }[] {
  const workflow = `name: SonarQube
on:
  push:
    branches: [main, master]
  pull_request:
    types: [opened, synchronize, reopened]
permissions: {}
jobs:
  coverage:
    permissions:
      contents: read
    runs-on: ubuntu-latest
    timeout-minutes: 12
    steps:
      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1
        with:
          persist-credentials: false
      - uses: actions/setup-node@8fccf151e3ba8038c300f83b40c8fd1e94f9c5ce # v7.2.0
        with:
          node-version: ${node}
          package-manager-cache: false
      - run: |
          if [ -f pnpm-lock.yaml ]; then corepack enable && pnpm install --frozen-lockfile --ignore-scripts
          elif [ -f yarn.lock ]; then corepack enable && YARN_ENABLE_SCRIPTS=false yarn install --frozen-lockfile --ignore-scripts
          elif [ -f package-lock.json ]; then npm ci --ignore-scripts
          else npm install --package-lock-only --ignore-scripts && npm ci --ignore-scripts; fi
      - run: npm install --global --ignore-scripts c8@10.1.3
      - run: c8 --reporter=lcovonly --reports-dir=${COVERAGE_DIR} npm test
      - uses: actions/upload-artifact@cf430e030ddbb5b0abf93d22962f4752f3646cd9 # v7.0.2
        if: \${{ !cancelled() }}
        with:
          name: ${COVERAGE_DIR}
          path: ${COVERAGE_DIR}/lcov.info
  sonarqube:
    needs: coverage
    if: \${{ !cancelled() }}
    permissions:
      contents: read
      pull-requests: read
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1
        with:
          fetch-depth: 0
      - uses: actions/download-artifact@9000827ccba6bdab643e8b6fd33ac0654aef8333 # v8.0.2
        continue-on-error: true
        with:
          name: ${COVERAGE_DIR}
          path: ${COVERAGE_DIR}
      - uses: SonarSource/sonarqube-scan-action@70bad232163b09d998ea0707ee80c0ec80798c16 # v8.5.1
        env:
          SONAR_TOKEN: \${{ secrets.SONAR_TOKEN }}
`;
  const properties = `sonar.organization=${organization}
sonar.projectKey=${projectKey(organization, repo)}
# the scan job fails when the quality gate fails, so the PR check turns red
sonar.qualitygate.wait=true
# written by the coverage job, so changed lines count as covered when the tests run them
sonar.javascript.lcov.reportPaths=${COVERAGE_DIR}/lcov.info
# test files are still scanned for issues, but they are not code that needs tests of its own
sonar.coverage.exclusions=${TEST_FILES.join(",")}
`;
  return [
    { path: SONAR_WORKFLOW, content: workflow },
    { path: SONAR_PROPERTIES, content: properties },
  ];
}

/** Setup files missing or different from the text Geranos asked for; a missing final newline is no change. */
export const setupDrift = (
  want: readonly { path: string; content: string }[],
  found: Readonly<Record<string, string | null>>,
): string[] =>
  want.filter((f) => (found[f.path] ?? null)?.trimEnd() !== f.content.trimEnd()).map((f) => f.path);
