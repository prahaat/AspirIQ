# Self-hosted Runner Evidence

**Status:** GitHub reports registered runners online. The documentation/brand-assets baseline and initial CI/Doc workflows have been merged; an API foundation job is proposed. These workflows use GitHub-hosted runners. Full provisioning/toolchain and smoke-test evidence required by the engineering standard has not been supplied; the user directed development to proceed and stated the runners are correctly set up, without providing an exception record.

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
- A successful routing smoke run before self-hosted runner routing can be verified.
- If gate or deployment workflows are added in a later scope, revisit the required runner labels and deployment target then.

Do not record registration tokens, `RUNNERS_READ_TOKEN` contents, SSH keys, passwords, or other secret values here.

