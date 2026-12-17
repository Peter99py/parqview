import React, { useRef, useState } from "react";
import { FileArchive, FileSpreadsheet, FolderUp, UploadCloud, X } from "lucide-react";
import { UploadType } from "../types";

interface Props {
  open: boolean;
  uploading: boolean;
  onClose: () => void;
  onUpload: (tableName: string, type: UploadType, files: FileList) => Promise<void>;
}

export const UploadModal: React.FC<Props> = ({ open, uploading, onClose, onUpload }) => {
  const [tableName, setTableName] = useState("");
  const [uploadType, setUploadType] = useState<UploadType>("folder");
  const [selectedCount, setSelectedCount] = useState(0);
  const [dragActive, setDragActive] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  if (!open) return null;

  const resetForm = () => {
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

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const files = fileInputRef.current?.files;
    if (!tableName.trim() || !files || files.length === 0) return;
    await onUpload(tableName.trim(), uploadType, files);
    resetForm();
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
            <UploadCloud size={18} />
            <h2>Enviar Dados</h2>
          </div>
          <button className="icon-btn" onClick={onClose} type="button">
            <X size={16} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="modal-body">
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
                <FolderUp size={14} /> Pasta (Delta / Iceberg)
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
            <UploadCloud size={26} />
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
      </div>
    </div>
  );
};
