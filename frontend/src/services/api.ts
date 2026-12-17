import {
  QueryResult,
  S3ConnectionCreate,
  S3ConnectionPublic,
  StatusInfo,
  TableInfo,
  TableSchemaResponse,
  TableType,
  UploadType,
} from "../types";

async function handleResponse<T>(res: Response): Promise<T> {
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.detail || `Erro HTTP ${res.status}`);
  }
  return res.json() as Promise<T>;
}

export async function fetchStatus(): Promise<StatusInfo> {
  const res = await fetch("/api/status");
  return handleResponse<StatusInfo>(res);
}

export async function ackExpired(): Promise<void> {
  await fetch("/api/ack-expired", { method: "POST" });
}

export async function fetchTables(): Promise<TableInfo[]> {
  const res = await fetch("/api/tables");
  const data = await handleResponse<{ tables: TableInfo[] }>(res);
  return data.tables;
}

export async function fetchTableSchema(name: string): Promise<TableSchemaResponse> {
  const res = await fetch(`/api/tables/${encodeURIComponent(name)}/schema`);
  return handleResponse<TableSchemaResponse>(res);
}

export async function uploadTable(
  tableName: string,
  uploadType: UploadType,
  files: FileList
): Promise<TableInfo> {
  const form = new FormData();
  form.append("table_name", tableName);
  form.append("upload_type", uploadType);

  Array.from(files).forEach((file) => {
    form.append("files", file);
    if (uploadType === "folder" && file.webkitRelativePath) {
      form.append("relative_paths", file.webkitRelativePath);
    }
  });

  const res = await fetch("/api/upload", { method: "POST", body: form });
  return handleResponse<TableInfo>(res);
}

export async function deleteTable(name: string): Promise<void> {
  const res = await fetch(`/api/tables/${encodeURIComponent(name)}`, { method: "DELETE" });
  await handleResponse(res);
}

export async function clearAllTables(): Promise<void> {
  const res = await fetch("/api/tables", { method: "DELETE" });
  await handleResponse(res);
}

export async function fetchS3Connections(): Promise<S3ConnectionPublic[]> {
  const res = await fetch("/api/s3/connections");
  const data = await handleResponse<{ connections: S3ConnectionPublic[] }>(res);
  return data.connections;
}

export async function createS3Connection(
  payload: S3ConnectionCreate
): Promise<S3ConnectionPublic> {
  const res = await fetch("/api/s3/connections", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  return handleResponse<S3ConnectionPublic>(res);
}

export async function rescanS3Connection(connId: string): Promise<S3ConnectionPublic> {
  const res = await fetch(`/api/s3/connections/${encodeURIComponent(connId)}/rescan`, {
    method: "POST",
  });
  return handleResponse<S3ConnectionPublic>(res);
}

export async function deleteS3Connection(connId: string): Promise<void> {
  const res = await fetch(`/api/s3/connections/${encodeURIComponent(connId)}`, {
    method: "DELETE",
  });
  await handleResponse(res);
}

export async function fetchS3TableSchema(
  connId: string,
  tablePath: string,
  tableType: TableType
): Promise<TableSchemaResponse> {
  const params = new URLSearchParams({ table_path: tablePath, table_type: tableType });
  const res = await fetch(
    `/api/s3/connections/${encodeURIComponent(connId)}/schema?${params.toString()}`
  );
  return handleResponse<TableSchemaResponse>(res);
}

export async function runQuery(sql: string, s3ConnectionId?: string | null): Promise<QueryResult> {
  const res = await fetch("/api/query", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ sql, s3_connection_id: s3ConnectionId || null }),
  });
  return handleResponse<QueryResult>(res);
}
