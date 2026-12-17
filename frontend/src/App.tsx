import React, { useCallback, useEffect, useRef, useState } from "react";
import Editor from "@monaco-editor/react";
import { Clock, Database, History, Lock, Play, Plus, X } from "lucide-react";
import { ResultsTable } from "./components/ResultsTable";
import { Sidebar } from "./components/Sidebar";
import { UploadModal } from "./components/UploadModal";
import {
  ackExpired,
  clearAllTables,
  createS3Connection,
  deleteS3Connection,
  deleteTable,
  fetchS3Connections,
  fetchStatus,
  fetchTables,
  rescanS3Connection,
  runQuery,
  uploadTable,
} from "./services/api";
import {
  QueryResult,
  S3ConnectionCreate,
  S3ConnectionPublic,
  S3TableInfo,
  TableInfo,
  UploadType,
} from "./types";

function formatRemaining(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

export function App() {
  const [tables, setTables] = useState<TableInfo[]>([]);
  const [s3Connections, setS3Connections] = useState<S3ConnectionPublic[]>([]);
  const [activeKey, setActiveKey] = useState<string | null>(null);
  const [activeS3ConnId, setActiveS3ConnId] = useState<string | null>(null);
  const activeS3Ref = useRef<string | null>(null);
  activeS3Ref.current = activeS3ConnId;

  const [sql, setSql] = useState(
    "-- Envie uma tabela ou conecte seu Datalake S3 (somente leitura)\nSELECT 1 AS ok;"
  );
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

  const loadAll = useCallback(async () => {
    const [localList, s3List] = await Promise.all([fetchTables(), fetchS3Connections()]);
    setTables(localList);
    setS3Connections(s3List);
    setHasData(localList.length > 0);
  }, []);

  const executeQuery = useCallback(
    async (queryToRun: string, s3ConnId?: string | null) => {
      const trimmed = queryToRun.trim();
      if (!trimmed) return;
      setRunning(true);
      setError(null);
      try {
        const res = await runQuery(trimmed, s3ConnId);
        setResult(res);
        setHistory((prev) => [trimmed, ...prev.filter((q) => q !== trimmed)].slice(0, 15));
      } catch (err) {
        setResult(null);
        setError(err instanceof Error ? err.message : "Erro ao executar query.");
        await loadAll().catch(() => {});
      } finally {
        setRunning(false);
      }
    },
    [loadAll]
  );

  useEffect(() => {
    loadAll().catch(() => {});
    const poll = setInterval(async () => {
      try {
        const st = await fetchStatus();
        setHasData(st.has_data);
        setRemainingSec(st.remaining_seconds);
        if (st.expired) {
          setExpiredBanner(true);
          setTables([]);
          if (!activeS3Ref.current) {
            setActiveKey(null);
            setResult(null);
          }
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
  }, [loadAll]);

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

  const handlePreviewLocal = async (table: TableInfo) => {
    setActiveKey(`local:${table.name}`);
    setActiveS3ConnId(null);
    setSql(table.preview_query);
    await executeQuery(table.preview_query, null);
  };

  const handlePreviewS3 = async (connId: string, table: S3TableInfo) => {
    setActiveKey(`s3:${connId}:${table.path}`);
    setActiveS3ConnId(connId);
    setSql(table.preview_query);
    await executeQuery(table.preview_query, connId);
  };

  const handleUpload = async (name: string, type: UploadType, files: FileList) => {
    setUploading(true);
    setError(null);
    setExpiredBanner(false);
    try {
      const info = await uploadTable(name, type, files);
      await loadAll();
      setActiveKey(`local:${info.name}`);
      setActiveS3ConnId(null);
      setSql(info.preview_query);
      await executeQuery(info.preview_query, null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro no upload.");
    } finally {
      setUploading(false);
    }
  };

  const handleConnectS3 = async (payload: S3ConnectionCreate) => {
    setUploading(true);
    setError(null);
    try {
      const created = await createS3Connection(payload);
      await loadAll();
      if (created.tables.length > 0) {
        await handlePreviewS3(created.id, created.tables[0]);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao conectar ao Datalake S3.");
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand">
          <Database size={18} className="brand-icon" />
          <h1>ParqView</h1>
          <span className="brand-sub">DuckDB Studio</span>
          <span className="readonly-badge" title="Apenas consultas de leitura permitidas">
            <Lock size={11} /> Read-Only
          </span>
        </div>

        <div className="topbar-actions">
          {hasData && (
            <div className="ttl-pill" title="Tempo restante para uploads locais">
              <Clock size={13} />
              <span>Expira em {formatRemaining(remainingSec)}</span>
            </div>
          )}
          <button className="btn-primary" onClick={() => setModalOpen(true)}>
            <Plus size={15} /> Nova Fonte
          </button>
        </div>
      </header>

      <div className="workspace">
        <aside className="sidebar">
          <Sidebar
            tables={tables}
            s3Connections={s3Connections}
            activeKey={activeKey}
            onPreviewLocal={handlePreviewLocal}
            onPreviewS3={handlePreviewS3}
            onCopyColumn={(col) => navigator.clipboard.writeText(col)}
            onDeleteLocal={async (name) => {
              await deleteTable(name);
              await loadAll();
            }}
            onClearAllLocal={async () => {
              await clearAllTables();
              setTables([]);
              setHasData(false);
            }}
            onRescanS3={async (connId) => {
              await rescanS3Connection(connId);
              await loadAll();
            }}
            onDeleteS3={async (connId) => {
              await deleteS3Connection(connId);
              if (activeS3ConnId === connId) setActiveS3ConnId(null);
              await loadAll();
            }}
          />
        </aside>

        <main className="main">
          {expiredBanner && (
            <div className="expired-banner">
              <span>Uploads locais expiraram por falta de uso (20 minutos) e foram removidos.</span>
              <button className="icon-btn" onClick={() => setExpiredBanner(false)}>
                <X size={14} />
              </button>
            </div>
          )}

          <div className="editor-toolbar">
            <button
              className="btn-run"
              onClick={() => executeQuery(sqlRef.current, activeS3Ref.current)}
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
                  executeQuery(sqlRef.current, activeS3Ref.current);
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
        <span>
          {activeS3ConnId
            ? "Datalake S3 (Somente Leitura)"
            : activeKey
              ? `Local: ${activeKey.replace("local:", "")}`
              : "Pronto"}
        </span>
        <span>
          {result ? `${result.row_count} linhas • ${result.elapsed_ms} ms` : "DuckDB :memory:"}
        </span>
      </footer>

      <UploadModal
        open={modalOpen}
        uploading={uploading}
        onClose={() => setModalOpen(false)}
        onUpload={handleUpload}
        onConnectS3={handleConnectS3}
      />
    </div>
  );
}
export default App;
