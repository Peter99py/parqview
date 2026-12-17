import time
import duckdb
from fastapi import HTTPException

from schemas import ColumnInfo, QueryResponse, TableType


def _load_extensions(con: duckdb.DuckDBPyConnection, sql: str) -> None:
    lower_sql = sql.lower()
    if "delta_scan" in lower_sql:
        con.execute("LOAD delta;")
    if "iceberg_scan" in lower_sql:
        con.execute("LOAD iceberg;")


def execute_sql(sql: str) -> QueryResponse:
    cleaned = sql.strip()
    if not cleaned:
        raise HTTPException(status_code=400, detail="Query SQL vazia.")

    start = time.perf_counter()
    con = duckdb.connect(database=":memory:")
    try:
        _load_extensions(con, cleaned)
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
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    finally:
        con.close()


def describe_table_source(source_expr: str, table_type: TableType) -> list[ColumnInfo]:
    con = duckdb.connect(database=":memory:")
    try:
        if table_type == "delta":
            con.execute("LOAD delta;")
        elif table_type == "iceberg":
            con.execute("LOAD iceberg;")

        rows = con.execute(f"DESCRIBE SELECT * FROM {source_expr}").fetchall()
        return [ColumnInfo(name=str(r[0]), type=str(r[1])) for r in rows]
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    finally:
        con.close()
