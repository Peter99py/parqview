import React, { useMemo, useState } from "react";
import { ArrowDown, ArrowUp, Download, Search } from "lucide-react";
import { QueryResult } from "../types";

interface Props {
  result: QueryResult | null;
  error: string | null;
  loading: boolean;
}

export const ResultsTable: React.FC<Props> = ({ result, error, loading }) => {
  const [filter, setFilter] = useState("");
  const [sortCol, setSortCol] = useState<number | null>(null);
  const [sortAsc, setSortAsc] = useState(true);
  const [copiedMsg, setCopiedMsg] = useState<string | null>(null);

  const filteredRows = useMemo(() => {
    if (!result) return [];
    const term = filter.trim().toLowerCase();
    let rows = term
      ? result.rows.filter((r) => r.some((v) => String(v ?? "").toLowerCase().includes(term)))
      : [...result.rows];

    if (sortCol !== null) {
      rows.sort((a, b) => {
        const va = a[sortCol];
        const vb = b[sortCol];
        if (va === vb) return 0;
        if (va === null || va === undefined) return 1;
        if (vb === null || vb === undefined) return -1;
        if (typeof va === "number" && typeof vb === "number") {
          return sortAsc ? va - vb : vb - va;
        }
        return sortAsc
          ? String(va).localeCompare(String(vb))
          : String(vb).localeCompare(String(va));
      });
    }
    return rows;
  }, [result, filter, sortCol, sortAsc]);

  const handleSort = (idx: number) => {
    if (sortCol === idx) {
      setSortAsc(!sortAsc);
    } else {
      setSortCol(idx);
      setSortAsc(true);
    }
  };

  const exportCsv = () => {
    if (!result) return;
    const escape = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const lines = [
      result.columns.map(escape).join(","),
      ...filteredRows.map((r) => r.map(escape).join(",")),
    ];
    const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "parqview_result.csv";
    a.click();
    URL.revokeObjectURL(url);
  };

  const copyCell = (val: unknown) => {
    navigator.clipboard.writeText(val === null ? "NULL" : String(val));
    setCopiedMsg("Copiado!");
    setTimeout(() => setCopiedMsg(null), 1200);
  };

  if (loading) {
    return <div className="muted pad">Executando consulta no DuckDB...</div>;
  }
  if (error) {
    return <div className="error-box">{error}</div>;
  }
  if (!result) {
    return (
      <div className="muted pad">
        Envie uma tabela ou clique em uma existente para visualizar a prévia das 10 primeiras linhas.
      </div>
    );
  }
  if (result.columns.length === 0) {
    return <div className="muted pad">Query executada em {result.elapsed_ms} ms.</div>;
  }

  return (
    <div className="results-wrapper">
      <div className="results-toolbar">
        <div className="search-box">
          <Search size={13} />
          <input
            type="text"
            placeholder="Filtrar resultados..."
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
          />
        </div>
        <div className="results-actions">
          {copiedMsg && <span className="copied-pill">{copiedMsg}</span>}
          <span className="meta-pill">
            {filteredRows.length} / {result.row_count} linhas
          </span>
          <span className="meta-pill">{result.elapsed_ms} ms</span>
          <button className="btn-ghost-sm" onClick={exportCsv}>
            <Download size={13} /> CSV
          </button>
        </div>
      </div>

      <div className="table-scroll">
        <table>
          <thead>
            <tr>
              <th className="row-num">#</th>
              {result.columns.map((col, idx) => (
                <th key={col} onClick={() => handleSort(idx)} className="sortable">
                  <span>{col}</span>
                  {sortCol === idx && (sortAsc ? <ArrowUp size={12} /> : <ArrowDown size={12} />)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {filteredRows.map((row, i) => (
              <tr key={i}>
                <td className="row-num">{i + 1}</td>
                {row.map((val, j) => (
                  <td
                    key={j}
                    className={typeof val === "number" ? "num-cell" : ""}
                    onClick={() => copyCell(val)}
                    title="Clique para copiar"
                  >
                    {val === null ? <span className="null-badge">NULL</span> : String(val)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};
