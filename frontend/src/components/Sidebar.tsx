import React, { useState } from "react";
import {
  ChevronDown,
  ChevronRight,
  Cloud,
  Database,
  Eye,
  RefreshCw,
  Trash2,
} from "lucide-react";
import { fetchS3TableSchema, fetchTableSchema } from "../services/api";
import { ColumnInfo, S3ConnectionPublic, S3TableInfo, TableInfo } from "../types";

interface Props {
  tables: TableInfo[];
  s3Connections: S3ConnectionPublic[];
  activeKey: string | null;
  onPreviewLocal: (table: TableInfo) => void;
  onPreviewS3: (connId: string, table: S3TableInfo) => void;
  onCopyColumn: (colName: string) => void;
  onDeleteLocal: (name: string) => void;
  onClearAllLocal: () => void;
  onRescanS3: (connId: string) => void;
  onDeleteS3: (connId: string) => void;
}

export const Sidebar: React.FC<Props> = ({
  tables,
  s3Connections,
  activeKey,
  onPreviewLocal,
  onPreviewS3,
  onCopyColumn,
  onDeleteLocal,
  onClearAllLocal,
  onRescanS3,
  onDeleteS3,
}) => {
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [schemas, setSchemas] = useState<Record<string, ColumnInfo[]>>({});

  const toggleSchema = async (key: string, loader: () => Promise<ColumnInfo[]>) => {
    const next = !expanded[key];
    setExpanded((prev) => ({ ...prev, [key]: next }));
    if (next && !schemas[key]) {
      try {
        const cols = await loader();
        setSchemas((prev) => ({ ...prev, [key]: cols }));
      } catch {
        // ignore schema fetch error
      }
    }
  };

  return (
    <div className="sidebar-list">
      <div className="sidebar-header">
        <span>UPLOADS LOCAIS ({tables.length})</span>
        {tables.length > 0 && (
          <button className="btn-danger-sm" onClick={onClearAllLocal} title="Limpar tudo">
            Limpar
          </button>
        )}
      </div>

      {tables.length === 0 ? (
        <div className="empty-sidebar-sm">Nenhum upload local.</div>
      ) : (
        <ul className="tree-list">
          {tables.map((t) => {
            const key = `local:${t.name}`;
            const isOpen = !!expanded[key];
            const cols = schemas[key];
            return (
              <li key={key} className="tree-node">
                <div className={`table-row ${activeKey === key ? "active" : ""}`}>
                  <button
                    className="icon-btn"
                    onClick={() =>
                      toggleSchema(key, async () => (await fetchTableSchema(t.name)).columns)
                    }
                    title="Ver colunas"
                  >
                    {isOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                  </button>
                  <button className="table-select" onClick={() => onPreviewLocal(t)}>
                    <span className={`badge badge-${t.type}`}>{t.type}</span>
                    <span className="table-name" title={t.name}>
                      {t.name}
                    </span>
                  </button>
                  <button
                    className="icon-btn"
                    onClick={() => onPreviewLocal(t)}
                    title="Prévia (10 linhas)"
                  >
                    <Eye size={13} />
                  </button>
                  <button
                    className="icon-btn danger"
                    onClick={() => onDeleteLocal(t.name)}
                    title={`Excluir ${t.name}`}
                  >
                    <Trash2 size={13} />
                  </button>
                </div>

                {isOpen && (
                  <ul className="schema-list">
                    {!cols ? (
                      <li className="schema-loading">Carregando colunas...</li>
                    ) : (
                      cols.map((c) => (
                        <li
                          key={c.name}
                          className="schema-col"
                          onClick={() => onCopyColumn(c.name)}
                          title="Clique para copiar"
                        >
                          <span className="col-name">{c.name}</span>
                          <span className="col-type">{c.type}</span>
                        </li>
                      ))
                    )}
                  </ul>
                )}
              </li>
            );
          })}
        </ul>
      )}

      <div className="sidebar-header s3-section-header">
        <span>DATALAKE S3 ({s3Connections.length})</span>
      </div>

      {s3Connections.length === 0 ? (
        <div className="empty-sidebar">
          <Cloud size={20} />
          <p>Nenhuma conexão S3 salva.</p>
        </div>
      ) : (
        <div className="s3-groups">
          {s3Connections.map((conn) => (
            <div key={conn.id} className="s3-group">
              <div className="s3-group-header">
                <div className="s3-group-title" title={`${conn.endpoint}/${conn.bucket}`}>
                  <Database size={12} />
                  <span>{conn.name}</span>
                </div>
                <div className="s3-group-actions">
                  <button
                    className="icon-btn"
                    onClick={() => onRescanS3(conn.id)}
                    title="Reescanear bucket"
                  >
                    <RefreshCw size={12} />
                  </button>
                  <button
                    className="icon-btn danger"
                    onClick={() => onDeleteS3(conn.id)}
                    title="Remover conexão"
                  >
                    <Trash2 size={12} />
                  </button>
                </div>
              </div>

              {conn.tables.length === 0 ? (
                <div className="empty-sidebar-sm">Nenhuma tabela encontrada.</div>
              ) : (
                <ul className="tree-list">
                  {conn.tables.map((t) => {
                    const key = `s3:${conn.id}:${t.path}`;
                    const isOpen = !!expanded[key];
                    const cols = schemas[key];
                    return (
                      <li key={key} className="tree-node">
                        <div className={`table-row ${activeKey === key ? "active" : ""}`}>
                          <button
                            className="icon-btn"
                            onClick={() =>
                              toggleSchema(
                                key,
                                async () => (await fetchS3TableSchema(conn.id, t.path, t.type)).columns
                              )
                            }
                            title="Ver colunas"
                          >
                            {isOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                          </button>
                          <button
                            className="table-select"
                            onClick={() => onPreviewS3(conn.id, t)}
                          >
                            <span className={`badge badge-${t.type}`}>{t.type}</span>
                            <span className="table-name" title={t.path}>
                              {t.name}
                            </span>
                          </button>
                        </div>

                        {isOpen && (
                          <ul className="schema-list">
                            {!cols ? (
                              <li className="schema-loading">Carregando colunas...</li>
                            ) : (
                              cols.map((c) => (
                                <li
                                  key={c.name}
                                  className="schema-col"
                                  onClick={() => onCopyColumn(c.name)}
                                  title="Clique para copiar"
                                >
                                  <span className="col-name">{c.name}</span>
                                  <span className="col-type">{c.type}</span>
                                </li>
                              ))
                            )}
                          </ul>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
