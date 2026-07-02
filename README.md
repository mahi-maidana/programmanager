# Program Manager · v2 (Liquid Glass)

A shared team board for running programs — **Phase → Activity → Daily Task**, plus cross-project Action Tracker, Sign-offs, Open Questions and Change Requests. Built as a Next.js app for Vercel with Redis storage, migrated from the original Claude artifact.

Same palette (blue `#0000A0` · gold `#FFB81C`), same `pm:` data model, same data-safety rules — new liquid-glass interface and a real backend.

---

## Deploy to Vercel (≈5 minutes)

**1. Push this folder to a Git repo**

```bash
cd program-manager
git init && git add -A && git commit -m "Program Manager v2"
# create an empty repo on GitHub, then:
git remote add origin https://github.com/<you>/program-manager.git
git push -u origin main
```

**2. Import into Vercel**

- vercel.com → **Add New → Project** → import the repo. Framework auto-detects as Next.js. Don't deploy yet (or deploy — it just shows the safe error screen until storage exists).

**3. Add storage (Upstash Redis)**

- In the Vercel project → **Storage** tab → **Create Database** → choose **Upstash for Redis** (Marketplace) → create → **Connect** to this project.
- This auto-adds `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` to the project's environment variables.

**4. (Optional) Protect the board**

- Project → Settings → Environment Variables → add `PM_ACCESS_CODE` = any shared passcode. Anyone opening the site is asked for it once per browser session. Leave unset for an open board (anyone with the link can edit — same trust model as the published artifact).

**5. Redeploy**

- Deployments → ⋯ → Redeploy. Open the URL — the board seeds itself with empty collections on first confirmed-clean load.

### Local development

```bash
cp .env.example .env.local   # paste the two Upstash values from Vercel → Settings → Env Vars
npm install
npm run dev                  # http://localhost:3000
```

---

## What changed vs the artifact

| Artifact | This app |
|---|---|
| `window.storage` (Claude-hosted KV) | `/api/storage` route → Upstash Redis (same key/value semantics) |
| Channel top-level filter | **Project** selector — user-managed list, `Common` + `All` reserved |
| `r27:` namespace | fresh frozen `pm:` namespace |
| Flat white cards | Liquid-glass surfaces on an ambient blue/gold backdrop |

## Data-safety rules (carried over, unchanged)

- **Three-state reads.** Every read resolves to *found* / *confirmed absent* / *failed*. A failed or timed-out read is never treated as empty.
- **Seeding requires triple confirmation** — a successful `list` that lacks the key **and** a successful direct `get` reporting absence. Anything ambiguous → error screen, zero writes.
- **Manual Save with row-level merge.** Edits stay local until Save; Save re-reads the remote copy and merges by row `id` (newest `updatedAt` wins), with locally-deleted ids tombstoned so they can't resurrect.
- **Background pull every 5s** skips any collection with unsaved local edits.
- **Auto-save before** project switch, exports and backup; browser warns on close with unsaved edits.
- **Code changes never touch data.** New columns simply appear empty on existing rows. The `pm:` prefix must never change across deploys.

## Feature checklist

- 8 tabs: This Week · Timeline · Activities · Daily Tasks · Action Tracker · Sign-offs · Open Questions · Change Requests
- Project-scoped: Timeline / Activities / Daily Tasks; the other four are cross-project with a per-row Project dropdown (`All` and `Common` included)
- `Common` items appear read-only inside every project view (lock icon)
- Team members list (add / remove, role-tagged) feeding every Owner dropdown
- COL S / M / L width toggle · auto-growing textarea cells
- Per-tab Excel export + Export-all workbook (SheetJS)
- Full JSON **Backup** and modal-confirmed **Restore** of the entire `pm:` keyspace
- In-app modals + toasts throughout (no browser `confirm`/`alert`)
- Offline indicator — failed writes keep edits local and Save can be retried

## Project structure

```
app/
  api/storage/route.js   # KV API: get / mget / set / delete / list (Upstash Redis)
  globals.css            # liquid-glass design system
  layout.js  page.js
components/
  ProgramManager.jsx     # the whole board
lib/
  storageClient.js       # three-state reads, confirmAbsent, 9s timeouts
```

## Cost note

Upstash's free tier (500K commands/month) comfortably covers a small team — the 5-second pull is batched into one `mget` per tick and pauses when the tab is hidden.
