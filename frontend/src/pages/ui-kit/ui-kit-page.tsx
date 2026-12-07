import { ArrowLeft, ChevronDown, Sparkles } from "lucide-react";
import { useState } from "react";
import { CHARACTER_PLACEHOLDER_IMAGE } from "../../shared/lib/assets";
import {
  Badge,
  BentoCard,
  Button,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Input,
  LogoPlaceholder,
  type ModelOption,
  ModelSelect,
  PixelMeter,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  Textarea,
  ThemeToggle,
} from "../../shared/ui";

const DEMO_MODELS: readonly ModelOption[] = [
  {
    id: "claude-code/sonnet",
    name: "Claude Sonnet (OAuth)",
    code: "UNIT // 01",
    role: "Orchestrator Core",
    provider: "claude-code",
    pricing: "OAuth · $0",
    characterImage: CHARACTER_PLACEHOLDER_IMAGE,
    stats: { reasoning: 9, speed: 8, context: "1M" },
  },
  {
    id: "claude-code/opus",
    name: "Claude Opus (OAuth)",
    code: "UNIT // 02",
    role: "Deep Reasoning Core",
    provider: "claude-code",
    pricing: "OAuth · $0",
    characterImage: CHARACTER_PLACEHOLDER_IMAGE,
    stats: { reasoning: 10, speed: 6, context: "1M" },
  },
  {
    id: "openai-codex/gpt-6-luna",
    name: "GPT-6 Luna (ChatGPT OAuth)",
    code: "UNIT // 03",
    role: "Rapid Recon Unit",
    provider: "openai-codex",
    pricing: "OAuth · $0",
    characterImage: CHARACTER_PLACEHOLDER_IMAGE,
    stats: { reasoning: 7, speed: 10, context: "1.1M" },
  },
  {
    id: "openai/gpt-6.2-sol",
    name: "GPT-6.2 Sol",
    code: "UNIT // 04",
    role: "Orchestrator Core",
    provider: "openai",
    pricing: "$2/$10",
    characterImage: CHARACTER_PLACEHOLDER_IMAGE,
    stats: { reasoning: 9, speed: 8, context: "1.1M" },
  },
  {
    id: "anthropic/claude-haiku-5-5",
    name: "Claude Haiku 5.5",
    code: "UNIT // 05",
    role: "Rapid Recon Unit",
    provider: "anthropic",
    pricing: "$0.1/$0.5",
    characterImage: CHARACTER_PLACEHOLDER_IMAGE,
    stats: { reasoning: 7, speed: 10, context: "1M" },
  },
];

export function UiKitPage() {
  const [rightModel, setRightModel] = useState("claude-code/sonnet");
  const [leftModel, setLeftModel] = useState("openai/gpt-6.2-sol");
  const [nullableModel, setNullableModel] = useState("");
  const [retryModel, setRetryModel] = useState("claude-code/opus");
  const [effort, setEffort] = useState("medium");

  return (
    <div className="min-h-screen bg-background bg-dot-matrix text-foreground">
      <header className="sticky top-0 z-30 mx-auto max-w-6xl px-6 pt-4">
        <div className="flex items-center justify-between gap-4 rounded-full surface-glass px-4 py-2.5 shadow-sm">
          <LogoPlaceholder />
          <div className="flex items-center gap-2">
            <Badge variant="status" tone="accent" pulsing>
              UI-KIT // DEV
            </Badge>
            <ThemeToggle />
            <Button
              variant="glass"
              size="sm"
              onClick={() => {
                window.history.pushState({}, "", "/");
                window.location.reload();
              }}
            >
              <ArrowLeft className="size-3.5" />
              В приложение
            </Button>
          </div>
        </div>
      </header>

      <main className="mx-auto flex max-w-6xl flex-col gap-6 px-6 py-8">
        <div>
          <span className="font-pixel text-[10px] tracking-[0.14em] text-muted-foreground uppercase">
            SHOWROOM // STAGE 03 VERIFICATION
          </span>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight">Airy Cyber-Atelier UI Kit</h1>
          <p className="mt-1 text-xs text-muted-foreground">
            Проверка ModelSelect (hover, ArrowUp/ArrowDown, Enter/Escape, previewSide right/left, адаптив &lt; md) и
            базовых компонентов в Light и Dark темах.
          </p>
        </div>

        <BentoCard techCode="UNIT // SELECTOR" crosshairs>
          <CardHeader>
            <CardTitle>ModelSelect — Превью персонажа справа и слева</CardTitle>
            <CardDescription>
              Наведите курсор на строки или перемещайтесь стрелками клавиатуры: справа (или слева у правого края)
              плавно обновляется карточка персонажа с HUD и PixelMeter.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid grid-cols-1 gap-5 md:grid-cols-2">
            <div className="flex flex-col gap-2">
              <span className="font-pixel text-[10px] tracking-[0.1em] text-muted-foreground uppercase">
                Default (previewSide=&quot;right&quot;)
              </span>
              <ModelSelect
                options={DEMO_MODELS}
                value={rightModel}
                onChange={setRightModel}
                previewSide="right"
              />
              <span className="font-mono text-[11px] text-muted-foreground">selected: {rightModel}</span>
            </div>

            <div className="flex flex-col gap-2">
              <span className="font-pixel text-[10px] tracking-[0.1em] text-muted-foreground uppercase">
                Right-edge trigger (previewSide=&quot;left&quot;)
              </span>
              <ModelSelect
                options={DEMO_MODELS}
                value={leftModel}
                onChange={setLeftModel}
                previewSide="left"
                align="end"
              />
              <span className="font-mono text-[11px] text-muted-foreground">selected: {leftModel}</span>
            </div>

            <div className="flex flex-col gap-2">
              <span className="font-pixel text-[10px] tracking-[0.1em] text-muted-foreground uppercase">
                With emptyOption (Settings role_defaults)
              </span>
              <ModelSelect
                options={DEMO_MODELS}
                value={nullableModel}
                onChange={setNullableModel}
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
              <span className="font-pixel text-[10px] tracking-[0.1em] text-muted-foreground uppercase">
                Custom Trigger (StageStepper retry)
              </span>
              <div className="flex items-center gap-2">
                <ModelSelect
                  options={DEMO_MODELS}
                  value={retryModel}
                  onChange={setRetryModel}
                  previewSide="left"
                  align="end"
                  trigger={
                    <Button variant="glass" size="sm">
                      <Sparkles className="size-3.5 text-[var(--model-accent)]" />
                      Другая модель
                      <ChevronDown className="size-3.5 text-muted-foreground" />
                    </Button>
                  }
                />
                <span className="font-mono text-[11px] text-muted-foreground">{retryModel}</span>
              </div>
            </div>
          </CardContent>
        </BentoCard>

        <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
          <BentoCard techCode="CTRL // 01">
            <CardHeader>
              <CardTitle>Buttons &amp; Badges</CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col gap-4">
              <div className="flex flex-wrap gap-2">
                <Button variant="default">Default</Button>
                <Button variant="glass">Glass</Button>
                <Button variant="pill" data-active="true">
                  Active Pill
                </Button>
                <Button variant="pill">Pill</Button>
                <Button variant="outline">Outline</Button>
                <Button variant="ghost">Ghost</Button>
                <Button variant="success">Approve</Button>
                <Button variant="destructive">Stop</Button>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="glass">Glass Badge</Badge>
                <Badge variant="pixel">UNIT // 01</Badge>
                <Badge variant="status" tone="accent" pulsing>
                  RUNNING
                </Badge>
                <Badge variant="status" tone="success" dot>
                  READY
                </Badge>
                <Badge variant="status" tone="warning" pulsing>
                  HITL
                </Badge>
                <Badge variant="status" tone="danger" dot>
                  FAILED
                </Badge>
              </div>
              <div className="flex flex-col gap-2 pt-1">
                <PixelMeter label="LOGIC" value={9} showValue />
                <PixelMeter label="SPEED" value={7} showValue />
              </div>
            </CardContent>
          </BentoCard>

          <BentoCard techCode="FORM // 02">
            <CardHeader>
              <CardTitle>Inputs, Select &amp; Pill Tabs</CardTitle>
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
                    <Select value={effort} onValueChange={setEffort}>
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
