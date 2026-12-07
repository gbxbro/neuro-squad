import { ArrowUp, Check, Folder, FolderGit2, FolderOpen, Search, X } from "lucide-react";
import { useDirectoryBrowser } from "./use-directory-browser";

export interface DirectoryPickerModalProps {
  open: boolean;
  initialPath?: string;
  onClose: () => void;
  onSelect: (dirPath: string, dirName: string) => void;
}

export function DirectoryPickerModal({ open, initialPath, onClose, onSelect }: DirectoryPickerModalProps) {
  const { data, filter, setFilter, loading, error, loadDir, filteredEntries } = useDirectoryBrowser(open, initialPath);

  if (!open) return null;

  return (
    <div
      className="modal-backdrop"
      style={{ zIndex: 130 }}
      role="dialog"
      aria-modal="true"
      aria-label="Выбор директории"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal-card" style={{ maxWidth: 620, maxHeight: "80vh" }}>
        <div className="modal-header">
          <h2 style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
            <FolderOpen size={16} color="#818cf8" />
            Выбор директории проекта
          </h2>
          <button type="button" className="btn btn-sm" onClick={onClose} aria-label="Закрыть">
            <X size={14} />
          </button>
        </div>

        <div className="modal-body" style={{ gap: 10 }}>
          {error && <div className="error-banner">{error}</div>}

          {data && (
            <>
              <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                {data.quickLinks.map((q) => (
                  <button
                    key={q.path}
                    type="button"
                    className={`btn btn-sm ${data.currentPath === q.path ? "btn-primary" : ""}`}
                    onClick={() => void loadDir(q.path)}
                  >
                    {q.name}
                  </button>
                ))}
                {data.parentPath && (
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => void loadDir(data.parentPath!)}
                    style={{ marginLeft: "auto" }}
                  >
                    <ArrowUp size={12} />
                    На уровень выше
                  </button>
                )}
              </div>

              <div className="dir-current-bar">
                <span className="mono" style={{ fontSize: 12, overflow: "hidden", textOverflow: "ellipsis" }}>
                  {data.currentPath}
                </span>
                {data.isGitRepo && <span className="badge badge-readonly">git</span>}
              </div>

              <div style={{ position: "relative" }}>
                <Search
                  size={13}
                  style={{
                    position: "absolute",
                    left: 10,
                    top: "50%",
                    transform: "translateY(-50%)",
                    color: "var(--text-muted)",
                  }}
                />
                <input
                  className="input"
                  style={{ paddingLeft: 30, fontSize: 12 }}
                  placeholder="Фильтр папок в текущей директории..."
                  value={filter}
                  onChange={(e) => setFilter(e.target.value)}
                />
              </div>

              <div className="dir-list">
                {loading ? (
                  <div style={{ padding: 14, fontSize: 12, color: "var(--text-muted)" }}>Загрузка...</div>
                ) : filteredEntries.length === 0 ? (
                  <div style={{ padding: 14, fontSize: 12, color: "var(--text-muted)" }}>
                    {filter ? "Ничего не найдено по фильтру." : "В этой директории нет подпапок."}
                  </div>
                ) : (
                  filteredEntries.map((entry) => (
                    <div key={entry.path} className="dir-row">
                      <button
                        type="button"
                        className="dir-row-open"
                        onClick={() => void loadDir(entry.path)}
                        title={`Открыть ${entry.path}`}
                      >
                        {entry.isGitRepo ? (
                          <FolderGit2 size={14} color="#818cf8" style={{ flexShrink: 0 }} />
                        ) : (
                          <Folder size={14} color="var(--text-secondary)" style={{ flexShrink: 0 }} />
                        )}
                        <span className="dir-row-name">{entry.name}</span>
                        {entry.isGitRepo && <span className="badge badge-readonly">git</span>}
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm"
                        style={{ padding: "3px 8px", fontSize: 11 }}
                        onClick={() => {
                          onSelect(entry.path, entry.name);
                          onClose();
                        }}
                      >
                        Выбрать
                      </button>
                    </div>
                  ))
                )}
              </div>
            </>
          )}
        </div>

        <div className="modal-footer">
          <button type="button" className="btn" onClick={onClose}>
            Отмена
          </button>
          {data && (
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => {
                onSelect(data.currentPath, data.currentName);
                onClose();
              }}
            >
              <Check size={14} />
              Выбрать «{data.currentName}»
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
