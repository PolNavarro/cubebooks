# CubeBooks on Kubernetes (k3s BCN)

Deployment target **https://books.pokkua.com** in namespace `cubebooks`. Apply this directory
with Kustomize. Its `images` entries select the fork's published backend and web images.
Both packages are public. If you later make them private, provision registry read access
in the cluster before deploying. Keep all credentials outside this repository.

| Compose service | Here |
|---|---|
| db | StatefulSet `db` (MySQL 9.7, 10Gi local-path) |
| redis | Deployment `redis` |
| migrate | init container of both `api` and `worker`, serialized by a MySQL advisory lock |
| api / worker | Deployments `api`, `worker` (pinned to the DB node, share PVC `docs`) |
| web | Deployment `web` |
| proxy (Caddy) | Traefik `Ingress` + cert-manager `Issuer` (DNS-01, Cloudflare) |
| backup | CronJob `backup` (03:30 daily, PVC `backups`, 30 days) |

## Secrets (not in git)

```bash
kubectl -n cubebooks create secret generic cubebooks-secrets \
  --from-literal=MYSQL_PASSWORD=... --from-literal=MYSQL_ROOT_PASSWORD=... \
  --from-literal=CUBEBOOKS_DATABASE_URL='mysql+aiomysql://cubebooks:<MYSQL_PASSWORD>@db:3306/cubebooks' \
  --from-literal=CUBEBOOKS_SECRET_KEY=... --from-literal=CUBEBOOKS_CONFIG_MASTER_KEY=<fernet key> \
  --from-literal=CUBEBOOKS_ADMIN_EMAIL=... --from-literal=CUBEBOOKS_ADMIN_PASSWORD=... \
  --from-literal=CUBEBOOKS_ANTHROPIC_API_KEY=
kubectl -n cubebooks create secret generic cloudflare-dns --from-literal=api-token=<CF token with DNS edit on pokkua.com>
```

## Update an existing installation

The `images` workflow publishes `sha-<short commit>` tags for application changes on
`sync/upstream-7097d3b`. Wait for CI and both image manifests before updating the two
manifest digests together in `kustomization.yaml`. Use the index digest published by
`docker buildx imagetools inspect ghcr.io/polnavarro/cubebooks-backend:sha-<short commit>`
and the equivalent command for `cubebooks-web`. Pushing the branch does not deploy to k3s.

Confirm the target context and take a verified, off-cluster backup of the database and
documents before changing the deployment. Keep the existing master key and Kubernetes
secrets. Check that the database is versioned by Alembic. Revision 0011 adds nullable
series preferences and order receipts. Revision 0012 adds Stripe payment receipts.
Revision 0013 adds the Checkout session uniqueness check and optional review fields.
It preserves previous receipts and backfills known session IDs. A receipt that originally
stored only a PaymentIntent can learn its session ID when the two IDs arrive together.
Schedule a maintenance window because the API and worker use the Recreate strategy.

From the repository root, render and review the resources first.

```bash
kubectl config current-context
kubectl kustomize deploy/k8s
kubectl -n cubebooks get deployment api worker web
kubectl -n cubebooks get cronjob backup
kubectl diff -k deploy/k8s
```

After checking the backup and the pending changes, deploy the pinned release.

```bash
kubectl apply -k deploy/k8s
kubectl -n cubebooks rollout status deployment/api --timeout=5m
kubectl -n cubebooks rollout status deployment/worker --timeout=5m
kubectl -n cubebooks rollout status deployment/web --timeout=5m
kubectl -n cubebooks logs deployment/api -c migrate
curl -fsS https://books.pokkua.com/api/health
```

Confirm the release in the panel and follow the [series and Stripe guide](../../docs/stripe.md).
Stripe stays disabled until an organization administrator configures the webhook. New configurations
accept only one-time Checkout and Payment Links by default. Existing configurations retain their
event selection. Review any private, single-customer payment links before rollout. Their fixed buyer
requires explicit opt-in as described in the guide. Verify with a test organization first.
If a rollout fails, pause webhook delivery, inspect the migration logs
and check schema compatibility before rolling back. Restoring an old image alone does not undo
a database migration.

**Warning:** every volume is `local-path`. If the node is recreated, data on it is
lost — including the `backups` PVC. Copy backups off the cluster regularly:
`kubectl -n cubebooks cp <pod>:/backups ./backups`.
