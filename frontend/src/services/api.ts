import { QueryResult, StatusInfo, TableInfo, TableSchemaResponse, UploadType } from "../types";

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

export async function runQuery(sql: string): Promise<QueryResult> {
  const res = await fetch("/api/query", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ sql }),
  });
  return handleResponse<QueryResult>(res);
}
