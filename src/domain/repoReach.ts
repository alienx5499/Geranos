import { plural } from "./reportStory";

/** How widely each repo is used, as read from GitHub and npm; it is not part of any night's ledger. */
export interface RepoReach {
  /** the day the stars were read */
  starsOn: string;
  /** the week the npm downloads cover, both days included */
  week: { from: string; to: string };
  repos: Record<string, { stars: number; npm: string; weeklyDownloads: number }>;
}

const count = (n: number) => n.toLocaleString("en-US");

function reachOf(reach: RepoReach, repo: string) {
  const found = reach.repos[repo];
  if (!found) throw new Error(`no stars and downloads recorded for ${repo}`);
  return found;
}

export function reachLine(reach: RepoReach, repo: string): string {
  const { stars, weeklyDownloads } = reachOf(reach, repo);
  return `${count(stars)} GitHub stars, ${count(weeklyDownloads)} npm downloads a week`;
}

/** The whole edition's reach: only the repos it names, with the day and the week the numbers cover. */
export function reachTotal(reach: RepoReach, repos: readonly string[]): string {
  let stars = 0;
  let downloads = 0;
  for (const repo of repos) {
    const r = reachOf(reach, repo);
    stars += r.stars;
    downloads += r.weeklyDownloads;
  }
  return `Together the ${plural(repos.length, "repo")} have ${count(stars)} GitHub stars (read ${reach.starsOn}) and ${count(downloads)} npm downloads a week (${reach.week.from} to ${reach.week.to}).`;
}
