---
name: deploy-dev
description: Deploy a development branch to the trippy-dev test site when asked.
---

# Deploy dev

When the user asks to deploy a dev branch for verification:

1. Check if `GITPULL_AUTH` environment variable is available and non-empty. If it is missing, stop and report; do not attempt the deployment.
2. Deploy using the secret as a bearer token; do not print, log, or include its value in output. Substitute BRANCHNAME for current branch to deploy:

   ```sh
   : "${GITPULL_AUTH:?GITPULL_AUTH is unavailable}"
   curl --fail --silent --show-error \
     -H "Authorization: Bearer ${GITPULL_AUTH}" \
     "https://djab.eu/prv/gitpull.php?target=trippy-dev&branch=BRANCHNAME"
   ```

3. Report whether the request succeeded. If it fails, surface the error; do not claim the deployment completed.
