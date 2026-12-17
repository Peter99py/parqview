from pathlib import Path
from typing import List, Optional

from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from duckdb_service import describe_table_source, execute_sql
from s3_service import (
    build_s3_source_expr,
    create_s3_connection,
    delete_s3_connection,
    get_s3_connection_secret,
    list_s3_connections,
    rescan_s3_connection,
)
from schemas import (
    QueryRequest,
    QueryResponse,
    S3ConnectionCreate,
    S3ConnectionPublic,
    StatusResponse,
    TableInfo,
    TableSchemaResponse,
    TableType,
    UploadType,
)
from storage import (
    DATA_DIR,
    ack_expired_notice,
    build_source_expr,
    check_ttl,
    clear_data_dir,
    detect_table_type,
    get_status_info,
    list_all_tables,
    remove_table,
    save_uploaded_table,
    touch_activity,
)

app = FastAPI(title="ParqView")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/api/status", response_model=StatusResponse)
def status():
    return get_status_info()


@app.post("/api/ack-expired")
def ack_expired():
    ack_expired_notice()
    return {"ok": True}


@app.get("/api/tables")
def get_tables():
    return {"tables": list_all_tables()}


@app.get("/api/tables/{table_name}/schema", response_model=TableSchemaResponse)
def get_table_schema(table_name: str):
    if check_ttl():
        raise HTTPException(
            status_code=410,
            detail="Os dados expiraram por falta de uso (20 minutos) e foram removidos.",
        )
    target_dir = DATA_DIR / table_name
    if not target_dir.is_dir():
        raise HTTPException(status_code=404, detail="Tabela não encontrada.")
    t_type = detect_table_type(target_dir)
    source_expr = build_source_expr(table_name, t_type)
    touch_activity()
    return TableSchemaResponse(
        name=table_name,
        type=t_type,
        columns=describe_table_source(source_expr, t_type),
    )


@app.post("/api/upload", response_model=TableInfo)
async def upload(
    table_name: str = Form(...),
    upload_type: UploadType = Form(...),
    files: List[UploadFile] = File(...),
    relative_paths: Optional[List[str]] = Form(None),
):
    return await save_uploaded_table(table_name, upload_type, files, relative_paths)


@app.delete("/api/tables/{table_name}")
def delete_table(table_name: str):
    remove_table(table_name)
    return {"ok": True}


@app.delete("/api/tables")
def delete_all_tables():
    clear_data_dir()
    ack_expired_notice()
    return {"ok": True}


@app.get("/api/s3/connections")
def get_s3_connections():
    return {"connections": list_s3_connections()}


@app.post("/api/s3/connections", response_model=S3ConnectionPublic)
def add_s3_connection(payload: S3ConnectionCreate):
    return create_s3_connection(payload)


@app.post("/api/s3/connections/{conn_id}/rescan", response_model=S3ConnectionPublic)
def rescan_s3(conn_id: str):
    return rescan_s3_connection(conn_id)


@app.delete("/api/s3/connections/{conn_id}")
def remove_s3(conn_id: str):
    delete_s3_connection(conn_id)
    return {"ok": True}


@app.get("/api/s3/connections/{conn_id}/schema", response_model=TableSchemaResponse)
def get_s3_schema(conn_id: str, table_path: str, table_type: TableType):
    s3_cfg = get_s3_connection_secret(conn_id)
    if not s3_cfg:
        raise HTTPException(status_code=404, detail="Conexão S3 não encontrada.")
    source_expr = build_s3_source_expr(table_path, table_type)
    return TableSchemaResponse(
        name=table_path,
        type=table_type,
        columns=describe_table_source(source_expr, table_type, s3_cfg),
    )


@app.post("/api/query", response_model=QueryResponse)
def run_query(req: QueryRequest):
    s3_cfg = None
    if req.s3_connection_id:
        s3_cfg = get_s3_connection_secret(req.s3_connection_id)
        if not s3_cfg:
            raise HTTPException(status_code=404, detail="Conexão S3 não encontrada.")
    else:
        if check_ttl():
            raise HTTPException(
                status_code=410,
                detail="Os dados expiraram por falta de uso (20 minutos) e foram removidos.",
            )
        touch_activity()
    return execute_sql(req.sql, s3_cfg)


STATIC_DIR = Path(__file__).parent / "static"
if STATIC_DIR.exists():
    app.mount("/assets", StaticFiles(directory=STATIC_DIR / "assets"), name="assets")

    @app.get("/{full_path:path}")
    def serve_spa(full_path: str):
        file_path = STATIC_DIR / full_path
        if file_path.is_file():
            return FileResponse(file_path)
        return FileResponse(STATIC_DIR / "index.html")
