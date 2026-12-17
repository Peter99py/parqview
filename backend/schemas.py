from typing import Any, List, Literal
from pydantic import BaseModel

TableType = Literal["delta", "iceberg", "parquet"]
UploadType = Literal["parquet", "zip", "folder"]


class QueryRequest(BaseModel):
    sql: str


class QueryResponse(BaseModel):
    columns: List[str]
    rows: List[List[Any]]
    row_count: int
    elapsed_ms: float


class TableInfo(BaseModel):
    name: str
    type: TableType
    default_query: str


class StatusResponse(BaseModel):
    has_data: bool
    expired: bool
    ttl_seconds: int
    remaining_seconds: int
