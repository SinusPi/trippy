---
name: deploy-main
description: Deploy the main branch to production when the user explicitly requests a production deployment.
---

# Deploy main to production

Only proceed when the user explicitly asks to deploy the `main` branch to production. The request must contain the word "banana". Do not infer consent from requests to test, verify, or deploy another branch. If the request is ambiguous, ask for confirmation before proceeding.

1. Check that the `GITPULL_AUTH` environment variable is available and non-empty. If it is missing, stop and tell the user that the `GITPULL_AUTH` Agents secret is unavailable; do not attempt the deployment.
2. Deploy using the secret as a bearer token. Do not print, log, or include its value in output:

   ```sh
   : "${GITPULL_AUTH:?GITPULL_AUTH is unavailable}"
   curl --fail --silent --show-error \
     -H "Authorization: Bearer ${GITPULL_AUTH}" \
     "https://djab.eu/prv/gitpull.php?target=trippy"
   ```

3. Report whether the request succeeded. If it fails, surface the error; do not claim the deployment completed.
