from pathlib import Path
from typing import List, Optional

from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from duckdb_service import describe_table_source, execute_sql
from schemas import QueryRequest, QueryResponse, StatusResponse, TableInfo, TableSchemaResponse, UploadType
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


@app.post("/api/query", response_model=QueryResponse)
def run_query(req: QueryRequest):
    if check_ttl():
        raise HTTPException(
            status_code=410,
            detail="Os dados expiraram por falta de uso (20 minutos) e foram removidos.",
        )
    touch_activity()
    return execute_sql(req.sql)


STATIC_DIR = Path(__file__).parent / "static"
if STATIC_DIR.exists():
    app.mount("/assets", StaticFiles(directory=STATIC_DIR / "assets"), name="assets")

    @app.get("/{full_path:path}")
    def serve_spa(full_path: str):
        file_path = STATIC_DIR / full_path
        if file_path.is_file():
            return FileResponse(file_path)
        return FileResponse(STATIC_DIR / "index.html")
