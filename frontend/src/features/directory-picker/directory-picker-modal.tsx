import { ArrowUp, Check, Folder, FolderGit2, FolderOpen, Search, X } from "lucide-react";
import { Badge, BentoCard, Button, Input } from "../../shared/ui";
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
			className="fixed inset-0 z-[130] flex items-center justify-center bg-background/60 p-4 backdrop-blur-md dark:bg-black/70"
			onClick={(e) => {
				if (e.target === e.currentTarget) onClose();
			}}
		>
			<BentoCard techCode="FS // BROWSE" className="flex max-h-[80vh] w-full max-w-[620px] flex-col overflow-hidden">
				<div className="flex shrink-0 items-center justify-between gap-2 border-b border-border/60 px-5 py-3.5">
					<h2 className="m-0 inline-flex items-center gap-2 text-base font-semibold tracking-tight text-foreground">
						<FolderOpen className="size-4 text-[var(--model-accent)]" />
						Выбор директории проекта
					</h2>
					<Button variant="ghost" size="icon-sm" onClick={onClose} aria-label="Закрыть">
						<X className="size-4" />
					</Button>
				</div>

				<div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-5">
					{error && (
						<div className="rounded-xl border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive dark:text-red-200">
							{error}
						</div>
					)}

					{data && (
						<>
							<div className="flex flex-wrap items-center gap-1.5">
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
									<Button variant="glass" size="xs" className="ml-auto" onClick={() => void loadDir(data.parentPath!)}>
										<ArrowUp className="size-3" />
										На уровень выше
									</Button>
								)}
							</div>

							<div className="flex items-center justify-between gap-2 rounded-xl border border-border/75 bg-secondary/50 px-3 py-2">
								<span className="truncate font-mono text-xs text-foreground">{data.currentPath}</span>
								{data.isGitRepo && (
									<Badge variant="pixel" tone="info" className="shrink-0">
										GIT
									</Badge>
								)}
							</div>

							<div className="relative">
								<Search className="pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2 text-muted-foreground" />
								<Input
									className="h-8 pl-8 text-xs"
									placeholder="Фильтр папок в текущей директории..."
									value={filter}
									onChange={(e) => setFilter(e.target.value)}
								/>
							</div>

							<div className="flex max-h-72 flex-col gap-1 overflow-y-auto rounded-2xl border border-border/70 bg-background/50 p-1.5 dark:bg-card/45">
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
											className="flex items-center justify-between gap-2 rounded-xl px-2 py-1.5 transition-colors hover:bg-accent/70"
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
													<Badge variant="pixel" tone="info" className="px-1.5 py-0 text-[9px]">
														GIT
													</Badge>
												)}
											</button>
											<Button
												variant="glass"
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

				<div className="flex shrink-0 items-center justify-end gap-2 border-t border-border/60 px-5 py-3.5">
					<Button variant="glass" onClick={onClose}>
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
			</BentoCard>
		</div>
	);
}
