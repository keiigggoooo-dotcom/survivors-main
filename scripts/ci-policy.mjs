import { actionsContext, writeOutputs } from "./actions-context.mjs";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";

// Keep this with the shared project, so downstream forks need no configuration.
export const UPSTREAM_REPOSITORY = "Unknown-ai-game/ro-survivors-github-page";
// Upstream develops on dev; its default branch only moves to released versions.
export const DEVELOPMENT_BRANCH = "dev";
// Older downstream Auto Sync copies still deploy from this mirror of the release.
export const LEGACY_RELEASE_BRANCH = "published";

function isDocumentationPath(path) {
  if (typeof path !== "string" || path.split("/").some(part => !part || part === "." || part === "..")) return false;
  return /^[^/]+\.md$/i.test(path)
    || /^(?:README|LICENSE|LICENCE)(?:\.(?:rst|txt))?$/i.test(path)
    || /^docs\/.+\.(?:md|mdx|rst|txt|adoc|png|jpe?g|gif|svg|webp|avif|pdf)$/is.test(path);
}

// PR checkout is GitHub's synthetic merge commit. Its first parent is the base,
// so the diff includes the entire PR, not just the head's most recent commit.
export function pullRequestFiles(cwd = process.cwd()) {
  try {
    execFileSync("git", ["rev-parse", "--verify", "HEAD^2"], { cwd, stdio: "pipe" });
    return execFileSync("git", ["diff", "--name-only", "--no-renames", "-z", "HEAD^1", "HEAD"], {
      cwd, encoding: "utf8", stdio: "pipe",
    }).split("\0").filter(Boolean);
  } catch {
    console.warn("PR file comparison unavailable; keeping full tests enabled.");
    return null;
  }
}

export function ciPolicy({ repository, eventName, ref, defaultBranch = "main", skipFullTests = false, changedFiles = null, gameChanged = null }) {
  const upstream = repository.toLowerCase() === UPSTREAM_REPOSITORY.toLowerCase();
  const defaultRef = ref === `refs/heads/${defaultBranch}`;
  // Upstream releases from dev (or redeploys main); forks deploy their default
  // branch, plus the legacy published branch until old Auto Sync copies update.
  const publicationRef = defaultRef || ref === `refs/heads/${upstream ? DEVELOPMENT_BRANCH : LEGACY_RELEASE_BRANCH}`;
  const eligible = eventName === "pull_request" || eventName === "workflow_dispatch"
    || (eventName === "push" && (defaultRef || publicationRef));
  const fastDeployment = eventName === "workflow_dispatch" && publicationRef && skipFullTests === true;
  const documentationPR = eventName === "pull_request" && Array.isArray(changedFiles)
    && changedFiles.length > 0 && changedFiles.every(isDocumentationPath);
  return {
    fullTests: eligible && upstream && !fastDeployment && !documentationPR
      && (eventName === "pull_request" || gameChanged !== false),
    deploy: eligible && publicationRef && eventName !== "pull_request" && gameChanged === true
      && (!upstream || eventName === "workflow_dispatch"),
  };
}

// Which jobs and checks of pages.yml apply to this run. The workflow only
// reads these answers, so routing changes never edit the workflow file.
export function ciRouting({ repository, eventName, ref, baseRef = "", defaultBranch = "main" }) {
  const upstream = repository.toLowerCase() === UPSTREAM_REPOSITORY.toLowerCase();
  const defaultRef = ref === `refs/heads/${defaultBranch}`;
  const publicationRef = defaultRef || ref === `refs/heads/${upstream ? DEVELOPMENT_BRANCH : LEGACY_RELEASE_BRANCH}`;
  const pullRequest = eventName === "pull_request";
  const release = upstream && eventName === "workflow_dispatch"
    && (defaultRef || ref === `refs/heads/${DEVELOPMENT_BRANCH}`);
  return {
    validate: pullRequest || eventName === "workflow_dispatch" || publicationRef,
    // Releases deploy from dev and older forks from published, so content is
    // compared with the last successful Pages deployment from any branch.
    compareContent: !pullRequest && publicationRef,
    // Maintenance PRs to a release branch must keep the already-live game.
    requireLive: upstream && pullRequest && (baseRef === defaultBranch || baseRef === LEGACY_RELEASE_BRANCH),
    releaseCheck: release,
    // The account database is updated by hand. A release must wait for it;
    // a push only warns. Forks receive releases that already passed.
    databaseCheck: release ? "require" : upstream && eventName === "push" && publicationRef ? "warn" : null,
    release,
  };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const routing = ciRouting(actionsContext());
  writeOutputs({ validate: routing.validate, release: routing.release });
  console.log(`CI routing: ${JSON.stringify(routing)}`);
}
