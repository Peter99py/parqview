from typing import Any, List, Literal, Optional
from pydantic import BaseModel

TableType = Literal["delta", "iceberg", "parquet"]
UploadType = Literal["parquet", "zip", "folder"]


class QueryRequest(BaseModel):
    sql: str
    s3_connection_id: Optional[str] = None


class QueryResponse(BaseModel):
    columns: List[str]
    rows: List[List[Any]]
    row_count: int
    elapsed_ms: float


class ColumnInfo(BaseModel):
    name: str
    type: str


class TableInfo(BaseModel):
    name: str
    type: TableType
    default_query: str
    preview_query: str


class TableSchemaResponse(BaseModel):
    name: str
    type: TableType
    columns: List[ColumnInfo]


class StatusResponse(BaseModel):
    has_data: bool
    expired: bool
    ttl_seconds: int
    remaining_seconds: int


class S3ConnectionCreate(BaseModel):
    name: str
    endpoint: str
    bucket: str
    prefix: str = ""
    access_key: str
    secret_key: str
    region: str = "us-east-1"
    use_ssl: bool = False


class S3TableInfo(BaseModel):
    name: str
    path: str
    type: TableType
    default_query: str
    preview_query: str


class S3ConnectionPublic(BaseModel):
    id: str
    name: str
    endpoint: str
    bucket: str
    prefix: str
    region: str
    use_ssl: bool
    tables: List[S3TableInfo]
