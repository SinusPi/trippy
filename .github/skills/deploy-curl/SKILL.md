---
name: deploy-curl
description: Perform deployment web request when running a deploy-* skill. Internal tool.
---

# Perform deployment

1. Deploy given branch using the command below.
   Never expose secret anywhere. Stop if GITPULL_AUTH is missing.
   Required arguments:
   * TARGETSITE
   * BRANCHNAME
   * BUILDFLAG

   ```sh
   : "${GITPULL_AUTH:?GITPULL_AUTH is missing}"
   curl --fail --silent --show-error \
     -H "Authorization: Bearer ${GITPULL_AUTH}" \
     -G --data-urlencode "target=TARGETSITE" --data-urlencode "branch=BRANCHNAME" --data-urlencode "build=BUILDFLAG" \
     "https://djab.eu/prv/gitpull.php"
   ```

2. Wait for server-side to perform `git pull` and build.
3. Check output for success/failure markers:
  a. Successful pull iff output contains "Branch ... updated from ... to ..." or "Branch ... still at ...". 
  b. Successful build iff output contains "Build completed".
4. Report success or surface full output on failure:
  * If BUILDFLAG was 1, deployment success iff build success.
  * BUILDFLAG 0? deployment success iff pull success.
