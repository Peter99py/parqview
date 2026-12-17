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
  QueryTab,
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

function createBlankTab(index: number): QueryTab {
  return {
    id: `tab-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    title: `Consulta ${index}`,
    sql: "",
    activeKey: null,
    s3ConnId: null,
    result: null,
    error: null,
  };
}

export function App() {
  const [tables, setTables] = useState<TableInfo[]>([]);
  const [s3Connections, setS3Connections] = useState<S3ConnectionPublic[]>([]);

  const [tabs, setTabs] = useState<QueryTab[]>(() => [createBlankTab(1)]);
  const [activeTabId, setActiveTabId] = useState<string>(() => "");
  const effectiveTabId = tabs.some((t) => t.id === activeTabId) ? activeTabId : tabs[0].id;
  const activeTab = tabs.find((t) => t.id === effectiveTabId) || tabs[0];

  const activeTabRef = useRef(activeTab);
  activeTabRef.current = activeTab;

  const [editingTabId, setEditingTabId] = useState<string | null>(null);
  const [editingTitle, setEditingTitle] = useState("");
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

  const updateTab = useCallback((tabId: string, patch: Partial<QueryTab>) => {
    setTabs((prev) => prev.map((t) => (t.id === tabId ? { ...t, ...patch } : t)));
  }, []);

  const loadAll = useCallback(async () => {
    const [localList, s3List] = await Promise.all([fetchTables(), fetchS3Connections()]);
    setTables(localList);
    setS3Connections(s3List);
    setHasData(localList.length > 0);
  }, []);

  const executeQuery = useCallback(
    async (tabId: string, queryToRun: string, s3ConnId?: string | null) => {
      const trimmed = queryToRun.trim();
      if (!trimmed) return;
      setRunning(true);
      updateTab(tabId, { error: null });
      try {
        const res = await runQuery(trimmed, s3ConnId);
        updateTab(tabId, { result: res, error: null });
        setHistory((prev) => [trimmed, ...prev.filter((q) => q !== trimmed)].slice(0, 15));
      } catch (err) {
        updateTab(tabId, {
          result: null,
          error: err instanceof Error ? err.message : "Erro ao executar query.",
        });
        await loadAll().catch(() => {});
      } finally {
        setRunning(false);
      }
    },
    [loadAll, updateTab]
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
          setTabs((prev) =>
            prev.map((t) => (t.s3ConnId ? t : { ...t, activeKey: null, result: null }))
          );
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

  const handleAddTab = () => {
    const newTab = createBlankTab(tabs.length + 1);
    setTabs((prev) => [...prev, newTab]);
    setActiveTabId(newTab.id);
  };

  const handleCloseTab = (e: React.MouseEvent, tabId: string) => {
    e.stopPropagation();
    if (tabs.length === 1) {
      const blank = createBlankTab(1);
      setTabs([blank]);
      setActiveTabId(blank.id);
      return;
    }
    const idx = tabs.findIndex((t) => t.id === tabId);
    const nextTabs = tabs.filter((t) => t.id !== tabId);
    setTabs(nextTabs);
    if (effectiveTabId === tabId) {
      const fallback = nextTabs[Math.max(0, idx - 1)];
      setActiveTabId(fallback.id);
    }
  };

  const handlePreviewLocal = async (table: TableInfo) => {
    const targetId = activeTab.id;
    updateTab(targetId, {
      activeKey: `local:${table.name}`,
      s3ConnId: null,
      sql: table.preview_query,
    });
    await executeQuery(targetId, table.preview_query, null);
  };

  const handlePreviewS3 = async (connId: string, table: S3TableInfo) => {
    const targetId = activeTab.id;
    updateTab(targetId, {
      activeKey: `s3:${connId}:${table.path}`,
      s3ConnId: connId,
      sql: table.preview_query,
    });
    await executeQuery(targetId, table.preview_query, connId);
  };

  const handleUpload = async (name: string, type: UploadType, files: FileList) => {
    setUploading(true);
    setExpiredBanner(false);
    const targetId = activeTab.id;
    updateTab(targetId, { error: null });
    try {
      const info = await uploadTable(name, type, files);
      await loadAll();
      updateTab(targetId, {
        activeKey: `local:${info.name}`,
        s3ConnId: null,
        sql: info.preview_query,
      });
      await executeQuery(targetId, info.preview_query, null);
    } catch (err) {
      updateTab(targetId, { error: err instanceof Error ? err.message : "Erro no upload." });
    } finally {
      setUploading(false);
    }
  };

  const handleConnectS3 = async (payload: S3ConnectionCreate) => {
    setUploading(true);
    const targetId = activeTab.id;
    updateTab(targetId, { error: null });
    try {
      const created = await createS3Connection(payload);
      await loadAll();
      if (created.tables.length > 0) {
        await handlePreviewS3(created.id, created.tables[0]);
      }
    } catch (err) {
      updateTab(targetId, {
        error: err instanceof Error ? err.message : "Erro ao conectar ao Datalake S3.",
      });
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
            activeKey={activeTab.activeKey}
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
              setTabs((prev) =>
                prev.map((t) => (t.s3ConnId === connId ? { ...t, s3ConnId: null } : t))
              );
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
              onClick={() =>
                executeQuery(activeTabRef.current.id, activeTabRef.current.sql, activeTabRef.current.s3ConnId)
              }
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
                        updateTab(activeTab.id, { sql: q });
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

          <div className="query-tabs-bar">
            {tabs.map((tab) => (
              <div
                key={tab.id}
                className={`query-tab ${tab.id === activeTab.id ? "active" : ""}`}
                onClick={() => setActiveTabId(tab.id)}
                onDoubleClick={() => {
                  setEditingTabId(tab.id);
                  setEditingTitle(tab.title);
                }}
                title="Duplo clique para renomear"
              >
                {editingTabId === tab.id ? (
                  <input
                    className="tab-rename-input"
                    value={editingTitle}
                    autoFocus
                    onChange={(e) => setEditingTitle(e.target.value)}
                    onBlur={() => {
                      updateTab(tab.id, { title: editingTitle.trim() || tab.title });
                      setEditingTabId(null);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        updateTab(tab.id, { title: editingTitle.trim() || tab.title });
                        setEditingTabId(null);
                      } else if (e.key === "Escape") {
                        setEditingTabId(null);
                      }
                    }}
                    onClick={(e) => e.stopPropagation()}
                  />
                ) : (
                  <span className="query-tab-title">{tab.title}</span>
                )}
                <button
                  className="tab-close-btn"
                  onClick={(e) => handleCloseTab(e, tab.id)}
                  title="Fechar aba"
                >
                  <X size={12} />
                </button>
              </div>
            ))}
            <button className="tab-add-btn" onClick={handleAddTab} title="Nova aba em branco">
              <Plus size={14} />
            </button>
          </div>

          <div className="editor-pane" style={{ height: `${editorRatio}%` }}>
            <Editor
              height="100%"
              defaultLanguage="sql"
              theme="vs-dark"
              value={activeTab.sql}
              onChange={(val) => updateTab(activeTabRef.current.id, { sql: val || "" })}
              onMount={(editor, monaco) => {
                editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.Enter, () => {
                  const cur = activeTabRef.current;
                  executeQuery(cur.id, cur.sql, cur.s3ConnId);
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
            <ResultsTable result={activeTab.result} error={activeTab.error} loading={running} />
          </div>
        </main>
      </div>

      <footer className="statusbar">
        <span>
          {activeTab.s3ConnId
            ? "Datalake S3 (Somente Leitura)"
            : activeTab.activeKey
              ? `Local: ${activeTab.activeKey.replace("local:", "")}`
              : "Pronto"}
        </span>
        <span>
          {activeTab.result
            ? `${activeTab.result.row_count} linhas • ${activeTab.result.elapsed_ms} ms`
            : "DuckDB :memory:"}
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
