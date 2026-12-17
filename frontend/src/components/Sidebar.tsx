import React, { useState } from "react";
import { ChevronDown, ChevronRight, Database, Eye, Trash2 } from "lucide-react";
import { fetchTableSchema } from "../services/api";
import { ColumnInfo, TableInfo } from "../types";

interface Props {
  tables: TableInfo[];
  activeTable: string | null;
  onPreview: (table: TableInfo) => void;
  onCopyColumn: (colName: string) => void;
  onDelete: (name: string) => void;
  onClearAll: () => void;
}

export const Sidebar: React.FC<Props> = ({
  tables,
  activeTable,
  onPreview,
  onCopyColumn,
  onDelete,
  onClearAll,
}) => {
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [schemas, setSchemas] = useState<Record<string, ColumnInfo[]>>({});

  const toggleExpand = async (name: string) => {
    const next = !expanded[name];
    setExpanded((prev) => ({ ...prev, [name]: next }));
    if (next && !schemas[name]) {
      try {
        const res = await fetchTableSchema(name);
        setSchemas((prev) => ({ ...prev, [name]: res.columns }));
      } catch {
        // ignore schema fetch error
      }
    }
  };

  return (
    <div className="sidebar-list">
      <div className="sidebar-header">
        <span>TABELAS ({tables.length})</span>
        {tables.length > 0 && (
          <button className="btn-danger-sm" onClick={onClearAll} title="Limpar tudo">
            Limpar tudo
          </button>
        )}
      </div>

      {tables.length === 0 ? (
        <div className="empty-sidebar">
          <Database size={24} />
          <p>Nenhuma tabela carregada.</p>
        </div>
      ) : (
        <ul className="tree-list">
          {tables.map((t) => {
            const isOpen = !!expanded[t.name];
            const cols = schemas[t.name];
            return (
              <li key={t.name} className="tree-node">
                <div className={`table-row ${activeTable === t.name ? "active" : ""}`}>
                  <button
                    className="icon-btn"
                    onClick={() => toggleExpand(t.name)}
                    title="Ver colunas"
                  >
                    {isOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                  </button>
                  <button className="table-select" onClick={() => onPreview(t)}>
                    <span className={`badge badge-${t.type}`}>{t.type}</span>
                    <span className="table-name" title={t.name}>
                      {t.name}
                    </span>
                  </button>
                  <button
                    className="icon-btn"
                    onClick={() => onPreview(t)}
                    title="Prévia (10 linhas)"
                  >
                    <Eye size={13} />
                  </button>
                  <button
                    className="icon-btn danger"
                    onClick={() => onDelete(t.name)}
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
                          title="Clique para copiar o nome da coluna"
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
  );
};
