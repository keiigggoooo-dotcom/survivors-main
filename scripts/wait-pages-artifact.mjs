import { pathToFileURL } from "node:url";

// Artifact upload can finish before GitHub's artifact APIs see it.
export async function waitForPagesArtifact({
  repository, runId, name, token, apiUrl = "https://api.github.com",
  timeoutMs = 60000, pollMs = 2000, fetchImpl = fetch, now = Date.now,
  sleep = ms => new Promise(resolve => setTimeout(resolve, ms)), log = console.log,
}) {
  if (!repository || !runId || !name || !token || timeoutMs <= 0 || pollMs <= 0) {
    throw Error("Missing Pages artifact lookup configuration");
  }
  const url = new URL(`${apiUrl.replace(/\/$/, "")}/repos/${repository}/actions/runs/${runId}/artifacts`);
  url.searchParams.set("name", name);
  url.searchParams.set("per_page", "100");
  const deadline = now() + timeoutMs;
  let detail = "not yet visible";
  while (now() < deadline) {
    let response;
    try {
      response = await fetchImpl(url, {
        headers: {
          Accept: "application/vnd.github+json", Authorization: `Bearer ${token}`,
          "X-GitHub-Api-Version": "2022-11-28", "Cache-Control": "no-cache",
        },
        signal: AbortSignal.timeout(Math.max(1, Math.min(10000, deadline - now()))),
      });
    } catch {
      detail = "temporary network failure";
    }
    if (response?.ok) {
      const body = await response.json();
      if (!Array.isArray(body.artifacts)) throw Error("Invalid GitHub artifact response");
      const matches = body.artifacts.filter(a => a.name === name && !a.expired && a.size_in_bytes > 0);
      if (matches.length > 1) throw Error(`Multiple current-attempt artifacts named ${name}`);
      if (matches.length === 1) {
        log(`Pages artifact ready: ${name} (ID ${matches[0].id})`);
        return matches[0];
      }
      detail = "not yet visible";
    } else if (response) {
      if (response.status !== 408 && response.status !== 429 && response.status < 500) {
        throw Error(`GitHub artifact lookup denied or invalid (HTTP ${response.status})`);
      }
      detail = `temporary HTTP ${response.status}`;
    }
    const remaining = deadline - now();
    if (remaining <= 0) break;
    log(`Waiting for Pages artifact ${name}: ${detail}`);
    await sleep(Math.min(pollMs, remaining));
  }
  throw Error(`Pages artifact ${name} was unavailable after ${timeoutMs}ms (${detail})`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await waitForPagesArtifact({
    repository: process.env.GITHUB_REPOSITORY, runId: process.env.GITHUB_RUN_ID,
    name: process.env.PAGES_ARTIFACT_NAME, token: process.env.GITHUB_TOKEN,
    apiUrl: process.env.GITHUB_API_URL || "https://api.github.com",
  });
}
