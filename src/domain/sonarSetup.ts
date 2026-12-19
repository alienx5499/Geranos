/** The two files that give a repo SonarQube Cloud analysis on its PRs, when it has none. */

export const SONAR_WORKFLOW = ".github/workflows/sonarqube.yml";
export const SONAR_PROPERTIES = "sonar-project.properties";
export const SONAR_SETUP_PATHS = [SONAR_WORKFLOW, SONAR_PROPERTIES] as const;

const WORKFLOW = /^\.github\/workflows\/[^/]+\.ya?ml$/;
const MENTIONS_SONAR = /sonar/i;

/** SonarQube Cloud names an imported GitHub repo `<organization>_<repo name>`. */
export const projectKey = (organization: string, repo: string) =>
  `${organization}_${repo.split("/").at(-1)}`;

/** Files worth reading to tell whether the repo already runs SonarQube. */
export const mayHoldSonarSetup = (path: string) => path === SONAR_PROPERTIES || WORKFLOW.test(path);

/** A properties file, or a workflow that mentions sonar, means the repo already has analysis. */
export const isSonarSetup = (path: string, content: string) =>
  path === SONAR_PROPERTIES || (WORKFLOW.test(path) && MENTIONS_SONAR.test(content));

/** Scan on pushes to main and on PRs; on the free plan those are the only analyses there are. */
export function sonarSetupFiles(
  organization: string,
  repo: string,
): { path: string; content: string }[] {
  const workflow = `name: SonarQube
on:
  push:
    branches: [main]
  pull_request:
    types: [opened, synchronize, reopened]
permissions:
  contents: read
  pull-requests: read
jobs:
  sonarqube:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1
        with:
          fetch-depth: 0
      - uses: SonarSource/sonarqube-scan-action@70bad232163b09d998ea0707ee80c0ec80798c16 # v8.5.1
        env:
          SONAR_TOKEN: \${{ secrets.SONAR_TOKEN }}
`;
  const properties = `sonar.organization=${organization}
sonar.projectKey=${projectKey(organization, repo)}
# the scan job fails when the quality gate fails, so the PR check turns red
sonar.qualitygate.wait=true
`;
  return [
    { path: SONAR_WORKFLOW, content: workflow },
    { path: SONAR_PROPERTIES, content: properties },
  ];
}
