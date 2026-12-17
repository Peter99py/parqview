# ParqView

Painel web leve para homelab com **DuckDB + FastAPI + React/Monaco** para consultar arquivos **Parquet**, **Delta Lake** e **Apache Iceberg** via SQL.

## Características
* **Container único:** ~40–60 MB RAM e 0% CPU em idle (`--workers 1`).
* **Efêmero (`tmpfs`):** Dados em `/data` ficam em memória e somem ao parar/reiniciar o container.
* **Expiração automática (TTL):** Limpa os dados após **20 minutos** (`TTL_SECONDS=1200`) sem uso e notifica a UI.
* **Uploads:** `.parquet`, `.zip` ou pasta inteira.

## Como rodar
```bash
docker compose up -d --build
```
Acesse: `http://localhost:10002`
