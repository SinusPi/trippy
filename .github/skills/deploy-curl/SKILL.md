---
name: deploy-curl
description: Perform deployment web request when running a deploy-* skill.
---

# Perform deployment

1. Deploy current branch using the command below.
   Never expose secret; stop if GITPULL_AUTH is missing.
   Required arguments:
   * TARGETSITE; accept 'trippy-dev' or 'trippy' only.
   * BRANCHNAME
   * BUILDFLAG

   ```sh
   : "${GITPULL_AUTH:?GITPULL_AUTH is missing}"
   curl --fail --silent --show-error \
     -H "Authorization: Bearer ${GITPULL_AUTH}" \
     "https://djab.eu/prv/gitpull.php?target=TARGETSITE&branch=BRANCHNAME&build=BUILDFLAG"
   ```

2. Wait for server-side to perform `git pull` and build.
3. Check output for success/failure markers:
  a. Successful pull contains "Branch ... updated from ... to ..." or "Branch ... still at ...".
  b. Successful build contains "Build completed".
4. Report success or surface full output on failure:
  * If BUILDFLAG was 1, deployment success = build success.
  * 0? deployment success = pull success
