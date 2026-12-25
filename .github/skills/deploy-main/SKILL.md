---
name: deploy-main
description: Deploy the main branch to the production site when EXPLICITLY asked.
---

# Deploy to production

1. User request MUST mention the word "banana". Stop otherwise.
2. Run `deploy-curl` skill with `TARGETSITE`="trippy", `BRANCHNAME`="main", `BUILDFLAG`=1
2. Report success or failure depending on output.
