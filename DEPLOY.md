# Deploy Maqbool (so the agents don't need a tunnel)

One container runs the API and the dashboard on the same address. The database stays on Neon,
the agents stay on MicroMind; only their URLs change.

## 1. Settings

| Variable | What it is |
|---|---|
| `DATABASE_URL` | Neon connection string (TLS is verified) |
| `MICROMIND_API_URL`, `MICROMIND_API_KEY` | the Master Agent endpoint |
| `MAQBOOL_API_KEY` | a long random string; put the same value in `API_KEY` in the three Flowise custom tools |
| `MAQBOOL_BASIC_AUTH` | `user:password` for you in the browser; the dashboard asks for it once |
| `CORS_ORIGIN` | leave unset: the dashboard is on the same origin |

Make the two secrets with `openssl rand -hex 24`. Without them anyone who finds the address can
read your CV and pipeline, so the deploy should not go live without both.

## 2. Try it locally

```bash
docker build -t maqbool .
docker run --rm -p 4000:4000 --env-file server/.env maqbool
# open http://localhost:4000
```

## 3. Azure Container Apps (works on Azure for Students)

```bash
az extension add --name containerapp --upgrade
az group create --name maqbool-rg --location westeurope

az containerapp up --name maqbool --resource-group maqbool-rg --location westeurope \
  --source . --ingress external --target-port 4000

az containerapp secret set --name maqbool --resource-group maqbool-rg --secrets \
  db-url="$DATABASE_URL" mm-key="$MICROMIND_API_KEY" api-key="$MAQBOOL_API_KEY" basic="$MAQBOOL_BASIC_AUTH"

az containerapp update --name maqbool --resource-group maqbool-rg --set-env-vars \
  DATABASE_URL=secretref:db-url MICROMIND_API_URL="$MICROMIND_API_URL" \
  MICROMIND_API_KEY=secretref:mm-key MAQBOOL_API_KEY=secretref:api-key MAQBOOL_BASIC_AUTH=secretref:basic

az containerapp show --name maqbool --resource-group maqbool-rg --query properties.configuration.ingress.fqdn -o tsv
```

Then replace the `trycloudflare.com` address in `agents/flowise-ready/*.js` (`BASE`) with
`https://<that fqdn>` and set `API_KEY` there.

`/api/health` stays open (no data in it) so the platform's health probe works.

## 4. Existing database

If your Neon database was created before the mock-interview feature, run
`db/migrations/002_coach.sql` once in the Neon SQL editor.
