---
name: deploy-dev
description: Deploy a development branch to the test site when asked.
---

# Deploy dev branch

1. Push current work, if not pushed.
2. Run deploy-curl skill with TARGETSITE="trippy-dev", BRANCHNAME=(current branch name), BUILDFLAG=(1 default, 0 if user requested no build)
3. Report success or failure depending on output.
