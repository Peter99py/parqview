import React, { useCallback, useEffect, useState } from "react";
import Editor from "@monaco-editor/react";
import { ResultsTable } from "./components/ResultsTable";
import { Sidebar } from "./components/Sidebar";
import { UploadPanel } from "./components/UploadPanel";
import {
  ackExpired,
  clearAllTables,
  deleteTable,
  fetchStatus,
  fetchTables,
  runQuery,
  uploadTable,
} from "./services/api";
import { QueryResult, TableInfo, UploadType } from "./types";

export function App() {
  const [tables, setTables] = useState<TableInfo[]>([]);
  const [sql, setSql] = useState("-- Selecione ou envie uma tabela para começar\nSELECT 1 AS ok;");
  const [result, setResult] = useState<QueryResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [running, setRunning] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [expiredBanner, setExpiredBanner] = useState(false);

  const loadTables = useCallback(async () => {
    const list = await fetchTables();
    setTables(list);
  }, []);

  useEffect(() => {
    loadTables().catch(() => {});
    const timer = setInterval(async () => {
      try {
        const status = await fetchStatus();
        if (status.expired) {
          setExpiredBanner(true);
          setTables([]);
          setResult(null);
          await ackExpired();
        }
      } catch {
        // ignore transient polling errors
      }
    }, 15000);
    return () => clearInterval(timer);
  }, [loadTables]);

  const handleRun = useCallback(async () => {
    setRunning(true);
    setError(null);
    try {
      const res = await runQuery(sql);
      setResult(res);
    } catch (err) {
      setResult(null);
      setError(err instanceof Error ? err.message : "Erro ao executar query.");
      await loadTables().catch(() => {});
    } finally {
      setRunning(false);
    }
  }, [sql, loadTables]);

  const handleUpload = async (name: string, type: UploadType, files: FileList) => {
    setUploading(true);
    setError(null);
    setExpiredBanner(false);
    try {
      const info = await uploadTable(name, type, files);
      await loadTables();
      setSql(info.default_query);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro no upload.");
    } finally {
      setUploading(false);
    }
  };

  const handleDelete = async (name: string) => {
    await deleteTable(name);
    await loadTables();
  };

  const handleClearAll = async () => {
    await clearAllTables();
    setTables([]);
    setResult(null);
  };

  return (
    <div className="layout">
      <aside className="sidebar">
        <div className="brand">
          <h1>ParqView</h1>
          <span>DuckDB SQL</span>
        </div>
        <UploadPanel onUpload={handleUpload} uploading={uploading} />
        <Sidebar
          tables={tables}
          onSelect={(t) => setSql(t.default_query)}
          onDelete={handleDelete}
          onClearAll={handleClearAll}
        />
      </aside>

      <main className="main">
        {expiredBanner && (
          <div className="expired-banner">
            <span>Seus arquivos expiraram por falta de uso (20 minutos) e foram removidos.</span>
            <button onClick={() => setExpiredBanner(false)}>✕</button>
          </div>
        )}

        <div className="editor-toolbar">
          <button className="btn-run" onClick={handleRun} disabled={running}>
            {running ? "Executando..." : "▶ Executar (Ctrl+Enter)"}
          </button>
        </div>

        <div className="editor-box">
          <Editor
            height="100%"
            defaultLanguage="sql"
            theme="vs-dark"
            value={sql}
            onChange={(val) => setSql(val || "")}
            onMount={(editor, monaco) => {
              editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.Enter, () => {
                handleRun();
              });
            }}
            options={{ minimap: { enabled: false }, fontSize: 14, automaticLayout: true }}
          />
        </div>

        <div className="results-box">
          <ResultsTable result={result} error={error} />
        </div>
      </main>
    </div>
  );
}
export default App;
