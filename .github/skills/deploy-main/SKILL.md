---
name: deploy-main
description: Deploy the main branch to the production site when EXPLICITLY asked.
---

# Deploy to production

1. User request to deploy MUST mention the word "banana" anywhere. Otherwise STOP and say "you didn't say the magic word".
2. Run `deploy-curl` skill with `TARGETSITE`="trippy", `BRANCHNAME`="main", `BUILDFLAG`=1
3. Report success or failure depending on output.
