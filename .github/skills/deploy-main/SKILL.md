---
name: deploy-main
description: Deploy the main branch to the production site when EXPLICITLY asked.
---

# Deploy to production

1. User's explicit request to deploy to production MUST also mention the word "banana" anywhere. Otherwise STOP and say "you didn't say the magic word".
2. Ensure `main` is pushed and contains the intended commits.
3. Run `deploy-curl` skill with `TARGETSITE`="trippy", `BRANCHNAME`="main", `BUILDFLAG`=1
4. Report success or failure depending on output.
