import { Check, MessageSquare, RotateCcw, ShieldAlert } from "lucide-react";
import { useEffect, useState } from "react";
import type { ApproveRunPayload, Plan } from "../../shared/api/contracts";
import { BentoCard, Button, Input, Textarea } from "../../shared/ui";

export interface HitlApprovalPanelProps {
	plan: Plan;
	busy: boolean;
	onSubmit: (payload: ApproveRunPayload) => Promise<void>;
}

export function HitlApprovalPanel({ plan, busy, onSubmit }: HitlApprovalPanelProps) {
	const [planJsonText, setPlanJsonText] = useState(() => JSON.stringify(plan, null, 2));
	const [feedback, setFeedback] = useState("");
	const [answers, setAnswers] = useState<Record<string, string>>({});
	const [parseError, setParseError] = useState<string | null>(null);

	useEffect(() => {
		setPlanJsonText(JSON.stringify(plan, null, 2));
		setFeedback("");
		setAnswers({});
		setParseError(null);
	}, [plan]);

	if (plan.status === "needs_clarification") {
		const handleSendAnswers = async () => {
			await onSubmit({
				action: "revise",
				answers,
				feedback: feedback.trim() || undefined,
			});
		};

		return (
			<BentoCard techCode="HITL // CLARIFY" className="border-amber-500/45 bg-amber-500/6 p-4">
				<div className="flex flex-col gap-3">
					<div className="flex items-center gap-2 text-sm font-semibold text-amber-700 dark:text-amber-300">
						<MessageSquare className="size-4" />
						<span>Планировщику нужны уточнения</span>
					</div>

					<div className="text-[13px] text-muted-foreground">{plan.summary}</div>

					<div className="flex flex-col gap-2.5">
						{plan.questions.map((q, idx) => (
							<div key={q.id} className="flex flex-col gap-2 rounded-2xl border border-border/75 bg-card/85 p-3">
								<strong className="text-[13px] font-medium text-foreground">
									{idx + 1}. {q.question}
								</strong>
								{q.context && <span className="text-xs text-muted-foreground">{q.context}</span>}
								{q.options && q.options.length > 0 && (
									<div className="flex flex-wrap gap-1.5">
										{q.options.map((opt) => (
											<Button
												key={opt}
												variant="pill"
												size="xs"
												data-active={answers[q.id] === opt}
												onClick={() => setAnswers((prev) => ({ ...prev, [q.id]: opt }))}
											>
												{opt}
											</Button>
										))}
									</div>
								)}
								<Input
									placeholder="Ваш ответ..."
									value={answers[q.id] ?? ""}
									onChange={(e) => setAnswers((prev) => ({ ...prev, [q.id]: e.target.value }))}
								/>
							</div>
						))}
					</div>

					<Textarea
						placeholder="Дополнительный комментарий (необязательно)..."
						value={feedback}
						onChange={(e) => setFeedback(e.target.value)}
						rows={2}
					/>

					<div className="flex justify-end">
						<Button disabled={busy} onClick={() => void handleSendAnswers()}>
							<RotateCcw className="size-3.5" />
							{busy ? "Отправка..." : "Отправить ответы планировщику"}
						</Button>
					</div>
				</div>
			</BentoCard>
		);
	}

	const handleApprove = async () => {
		setParseError(null);
		let parsed: Plan;
		try {
			parsed = JSON.parse(planJsonText) as Plan;
		} catch (err) {
			setParseError(err instanceof Error ? `Ошибка JSON: ${err.message}` : "Некорректный JSON");
			return;
		}

		await onSubmit({
			action: "approve",
			plan: parsed,
		});
	};

	const handleRevise = async () => {
		if (!feedback.trim()) {
			setParseError("Введите комментарий, что нужно изменить в плане.");
			return;
		}
		setParseError(null);
		await onSubmit({
			action: "revise",
			feedback: feedback.trim(),
		});
	};

	return (
		<BentoCard techCode="HITL // GATE" className="border-amber-500/45 bg-amber-500/6 p-4">
			<div className="flex flex-col gap-3">
				<div className="flex items-center gap-2 text-sm font-semibold text-amber-700 dark:text-amber-300">
					<ShieldAlert className="size-4" />
					<span>HITL: Утвердите или отредактируйте plan.json</span>
				</div>

				{parseError && (
					<div className="rounded-xl border border-destructive/40 bg-destructive/12 px-3 py-2 text-xs text-destructive dark:text-red-200">
						{parseError}
					</div>
				)}

				<div className="text-[13px] text-foreground">{plan.summary}</div>

				<div className="flex flex-col gap-1.5">
					<label className="text-xs font-medium text-muted-foreground" htmlFor="hitl-plan-editor">
						Редактируемый plan.json ({plan.steps.length} шагов)
					</label>
					<Textarea
						id="hitl-plan-editor"
						className="min-h-[220px] font-mono text-xs"
						value={planJsonText}
						onChange={(e) => setPlanJsonText(e.target.value)}
					/>
				</div>

				<div className="flex flex-col gap-1.5">
					<label className="text-xs font-medium text-muted-foreground" htmlFor="hitl-feedback">
						Комментарий для переделки (если план нужно пересмотреть)
					</label>
					<Textarea
						id="hitl-feedback"
						className="min-h-[68px]"
						placeholder="Например: добавь обработку пустого списка и покрой это юнит-тестом..."
						value={feedback}
						onChange={(e) => setFeedback(e.target.value)}
					/>
				</div>

				<div className="flex flex-wrap justify-end gap-2">
					<Button variant="glass" disabled={busy} onClick={() => void handleRevise()}>
						<RotateCcw className="size-3.5" />
						Переделать с комментарием
					</Button>
					<Button disabled={busy} onClick={() => void handleApprove()}>
						<Check className="size-3.5" />
						{busy ? "Запуск..." : "Утвердить"}
					</Button>
				</div>
			</div>
		</BentoCard>
	);
}
