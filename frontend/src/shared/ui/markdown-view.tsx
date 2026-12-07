import type { ReactNode } from "react";
import { cn } from "../lib/cn";

function renderInline(text: string): ReactNode[] {
	const nodes: ReactNode[] = [];
	const pattern = /(`[^`]+`|\*\*[^*]+\*\*|\*[^*\n]+\*)/g;
	let lastIndex = 0;
	let match: RegExpExecArray | null;
	let keyIdx = 0;

	while ((match = pattern.exec(text)) !== null) {
		if (match.index > lastIndex) {
			nodes.push(text.slice(lastIndex, match.index));
		}
		const token = match[0];
		if (token.startsWith("`") && token.endsWith("`")) {
			nodes.push(
				<code
					key={keyIdx++}
					className="rounded-md border border-border/70 bg-secondary/80 px-1.5 py-0.5 font-mono text-[0.9em] text-foreground"
				>
					{token.slice(1, -1)}
				</code>,
			);
		} else if (token.startsWith("**") && token.endsWith("**")) {
			nodes.push(
				<strong key={keyIdx++} className="font-semibold text-foreground">
					{token.slice(2, -2)}
				</strong>,
			);
		} else if (token.startsWith("*") && token.endsWith("*")) {
			nodes.push(<em key={keyIdx++}>{token.slice(1, -1)}</em>);
		} else {
			nodes.push(token);
		}
		lastIndex = match.index + token.length;
	}

	if (lastIndex < text.length) {
		nodes.push(text.slice(lastIndex));
	}

	return nodes;
}

const HEADING_RE = /^(#{1,6})\s+(.*)$/;
const HR_RE = /^\s*([-*_])\1{2,}\s*$/;
const UL_RE = /^\s*[-*+]\s+(.*)$/;
const OL_RE = /^\s*\d+\.\s+(.*)$/;

function isSpecialLine(line: string): boolean {
	if (!line.trim()) return true;
	const trimmedStart = line.trimStart();
	if (trimmedStart.startsWith("```")) return true;
	if (trimmedStart.startsWith(">")) return true;
	if (HR_RE.test(line)) return true;
	if (HEADING_RE.test(line)) return true;
	if (UL_RE.test(line)) return true;
	if (OL_RE.test(line)) return true;
	return false;
}

export function MarkdownView({ content, className }: { content: string; className?: string }) {
	const lines = content.replace(/\r\n/g, "\n").split("\n");
	const blocks: ReactNode[] = [];
	let i = 0;
	let key = 0;

	while (i < lines.length) {
		const line = lines[i]!;

		if (line.trimStart().startsWith("```")) {
			const lang = line.trimStart().slice(3).trim();
			const codeLines: string[] = [];
			i += 1;
			while (i < lines.length && !lines[i]!.trimStart().startsWith("```")) {
				codeLines.push(lines[i]!);
				i += 1;
			}
			if (i < lines.length) i += 1;
			blocks.push(
				<div
					key={key++}
					className="overflow-hidden rounded-xl border border-border/80 bg-secondary/50 dark:bg-background/70"
				>
					{lang && (
						<div className="border-b border-border/60 bg-secondary/70 px-3 py-1 font-pixel text-[10px] tracking-[0.08em] text-muted-foreground uppercase">
							{lang}
						</div>
					)}
					<pre className="m-0 overflow-x-auto p-3 font-mono text-[11.5px] leading-relaxed text-foreground">
						{codeLines.join("\n")}
					</pre>
				</div>,
			);
			continue;
		}

		if (!line.trim()) {
			i += 1;
			continue;
		}

		if (HR_RE.test(line)) {
			blocks.push(<hr key={key++} className="my-2 border-0 border-t border-border/70" />);
			i += 1;
			continue;
		}

		const headingMatch = line.match(HEADING_RE);
		if (headingMatch) {
			const level = headingMatch[1]!.length;
			const text = headingMatch[2]!.trim();
			if (text) {
				if (level === 1) {
					blocks.push(
						<h1
							key={key++}
							className="mt-2 mb-1 border-b border-border/60 pb-1 text-base font-semibold tracking-tight text-foreground"
						>
							{renderInline(text)}
						</h1>,
					);
				} else if (level === 2) {
					blocks.push(
						<h2 key={key++} className="mt-2 mb-0.5 text-sm font-semibold tracking-tight text-foreground">
							{renderInline(text)}
						</h2>,
					);
				} else if (level === 3) {
					blocks.push(
						<h3 key={key++} className="mt-1.5 text-[13px] font-semibold text-foreground">
							{renderInline(text)}
						</h3>,
					);
				} else {
					blocks.push(
						<h4 key={key++} className="mt-1 text-xs font-semibold text-muted-foreground">
							{renderInline(text)}
						</h4>,
					);
				}
			}
			i += 1;
			continue;
		}

		if (line.trimStart().startsWith(">")) {
			const quoteLines: string[] = [];
			while (i < lines.length && lines[i]!.trimStart().startsWith(">")) {
				quoteLines.push(lines[i]!.trimStart().replace(/^>\s?/, ""));
				i += 1;
			}
			blocks.push(
				<blockquote
					key={key++}
					className="m-0 rounded-r-xl border-l-2 border-[var(--model-accent)] bg-secondary/45 px-3 py-1.5 whitespace-pre-wrap text-muted-foreground"
				>
					{renderInline(quoteLines.join("\n"))}
				</blockquote>,
			);
			continue;
		}

		if (UL_RE.test(line)) {
			const items: string[] = [];
			while (i < lines.length) {
				const m = lines[i]!.match(UL_RE);
				if (!m) break;
				items.push(m[1]!);
				i += 1;
			}
			blocks.push(
				<ul key={key++} className="m-0 flex list-disc flex-col gap-1 pl-5">
					{items.map((item, idx) => (
						<li key={idx}>{renderInline(item)}</li>
					))}
				</ul>,
			);
			continue;
		}

		if (OL_RE.test(line)) {
			const items: string[] = [];
			while (i < lines.length) {
				const m = lines[i]!.match(OL_RE);
				if (!m) break;
				items.push(m[1]!);
				i += 1;
			}
			blocks.push(
				<ol key={key++} className="m-0 flex list-decimal flex-col gap-1 pl-5">
					{items.map((item, idx) => (
						<li key={idx}>{renderInline(item)}</li>
					))}
				</ol>,
			);
			continue;
		}

		const paraLines: string[] = [line];
		i += 1;
		while (i < lines.length && !isSpecialLine(lines[i]!)) {
			paraLines.push(lines[i]!);
			i += 1;
		}
		blocks.push(
			<p key={key++} className="m-0 whitespace-pre-wrap">
				{renderInline(paraLines.join("\n"))}
			</p>,
		);
	}

	return (
		<div className={cn("flex flex-col gap-2 text-[13px] leading-relaxed text-foreground break-words", className)}>
			{blocks}
		</div>
	);
}
