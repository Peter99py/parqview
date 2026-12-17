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

export interface S3TableInfo extends TableInfo {
  path: string;
}

export interface S3ConnectionPublic {
  id: string;
  name: string;
  endpoint: string;
  bucket: string;
  prefix: string;
  region: string;
  use_ssl: boolean;
  tables: S3TableInfo[];
}

export interface S3ConnectionCreate {
  name: string;
  endpoint: string;
  bucket: string;
  prefix: string;
  access_key: string;
  secret_key: string;
  region: string;
  use_ssl: boolean;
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

export interface QueryTab {
  id: string;
  title: string;
  sql: string;
  activeKey: string | null;
  s3ConnId: string | null;
  result: QueryResult | null;
  error: string | null;
}
