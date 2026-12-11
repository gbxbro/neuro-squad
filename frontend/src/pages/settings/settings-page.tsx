import {
	ArrowUpDown,
	CheckCircle2,
	ExternalLink,
	FileCode,
	FolderGit2,
	FolderOpen,
	FolderSearch,
	KeyRound,
	LogIn,
	Plus,
	RefreshCw,
	Save,
	Settings,
	Sliders,
	Trash2,
} from "lucide-react";
import { useMemo, useState } from "react";
import { DirectoryPickerModal } from "../../features/directory-picker/directory-picker-modal";
import type { ReasoningEffort } from "../../shared/api/contracts";
import { type CharacterTier, TIER_ORDER, TIER_RANK, TIER_STYLES } from "../../shared/lib/character-roster";
import { cn } from "../../shared/lib/cn";
import { EFFORT_OPTIONS } from "../../shared/lib/formatters";
import { ensureModelOption, mapCatalogToModelOptions, resolveModelPower } from "../../shared/lib/model-options";
import {
	Badge,
	BentoCard,
	Button,
	EFFORT_UNDERGLOW,
	Input,
	ModelSelect,
	RangeSlider,
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
	Textarea,
} from "../../shared/ui";
import { PROVIDER_META, ROLES, useSettingsState } from "./use-settings-state";

type CatalogSortKey = "tier_desc" | "tier_asc" | "power" | "name" | "provider" | "input_asc" | "output_asc";

export function SettingsPage() {
	const s = useSettingsState();
	const [catalogTierFilter, setCatalogTierFilter] = useState<CharacterTier | "all">("all");
	const [catalogSort, setCatalogSort] = useState<CatalogSortKey>("tier_desc");

	const modelOptions = useMemo(() => mapCatalogToModelOptions(s.catalog), [s.catalog]);

	const enrichedCatalog = useMemo(() => {
		const optionById = new Map(modelOptions.map((opt) => [opt.id, opt]));
		return s.catalog.map((entry) => {
			const opt = optionById.get(entry.id);
			const powerInfo = opt ? resolveModelPower(opt) : { power: 80, tier: "A" as CharacterTier };
			return {
				entry,
				power: powerInfo.power,
				tier: powerInfo.tier,
			};
		});
	}, [s.catalog, modelOptions]);

	const tierCounts = useMemo(() => {
		const counts: Record<CharacterTier, number> = { S: 0, A: 0, B: 0, C: 0 };
		for (const item of enrichedCatalog) {
			counts[item.tier] += 1;
		}
		return counts;
	}, [enrichedCatalog]);

	const sortedCatalog = useMemo(() => {
		const filtered =
			catalogTierFilter === "all" ? enrichedCatalog : enrichedCatalog.filter((item) => item.tier === catalogTierFilter);

		return [...filtered].sort((a, b) => {
			switch (catalogSort) {
				case "tier_desc":
					return TIER_RANK[a.tier] - TIER_RANK[b.tier] || b.power - a.power || a.entry.label.localeCompare(b.entry.label);
				case "tier_asc":
					return TIER_RANK[b.tier] - TIER_RANK[a.tier] || a.power - b.power || a.entry.label.localeCompare(b.entry.label);
				case "power":
					return b.power - a.power || a.entry.label.localeCompare(b.entry.label);
				case "name":
					return a.entry.label.localeCompare(b.entry.label);
				case "provider":
					return (
						a.entry.provider.localeCompare(b.entry.provider) || TIER_RANK[a.tier] - TIER_RANK[b.tier] || b.power - a.power
					);
				case "input_asc":
					return a.entry.inputCostPer1M - b.entry.inputCostPer1M || b.power - a.power;
				case "output_asc":
					return a.entry.outputCostPer1M - b.entry.outputCostPer1M || b.power - a.power;
			}
		});
	}, [enrichedCatalog, catalogTierFilter, catalogSort]);

	return (
		<div className="h-full overflow-y-auto pt-2 pb-12">
			<div className="mx-auto flex w-full max-w-[1380px] flex-col gap-6">
				<div className="flex flex-wrap items-start justify-between gap-4">
					<div>
						<h1 className="m-0 text-[34px] leading-[1.05] font-normal tracking-[-0.035em] text-foreground">
							Настройки оркестратора
						</h1>
						<p className="mt-1.5 mb-0 text-xs leading-relaxed text-muted-foreground">
							Подписки Claude Pro/Max, ChatGPT Plus/Pro и Google AI Pro работают через официальный OAuth; API-ключи читаются только из{" "}
							<code className="rounded-md bg-foreground/[0.06] px-1.5 py-0.5 font-mono text-[11px] text-foreground dark:bg-white/[0.08]">
								.env
							</code>
							; промпты и скиллы — в Git (
							<code className="rounded-md bg-foreground/[0.06] px-1.5 py-0.5 font-mono text-[11px] text-foreground dark:bg-white/[0.08]">
								agents/*.md
							</code>
							,{" "}
							<code className="rounded-md bg-foreground/[0.06] px-1.5 py-0.5 font-mono text-[11px] text-foreground dark:bg-white/[0.08]">
								skills/*.md
							</code>
							).
						</p>
					</div>
				</div>

				{/* Frosted section tiles (Luxon nav style) */}
				<div className="flex flex-wrap items-center gap-2">
					<Button
						variant="tab"
						className="h-10 px-4 text-[13px]"
						data-active={s.section === "providers"}
						onClick={() => s.setSection("providers")}
					>
						<KeyRound className="size-3.5" />
						Провайдеры и OAuth
					</Button>
					<Button
						variant="tab"
						className="h-10 px-4 text-[13px]"
						data-active={s.section === "models"}
						onClick={() => s.setSection("models")}
					>
						<Sliders className="size-3.5" />
						Модели и пресеты
					</Button>
					<Button
						variant="tab"
						className="h-10 px-4 text-[13px]"
						data-active={s.section === "repos"}
						onClick={() => s.setSection("repos")}
					>
						<FolderGit2 className="size-3.5" />
						Репозитории
					</Button>
					<Button
						variant="tab"
						className="h-10 px-4 text-[13px]"
						data-active={s.section === "limits"}
						onClick={() => s.setSection("limits")}
					>
						<Settings className="size-3.5" />
						Лимиты и TTL
					</Button>
					<Button
						variant="tab"
						className="h-10 px-4 text-[13px]"
						data-active={s.section === "instructions"}
						onClick={() => s.setSection("instructions")}
					>
						<FileCode className="size-3.5" />
						Редактор agents/ и skills/
					</Button>
				</div>

				{s.error && (
					<div className="rounded-2xl bg-destructive/12 px-4 py-3 text-xs text-destructive dark:text-red-300">{s.error}</div>
				)}
				{s.notice && (
					<div className="flex items-center gap-2 rounded-2xl bg-emerald-500/12 px-4 py-3 text-xs text-emerald-700 dark:text-emerald-300">
						<CheckCircle2 className="size-4 shrink-0" />
						<span>{s.notice}</span>
					</div>
				)}

				{s.section === "providers" && (
					<div className="flex flex-col gap-5">
						<div className="flex flex-wrap items-center justify-between gap-4">
							<div>
								<h2 className="m-0 text-base font-semibold tracking-tight text-foreground">Провайдеры (OAuth и .env)</h2>
								<p className="mt-1 mb-0 text-xs text-muted-foreground">
									Токены и секреты никогда не сохраняются в SQLite и не передаются во фронтенд. После правки{" "}
									<code className="rounded-md bg-foreground/[0.06] px-1.5 py-0.5 font-mono text-[11px] text-foreground dark:bg-white/[0.08]">
										.env
									</code>{" "}
									перезапустите сервер.
								</p>
							</div>
							<div className="flex flex-wrap items-center gap-2.5">
								<Button
									variant="glass"
									size="sm"
									disabled={s.checkingProviders || s.checkingModels}
									onClick={() => void s.handleCheckProviders()}
								>
									<RefreshCw className={`size-3.5 ${s.checkingProviders ? "animate-spin" : ""}`} />
									{s.checkingProviders ? "Обновление..." : "Обновить ключи"}
								</Button>
								<Button
									variant="default"
									size="sm"
									disabled={s.checkingModels}
									onClick={() => void s.handleCheckModels()}
									title="Отправить реальный тестовый запрос ко всем моделям каталога"
								>
									<RefreshCw className={`size-3.5 ${s.checkingModels ? "animate-spin" : ""}`} />
									{s.checkingModels ? "Проверка моделей..." : "Проверить все модели"}
								</Button>
							</div>
						</div>

						{/* Floating glass cards directly on showroom canvas — zero nested frames */}
						<div className="grid grid-cols-1 gap-4 md:grid-cols-2">
							{s.providers.map((p) => {
								const check = s.providerChecks[p.provider];
								const meta = PROVIDER_META[p.provider];
								const isClaudeCode = p.provider === "claude-code";
								const isOpenAiCodex = p.provider === "openai-codex";
								const isGoogleAntigravity = p.provider === "google-antigravity";
								const isOAuthProvider = isClaudeCode || isOpenAiCodex || isGoogleAntigravity;

								return (
									<BentoCard key={p.provider} className="flex flex-col gap-2.5 p-6">
										<div className="flex items-center justify-between gap-2">
											<div className="flex min-w-0 items-center gap-2">
												<strong className="truncate font-mono text-sm font-semibold text-foreground">{meta.label}</strong>
												{(isClaudeCode || isGoogleAntigravity) && p.baseUrl && (
													<span className="truncate font-mono text-[11px] text-muted-foreground">· {p.baseUrl}</span>
												)}
											</div>
											<Badge variant="status" tone={p.configured ? "success" : "neutral"} dot={p.configured}>
												{p.configured ? "Подключён" : isOAuthProvider ? "Нужен вход" : "Не задан"}
											</Badge>
										</div>

										{isClaudeCode ? (
											<div className="font-mono text-xs text-foreground/85">
												{p.configured
													? `OAuth активен: ${p.accountLabel ?? "Claude Pro/Max"}`
													: p.baseUrl
														? "Официальный CLI найден — войдите через браузер один раз"
														: "CLI не найден — установите @anthropic-ai/claude-code или укажите CLAUDE_CLI_PATH"}
											</div>
										) : isOpenAiCodex ? (
											<div className="font-mono text-xs text-foreground/85">
												{p.configured
													? `OAuth активен: ${p.accountLabel ?? "ChatGPT Plus/Pro"}`
													: "Нажмите кнопку ниже — откроется вход OpenAI в браузере (сохраняется в ~/.codex/auth.json)"}
											</div>
										) : isGoogleAntigravity ? (
											<div className="font-mono text-xs text-foreground/85">
												{p.configured
													? `OAuth активен: ${p.accountLabel ?? "Google AI Pro"}`
													: p.baseUrl
														? "Antigravity ACP найден — войдите через Google OAuth в браузере один раз"
														: "Antigravity ACP не найден — установите Google Antigravity в Zed или задайте ANTIGRAVITY_ACP_PATH"}
											</div>
										) : (
											<div className="font-mono text-xs text-foreground/85">
												{p.maskedKey ?? p.baseUrl ?? `Задайте ${meta.envVar} в .env`}
											</div>
										)}

										<div className="text-xs leading-relaxed text-muted-foreground">{meta.hint}</div>

										{isClaudeCode ? (
											<div className="mt-1 flex items-center gap-2">
												<Button
													variant={p.configured ? "secondary" : "default"}
													size="sm"
													disabled={s.loggingInClaude || !p.baseUrl}
													onClick={() => void s.handleClaudeOAuthLogin()}
												>
													<LogIn className="size-3.5" />
													{s.loggingInClaude
														? "Ожидание входа в браузере..."
														: p.configured
															? "Переавторизоваться через OAuth"
															: "Войти через Claude OAuth"}
												</Button>
											</div>
										) : isOpenAiCodex ? (
											<div className="mt-1 flex items-center gap-2">
												<Button
													variant={p.configured ? "secondary" : "default"}
													size="sm"
													disabled={s.loggingInCodex}
													onClick={() => void s.handleOpenAiCodexOAuthLogin()}
												>
													<LogIn className="size-3.5" />
													{s.loggingInCodex
														? "Ожидание входа в браузере..."
														: p.configured
															? "Переавторизоваться через OAuth"
															: "Войти через ChatGPT OAuth"}
												</Button>
											</div>
										) : isGoogleAntigravity ? (
											<div className="mt-1 flex items-center gap-2">
												<Button
													variant={p.configured ? "secondary" : "default"}
													size="sm"
													disabled={s.loggingInGoogle || !p.baseUrl}
													onClick={() => void s.handleGoogleAntigravityOAuthLogin()}
												>
													<LogIn className="size-3.5" />
													{s.loggingInGoogle
														? "Ожидание входа в браузере..."
														: p.configured
															? "Переавторизоваться через OAuth"
															: "Войти через Google OAuth"}
												</Button>
											</div>
										) : (
											meta.keyUrl && (
												<a
													href={meta.keyUrl}
													target="_blank"
													rel="noreferrer"
													className="mt-1 inline-flex w-fit items-center gap-1.5 text-xs font-medium text-cyan-700 transition-colors hover:underline dark:text-[var(--model-accent)]"
												>
													<ExternalLink className="size-3" />
													<span>Получить ключ: {meta.keyLabel}</span>
												</a>
											)
										)}

										{check && <div className="text-[11px] text-muted-foreground">{check.message}</div>}
									</BentoCard>
								);
							})}
						</div>

						{s.modelChecks && (
							<BentoCard className="flex flex-col gap-4 p-6">
								<div className="text-sm font-semibold text-foreground">
									Результаты реальной проверки моделей ({s.modelChecks.filter((m) => m.ok).length} / {s.modelChecks.length}{" "}
									работают)
								</div>
								<div className="overflow-x-auto">
									<table className="w-full border-collapse text-left text-xs">
										<thead>
											<tr className="border-b border-border/50 text-[11px] font-medium text-muted-foreground">
												<th className="py-2.5 pr-4">Модель</th>
												<th className="px-4 py-2.5">Статус</th>
												<th className="px-4 py-2.5">Ответ API / подробности</th>
												<th className="py-2.5 pl-4 text-right">Время</th>
											</tr>
										</thead>
										<tbody className="divide-y divide-border/35">
											{s.modelChecks.map((m) => {
												const tone = m.ok
													? "success"
													: m.status === "not_configured"
														? "neutral"
														: m.status === "high_demand" || m.status === "rate_limit" || m.status === "network"
															? "warning"
															: "danger";
												return (
													<tr key={m.modelId} className="transition-colors hover:bg-foreground/[0.025] dark:hover:bg-white/[0.03]">
														<td className="py-3 pr-4">
															<div className="font-medium text-foreground">{m.label}</div>
															<div className="font-mono text-[11px] text-muted-foreground">{m.modelId}</div>
														</td>
														<td className="px-4 py-3 whitespace-nowrap">
															<Badge variant="status" tone={tone} dot={m.ok}>
																{m.ok ? "Работает" : m.title}
															</Badge>
														</td>
														<td className="max-w-[420px] px-4 py-3 text-xs text-muted-foreground">
															{m.httpStatus && !m.ok && (
																<span className="mr-1.5 font-mono font-medium text-foreground">HTTP {m.httpStatus}</span>
															)}
															{m.detail || "—"}
														</td>
														<td className="py-3 pl-4 text-right font-mono text-[11px] whitespace-nowrap text-muted-foreground tabular-nums">
															{m.latencyMs > 0 ? `${m.latencyMs}ms` : "—"}
														</td>
													</tr>
												);
											})}
										</tbody>
									</table>
								</div>
							</BentoCard>
						)}
					</div>
				)}

				{s.section === "models" && s.settings && (
					<div className="flex flex-col gap-6">
						<BentoCard className="flex flex-col gap-5 p-6">
							<div className="flex flex-wrap items-start justify-between gap-4">
								<div>
									<h2 className="m-0 text-base font-semibold tracking-tight text-foreground">
										Каталог моделей и тарифы ($ / 1M токенов)
									</h2>
									<p className="mt-1 mb-0 text-xs text-muted-foreground">
										Доступные модели оркестратора с ранжированием по тирам (S-TIER → C-TIER) и тарифам.
									</p>
								</div>

								<div className="flex flex-wrap items-center gap-2">
									<div className="inline-flex flex-wrap items-center gap-1.5" role="group" aria-label="Фильтр по тиру">
										<button
											type="button"
											onClick={() => setCatalogTierFilter("all")}
											className={cn(
												"inline-flex h-8 items-center gap-1.5 rounded-full px-3 font-pixel text-[10px] tracking-[0.08em] uppercase transition-all",
												catalogTierFilter === "all"
													? "bg-primary text-primary-foreground shadow-sm"
													: "surface-tile text-muted-foreground hover:text-foreground",
											)}
										>
											Все
											<span className="font-mono text-[10px] opacity-75">{enrichedCatalog.length}</span>
										</button>
										{TIER_ORDER.map((tier) => {
											const style = TIER_STYLES[tier];
											const active = catalogTierFilter === tier;
											return (
												<button
													key={tier}
													type="button"
													onClick={() => setCatalogTierFilter(active ? "all" : tier)}
													className={cn(
														"inline-flex h-8 items-center gap-1.5 rounded-full px-3 font-pixel text-[10px] tracking-[0.08em] uppercase transition-all",
														active ? "text-white shadow-sm" : "surface-tile text-muted-foreground hover:text-foreground",
													)}
													style={active ? { backgroundColor: style.hex, boxShadow: `0 0 12px rgba(${style.rgb}, 0.4)` } : undefined}
												>
													<span className="size-1.5 rounded-full" style={{ backgroundColor: active ? "#ffffff" : style.hex }} />
													{style.label}
													<span className="font-mono text-[10px] opacity-80">{tierCounts[tier]}</span>
												</button>
											);
										})}
									</div>

									<div className="flex items-center gap-1.5">
										<ArrowUpDown className="size-3.5 text-muted-foreground" />
										<Select value={catalogSort} onValueChange={(val) => setCatalogSort(val as CatalogSortKey)}>
											<SelectTrigger size="sm" className="h-8 min-w-[180px] text-xs" aria-label="Сортировка моделей">
												<SelectValue />
											</SelectTrigger>
											<SelectContent>
												<SelectItem value="tier_desc">По тиру (S → C)</SelectItem>
												<SelectItem value="tier_asc">По тиру (C → S)</SelectItem>
												<SelectItem value="power">По силе (PWR ↓)</SelectItem>
												<SelectItem value="name">По названию (A → Z)</SelectItem>
												<SelectItem value="provider">По провайдеру</SelectItem>
												<SelectItem value="input_asc">По цене Input ↑</SelectItem>
												<SelectItem value="output_asc">По цене Output ↑</SelectItem>
											</SelectContent>
										</Select>
									</div>
								</div>
							</div>

							<div className="overflow-x-auto">
								<table className="w-full border-collapse text-left text-xs">
									<thead>
										<tr className="border-b border-border/50 text-[11px] font-medium text-muted-foreground">
											<th className="py-2.5 pr-4">Тир</th>
											<th className="px-4 py-2.5">Название</th>
											<th className="px-4 py-2.5">ID</th>
											<th className="px-4 py-2.5">Input / 1M</th>
											<th className="py-2.5 pl-4 text-right">Output / 1M</th>
										</tr>
									</thead>
									<tbody className="divide-y divide-border/35">
										{sortedCatalog.length === 0 ? (
											<tr>
												<td colSpan={5} className="py-8 text-center text-xs text-muted-foreground">
													Моделей выбранного тира в каталоге нет.
												</td>
											</tr>
										) : (
											sortedCatalog.map(({ entry: m, tier, power }) => {
												const tierStyle = TIER_STYLES[tier];
												return (
													<tr key={m.id} className="transition-colors hover:bg-foreground/[0.025] dark:hover:bg-white/[0.03]">
														<td className="py-3 pr-4 whitespace-nowrap">
															<span className="inline-flex items-center gap-2">
																<span
																	className="inline-flex items-center rounded-lg px-2 py-1 font-pixel text-[10px] leading-none tracking-[0.08em] text-white uppercase"
																	style={{
																		backgroundColor: tierStyle.hex,
																		boxShadow: `0 0 10px rgba(${tierStyle.rgb}, 0.3)`,
																	}}
																>
																	{tierStyle.label}
																</span>
																<span className="font-pixel text-[10px] text-muted-foreground tabular-nums">{power}</span>
															</span>
														</td>
														<td className="px-4 py-3 font-medium text-foreground">{m.label}</td>
														<td className="px-4 py-3 font-mono text-[12px] text-muted-foreground">{m.id}</td>
														<td className="px-4 py-3 font-mono text-muted-foreground tabular-nums">${m.inputCostPer1M}</td>
														<td className="py-3 pl-4 text-right font-mono text-muted-foreground tabular-nums">
															${m.outputCostPer1M}
														</td>
													</tr>
												);
											})
										)}
									</tbody>
								</table>
							</div>
						</BentoCard>

						<BentoCard className="flex flex-col gap-5 p-6">
							<div className="flex flex-wrap items-start justify-between gap-3">
								<div>
									<h2 className="m-0 text-base font-semibold tracking-tight text-foreground">
										Матрица дефолтных моделей и пресеты
									</h2>
									<p className="mt-1 mb-0 text-xs text-muted-foreground">
										Уровень приоритета 2 (перекрывает{" "}
										<code className="rounded-md bg-foreground/[0.06] px-1.5 py-0.5 font-mono text-[11px] text-foreground dark:bg-white/[0.08]">
											defaultModel
										</code>{" "}
										из{" "}
										<code className="rounded-md bg-foreground/[0.06] px-1.5 py-0.5 font-mono text-[11px] text-foreground dark:bg-white/[0.08]">
											agents/*.md
										</code>
										)
									</p>
								</div>
								<Button
									variant="default"
									size="sm"
									disabled={s.saving}
									onClick={() =>
										void s.saveSettingsPatch(
											{
												role_defaults: s.settings!.role_defaults,
												role_efforts: s.settings!.role_efforts,
												role_temperatures: s.settings!.role_temperatures,
												model_presets: s.settings!.model_presets,
											},
											"Матрица моделей и пресеты сохранены.",
										)
									}
								>
									<Save className="size-3.5" />
									Сохранить матрицу
								</Button>
							</div>

							<div className="overflow-x-auto">
								<table className="w-full min-w-[780px] border-collapse text-left text-xs">
									<thead>
										<tr className="border-b border-border/50 text-[11px] font-medium text-muted-foreground">
											<th className="w-[140px] py-2.5 pr-4">Роль</th>
											<th className="min-w-[210px] px-3 py-2.5">По умолчанию (role_defaults)</th>
											{s.settings.model_presets.map((p) => (
												<th key={p.id} className="min-w-[200px] px-3 py-2.5">
													{p.label}
												</th>
											))}
										</tr>
									</thead>
									<tbody className="divide-y divide-border/35">
										{ROLES.map((role) => {
											const agentDefaultId = s.instructions?.agents.find((a) => a.id === role)?.defaultModel;
											const agentDefaultLabel =
												s.catalog.find((m) => m.id === agentDefaultId)?.label ?? agentDefaultId ?? `agents/${role}.md`;
											const roleDefaultValue = s.settings!.role_defaults[role] ?? "";
											const roleDefaultOptions = ensureModelOption(modelOptions, roleDefaultValue);
											const roleEffort = s.settings!.role_efforts[role] ?? "medium";
											const roleTemp = s.settings!.role_temperatures?.[role] ?? 0.4;

											return (
												<tr
													key={role}
													className="align-top transition-colors hover:bg-foreground/[0.02] dark:hover:bg-white/[0.025]"
												>
													<td className="py-3.5 pr-4 font-mono text-xs font-semibold text-foreground">{role}</td>
													<td className="px-3 py-3">
														<div className="flex flex-col gap-2">
															<ModelSelect
																size="sm"
																options={roleDefaultOptions}
																value={roleDefaultValue}
																onChange={(val, loadout) =>
																	s.handleUpdateRoleLoadout(role, {
																		modelId: val,
																		effort: loadout.effort,
																		temperature: loadout.temperature,
																	})
																}
																editableLoadout={{ effort: true, temperature: true }}
																title="По умолчанию"
																confirmLabel="Закрепить"
																placeholder={`По файлу: ${agentDefaultLabel}`}
																emptyOption={{
																	value: "",
																	label: `По файлу: ${agentDefaultLabel}`,
																	description: `agents/${role}.md`,
																}}
																effort={roleEffort}
																temperature={roleTemp}
																roleTag={role.toUpperCase()}
																ariaLabel={`Модель по умолчанию для ${role}`}
															/>
															<Select
																value={s.settings!.role_efforts[role] ?? "medium"}
																onValueChange={(val) => s.handleUpdateRoleEffort(role, val as ReasoningEffort)}
															>
																<SelectTrigger
																	size="sm"
																	className="font-mono text-[11px]"
																	aria-label={`Effort по умолчанию для ${role}`}
																>
																	<SelectValue />
																</SelectTrigger>
																<SelectContent>
																	{EFFORT_OPTIONS.map((opt) => (
																		<SelectItem key={opt.id} value={opt.id}>
																			Effort: {opt.label}
																		</SelectItem>
																	))}
																</SelectContent>
															</Select>
															<div className="flex items-center gap-2 pt-0.5">
																<span className="font-mono text-[10px] text-muted-foreground">Temp</span>
																<RangeSlider
																	min={0}
																	max={1.5}
																	step={0.1}
																	value={roleTemp}
																	aria-label={`Температура по умолчанию для ${role}`}
																	onValueChange={(next) => s.handleUpdateRoleTemperature(role, next)}
																	color={EFFORT_UNDERGLOW[roleEffort].hex}
																/>
																<span className="w-6 shrink-0 text-right font-mono text-[10px] text-foreground tabular-nums">
																	{roleTemp.toFixed(1)}
																</span>
															</div>
														</div>
													</td>
													{s.settings!.model_presets.map((preset, pIdx) => {
														const presetModelValue = preset.roles[role] ?? "";
														const presetModelOptions = ensureModelOption(modelOptions, presetModelValue);

														return (
															<td key={preset.id} className="px-3 py-3">
																<div className="flex flex-col gap-2">
																	<ModelSelect
																		size="sm"
																		options={presetModelOptions}
																		value={presetModelValue}
																		onChange={(val, loadout) =>
																			s.handleUpdatePresetLoadout(pIdx, role, { modelId: val, effort: loadout.effort })
																		}
																		editableLoadout={{ effort: true }}
																		title={`Пресет «${preset.label}»`}
																		confirmLabel="В пресет"
																		placeholder="—"
																		effort={preset.efforts?.[role] ?? roleEffort}
																		temperature={roleTemp}
																		roleTag={role.toUpperCase()}
																		ariaLabel={`Модель для ${role} в пресете ${preset.label}`}
																	/>
																	<Select
																		value={preset.efforts?.[role] ?? s.settings!.role_efforts[role] ?? "medium"}
																		onValueChange={(val) => s.handleUpdatePresetEffort(pIdx, role, val as ReasoningEffort)}
																	>
																		<SelectTrigger
																			size="sm"
																			className="font-mono text-[11px]"
																			aria-label={`Effort для ${role} в пресете ${preset.label}`}
																		>
																			<SelectValue />
																		</SelectTrigger>
																		<SelectContent>
																			{EFFORT_OPTIONS.map((opt) => (
																				<SelectItem key={opt.id} value={opt.id}>
																					Effort: {opt.label}
																				</SelectItem>
																			))}
																		</SelectContent>
																	</Select>
																</div>
															</td>
														);
													})}
												</tr>
											);
										})}
									</tbody>
								</table>
							</div>
						</BentoCard>
					</div>
				)}

				{s.section === "repos" && s.settings && (
					<BentoCard className="flex flex-col gap-5 p-6">
						<div>
							<h2 className="m-0 text-base font-semibold tracking-tight text-foreground">Локальные фронтенд-репозитории</h2>
							<p className="mt-1 mb-0 text-xs text-muted-foreground">
								Сохранённые проекты отображаются в выпадающем списке при запуске новой задачи.
							</p>
						</div>

						{s.settings.repos.length === 0 ? (
							<div className="rounded-2xl bg-foreground/[0.03] px-5 py-8 text-center text-xs text-muted-foreground dark:bg-white/[0.035]">
								Список репозиториев пока пуст.
							</div>
						) : (
							<div className="overflow-x-auto">
								<table className="w-full border-collapse text-left text-xs">
									<thead>
										<tr className="border-b border-border/50 text-[11px] font-medium text-muted-foreground">
											<th className="py-2.5 pr-4">Название</th>
											<th className="px-4 py-2.5">Локальный путь</th>
											<th className="px-4 py-2.5">Ветка</th>
											<th className="py-2.5 pl-4 text-right" />
										</tr>
									</thead>
									<tbody className="divide-y divide-border/35">
										{s.settings.repos.map((r) => (
											<tr key={r.id} className="transition-colors hover:bg-foreground/[0.025] dark:hover:bg-white/[0.03]">
												<td className="py-3 pr-4 font-semibold text-foreground">{r.name}</td>
												<td className="px-4 py-3 font-mono text-muted-foreground">{r.path}</td>
												<td className="px-4 py-3 font-mono text-foreground">{r.defaultBranch ?? "HEAD"}</td>
												<td className="py-3 pl-4 text-right">
													<Button
														variant="destructive"
														size="icon-sm"
														onClick={() => void s.handleDeleteRepo(r.id)}
														title="Удалить репозиторий"
													>
														<Trash2 className="size-3.5" />
													</Button>
												</td>
											</tr>
										))}
									</tbody>
								</table>
							</div>
						)}

						<div className="flex flex-col gap-3 border-t border-border/40 pt-4">
							<div className="flex flex-wrap items-center gap-2">
								<Button
									variant="secondary"
									size="sm"
									disabled={s.pickingRepoDir}
									onClick={() => void s.handlePickRepoDirectory()}
								>
									<FolderOpen className="size-3.5" />
									{s.pickingRepoDir ? "Выбор папки..." : "Выбрать папку (Finder)"}
								</Button>
								<Button variant="secondary" size="sm" onClick={() => s.setShowRepoDirBrowser(true)}>
									<FolderSearch className="size-3.5" />
									Обзор папок
								</Button>
								<span className="text-[11px] text-muted-foreground">Название и путь подставятся автоматически</span>
							</div>

							<div className="grid grid-cols-1 items-center gap-2.5 md:grid-cols-[1fr_2fr_130px_auto]">
								<Input
									placeholder="Название (напр. Web App)"
									value={s.newRepo.name}
									onChange={(e) => s.setNewRepo({ ...s.newRepo, name: e.target.value })}
								/>
								<Input
									className="font-mono text-xs"
									placeholder="Выберите папку кнопкой выше или введите путь"
									value={s.newRepo.path}
									onChange={(e) => s.setNewRepo({ ...s.newRepo, path: e.target.value })}
								/>
								<Input
									className="font-mono text-xs"
									placeholder="main"
									value={s.newRepo.defaultBranch}
									onChange={(e) => s.setNewRepo({ ...s.newRepo, defaultBranch: e.target.value })}
								/>
								<Button variant="default" size="md" disabled={s.saving} onClick={() => void s.handleAddRepo()}>
									<Plus className="size-3.5" />
									Добавить
								</Button>
							</div>
						</div>
					</BentoCard>
				)}

				{s.section === "limits" && s.settings && (
					<BentoCard className="flex max-w-3xl flex-col gap-6 p-6">
						<div>
							<h2 className="m-0 text-base font-semibold tracking-tight text-foreground">
								Лимиты выполнения по умолчанию и TTL очистки
							</h2>
							<p className="mt-1 mb-0 text-xs text-muted-foreground">
								Эти значения подставляются в новые задачи (их можно переопределить при запуске каждой задачи).
							</p>
						</div>

						<div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
							<div className="flex flex-col gap-2 rounded-2xl bg-foreground/[0.03] p-4 dark:bg-white/[0.035]">
								<div className="flex items-center justify-between gap-2">
									<label className="text-xs font-medium text-foreground" htmlFor="lim-steps">
										Макс. шагов агента (<code className="font-mono text-[11px] text-muted-foreground">maxSteps</code>)
									</label>
									<label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] font-medium whitespace-nowrap text-cyan-700 dark:text-[var(--model-accent)]">
										<input
											type="checkbox"
											className="size-3.5 rounded accent-[var(--model-accent)]"
											checked={s.settings.limits.maxSteps === null}
											onChange={(e) => s.handleToggleNullableLimit("maxSteps", e.target.checked, 25)}
										/>
										<span>Безлимит</span>
									</label>
								</div>
								<Input
									id="lim-steps"
									type="number"
									min={1}
									disabled={s.settings.limits.maxSteps === null}
									className="font-mono text-xs tabular-nums"
									value={s.settings.limits.maxSteps ?? ""}
									placeholder={s.settings.limits.maxSteps === null ? "∞ Без ограничений" : "25"}
									onChange={(e) => s.handleLimitChange("maxSteps", e.target.value)}
								/>
							</div>

							<div className="flex flex-col gap-2 rounded-2xl bg-foreground/[0.03] p-4 dark:bg-white/[0.035]">
								<div className="flex items-center justify-between gap-2">
									<label className="text-xs font-medium text-foreground" htmlFor="lim-tokens">
										Макс. токенов ответа (<code className="font-mono text-[11px] text-muted-foreground">maxOutputTokens</code>)
									</label>
									<label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] font-medium whitespace-nowrap text-cyan-700 dark:text-[var(--model-accent)]">
										<input
											type="checkbox"
											className="size-3.5 rounded accent-[var(--model-accent)]"
											checked={s.settings.limits.maxOutputTokens === null}
											onChange={(e) => s.handleToggleNullableLimit("maxOutputTokens", e.target.checked, 16384)}
										/>
										<span>Авто / ∞</span>
									</label>
								</div>
								<Input
									id="lim-tokens"
									type="number"
									min={256}
									step={1}
									disabled={s.settings.limits.maxOutputTokens === null}
									className="font-mono text-xs tabular-nums"
									value={s.settings.limits.maxOutputTokens ?? ""}
									placeholder={s.settings.limits.maxOutputTokens === null ? "По умолчанию модели" : "16384"}
									onChange={(e) => s.handleLimitChange("maxOutputTokens", e.target.value)}
								/>
							</div>

							<div className="flex flex-col gap-2 rounded-2xl bg-foreground/[0.03] p-4 dark:bg-white/[0.035]">
								<div className="flex items-center justify-between gap-2">
									<label className="text-xs font-medium text-foreground" htmlFor="lim-budget">
										Бюджет на задачу, $ (<code className="font-mono text-[11px] text-muted-foreground">maxBudgetUsd</code>)
									</label>
									<label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] font-medium whitespace-nowrap text-cyan-700 dark:text-[var(--model-accent)]">
										<input
											type="checkbox"
											className="size-3.5 rounded accent-[var(--model-accent)]"
											checked={s.settings.limits.maxBudgetUsd === null}
											onChange={(e) => s.handleToggleNullableLimit("maxBudgetUsd", e.target.checked, 5)}
										/>
										<span>Безлимит</span>
									</label>
								</div>
								<Input
									id="lim-budget"
									type="number"
									min={0.05}
									step={0.05}
									disabled={s.settings.limits.maxBudgetUsd === null}
									className="font-mono text-xs tabular-nums"
									value={s.settings.limits.maxBudgetUsd ?? ""}
									placeholder={s.settings.limits.maxBudgetUsd === null ? "∞ Без ограничений" : "5.00"}
									onChange={(e) => s.handleLimitChange("maxBudgetUsd", e.target.value)}
								/>
							</div>

							<div className="flex flex-col gap-2 rounded-2xl bg-foreground/[0.03] p-4 dark:bg-white/[0.035]">
								<label className="text-xs font-medium text-foreground" htmlFor="lim-gate">
									Попыток Quality Gate (<code className="font-mono text-[11px] text-muted-foreground">maxGateRetries</code>)
								</label>
								<Input
									id="lim-gate"
									type="number"
									min={1}
									className="font-mono text-xs tabular-nums"
									value={s.settings.limits.maxGateRetries}
									onChange={(e) => s.handleLimitChange("maxGateRetries", e.target.value)}
								/>
							</div>

							<div className="flex flex-col gap-2 rounded-2xl bg-foreground/[0.03] p-4 dark:bg-white/[0.035]">
								<label className="text-xs font-medium text-foreground" htmlFor="lim-review">
									Кругов ревью (<code className="font-mono text-[11px] text-muted-foreground">maxReviewRounds</code>)
								</label>
								<Input
									id="lim-review"
									type="number"
									min={1}
									className="font-mono text-xs tabular-nums"
									value={s.settings.limits.maxReviewRounds}
									onChange={(e) => s.handleLimitChange("maxReviewRounds", e.target.value)}
								/>
							</div>

							<div className="flex flex-col gap-2 rounded-2xl bg-foreground/[0.03] p-4 dark:bg-white/[0.035]">
								<label className="text-xs font-medium text-foreground" htmlFor="lim-conc">
									Семафор гейтов (<code className="font-mono text-[11px] text-muted-foreground">maxConcurrentGates</code>)
								</label>
								<Input
									id="lim-conc"
									type="number"
									min={1}
									className="font-mono text-xs tabular-nums"
									value={s.settings.limits.maxConcurrentGates}
									onChange={(e) => s.handleLimitChange("maxConcurrentGates", e.target.value)}
								/>
							</div>

							<div className="flex flex-col gap-2 rounded-2xl bg-foreground/[0.03] p-4 dark:bg-white/[0.035]">
								<label className="text-xs font-medium text-foreground" htmlFor="lim-ttl">
									TTL очистки <code className="font-mono text-[11px] text-muted-foreground">.runs/</code> в днях (
									<code className="font-mono text-[11px] text-muted-foreground">traceTtlDays</code>)
								</label>
								<Input
									id="lim-ttl"
									type="number"
									min={1}
									className="font-mono text-xs tabular-nums"
									value={s.settings.limits.traceTtlDays}
									onChange={(e) => s.handleLimitChange("traceTtlDays", e.target.value)}
								/>
							</div>
						</div>

						<div className="flex justify-end pt-1">
							<Button
								variant="default"
								size="sm"
								disabled={s.saving}
								onClick={() => void s.saveSettingsPatch({ limits: s.settings!.limits }, "Лимиты сохранены.")}
							>
								<Save className="size-3.5" />
								Сохранить лимиты
							</Button>
						</div>
					</BentoCard>
				)}

				{s.section === "instructions" && s.instructions && (
					<div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[270px_minmax(0,1fr)]">
						<BentoCard className="flex flex-col gap-3.5 p-5">
							<div className="text-xs font-semibold text-muted-foreground">Агенты (agents/*.md)</div>
							<div className="flex flex-col gap-1">
								{s.instructions.agents.map((a) => {
									const active = s.docType === "agents" && s.docId === a.id;
									return (
										<Button
											key={a.id}
											variant={active ? "default" : "ghost"}
											size="sm"
											className="w-full justify-start rounded-xl font-mono text-xs"
											onClick={() => void s.loadInstructionDoc("agents", a.id)}
										>
											{a.id}.md
										</Button>
									);
								})}
							</div>

							<div className="mt-2 text-xs font-semibold text-muted-foreground">Скиллы (skills/*.md)</div>
							<div className="flex flex-col gap-1">
								{s.instructions.skills.map((sk) => {
									const active = s.docType === "skills" && s.docId === sk.id;
									return (
										<Button
											key={sk.id}
											variant={active ? "default" : "ghost"}
											size="sm"
											className="w-full justify-start rounded-xl font-mono text-xs"
											onClick={() => void s.loadInstructionDoc("skills", sk.id)}
										>
											{sk.id}.md
										</Button>
									);
								})}
							</div>

							<div className="mt-1 flex items-center gap-1.5">
								<Input
									className="h-8 font-mono text-xs"
									placeholder="new-skill-id"
									value={s.newSkillId}
									onChange={(e) => s.setNewSkillId(e.target.value)}
								/>
								<Button variant="secondary" size="icon-sm" title="Создать новый скилл" onClick={s.handleCreateNewSkill}>
									<Plus className="size-3.5" />
								</Button>
							</div>
						</BentoCard>

						<BentoCard className="flex flex-col gap-4 p-6">
							<div className="flex flex-wrap items-center justify-between gap-2">
								<strong className="font-mono text-sm font-semibold text-foreground">
									{s.docId ? `${s.docType}/${s.docId}.md` : "Выберите файл слева"}
								</strong>
								<Button
									variant="default"
									size="sm"
									disabled={!s.docId || s.saving}
									onClick={() => void s.handleSaveInstruction()}
								>
									<Save className="size-3.5" />
									{s.saving ? "Сохранение..." : "Сохранить .md"}
								</Button>
							</div>

							<Textarea
								className="min-h-[460px] font-mono text-xs leading-relaxed"
								value={s.docRaw}
								onChange={(e) => s.setDocRaw(e.target.value)}
								placeholder="YAML frontmatter + Markdown..."
							/>
						</BentoCard>
					</div>
				)}

				<DirectoryPickerModal
					open={s.showRepoDirBrowser}
					initialPath={s.newRepo.path || undefined}
					onClose={() => s.setShowRepoDirBrowser(false)}
					onSelect={(dirPath, dirName) => {
						s.setNewRepo((prev) => ({
							...prev,
							path: dirPath,
							name: prev.name.trim() || dirName,
						}));
					}}
				/>
			</div>
		</div>
	);
}
