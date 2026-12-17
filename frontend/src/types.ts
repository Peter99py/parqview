export type TableType = "delta" | "iceberg" | "parquet";
export type UploadType = "parquet" | "zip" | "folder";

export interface TableInfo {
  name: string;
  type: TableType;
  default_query: string;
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
