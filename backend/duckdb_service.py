import re
import time
from typing import Optional

import duckdb
from fastapi import HTTPException

from schemas import ColumnInfo, QueryResponse, TableType

_ALLOWED_PREFIXES = ("select", "with", "describe", "show", "explain", "summarize")
_FORBIDDEN_KEYWORDS = re.compile(
    r"\b(insert|update|delete|drop|create|alter|copy|export|attach|detach|vacuum|truncate|merge|replace|grant|revoke)\b",
    re.IGNORECASE,
)


def validate_read_only_sql(sql: str) -> str:
    """Ensure SQL only performs read-only operations."""
    cleaned = sql.strip().rstrip(";").strip()
    if not cleaned:
        raise HTTPException(status_code=400, detail="Query SQL vazia.")

    # Strip leading SQL comments before checking the first statement keyword
    no_comments = re.sub(r"^(\s*--[^\n]*\n|\s*/\*[\s\S]*?\*/)*", "", cleaned).strip()
    first_word = (no_comments.split(maxsplit=1)[0] if no_comments else "").lower()

    if first_word not in _ALLOWED_PREFIXES:
        raise HTTPException(
            status_code=403,
            detail="Operação bloqueada: aplicação configurada estritamente para somente leitura.",
        )

    if _FORBIDDEN_KEYWORDS.search(no_comments):
        raise HTTPException(
            status_code=403,
            detail="Operação bloqueada: comandos de escrita ou modificação não são permitidos.",
        )
    return cleaned


def _strip_scheme(endpoint: str) -> str:
    return re.sub(r"^https?://", "", endpoint.strip().rstrip("/"))


def apply_s3_secret(con: duckdb.DuckDBPyConnection, s3_config: Optional[dict]) -> None:
    if not s3_config:
        return
    con.execute("LOAD httpfs;")
    endpoint = _strip_scheme(s3_config["endpoint"]).replace("'", "''")
    access_key = s3_config["access_key"].replace("'", "''")
    secret_key = s3_config["secret_key"].replace("'", "''")
    region = (s3_config.get("region") or "us-east-1").replace("'", "''")
    use_ssl = "true" if s3_config.get("use_ssl", False) else "false"

    con.execute(
        f"""
        CREATE OR REPLACE SECRET parqview_s3 (
            TYPE S3,
            KEY_ID '{access_key}',
            SECRET '{secret_key}',
            REGION '{region}',
            ENDPOINT '{endpoint}',
            USE_SSL {use_ssl},
            URL_STYLE 'path'
        );
        """
    )


def _load_extensions(con: duckdb.DuckDBPyConnection, sql: str) -> None:
    lower_sql = sql.lower()
    if "delta_scan" in lower_sql:
        con.execute("LOAD delta;")
    if "iceberg_scan" in lower_sql:
        con.execute("LOAD iceberg;")
    if "s3://" in lower_sql:
        con.execute("LOAD httpfs;")


def execute_sql(sql: str, s3_config: Optional[dict] = None) -> QueryResponse:
    cleaned = validate_read_only_sql(sql)

    start = time.perf_counter()
    con = duckdb.connect(database=":memory:")
    try:
        _load_extensions(con, cleaned)
        apply_s3_secret(con, s3_config)
        cursor = con.execute(cleaned)
        columns = [desc[0] for desc in cursor.description] if cursor.description else []
        rows = cursor.fetchall() if cursor.description else []
        serialized_rows = [
            [val if isinstance(val, (int, float, str, bool, type(None))) else str(val) for val in row]
            for row in rows
        ]
        elapsed_ms = round((time.perf_counter() - start) * 1000, 2)
        return QueryResponse(
            columns=columns,
            rows=serialized_rows,
            row_count=len(serialized_rows),
            elapsed_ms=elapsed_ms,
        )
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    finally:
        con.close()


def describe_table_source(
    source_expr: str, table_type: TableType, s3_config: Optional[dict] = None
) -> list[ColumnInfo]:
    con = duckdb.connect(database=":memory:")
    try:
        if table_type == "delta":
            con.execute("LOAD delta;")
        elif table_type == "iceberg":
            con.execute("LOAD iceberg;")
        apply_s3_secret(con, s3_config)

        rows = con.execute(f"DESCRIBE SELECT * FROM {source_expr}").fetchall()
        return [ColumnInfo(name=str(r[0]), type=str(r[1])) for r in rows]
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    finally:
        con.close()
