# A local demo without model calls

1. Start `docker compose up --build --wait` and open [RepoAtlas](http://127.0.0.1:4173/). An empty OpenRouter key is fine.
2. Analyze `Mouradd74/thesis`. This fetches public source from GitHub. Filter by `ml/` and select `ml/api/main.py`. Use **Direct links only** to inspect imports. The default branch can change over time.
3. Enter **mastery prediction** and click **Search code**. Pressing Enter invokes Ask and could spend credits if you configured a key. Expand a result and inspect the pinned GitHub lines.
4. Open **Insights → Operations**. Use Tab to reach the disclosure and Space to expand it. Refresh after another search. Expand a recent request to compare its ID with the response's X-Request-ID in browser developer tools. A local search has no chat attempts. The panel shows all local repositories.
5. Review the [paired evaluation](retrieval.md#reproduce-the-file-retrieval-evaluation). Explain why the additional fifteen questions matter and show the misses.

## Simulated states

With the local stack running, `npm run e2e -- --grep Operations` runs the same keyboard flow at 390 and 1440 pixels. The browser tests intercept the metrics endpoint to simulate loading, failure, retry, empty activity and a populated ledger. The following screenshot uses those synthetic values.

![Simulated Operations view in the existing Insights sidebar](operations-simulated.png)

## Static recruiter demo

Run `npm run build:demo` and `python3 -m http.server 4188 --bind 127.0.0.1 --directory site`. Open [the local preview](http://127.0.0.1:4188/). Choose Thesis and try **Where is predict_mastery?**. Switch to RepoAtlas and find **graphFact**. Inspect dependencies, switch to Infrastructure and follow a commit-pinned source link.

The demo contains graph metadata and symbol locations from two public commits. It has no server, arbitrary repository scanning, usage dashboard, provider credentials or AI calls. A content security policy blocks connections and form posts. Opening a GitHub link navigates to GitHub. The static build reads no env files. Only the site directory is eligible for publication. Browser tests run at 390 and 1440 pixels using `npm run test:demo`.

[Publish static demo](../.github/workflows/demo.yml) is a manual release from main. With GitHub Pages configured for Actions, its build job tests the static site before the separate deployment job receives Pages permissions. Publishing the code or merging a PR does not trigger this workflow.
