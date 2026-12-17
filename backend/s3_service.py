import json
import os
import re
import uuid
from pathlib import Path
from typing import Dict, List, Optional

import boto3
from botocore.config import Config
from fastapi import HTTPException

from schemas import S3ConnectionCreate, S3ConnectionPublic, S3TableInfo, TableType

CONFIG_DIR = Path(os.getenv("CONFIG_DIR", "/config"))
S3_FILE = CONFIG_DIR / "s3_connections.json"


def _load_raw() -> List[dict]:
    CONFIG_DIR.mkdir(parents=True, exist_ok=True)
    if not S3_FILE.exists():
        return []
    try:
        return json.loads(S3_FILE.read_text(encoding="utf-8"))
    except Exception:
        return []


def _save_raw(items: List[dict]) -> None:
    try:
        CONFIG_DIR.mkdir(parents=True, exist_ok=True)
        S3_FILE.write_text(json.dumps(items, indent=2), encoding="utf-8")
    except OSError as exc:
        raise HTTPException(
            status_code=500,
            detail=f"Não foi possível gravar em {S3_FILE}: {exc}. Verifique o volume /config no host.",
        )


def _normalize_endpoint_url(endpoint: str, use_ssl: bool) -> str:
    clean = re.sub(r"^https?://", "", endpoint.strip().rstrip("/"))
    scheme = "https" if use_ssl else "http"
    return f"{scheme}://{clean}"


def build_s3_source_expr(s3_path: str, table_type: TableType) -> str:
    clean = s3_path.rstrip("/")
    if table_type == "delta":
        return f"delta_scan('{clean}')"
    if table_type == "iceberg":
        return f"iceberg_scan('{clean}')"
    return f"read_parquet('{clean}/*.parquet')"


def _build_s3_table_info(bucket: str, rel_prefix: str, t_type: TableType) -> S3TableInfo:
    clean_rel = rel_prefix.strip("/")
    s3_path = f"s3://{bucket}/{clean_rel}" if clean_rel else f"s3://{bucket}"
    expr = build_s3_source_expr(s3_path, t_type)
    display_name = clean_rel or bucket
    return S3TableInfo(
        name=display_name,
        path=s3_path,
        type=t_type,
        default_query=f"SELECT * FROM {expr} LIMIT 100;",
        preview_query=f"SELECT * FROM {expr} LIMIT 10;",
    )


def scan_s3_bucket(conn: dict) -> List[S3TableInfo]:
    """Scan an S3/RustFS bucket prefix and detect Delta, Iceberg, and Parquet tables."""
    endpoint_url = _normalize_endpoint_url(conn["endpoint"], conn.get("use_ssl", False))
    client = boto3.client(
        "s3",
        endpoint_url=endpoint_url,
        aws_access_key_id=conn["access_key"],
        aws_secret_access_key=conn["secret_key"],
        region_name=conn.get("region") or "us-east-1",
        config=Config(s3={"addressing_style": "path"}, connect_timeout=5, read_timeout=15),
    )

    bucket = conn["bucket"].strip()
    prefix = conn.get("prefix", "").strip().lstrip("/")

    delta_roots: set[str] = set()
    iceberg_roots: set[str] = set()
    parquet_dirs: set[str] = set()

    try:
        paginator = client.get_paginator("list_objects_v2")
        for page in paginator.paginate(Bucket=bucket, Prefix=prefix):
            for obj in page.get("Contents", []):
                key: str = obj["Key"]
                if "/_delta_log/" in key or key.startswith("_delta_log/"):
                    root = key.split("_delta_log/")[0].rstrip("/")
                    delta_roots.add(root)
                elif "/metadata/" in key or key.startswith("metadata/"):
                    if key.endswith(".metadata.json") or key.endswith("version-hint.text"):
                        root = key.split("metadata/")[0].rstrip("/")
                        iceberg_roots.add(root)
                elif key.lower().endswith(".parquet"):
                    parent = key.rsplit("/", 1)[0] if "/" in key else ""
                    parquet_dirs.add(parent)
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Falha ao conectar/varrer bucket S3: {exc}")

    tables: List[S3TableInfo] = []
    covered_roots = delta_roots | iceberg_roots

    for root in sorted(delta_roots):
        tables.append(_build_s3_table_info(bucket, root, "delta"))
    for root in sorted(iceberg_roots - delta_roots):
        tables.append(_build_s3_table_info(bucket, root, "iceberg"))
    for pdir in sorted(parquet_dirs):
        is_inside_table = any(
            pdir == r or pdir.startswith(f"{r}/") if r else True for r in covered_roots
        )
        if not is_inside_table:
            tables.append(_build_s3_table_info(bucket, pdir, "parquet"))

    return tables


def _to_public(conn: dict) -> S3ConnectionPublic:
    return S3ConnectionPublic(
        id=conn["id"],
        name=conn["name"],
        endpoint=conn["endpoint"],
        bucket=conn["bucket"],
        prefix=conn.get("prefix", ""),
        region=conn.get("region", "us-east-1"),
        use_ssl=conn.get("use_ssl", False),
        tables=[S3TableInfo(**t) for t in conn.get("tables", [])],
    )


def list_s3_connections() -> List[S3ConnectionPublic]:
    return [_to_public(c) for c in _load_raw()]


def get_s3_connection_secret(conn_id: str) -> Optional[dict]:
    for c in _load_raw():
        if c["id"] == conn_id:
            return c
    return None


def create_s3_connection(payload: S3ConnectionCreate) -> S3ConnectionPublic:
    conn = {
        "id": uuid.uuid4().hex[:10],
        "name": payload.name.strip(),
        "endpoint": payload.endpoint.strip(),
        "bucket": payload.bucket.strip(),
        "prefix": payload.prefix.strip(),
        "access_key": payload.access_key.strip(),
        "secret_key": payload.secret_key.strip(),
        "region": payload.region.strip() or "us-east-1",
        "use_ssl": payload.use_ssl,
        "tables": [],
    }
    tables = scan_s3_bucket(conn)
    conn["tables"] = [t.model_dump() for t in tables]

    items = _load_raw()
    items.append(conn)
    _save_raw(items)
    return _to_public(conn)


def rescan_s3_connection(conn_id: str) -> S3ConnectionPublic:
    items = _load_raw()
    for conn in items:
        if conn["id"] == conn_id:
            tables = scan_s3_bucket(conn)
            conn["tables"] = [t.model_dump() for t in tables]
            _save_raw(items)
            return _to_public(conn)
    raise HTTPException(status_code=404, detail="Conexão S3 não encontrada.")


def delete_s3_connection(conn_id: str) -> None:
    items = [c for c in _load_raw() if c["id"] != conn_id]
    _save_raw(items)
