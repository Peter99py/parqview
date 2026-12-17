import React, { useCallback, useEffect, useRef, useState } from "react";
import Editor from "@monaco-editor/react";
import { Clock, Database, History, Play, Plus, X } from "lucide-react";
import { ResultsTable } from "./components/ResultsTable";
import { Sidebar } from "./components/Sidebar";
import { UploadModal } from "./components/UploadModal";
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

function formatRemaining(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

export function App() {
  const [tables, setTables] = useState<TableInfo[]>([]);
  const [activeTable, setActiveTable] = useState<string | null>(null);
  const [sql, setSql] = useState("-- Envie uma tabela ou clique em uma existente para pré-visualizar\nSELECT 1 AS ok;");
  const sqlRef = useRef(sql);
  sqlRef.current = sql;

  const [result, setResult] = useState<QueryResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [running, setRunning] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [expiredBanner, setExpiredBanner] = useState(false);
  const [remainingSec, setRemainingSec] = useState<number>(1200);
  const [hasData, setHasData] = useState(false);
  const [history, setHistory] = useState<string[]>([]);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [editorRatio, setEditorRatio] = useState(40);
  const draggingRef = useRef(false);

  const loadTables = useCallback(async () => {
    const list = await fetchTables();
    setTables(list);
    setHasData(list.length > 0);
  }, []);

  const executeQuery = useCallback(
    async (queryToRun: string) => {
      const trimmed = queryToRun.trim();
      if (!trimmed) return;
      setRunning(true);
      setError(null);
      try {
        const res = await runQuery(trimmed);
        setResult(res);
        setHistory((prev) => [trimmed, ...prev.filter((q) => q !== trimmed)].slice(0, 15));
      } catch (err) {
        setResult(null);
        setError(err instanceof Error ? err.message : "Erro ao executar query.");
        await loadTables().catch(() => {});
      } finally {
        setRunning(false);
      }
    },
    [loadTables]
  );

  useEffect(() => {
    loadTables().catch(() => {});
    const poll = setInterval(async () => {
      try {
        const st = await fetchStatus();
        setHasData(st.has_data);
        setRemainingSec(st.remaining_seconds);
        if (st.expired) {
          setExpiredBanner(true);
          setTables([]);
          setActiveTable(null);
          setResult(null);
          await ackExpired();
        }
      } catch {
        // ignore transient polling errors
      }
    }, 10000);

    const tick = setInterval(() => {
      setRemainingSec((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);

    return () => {
      clearInterval(poll);
      clearInterval(tick);
    };
  }, [loadTables]);

  useEffect(() => {
    const onMove = (e: MouseEvent) => {
      if (!draggingRef.current) return;
      const pct = Math.min(75, Math.max(20, ((e.clientY - 48) / (window.innerHeight - 76)) * 100));
      setEditorRatio(pct);
    };
    const onUp = () => {
      draggingRef.current = false;
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
    return () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
  }, []);

  const handlePreviewTable = async (table: TableInfo) => {
    setActiveTable(table.name);
    setSql(table.preview_query);
    await executeQuery(table.preview_query);
  };

  const handleUpload = async (name: string, type: UploadType, files: FileList) => {
    setUploading(true);
    setError(null);
    setExpiredBanner(false);
    try {
      const info = await uploadTable(name, type, files);
      await loadTables();
      setActiveTable(info.name);
      setSql(info.preview_query);
      await executeQuery(info.preview_query);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro no upload.");
    } finally {
      setUploading(false);
    }
  };

  const handleDelete = async (name: string) => {
    await deleteTable(name);
    if (activeTable === name) setActiveTable(null);
    await loadTables();
  };

  const handleClearAll = async () => {
    await clearAllTables();
    setTables([]);
    setActiveTable(null);
    setResult(null);
    setHasData(false);
  };

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand">
          <Database size={18} className="brand-icon" />
          <h1>ParqView</h1>
          <span className="brand-sub">DuckDB Studio</span>
        </div>

        <div className="topbar-actions">
          {hasData && (
            <div className="ttl-pill" title="Tempo restante até expiração automática por inatividade">
              <Clock size={13} />
              <span>Expira em {formatRemaining(remainingSec)}</span>
            </div>
          )}
          <button className="btn-primary" onClick={() => setModalOpen(true)}>
            <Plus size={15} /> Nova Tabela
          </button>
        </div>
      </header>

      <div className="workspace">
        <aside className="sidebar">
          <Sidebar
            tables={tables}
            activeTable={activeTable}
            onPreview={handlePreviewTable}
            onCopyColumn={(col) => navigator.clipboard.writeText(col)}
            onDelete={handleDelete}
            onClearAll={handleClearAll}
          />
        </aside>

        <main className="main">
          {expiredBanner && (
            <div className="expired-banner">
              <span>Seus arquivos expiraram por falta de uso (20 minutos) e foram removidos.</span>
              <button className="icon-btn" onClick={() => setExpiredBanner(false)}>
                <X size={14} />
              </button>
            </div>
          )}

          <div className="editor-toolbar">
            <button
              className="btn-run"
              onClick={() => executeQuery(sqlRef.current)}
              disabled={running}
            >
              <Play size={13} /> {running ? "Executando..." : "Executar (Ctrl+Enter)"}
            </button>

            <div className="history-wrapper">
              <button
                className="btn-ghost-sm"
                onClick={() => setHistoryOpen(!historyOpen)}
                disabled={history.length === 0}
              >
                <History size={13} /> Histórico ({history.length})
              </button>
              {historyOpen && history.length > 0 && (
                <div className="history-menu">
                  {history.map((q, i) => (
                    <button
                      key={i}
                      onClick={() => {
                        setSql(q);
                        setHistoryOpen(false);
                      }}
                    >
                      {q}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="editor-pane" style={{ height: `${editorRatio}%` }}>
            <Editor
              height="100%"
              defaultLanguage="sql"
              theme="vs-dark"
              value={sql}
              onChange={(val) => setSql(val || "")}
              onMount={(editor, monaco) => {
                editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.Enter, () => {
                  executeQuery(sqlRef.current);
                });
              }}
              options={{
                minimap: { enabled: false },
                fontSize: 13.5,
                fontFamily: "JetBrains Mono, Fira Code, monospace",
                automaticLayout: true,
                padding: { top: 10 },
              }}
            />
          </div>

          <div
            className="resizer"
            onMouseDown={() => {
              draggingRef.current = true;
            }}
          />

          <div className="results-pane">
            <ResultsTable result={result} error={error} loading={running} />
          </div>
        </main>
      </div>

      <footer className="statusbar">
        <span>{activeTable ? `Tabela: ${activeTable}` : "Pronto"}</span>
        <span>
          {result ? `${result.row_count} linhas • ${result.elapsed_ms} ms` : "DuckDB :memory:"}
        </span>
      </footer>

      <UploadModal
        open={modalOpen}
        uploading={uploading}
        onClose={() => setModalOpen(false)}
        onUpload={handleUpload}
      />
    </div>
  );
}
export default App;
