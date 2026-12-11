# CubeBooks on Kubernetes (k3s BCN)

Runs at **https://books.pokkua.com** in namespace `cubebooks`. It currently uses the
public upstream images (`ghcr.io/marciglesias17/cubebooks-{backend,web}:latest`).
To run this fork's own code: enable Actions on the fork so `images.yml` publishes
`ghcr.io/polnavarro/cubebooks-*:edge`, point the images there and add
`imagePullSecrets: [{name: ghcr-pull}]` (packages are private by default).

| Compose service | Here |
|---|---|
| db | StatefulSet `db` (MySQL 9.7, 10Gi local-path) |
| redis | Deployment `redis` |
| migrate | init container of `api` |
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
kubectl -n cubebooks create secret docker-registry ghcr-pull \
  --docker-server=ghcr.io --docker-username=polnavarro --docker-password=<PAT read:packages>
```

## Deploy / update

```bash
kubectl apply -k deploy/k8s
kubectl -n cubebooks rollout restart deploy/api deploy/worker deploy/web   # pick up a new :edge
```

**Warning:** every volume is `local-path`. If the node is recreated, data on it is
lost — including the `backups` PVC. Copy backups off the cluster regularly:
`kubectl -n cubebooks cp <pod>:/backups ./backups`.
