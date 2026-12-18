import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { ReportDesk } from "../application/ports";
import { renderHtml } from "../domain/reportHtml";
import { renderMarkdown } from "../domain/reportMarkdown";

/** Files the morning report as <dir>/<date>.md, .html and .json; a later run the same day replaces them. */
export const runFiles = (dir: string): ReportDesk => ({
  async publish(report) {
    await mkdir(dir, { recursive: true });
    const files: [string, string][] = [
      ["md", renderMarkdown(report)],
      ["html", renderHtml(report)],
      ["json", `${JSON.stringify(report, null, 2)}\n`],
    ];
    const paths = files.map(([ext]) => join(dir, `${report.date}.${ext}`));
    await Promise.all(files.map(([, text], i) => writeFile(paths[i] as string, text)));
    return paths;
  },
});
