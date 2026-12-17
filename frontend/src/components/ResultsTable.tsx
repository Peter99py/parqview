import React from "react";
import { QueryResult } from "../types";

interface Props {
  result: QueryResult | null;
  error: string | null;
}

export const ResultsTable: React.FC<Props> = ({ result, error }) => {
  if (error) {
    return <div className="error-box">{error}</div>;
  }
  if (!result) {
    return <div className="muted pad">Execute uma query SQL para ver os resultados.</div>;
  }
  if (result.columns.length === 0) {
    return <div className="muted pad">Query executada em {result.elapsed_ms} ms (sem colunas retornadas).</div>;
  }

  return (
    <div className="results-wrapper">
      <div className="results-meta">
        <span>{result.row_count} linhas</span>
        <span>{result.elapsed_ms} ms</span>
      </div>
      <div className="table-scroll">
        <table>
          <thead>
            <tr>
              {result.columns.map((col) => (
                <th key={col}>{col}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {result.rows.map((row, i) => (
              <tr key={i}>
                {row.map((val, j) => (
                  <td key={j}>{val === null ? <span className="null-val">NULL</span> : String(val)}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};
