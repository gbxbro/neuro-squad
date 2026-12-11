import { ArrowUp, Check, Folder, FolderGit2, FolderOpen, Search, X } from "lucide-react";
import { Badge, Button, Input } from "../../shared/ui";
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
			role="dialog"
			aria-modal="true"
			aria-label="Выбор директории"
			className="fixed inset-0 z-[130] flex items-center justify-center bg-black/15 p-5 backdrop-blur-md animate-in fade-in-0 duration-200 dark:bg-black/55"
			onClick={(e) => {
				if (e.target === e.currentTarget) onClose();
			}}
		>
			<div className="flex max-h-[82vh] w-full max-w-[640px] flex-col overflow-hidden rounded-[30px] surface-glass-strong text-card-foreground">
				<div className="flex shrink-0 items-center justify-between gap-2 border-b border-hairline px-6 py-4">
					<h2 className="m-0 inline-flex items-center gap-2 text-base font-semibold tracking-tight text-foreground">
						<FolderOpen className="size-4 text-[var(--model-accent)]" />
						Выбор директории проекта
					</h2>
					<Button variant="glass" size="icon-sm" onClick={onClose} aria-label="Закрыть">
						<X className="size-4" />
					</Button>
				</div>

				<div className="flex min-h-0 flex-1 flex-col gap-3.5 overflow-y-auto px-6 py-5">
					{error && (
						<div className="rounded-2xl bg-destructive/12 px-4 py-2.5 text-xs text-destructive dark:text-red-200">
							{error}
						</div>
					)}

					{data && (
						<>
							<div className="flex flex-wrap items-center gap-2">
								{data.quickLinks.map((q) => (
									<Button
										key={q.path}
										variant="pill"
										size="xs"
										data-active={data.currentPath === q.path}
										onClick={() => void loadDir(q.path)}
									>
										{q.name}
									</Button>
								))}
								{data.parentPath && (
									<Button variant="secondary" size="xs" className="ml-auto" onClick={() => void loadDir(data.parentPath!)}>
										<ArrowUp className="size-3" />
										На уровень выше
									</Button>
								)}
							</div>

							<div className="flex items-center justify-between gap-2 rounded-2xl bg-foreground/[0.04] px-3.5 py-2.5 dark:bg-white/[0.05]">
								<span className="truncate font-mono text-xs text-foreground">{data.currentPath}</span>
								{data.isGitRepo && (
									<Badge variant="status" tone="info" className="shrink-0">
										Git
									</Badge>
								)}
							</div>

							<div className="relative">
								<Search className="pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2 text-muted-foreground" />
								<Input
									className="h-9 pl-8.5 text-xs"
									placeholder="Фильтр папок в текущей директории..."
									value={filter}
									onChange={(e) => setFilter(e.target.value)}
								/>
							</div>

							<div className="flex max-h-72 flex-col gap-1 overflow-y-auto rounded-2xl bg-foreground/[0.03] p-2 dark:bg-white/[0.035]">
								{loading ? (
									<div className="p-4 text-xs text-muted-foreground">Загрузка...</div>
								) : filteredEntries.length === 0 ? (
									<div className="p-4 text-xs text-muted-foreground">
										{filter ? "Ничего не найдено по фильтру." : "В этой директории нет подпапок."}
									</div>
								) : (
									filteredEntries.map((entry) => (
										<div
											key={entry.path}
											className="flex items-center justify-between gap-2 rounded-xl px-2.5 py-1.5 transition-colors hover:bg-foreground/[0.05] dark:hover:bg-white/[0.06]"
										>
											<button
												type="button"
												onClick={() => void loadDir(entry.path)}
												title={`Открыть ${entry.path}`}
												className="flex min-w-0 flex-1 items-center gap-2 text-left text-xs text-foreground"
											>
												{entry.isGitRepo ? (
													<FolderGit2 className="size-3.5 shrink-0 text-[var(--model-accent)]" />
												) : (
													<Folder className="size-3.5 shrink-0 text-muted-foreground" />
												)}
												<span className="truncate">{entry.name}</span>
												{entry.isGitRepo && (
													<Badge variant="status" tone="info" className="px-1.5 py-0 text-[10px]">
														Git
													</Badge>
												)}
											</button>
											<Button
												variant="secondary"
												size="xs"
												onClick={() => {
													onSelect(entry.path, entry.name);
													onClose();
												}}
											>
												Выбрать
											</Button>
										</div>
									))
								)}
							</div>
						</>
					)}
				</div>

				<div className="flex shrink-0 items-center justify-end gap-2.5 border-t border-hairline px-6 py-4">
					<Button variant="secondary" onClick={onClose}>
						Отмена
					</Button>
					{data && (
						<Button
							onClick={() => {
								onSelect(data.currentPath, data.currentName);
								onClose();
							}}
						>
							<Check className="size-3.5" />
							Выбрать «{data.currentName}»
						</Button>
					)}
				</div>
			</div>
		</div>
	);
}
