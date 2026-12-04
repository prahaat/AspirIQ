# Self-hosted Runner Evidence

**Status:** GitHub reports registered runners online. `main` has an empty bootstrap commit, and the documentation/brand-assets seed and initial CI/Doc workflows are being proposed in a PR. These workflows currently use GitHub-hosted runners; no application build or test commands exist yet. Full provisioning/toolchain evidence required by the engineering standard has not been supplied.

**Checked:** 2026-12-04  
**Repository:** `prahaat/AspirIQ`  
**Runner count:** 2 online  
**Pool label:** `aspiriq-pool`

| Observed runner role | Required labels from GitHub | Current mapping status |
|---|---|---|
| Windows PC (`don-pc-aspiriq`) | `aspiriq-pool`, `aspiriq-pc1`, `Windows` | Matches `PLACE_TAGS.pc1=aspiriq-pc1` |
| WSL/Linux (`don-pc-wsl-aspiriq`) | `aspiriq-pool`, `aspiriq-pc1wsl`, `Linux` | Matches configured `pc1wsl` place |

Neither online runner has the configured `aspiriq-gate` or `aspiriq-deploy` label. `GATE_PLACES` includes `server1,pc1wsl`. `ROUTE_PLACES_DEPLOY` was absent from the current variable listing, though an earlier snapshot recorded a value; its current route is unconfirmed. The user confirmed these settings do not block PR setup and asked that they not be addressed for this scope. No deploy target or deployment workflow is being configured.

The user also confirmed that missing `CARE_PLACES` and `PLACE_LOCK` settings do not block CI or PR. The `pc1` label mismatch reported in the earlier check has been corrected; current GitHub runner labels and `PLACE_TAGS` align.

## Evidence still required

- GenZRunnerManager revision/configuration reference, provisioner, runner group, OS image/SDK/toolchain, installed build/test tools, capacity, and allowed repository/job scope.
- Confirmation that WSL Docker works before allowing database/container jobs there.
- Runner service recovery/reprovision procedure, workspace cleanup, and credential-exposure response.
- A successful pipeline smoke run showing the resolver's `Choose places` output for every class.
- Application workflows and a successful routing smoke run before runner routing can be exercised.
- If gate or deployment workflows are added in a later scope, revisit the required runner labels and deployment target then.

Do not record registration tokens, `RUNNERS_READ_TOKEN` contents, SSH keys, passwords, or other secret values here.

