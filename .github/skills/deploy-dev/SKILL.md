---
name: deploy-dev
description: Deploy the dev branch to the trippy-dev test site when asked to deploy dev for verification.
---

# Deploy dev

When the user asks to deploy the dev branch for verification:

1. Check that the `GITPULL_AUTH` environment variable is available and non-empty. If it is missing, stop and tell the user that the `GITPULL_AUTH` Agents secret is unavailable; do not attempt the deployment.
2. Deploy using the secret as a bearer token. Do not print, log, or include its value in output:

   ```sh
   : "${GITPULL_AUTH:?GITPULL_AUTH is unavailable}"
   curl --fail --silent --show-error \
     -H "Authorization: Bearer ${GITPULL_AUTH}" \
     "https://djab.eu/prv/gitpull.php?target=trippy-dev"
   ```

3. Report whether the request succeeded. If it fails, surface the error; do not claim the deployment completed.
