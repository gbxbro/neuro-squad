import { Check, ChevronDown, Cpu } from "lucide-react";
import { type ReactNode, useEffect, useMemo, useState } from "react";
import { CHARACTER_PLACEHOLDER_IMAGE } from "../lib/assets";
import { cn } from "../lib/cn";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "./command";
import { PixelMeter } from "./pixel-meter";
import { Popover, PopoverContent, PopoverTrigger } from "./popover";

export interface ModelOption {
  id: string;
  name: string;
  code: string;
  role: string;
  provider: string;
  pricing?: string;
  characterImage: string;
  accentColor?: string;
  stats?: {
    reasoning: number;
    speed: number;
    context: string;
  };
}

export interface ModelSelectEmptyOption {
  value: string;
  label: string;
  description?: string;
}

export interface ModelSelectProps {
  options: readonly ModelOption[];
  value?: string;
  onChange: (modelId: string) => void;
  placeholder?: string;
  searchPlaceholder?: string;
  emptyText?: string;
  emptyOption?: ModelSelectEmptyOption;
  previewSide?: "right" | "left";
  trigger?: ReactNode;
  disabled?: boolean;
  size?: "sm" | "default";
  align?: "start" | "center" | "end";
  id?: string;
  ariaLabel?: string;
  className?: string;
}

const EMPTY_CMD_VALUE = "__model_select_empty__";

export function ModelSelect({
  options,
  value,
  onChange,
  placeholder = "Выберите модель...",
  searchPlaceholder = "Поиск модели или провайдера...",
  emptyText = "Модели не найдены",
  emptyOption,
  previewSide = "right",
  trigger,
  disabled = false,
  size = "default",
  align = "start",
  id,
  ariaLabel,
  className,
}: ModelSelectProps) {
  const [open, setOpen] = useState(false);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [commandValue, setCommandValue] = useState<string>("");

  const optionByLowerId = useMemo(() => {
    const map = new Map<string, ModelOption>();
    for (const opt of options) {
      map.set(opt.id.toLowerCase(), opt);
    }
    return map;
  }, [options]);

  const selectedModel = useMemo(
    () => (value ? options.find((opt) => opt.id === value) ?? null : null),
    [options, value],
  );

  const activeModel = useMemo(() => {
    if (hoveredId) {
      const hovered = options.find((opt) => opt.id === hoveredId);
      if (hovered) return hovered;
    }
    return selectedModel ?? options[0] ?? null;
  }, [hoveredId, options, selectedModel]);

  useEffect(() => {
    if (!open) return;
    const initialModel = selectedModel ?? options[0] ?? null;
    setHoveredId(initialModel?.id ?? null);
    setCommandValue(
      selectedModel
        ? selectedModel.id
        : emptyOption && value === emptyOption.value
          ? EMPTY_CMD_VALUE
          : (initialModel?.id ?? ""),
    );
  }, [open, selectedModel, options, emptyOption, value]);

  const handleCommandValueChange = (nextVal: string) => {
    setCommandValue(nextVal);
    if (nextVal === EMPTY_CMD_VALUE) {
      setHoveredId(selectedModel?.id ?? options[0]?.id ?? null);
      return;
    }
    const matched = optionByLowerId.get(nextVal.toLowerCase());
    if (matched) {
      setHoveredId(matched.id);
    }
  };

  const handleSelectModel = (modelId: string) => {
    onChange(modelId);
    setOpen(false);
  };

  const previewAccent = activeModel?.accentColor ?? "var(--model-accent)";
  const previewSlideClass = previewSide === "left" ? "slide-in-from-right-3" : "slide-in-from-left-3";

  const triggerLabel = selectedModel
    ? selectedModel.name
    : emptyOption && value === emptyOption.value
      ? emptyOption.label
      : placeholder;

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        {trigger ?? (
          <button
            id={id}
            type="button"
            role="combobox"
            aria-expanded={open}
            aria-label={ariaLabel}
            disabled={disabled}
            data-slot="model-select-trigger"
            className={cn(
              "group flex w-full min-w-0 items-center justify-between gap-2 rounded-xl surface-glass text-left text-foreground transition-all duration-150 outline-none select-none",
              "hover:bg-card/90 dark:hover:bg-card/85",
              "focus-visible:border-[var(--model-accent)] focus-visible:ring-2 focus-visible:ring-[var(--model-accent)]/35",
              "disabled:cursor-not-allowed disabled:opacity-50",
              size === "sm" ? "h-8 px-2.5 text-xs" : "h-9 px-3 text-[13px]",
              className,
            )}
          >
            <span className="flex min-w-0 items-center gap-2">
              {selectedModel ? (
                <img
                  src={selectedModel.characterImage || CHARACTER_PLACEHOLDER_IMAGE}
                  alt=""
                  aria-hidden="true"
                  className={cn(
                    "shrink-0 rounded-md border border-border/70 object-cover object-top",
                    size === "sm" ? "h-5 w-5" : "h-5.5 w-5.5",
                  )}
                />
              ) : (
                <Cpu className="size-3.5 shrink-0 text-muted-foreground" />
              )}
              <span className={cn("truncate", !selectedModel && !emptyOption && "text-muted-foreground")}>
                {triggerLabel}
              </span>
            </span>
            <ChevronDown className="size-3.5 shrink-0 text-muted-foreground transition-transform duration-150 group-data-[state=open]:rotate-180" />
          </button>
        )}
      </PopoverTrigger>

      <PopoverContent
        unstyled
        align={align}
        sideOffset={8}
        collisionPadding={16}
        className="w-auto max-w-[calc(100vw-2rem)]"
      >
        <div
          className={cn(
            "flex items-start gap-3",
            previewSide === "left" ? "flex-row-reverse" : "flex-row",
          )}
        >
          {/* Left: Model List */}
          <div
            className="w-[300px] sm:w-[330px] overflow-hidden rounded-[20px] surface-glass shadow-[0_20px_48px_-16px_rgba(17,19,23,0.3)] dark:shadow-[0_24px_56px_-14px_rgba(0,0,0,0.8)]"
            onMouseLeave={() => setHoveredId(selectedModel?.id ?? options[0]?.id ?? null)}
          >
            <Command value={commandValue} onValueChange={handleCommandValueChange}>
              <CommandInput placeholder={searchPlaceholder} />
              <CommandList className="max-h-[312px]">
                <CommandEmpty>{emptyText}</CommandEmpty>
                <CommandGroup>
                  {emptyOption && (
                    <CommandItem
                      value={EMPTY_CMD_VALUE}
                      keywords={[emptyOption.label, emptyOption.description ?? "default"]}
                      onMouseEnter={() => {
                        setCommandValue(EMPTY_CMD_VALUE);
                        setHoveredId(selectedModel?.id ?? options[0]?.id ?? null);
                      }}
                      onFocus={() => setHoveredId(selectedModel?.id ?? options[0]?.id ?? null)}
                      onSelect={() => handleSelectModel(emptyOption.value)}
                      className="mb-1 border border-dashed border-border/70 py-2"
                    >
                      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                        <span className="truncate font-medium text-foreground">{emptyOption.label}</span>
                        {emptyOption.description && (
                          <span className="truncate text-[11px] text-muted-foreground">{emptyOption.description}</span>
                        )}
                      </div>
                      {value === emptyOption.value && <Check className="size-3.5 shrink-0 text-[var(--model-accent)]" />}
                    </CommandItem>
                  )}

                  {options.map((opt) => {
                    const isSelected = value === opt.id;
                    const isHighlighted = activeModel?.id === opt.id;
                    return (
                      <CommandItem
                        key={opt.id}
                        value={opt.id}
                        keywords={[opt.name, opt.code, opt.role, opt.provider, opt.pricing ?? ""]}
                        onMouseEnter={() => {
                          setCommandValue(opt.id);
                          setHoveredId(opt.id);
                        }}
                        onFocus={() => setHoveredId(opt.id)}
                        onSelect={() => handleSelectModel(opt.id)}
                        className={cn(
                          "gap-2.5 py-2",
                          isSelected && "bg-accent/65",
                          isHighlighted && "ring-1 ring-[var(--model-accent)]/35",
                        )}
                      >
                        <img
                          src={opt.characterImage || CHARACTER_PLACEHOLDER_IMAGE}
                          alt=""
                          aria-hidden="true"
                          className="h-7 w-7 shrink-0 rounded-lg border border-border/75 object-cover object-top"
                        />

                        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                          <div className="flex items-center gap-1.5">
                            <span className="truncate text-xs font-medium text-foreground">{opt.name}</span>
                          </div>
                          <div className="flex items-center gap-1.5 text-[10px] text-muted-foreground">
                            <span className="font-pixel tracking-[0.06em] uppercase">{opt.code}</span>
                            <span aria-hidden="true">·</span>
                            <span className="truncate font-mono">{opt.provider}</span>
                            {opt.pricing && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="shrink-0 font-mono tabular-nums">{opt.pricing}</span>
                              </>
                            )}
                          </div>
                        </div>

                        {isSelected && <Check className="size-3.5 shrink-0 text-[var(--model-accent)]" />}
                      </CommandItem>
                    );
                  })}
                </CommandGroup>
              </CommandList>
            </Command>
          </div>

          {/* Right (or Left): Character Preview Panel */}
          {activeModel && (
            <aside
              aria-hidden="true"
              data-slot="model-select-preview"
              className={cn(
                "pointer-events-none relative hidden h-[360px] w-[260px] shrink-0 flex-col overflow-hidden rounded-[20px] surface-glass bg-dot-matrix md:flex",
                "shadow-[0_20px_50px_-16px_rgba(17,19,23,0.32)] dark:shadow-[0_24px_60px_-14px_rgba(0,0,0,0.82)]",
              )}
            >
              {/* Soft bottom radial aura */}
              <div
                className="pointer-events-none absolute inset-0"
                style={{
                  background:
                    "radial-gradient(circle at 50% 88%, color-mix(in srgb, var(--model-accent-soft) 42%, transparent), transparent 68%)",
                }}
              />

              {/* Subtle corner crosshairs */}
              <span className="pointer-events-none absolute top-2.5 left-3 font-mono text-[10px] leading-none text-muted-foreground/45">
                +
              </span>
              <span className="pointer-events-none absolute top-2.5 right-3 font-mono text-[10px] leading-none text-muted-foreground/45">
                +
              </span>

              {/* Top pixel badge */}
              <div className="relative z-10 flex items-center justify-between gap-2 px-3.5 pt-3.5">
                <span className="inline-flex items-center gap-1.5 rounded-md border border-border/75 bg-background/75 px-2 py-0.5 font-pixel text-[10px] tracking-[0.1em] text-foreground uppercase backdrop-blur-md">
                  <span
                    className="h-1.5 w-1.5 rounded-full"
                    style={{ backgroundColor: "var(--model-accent-glow)" }}
                  />
                  {activeModel.code}
                </span>

                {activeModel.stats?.context && (
                  <span className="rounded-md border border-border/60 bg-background/70 px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground tabular-nums backdrop-blur-md">
                    {activeModel.stats.context}
                  </span>
                )}
              </div>

              {/* Animated character artwork */}
              <div
                key={activeModel.id}
                className={cn(
                  "relative z-[1] flex min-h-0 flex-1 items-end justify-center px-3 pt-2 animate-in fade-in-0 duration-200",
                  previewSlideClass,
                )}
              >
                <div className="relative flex h-full w-full items-end justify-center overflow-hidden rounded-xl">
                  <img
                    src={activeModel.characterImage || CHARACTER_PLACEHOLDER_IMAGE}
                    alt={activeModel.name}
                    className="h-full w-full object-contain object-bottom drop-shadow-[0_10px_24px_rgba(17,19,23,0.16)] dark:drop-shadow-[0_12px_28px_rgba(0,0,0,0.6)]"
                  />
                </div>
              </div>

              {/* Bottom compact HUD */}
              <div className="relative z-10 m-2.5 rounded-2xl border border-border/75 bg-background/82 p-3 backdrop-blur-md">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="truncate text-xs font-semibold tracking-tight text-foreground">
                      {activeModel.name}
                    </div>
                    <div className="truncate font-pixel text-[10px] tracking-[0.08em] text-muted-foreground uppercase">
                      {activeModel.role}
                    </div>
                  </div>
                  {activeModel.pricing && (
                    <span className="shrink-0 font-mono text-[10px] text-muted-foreground tabular-nums">
                      {activeModel.pricing}
                    </span>
                  )}
                </div>

                {activeModel.stats && (
                  <div className="mt-2.5 flex flex-col gap-1.5 border-t border-border/60 pt-2">
                    <div className="flex items-center justify-between gap-2">
                      <PixelMeter
                        label="LOGIC"
                        value={activeModel.stats.reasoning}
                        accentColor={previewAccent}
                        className="w-full justify-between"
                      />
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <PixelMeter
                        label="SPEED"
                        value={activeModel.stats.speed}
                        accentColor={previewAccent}
                        className="w-full justify-between"
                      />
                    </div>
                  </div>
                )}
              </div>
            </aside>
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}
