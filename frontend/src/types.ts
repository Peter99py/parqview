export type TableType = "delta" | "iceberg" | "parquet";
export type UploadType = "parquet" | "zip" | "folder";

export interface ColumnInfo {
  name: string;
  type: string;
}

export interface TableInfo {
  name: string;
  type: TableType;
  default_query: string;
  preview_query: string;
}

export interface TableSchemaResponse {
  name: string;
  type: TableType;
  columns: ColumnInfo[];
}

export interface QueryResult {
  columns: string[];
  rows: unknown[][];
  row_count: number;
  elapsed_ms: number;
}

export interface StatusInfo {
  has_data: boolean;
  expired: boolean;
  ttl_seconds: number;
  remaining_seconds: number;
}
