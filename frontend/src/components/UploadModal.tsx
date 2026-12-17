import React, { useRef, useState } from "react";
import { Cloud, FileArchive, FileSpreadsheet, FolderUp, Lock, UploadCloud, X } from "lucide-react";
import { S3ConnectionCreate, UploadType } from "../types";

interface Props {
  open: boolean;
  uploading: boolean;
  onClose: () => void;
  onUpload: (tableName: string, type: UploadType, files: FileList) => Promise<void>;
  onConnectS3: (payload: S3ConnectionCreate) => Promise<void>;
}

export const UploadModal: React.FC<Props> = ({
  open,
  uploading,
  onClose,
  onUpload,
  onConnectS3,
}) => {
  const [tab, setTab] = useState<"manual" | "s3">("manual");
  const [tableName, setTableName] = useState("");
  const [uploadType, setUploadType] = useState<UploadType>("folder");
  const [selectedCount, setSelectedCount] = useState(0);
  const [dragActive, setDragActive] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [s3Form, setS3Form] = useState<S3ConnectionCreate>({
    name: "",
    endpoint: "",
    bucket: "",
    prefix: "",
    access_key: "",
    secret_key: "",
    region: "us-east-1",
    use_ssl: false,
  });

  if (!open) return null;

  const resetManual = () => {
    setTableName("");
    setSelectedCount(0);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const handleFilesSelected = (files: FileList | null) => {
    if (!files || files.length === 0) {
      setSelectedCount(0);
      return;
    }
    setSelectedCount(files.length);
    if (!tableName.trim()) {
      const first = files[0];
      const rel = first.webkitRelativePath;
      const inferred = rel ? rel.split("/")[0] : first.name.replace(/\.(parquet|zip)$/i, "");
      setTableName(inferred.replace(/[^a-zA-Z0-9_-]/g, "_"));
    }
  };

  const handleManualSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const files = fileInputRef.current?.files;
    if (!tableName.trim() || !files || files.length === 0) return;
    await onUpload(tableName.trim(), uploadType, files);
    resetManual();
    onClose();
  };

  const handleS3Submit = async (e: React.FormEvent) => {
    e.preventDefault();
    await onConnectS3(s3Form);
    onClose();
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragActive(false);
    if (uploadType !== "folder" && e.dataTransfer.files.length > 0 && fileInputRef.current) {
      fileInputRef.current.files = e.dataTransfer.files;
      handleFilesSelected(e.dataTransfer.files);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div className="modal-title">
            {tab === "manual" ? <UploadCloud size={18} /> : <Cloud size={18} />}
            <h2>Adicionar Fonte de Dados</h2>
          </div>
          <button className="icon-btn" onClick={onClose} type="button">
            <X size={16} />
          </button>
        </div>

        <div className="modal-tabs">
          <button
            type="button"
            className={tab === "manual" ? "active" : ""}
            onClick={() => setTab("manual")}
          >
            <UploadCloud size={14} /> Upload Manual
          </button>
          <button
            type="button"
            className={tab === "s3" ? "active" : ""}
            onClick={() => setTab("s3")}
          >
            <Cloud size={14} /> Datalake S3
          </button>
        </div>

        {tab === "manual" ? (
          <form onSubmit={handleManualSubmit} className="modal-body">
            <div className="field">
              <label>Formato de envio</label>
              <div className="segmented">
                <button
                  type="button"
                  className={uploadType === "folder" ? "active" : ""}
                  onClick={() => {
                    setUploadType("folder");
                    setSelectedCount(0);
                  }}
                >
                  <FolderUp size={14} /> Pasta
                </button>
                <button
                  type="button"
                  className={uploadType === "zip" ? "active" : ""}
                  onClick={() => {
                    setUploadType("zip");
                    setSelectedCount(0);
                  }}
                >
                  <FileArchive size={14} /> Arquivo .ZIP
                </button>
                <button
                  type="button"
                  className={uploadType === "parquet" ? "active" : ""}
                  onClick={() => {
                    setUploadType("parquet");
                    setSelectedCount(0);
                  }}
                >
                  <FileSpreadsheet size={14} /> Parquet(s)
                </button>
              </div>
            </div>

            <div className="field">
              <label>Nome da tabela</label>
              <input
                type="text"
                placeholder="ex: resumo_clientes_mensal"
                value={tableName}
                onChange={(e) => setTableName(e.target.value)}
                required
              />
            </div>

            <div
              className={`dropzone ${dragActive ? "drag-active" : ""}`}
              onDragOver={(e) => {
                e.preventDefault();
                setDragActive(true);
              }}
              onDragLeave={() => setDragActive(false)}
              onDrop={handleDrop}
              onClick={() => fileInputRef.current?.click()}
            >
              <UploadCloud size={24} />
              {selectedCount > 0 ? (
                <p className="dropzone-selected">{selectedCount} arquivo(s) selecionado(s)</p>
              ) : (
                <p>
                  {uploadType === "folder"
                    ? "Clique para selecionar a pasta da tabela"
                    : "Arraste aqui ou clique para selecionar"}
                </p>
              )}
              {uploadType === "folder" ? (
                <input
                  ref={fileInputRef}
                  type="file"
                  // @ts-expect-error webkitdirectory supported in Chromium/Firefox
                  webkitdirectory=""
                  multiple
                  onChange={(e) => handleFilesSelected(e.target.files)}
                  hidden
                />
              ) : (
                <input
                  ref={fileInputRef}
                  type="file"
                  accept={uploadType === "zip" ? ".zip" : ".parquet"}
                  multiple={uploadType === "parquet"}
                  onChange={(e) => handleFilesSelected(e.target.files)}
                  hidden
                />
              )}
            </div>

            <div className="modal-footer">
              <button type="button" className="btn-ghost" onClick={onClose}>
                Cancelar
              </button>
              <button type="submit" className="btn-primary" disabled={uploading || selectedCount === 0}>
                {uploading ? "Carregando..." : "Carregar e Visualizar"}
              </button>
            </div>
          </form>
        ) : (
          <form onSubmit={handleS3Submit} className="modal-body">
            <div className="readonly-note">
              <Lock size={13} />
              <span>Conexão persistida estritamente em modo somente leitura.</span>
            </div>

            <div className="field-row">
              <div className="field">
                <label>Nome da conexão</label>
                <input
                  type="text"
                  placeholder="ex: RustFS Homelab"
                  value={s3Form.name}
                  onChange={(e) => setS3Form({ ...s3Form, name: e.target.value })}
                  required
                />
              </div>
              <div className="field">
                <label>Endpoint (HTTP/HTTPS)</label>
                <input
                  type="text"
                  placeholder="ex: 192.168.1.50:9000"
                  value={s3Form.endpoint}
                  onChange={(e) => setS3Form({ ...s3Form, endpoint: e.target.value })}
                  required
                />
              </div>
            </div>

            <div className="field-row">
              <div className="field">
                <label>Bucket</label>
                <input
                  type="text"
                  placeholder="ex: gold"
                  value={s3Form.bucket}
                  onChange={(e) => setS3Form({ ...s3Form, bucket: e.target.value })}
                  required
                />
              </div>
              <div className="field">
                <label>Prefixo (opcional)</label>
                <input
                  type="text"
                  placeholder="ex: vendas/"
                  value={s3Form.prefix}
                  onChange={(e) => setS3Form({ ...s3Form, prefix: e.target.value })}
                />
              </div>
            </div>

            <div className="field-row">
              <div className="field">
                <label>Access Key</label>
                <input
                  type="text"
                  value={s3Form.access_key}
                  onChange={(e) => setS3Form({ ...s3Form, access_key: e.target.value })}
                  required
                />
              </div>
              <div className="field">
                <label>Secret Key</label>
                <input
                  type="password"
                  value={s3Form.secret_key}
                  onChange={(e) => setS3Form({ ...s3Form, secret_key: e.target.value })}
                  required
                />
              </div>
            </div>

            <div className="field-row">
              <div className="field">
                <label>Região</label>
                <input
                  type="text"
                  value={s3Form.region}
                  onChange={(e) => setS3Form({ ...s3Form, region: e.target.value })}
                />
              </div>
              <label className="checkbox-field">
                <input
                  type="checkbox"
                  checked={s3Form.use_ssl}
                  onChange={(e) => setS3Form({ ...s3Form, use_ssl: e.target.checked })}
                />
                <span>Usar HTTPS (SSL)</span>
              </label>
            </div>

            <div className="modal-footer">
              <button type="button" className="btn-ghost" onClick={onClose}>
                Cancelar
              </button>
              <button type="submit" className="btn-primary" disabled={uploading}>
                {uploading ? "Varrendo bucket..." : "Conectar e Varrer"}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
