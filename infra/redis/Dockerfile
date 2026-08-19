# Deploys Redis on Railway with AOF persistence — mirrors the `redis`
# service in docker-compose.yml exactly (same image, same --appendonly yes
# flag). Railway's own Redis template doesn't guarantee this flag, so this
# service is a plain Docker image build instead.
FROM redis:7-alpine
CMD ["redis-server", "--appendonly", "yes"]
