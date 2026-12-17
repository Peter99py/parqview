---
name: parqview-guidelines
description: Diretrizes obrigatórias para LLMs atuando no repositório ParqView (modo passivo, DRY, baixo consumo de tokens, organização e arquitetura homelab).
---

# Diretrizes do Repositório ParqView

## 1. Modo Passivo (Regra de Ouro)
* **Nunca** criar, editar, mover ou apagar arquivos, nem executar comandos que alterem estado, sem **autorização explícita** do usuário.
* Em discussões de arquitetura, planejamento ou dúvidas, responder apenas com propostas/exemplos e aguardar confirmação antes de tocar no código.

## 2. Baixo Consumo de Tokens
* **Buscar antes de ler:** Sempre localizar símbolos/trechos com `rg`/`grep` antes de abrir arquivos. Ler apenas o intervalo de linhas necessário (`StartLine`/`EndLine`).
* **Diretórios proibidos para leitura:** Nunca ler `node_modules/`, `dist/`, `build/`, `.venv/`, `__pycache__/`, `data/` ou lockfiles (`package-lock.json`).
* **Arquivos pequenos e modulares:** Manter arquivos com no máximo ~150–250 linhas.
* **Sem re-leitura:** Não reler arquivos já inspecionados na mesma sessão, a menos que tenham sido modificados.
* **Respostas e diffs enxutos:** Ser direto; não repetir blocos inteiros de código inalterado.

## 3. Princípio DRY & Qualidade de Código
* Nunca duplicar lógica, validações, queries ou componentes; extrair helpers reutilizáveis e parametrizar variações.
* Funções pequenas, responsabilidade única, *early returns* e tipagem explícita (Python type hints / TypeScript).
* Preservar comentários e docstrings existentes não relacionados à alteração.

## 4. Organização do Repositório
* **`backend/`:** Separar por responsabilidade (rotas em `main.py`, engine em `duckdb_service.py`, upload/TTL em `storage.py`, contratos em `schemas.py`).
* **`frontend/src/`:** Separar em `components/`, `services/` (chamadas à API) e `types.ts`.
* **`.gitignore` e `.dockerignore`:** Manter configurados para ignorar caches, builds, dependências e dados temporários.
* **`README.md` enxuto:** Manter atualizado com a estrutura de pastas, variáveis de ambiente (`TTL_SECONDS`, `DATA_DIR`) e comandos de execução.

## 5. Arquitetura & Escopo (Homelab)
* **Container único (multi-stage build):** Node compila o frontend estático; Python (`3.12-slim`) + FastAPI (1 worker) + DuckDB servem a API e os arquivos estáticos, mantendo idle ~40–60 MB RAM e 0% CPU.
* **Armazenamento efêmero:** `/data` em `tmpfs` (sem persistência após parar/reiniciar o container).
* **Expiração automática (TTL):** Limpeza automática após 20 minutos sem uso + notificação na UI; botão manual para excluir tabela ou limpar tudo.
* **Uploads suportados:** `.parquet` avulso, `.zip` (descompactado preservando estrutura) e pasta inteira (`webkitdirectory`).
