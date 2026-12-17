import time
import duckdb
from fastapi import HTTPException

from schemas import QueryResponse


def execute_sql(sql: str) -> QueryResponse:
    cleaned = sql.strip()
    if not cleaned:
        raise HTTPException(status_code=400, detail="Query SQL vazia.")

    start = time.perf_counter()
    con = duckdb.connect(database=":memory:")
    try:
        lower_sql = cleaned.lower()
        if "delta_scan" in lower_sql:
            con.execute("INSTALL delta; LOAD delta;")
        if "iceberg_scan" in lower_sql:
            con.execute("INSTALL iceberg; LOAD iceberg;")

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
