import React, { useRef, useState } from "react";
import { UploadType } from "../types";

interface Props {
  onUpload: (tableName: string, type: UploadType, files: FileList) => Promise<void>;
  uploading: boolean;
}

export const UploadPanel: React.FC<Props> = ({ onUpload, uploading }) => {
  const [tableName, setTableName] = useState("");
  const [uploadType, setUploadType] = useState<UploadType>("parquet");
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const files = fileInputRef.current?.files;
    if (!tableName.trim() || !files || files.length === 0) return;
    await onUpload(tableName.trim(), uploadType, files);
    setTableName("");
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  return (
    <form className="upload-panel" onSubmit={handleSubmit}>
      <h3>Enviar Dados</h3>
      <input
        type="text"
        placeholder="Nome da tabela (ex: vendas)"
        value={tableName}
        onChange={(e) => setTableName(e.target.value)}
        required
      />
      <div className="upload-types">
        {(["parquet", "zip", "folder"] as UploadType[]).map((t) => (
          <label key={t} className={uploadType === t ? "active" : ""}>
            <input
              type="radio"
              name="uploadType"
              checked={uploadType === t}
              onChange={() => {
                setUploadType(t);
                if (fileInputRef.current) fileInputRef.current.value = "";
              }}
            />
            {t === "parquet" ? "Parquet" : t === "zip" ? "ZIP" : "Pasta"}
          </label>
        ))}
      </div>

      {uploadType === "folder" ? (
        <input
          ref={fileInputRef}
          type="file"
          // @ts-expect-error webkitdirectory is supported in Chromium/Firefox
          webkitdirectory=""
          multiple
          required
        />
      ) : (
        <input
          ref={fileInputRef}
          type="file"
          accept={uploadType === "zip" ? ".zip" : ".parquet"}
          multiple={uploadType === "parquet"}
          required
        />
      )}

      <button type="submit" disabled={uploading}>
        {uploading ? "Enviando..." : "Carregar"}
      </button>
    </form>
  );
};
