import { ArrowLeft, Brain, ChevronDown, Clock, Coins, Gauge, Sparkles, Zap } from "lucide-react";
import { useState } from "react";
import type { ReasoningEffort } from "../../shared/api/contracts";
import { getCharacterArtPath, getCharacterKey } from "../../shared/lib/character-roster";
import {
	Badge,
	BentoCard,
	Button,
	CardContent,
	CardDescription,
	CardHeader,
	CardTitle,
	CharacterShowcase,
	CtaButton,
	EFFORT_UNDERGLOW,
	EffortPicker,
	Input,
	LogoPlaceholder,
	type ModelOption,
	ModelSelect,
	PixelMeter,
	RangeSlider,
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
	StatTile,
	Tabs,
	TabsContent,
	TabsList,
	TabsTrigger,
	Textarea,
	ThemeToggle,
} from "../../shared/ui";

function demoCharacterArt(id: string, name: string): { characterKey: string; characterImage: string } {
	const characterKey = getCharacterKey(id, name);
	return { characterKey, characterImage: getCharacterArtPath(characterKey) };
}

const DEMO_MODELS: readonly ModelOption[] = [
	{
		id: "claude-code/sonnet",
		name: "Claude Sonnet (OAuth)",
		code: "UNIT // 01",
		role: "Orchestrator Core",
		provider: "claude-code",
		pricing: "OAuth · $0",
		...demoCharacterArt("claude-code/sonnet", "Claude Sonnet (OAuth)"),
		stats: { reasoning: 9, speed: 8, context: "1M" },
	},
	{
		id: "claude-code/opus",
		name: "Claude Opus (OAuth)",
		code: "UNIT // 02",
		role: "Deep Reasoning Core",
		provider: "claude-code",
		pricing: "OAuth · $0",
		...demoCharacterArt("claude-code/opus", "Claude Opus (OAuth)"),
		stats: { reasoning: 10, speed: 6, context: "1M" },
	},
	{
		id: "openai-codex/gpt-6-luna",
		name: "GPT-6 Luna (ChatGPT OAuth)",
		code: "UNIT // 03",
		role: "Rapid Recon Unit",
		provider: "openai-codex",
		pricing: "OAuth · $0",
		...demoCharacterArt("openai-codex/gpt-6-luna", "GPT-6 Luna (ChatGPT OAuth)"),
		stats: { reasoning: 7, speed: 10, context: "1.1M" },
	},
	{
		id: "openai/gpt-6.2-sol",
		name: "GPT-6.2 Sol",
		code: "UNIT // 04",
		role: "Orchestrator Core",
		provider: "openai",
		pricing: "$2/$10",
		...demoCharacterArt("openai/gpt-6.2-sol", "GPT-6.2 Sol"),
		stats: { reasoning: 9, speed: 8, context: "1.1M" },
	},
	{
		id: "anthropic/claude-haiku-5-5",
		name: "Claude Haiku 5.5",
		code: "UNIT // 05",
		role: "Rapid Recon Unit",
		provider: "anthropic",
		pricing: "$0.1/$0.5",
		...demoCharacterArt("anthropic/claude-haiku-5-5", "Claude Haiku 5.5"),
		stats: { reasoning: 7, speed: 10, context: "1M" },
	},
	{
		id: "google/gemini-4-neon",
		name: "Gemini 4 Neon",
		code: "UNIT // 06",
		role: "Orchestrator Core",
		provider: "google",
		pricing: "$3/$15",
		...demoCharacterArt("google/gemini-4-neon", "Gemini 4 Neon"),
		stats: { reasoning: 9, speed: 8, context: "1M" },
	},
	{
		id: "anthropic/claude-fable-5-2",
		name: "Claude Fable 5.2",
		code: "UNIT // 07",
		role: "Deep Reasoning Core",
		provider: "anthropic",
		pricing: "$8/$40",
		...demoCharacterArt("anthropic/claude-fable-5-2", "Claude Fable 5.2"),
		stats: { reasoning: 10, speed: 6, context: "1M" },
	},
];

const LOCKED_DEMO_PROVIDERS: ReadonlySet<string> = new Set(["anthropic"]);

export function UiKitPage() {
	const [heroModel, setHeroModel] = useState("claude-code/sonnet");
	const [nullableModel, setNullableModel] = useState("");
	const [retryModel, setRetryModel] = useState("claude-code/opus");
	const [lockedModel, setLockedModel] = useState("openai/gpt-6.2-sol");
	const [effort, setEffort] = useState<ReasoningEffort>("max");
	const [temperature, setTemperature] = useState<number>(0.8);

	const activeDemoModel = DEMO_MODELS.find((m) => m.id === heroModel) ?? DEMO_MODELS[0]!;
	const activeGlow = EFFORT_UNDERGLOW[effort];

	return (
		<div className="min-h-screen bg-aurora text-foreground">
			<header className="sticky top-0 z-30 mx-auto max-w-6xl px-6 pt-5 pb-3">
				<div className="flex items-center justify-between gap-4">
					<LogoPlaceholder />
					<div className="flex items-center gap-3">
						<Badge variant="pixel">DEV // UI-KIT</Badge>
						<ThemeToggle />
						<Button
							variant="tab"
							className="h-10 px-4"
							onClick={() => {
								window.history.pushState({}, "", "/");
								window.location.reload();
							}}
						>
							<ArrowLeft className="size-3.5" />В приложение
						</Button>
					</div>
				</div>
			</header>

			<main className="mx-auto flex max-w-6xl flex-col gap-8 px-6 py-8">
				<div>
					<h1 className="m-0 text-[38px] leading-[1.05] font-normal tracking-[-0.035em]">Neon Showroom UI Kit</h1>
					<p className="mt-2 mb-0 text-xs text-muted-foreground">
						Матовое стекло на сером студийном градиенте, выбор модели как выбор персонажа: цвет неоновой полосы = Effort,
						интенсивность и размах свечения = Temperature, уровень силы и тиры S/A/B/C.
					</p>
				</div>

				{/* Interactive hero lab */}
				<div className="grid grid-cols-1 items-center gap-8 lg:grid-cols-[minmax(0,1fr)_auto]">
					<BentoCard className="flex flex-col gap-5 p-6">
						<div>
							<h2 className="m-0 text-base font-semibold tracking-tight text-foreground">Персонаж с неоновой подсветкой</h2>
							<p className="mt-1 mb-0 text-xs text-muted-foreground">
								Меняйте Effort (цвет полосы, max = красный) и Temperature (мощность и ореол свечения).
							</p>
						</div>

						<div className="flex flex-col gap-2">
							<span className="text-xs font-medium text-muted-foreground">Персонаж (с лоадаутом)</span>
							<ModelSelect
								options={DEMO_MODELS}
								value={heroModel}
								onChange={(modelId, loadout) => {
									setHeroModel(modelId);
									setEffort(loadout.effort);
									setTemperature(loadout.temperature);
								}}
								effort={effort}
								temperature={temperature}
								editableLoadout={{ effort: true, temperature: true }}
								roleTag="PLANNER"
							/>
						</div>

						<div className="flex flex-col gap-2">
							<span className="text-xs font-medium text-muted-foreground">Effort (цвет неона)</span>
							<EffortPicker value={effort} onChange={setEffort} />
						</div>

						<div className="flex flex-col gap-2">
							<div className="flex items-center justify-between text-xs">
								<span className="font-medium text-muted-foreground">Temperature (мощность свечения)</span>
								<span className="font-mono font-semibold text-foreground tabular-nums">{temperature.toFixed(1)}</span>
							</div>
							<RangeSlider
								min={0}
								max={1.5}
								step={0.1}
								value={temperature}
								onValueChange={(next) => setTemperature(Math.round(next * 10) / 10)}
								color={activeGlow.hex}
								aria-label="Temperature"
							/>
						</div>
					</BentoCard>

					<CharacterShowcase
						model={activeDemoModel}
						effort={effort}
						temperature={temperature}
						roleTag="PLANNER"
						className="mx-auto"
					/>
				</div>

				<BentoCard>
					<CardHeader>
						<CardTitle>ModelSelect → экран выбора персонажа</CardTitle>
						<CardDescription>
							Ростер, фракции-провайдеры, «?»-слот для значения по умолчанию, заблокированные персонажи без ключа.
						</CardDescription>
					</CardHeader>
					<CardContent className="grid grid-cols-1 gap-5 md:grid-cols-3">
						<div className="flex flex-col gap-2">
							<span className="text-xs font-medium text-muted-foreground">С emptyOption (role_defaults)</span>
							<ModelSelect
								options={DEMO_MODELS}
								value={nullableModel}
								onChange={(modelId) => setNullableModel(modelId)}
								effort={effort}
								temperature={temperature}
								size="sm"
								emptyOption={{
									value: "",
									label: "По файлу: Claude Sonnet 5.5",
									description: "agents/coder.md defaultModel",
								}}
							/>
							<span className="font-mono text-[11px] text-muted-foreground">
								selected: {nullableModel || "<agent default>"}
							</span>
						</div>

						<div className="flex flex-col gap-2">
							<span className="text-xs font-medium text-muted-foreground">Кастомный триггер (StageStepper retry)</span>
							<div className="flex items-center gap-2">
								<ModelSelect
									options={DEMO_MODELS}
									value={retryModel}
									onChange={(modelId) => setRetryModel(modelId)}
									effort={effort}
									temperature={temperature}
									title="Реванш · Разработка"
									roleTag="CODER"
									trigger={
										<Button variant="secondary" size="md">
											<Sparkles className="size-3.5 text-[var(--model-accent)]" />
											Другая модель
											<ChevronDown className="size-3.5 text-muted-foreground" />
										</Button>
									}
								/>
								<span className="font-mono text-[11px] text-muted-foreground">{retryModel}</span>
							</div>
						</div>

						<div className="flex flex-col gap-2">
							<span className="text-xs font-medium text-muted-foreground">Заблокированная фракция (anthropic)</span>
							<ModelSelect
								options={DEMO_MODELS}
								value={lockedModel}
								onChange={(modelId) => setLockedModel(modelId)}
								effort={effort}
								temperature={temperature}
								unavailableProviders={LOCKED_DEMO_PROVIDERS}
							/>
						</div>
					</CardContent>
				</BentoCard>

				<div className="grid grid-cols-2 gap-4 md:grid-cols-4">
					<StatTile label="Уровень силы" value={89} unit="pwr" icon={Zap} accent={activeGlow.hex}>
						<PixelMeter value={9} size="md" accentColor={activeGlow.hex} className="w-full pt-1" />
					</StatTile>
					<StatTile label="Логика" value={9} unit="/ 10" icon={Brain} />
					<StatTile label="Скорость" value={8} unit="/ 10" icon={Gauge} />
					<div className="flex flex-col gap-2">
						<StatTile size="compact" label="Время" value="2м 05с" icon={Clock} />
						<StatTile size="compact" label="Стоимость" value="$0.124" icon={Coins} />
					</div>
				</div>

				<div className="grid grid-cols-1 gap-6 md:grid-cols-2">
					<BentoCard>
						<CardHeader>
							<CardTitle>Buttons &amp; Badges</CardTitle>
						</CardHeader>
						<CardContent className="flex flex-col gap-4">
							<div className="flex flex-wrap items-center gap-2">
								<CtaButton>Запустить</CtaButton>
								<Button variant="default">Default</Button>
								<Button variant="tab" data-active="true">
									Active Tab
								</Button>
								<Button variant="tab">Tab</Button>
								<Button variant="glass">Glass</Button>
								<Button variant="pill" data-active="true">
									Active Pill
								</Button>
								<Button variant="pill">Pill</Button>
								<Button variant="secondary">Secondary</Button>
								<Button variant="outline">Outline</Button>
								<Button variant="ghost">Ghost</Button>
								<Button variant="success">Утвердить</Button>
								<Button variant="destructive">Стоп</Button>
							</div>
							<div className="flex flex-wrap items-center gap-2">
								<Badge variant="glass">Glass Badge</Badge>
								<Badge variant="pixel">UNIT // 01</Badge>
								<Badge variant="status" tone="accent" pulsing>
									Выполняется
								</Badge>
								<Badge variant="status" tone="success" dot>
									Готово
								</Badge>
								<Badge variant="status" tone="warning" pulsing>
									Ждёт HITL
								</Badge>
								<Badge variant="status" tone="danger" dot>
									Ошибка
								</Badge>
							</div>
							<div className="flex flex-col gap-2 pt-1">
								<PixelMeter label="LOGIC" value={9} showValue />
								<PixelMeter label="SPEED" value={7} showValue />
							</div>
						</CardContent>
					</BentoCard>

					<BentoCard>
						<CardHeader>
							<CardTitle>Glass Fields, Select &amp; Tabs</CardTitle>
						</CardHeader>
						<CardContent className="flex flex-col gap-3">
							<Tabs defaultValue="general">
								<TabsList>
									<TabsTrigger value="general">General</TabsTrigger>
									<TabsTrigger value="models">Models</TabsTrigger>
									<TabsTrigger value="limits">Limits</TabsTrigger>
								</TabsList>
								<TabsContent value="general" className="pt-2">
									<div className="flex flex-col gap-2.5">
										<Input placeholder="FRONT-412 · Task key..." />
										<Select value={effort} onValueChange={(v) => setEffort(v as ReasoningEffort)}>
											<SelectTrigger>
												<SelectValue placeholder="Reasoning Effort" />
											</SelectTrigger>
											<SelectContent>
												<SelectItem value="low">Effort: Low</SelectItem>
												<SelectItem value="medium">Effort: Medium</SelectItem>
												<SelectItem value="high">Effort: High</SelectItem>
												<SelectItem value="max">Effort: Max</SelectItem>
											</SelectContent>
										</Select>
										<Textarea rows={2} placeholder="Описание задачи с @упоминаниями файлов..." />
									</div>
								</TabsContent>
								<TabsContent value="models" className="pt-2 text-xs text-muted-foreground">
									Настройки каталога и пресетов моделей.
								</TabsContent>
								<TabsContent value="limits" className="pt-2 text-xs text-muted-foreground">
									Лимиты шагов, токенов и бюджета на задачу.
								</TabsContent>
							</Tabs>
						</CardContent>
					</BentoCard>
				</div>
			</main>
		</div>
	);
}
