import os
import shutil
import time
import zipfile
from pathlib import Path
from typing import List, Optional

from fastapi import HTTPException, UploadFile

from schemas import TableInfo, TableType, UploadType

DATA_DIR = Path(os.getenv("DATA_DIR", "/data"))
TTL_SECONDS = int(os.getenv("TTL_SECONDS", 20 * 60))

_state = {
    "last_activity": time.time(),
    "expired_notice": False,
}


def ensure_data_dir() -> None:
    DATA_DIR.mkdir(parents=True, exist_ok=True)


def clear_data_dir() -> None:
    if DATA_DIR.exists():
        for item in DATA_DIR.iterdir():
            if item.is_dir():
                shutil.rmtree(item, ignore_errors=True)
            else:
                item.unlink(missing_ok=True)
    ensure_data_dir()


def check_ttl() -> bool:
    """Clear data if TTL_SECONDS elapsed since last activity and data exists."""
    ensure_data_dir()
    has_data = any(DATA_DIR.iterdir())
    if has_data and (time.time() - _state["last_activity"] > TTL_SECONDS):
        clear_data_dir()
        _state["expired_notice"] = True
        return True
    return False


def touch_activity() -> None:
    _state["last_activity"] = time.time()
    _state["expired_notice"] = False


def ack_expired_notice() -> None:
    _state["expired_notice"] = False


def get_status_info() -> dict:
    check_ttl()
    has_data = any(DATA_DIR.iterdir())
    remaining = (
        max(0, int(TTL_SECONDS - (time.time() - _state["last_activity"])))
        if has_data
        else TTL_SECONDS
    )
    return {
        "has_data": has_data,
        "expired": _state["expired_notice"],
        "ttl_seconds": TTL_SECONDS,
        "remaining_seconds": remaining,
    }


def detect_table_type(table_path: Path) -> TableType:
    if (table_path / "_delta_log").is_dir():
        return "delta"
    if (table_path / "metadata").is_dir():
        return "iceberg"
    return "parquet"


def build_source_expr(table_name: str, table_type: TableType) -> str:
    path_str = str(DATA_DIR / table_name)
    if table_type == "delta":
        return f"delta_scan('{path_str}')"
    if table_type == "iceberg":
        return f"iceberg_scan('{path_str}')"
    return f"read_parquet('{path_str}/**/*.parquet')"


def build_default_query(table_name: str, table_type: TableType, limit: int = 100) -> str:
    return f"SELECT * FROM {build_source_expr(table_name, table_type)} LIMIT {limit};"


def list_all_tables() -> List[TableInfo]:
    check_ttl()
    tables: List[TableInfo] = []
    if DATA_DIR.exists():
        for entry in sorted(DATA_DIR.iterdir()):
            if entry.is_dir():
                t_type = detect_table_type(entry)
                tables.append(
                    TableInfo(
                        name=entry.name,
                        type=t_type,
                        default_query=build_default_query(entry.name, t_type, 100),
                        preview_query=build_default_query(entry.name, t_type, 10),
                    )
                )
    return tables


async def _write_upload_file(upload_file: UploadFile, dest: Path) -> None:
    dest.parent.mkdir(parents=True, exist_ok=True)
    with open(dest, "wb") as f:
        while chunk := await upload_file.read(1024 * 1024):
            f.write(chunk)


async def save_uploaded_table(
    table_name: str,
    upload_type: UploadType,
    files: List[UploadFile],
    relative_paths: Optional[List[str]] = None,
) -> TableInfo:
    check_ttl()
    safe_name = "".join(c for c in table_name.strip() if c.isalnum() or c in ("_", "-"))
    if not safe_name:
        raise HTTPException(status_code=400, detail="Nome de tabela inválido.")

    target_dir = DATA_DIR / safe_name
    if target_dir.exists():
        shutil.rmtree(target_dir)
    target_dir.mkdir(parents=True, exist_ok=True)

    try:
        if upload_type == "zip":
            if len(files) != 1 or not (files[0].filename or "").lower().endswith(".zip"):
                raise HTTPException(status_code=400, detail="Envie um único arquivo .zip.")
            zip_path = target_dir / "_upload.zip"
            await _write_upload_file(files[0], zip_path)
            with zipfile.ZipFile(zip_path, "r") as zf:
                zf.extractall(target_dir)
            zip_path.unlink(missing_ok=True)

            entries = list(target_dir.iterdir())
            if len(entries) == 1 and entries[0].is_dir() and entries[0].name not in ("_delta_log", "metadata"):
                inner = entries[0]
                for item in inner.iterdir():
                    shutil.move(str(item), str(target_dir / item.name))
                inner.rmdir()

        elif upload_type == "folder":
            paths = relative_paths or [f.filename or "file" for f in files]
            for upload_file, rel in zip(files, paths):
                parts = Path(rel).parts
                clean_rel = Path(*parts[1:]) if len(parts) > 1 else Path(parts[0])
                await _write_upload_file(upload_file, target_dir / clean_rel)

        elif upload_type == "parquet":
            for upload_file in files:
                fname = Path(upload_file.filename or "data.parquet").name
                await _write_upload_file(upload_file, target_dir / fname)
        else:
            raise HTTPException(status_code=400, detail="Tipo de upload inválido.")
    except HTTPException:
        shutil.rmtree(target_dir, ignore_errors=True)
        raise
    except Exception as exc:
        shutil.rmtree(target_dir, ignore_errors=True)
        raise HTTPException(status_code=500, detail=f"Erro ao processar upload: {exc}")

    touch_activity()
    t_type = detect_table_type(target_dir)
    return TableInfo(
        name=safe_name,
        type=t_type,
        default_query=build_default_query(safe_name, t_type, 100),
        preview_query=build_default_query(safe_name, t_type, 10),
    )


def remove_table(table_name: str) -> None:
    target_dir = DATA_DIR / table_name
    if target_dir.exists() and target_dir.is_dir():
        shutil.rmtree(target_dir, ignore_errors=True)
