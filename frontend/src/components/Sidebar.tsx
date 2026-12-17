import React from "react";
import { TableInfo } from "../types";

interface Props {
  tables: TableInfo[];
  onSelect: (table: TableInfo) => void;
  onDelete: (name: string) => void;
  onClearAll: () => void;
}

export const Sidebar: React.FC<Props> = ({ tables, onSelect, onDelete, onClearAll }) => {
  return (
    <div className="sidebar-list">
      <div className="sidebar-header">
        <h3>Tabelas ({tables.length})</h3>
        {tables.length > 0 && (
          <button className="btn-danger-sm" onClick={onClearAll} title="Limpar tudo">
            Limpar tudo
          </button>
        )}
      </div>
      {tables.length === 0 ? (
        <p className="muted">Nenhuma tabela carregada.</p>
      ) : (
        <ul>
          {tables.map((t) => (
            <li key={t.name} className="table-item">
              <button className="table-select" onClick={() => onSelect(t)}>
                <span className={`badge badge-${t.type}`}>{t.type}</span>
                <span className="table-name">{t.name}</span>
              </button>
              <button
                className="btn-icon"
                onClick={() => onDelete(t.name)}
                title={`Excluir ${t.name}`}
              >
                ✕
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};
