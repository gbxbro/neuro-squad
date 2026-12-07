import { ArrowRight, Check, CheckCircle2, Copy, FileCode2, FileText, XCircle } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import type { ModeConfig, RunArtifactsResponse, RunRecord } from "../../shared/api/contracts";
import { MarkdownView } from "../../shared/ui/markdown-view";

type ArtifactTabId = "diff" | "research" | "design" | "plan" | "review" | "audit" | "summary" | "profile";

export interface ArtifactViewerProps {
  run: RunRecord;
  mode?: ModeConfig;
  artifacts: RunArtifactsResponse;
  onHandoff: () => Promise<void>;
  handoffBusy: boolean;
}

function renderDiff(diff: string) {
  const lines = diff.split("\n");
  return (
    <div className="diff-view">
      {lines.map((line, idx) => {
        let cls = "diff-line";
        if (line.startsWith("+++") || line.startsWith("---") || line.startsWith("diff --git")) {
          cls += " meta";
        } else if (line.startsWith("@@")) {
          cls += " hunk";
        } else if (line.startsWith("+")) {
          cls += " add";
        } else if (line.startsWith("-")) {
          cls += " del";
        }
        return (
          <div key={idx} className={cls}>
            {line || " "}
          </div>
        );
      })}
    </div>
  );
}

export function ArtifactViewer({ run, mode, artifacts, onHandoff, handoffBusy }: ArtifactViewerProps) {
  const availableTabs = useMemo(() => {
    const tabs: Array<{ id: ArtifactTabId; label: string }> = [];
    if (artifacts.diff) tabs.push({ id: "diff", label: "git diff" });
    if (artifacts.researchMd) tabs.push({ id: "research", label: "Отчёт (research.md)" });
    if (artifacts.designMd) tabs.push({ id: "design", label: "Дизайн (design.md)" });
    if (artifacts.auditMd) tabs.push({ id: "audit", label: "Аудит (audit.md)" });
    if (artifacts.summaryMd) tabs.push({ id: "summary", label: "Итог (summary.md)" });
    if (artifacts.plan) tabs.push({ id: "plan", label: "План (plan.json)" });
    if (artifacts.review) tabs.push({ id: "review", label: "Ревью (review.json)" });
    if (artifacts.repoProfile) tabs.push({ id: "profile", label: "Профиль репо" });
    return tabs;
  }, [artifacts]);

  const [activeTab, setActiveTab] = useState<ArtifactTabId | null>(null);
  const [copied, setCopied] = useState(false);
  const prevTopTabRef = useRef<ArtifactTabId | null>(null);
  const prevRunIdRef = useRef<string>(run.id);

  useEffect(() => {
    const topTab = availableTabs[0]?.id ?? null;

    if (prevRunIdRef.current !== run.id) {
      prevRunIdRef.current = run.id;
      prevTopTabRef.current = topTab;
      setActiveTab(topTab);
      return;
    }

    if (availableTabs.length === 0) {
      prevTopTabRef.current = null;
      setActiveTab(null);
      return;
    }

    const topTabChangedToPrimary = topTab !== null && topTab !== prevTopTabRef.current && topTab !== "profile";
    prevTopTabRef.current = topTab;

    if (!activeTab || !availableTabs.some((t) => t.id === activeTab) || topTabChangedToPrimary) {
      setActiveTab(topTab);
    }
  }, [availableTabs, activeTab, run.id]);

  const activeCopyText = useMemo(() => {
    if (activeTab === "diff") return artifacts.diff ?? "";
    if (activeTab === "research") return artifacts.researchMd ?? "";
    if (activeTab === "design") return artifacts.designMd ?? "";
    if (activeTab === "audit") return artifacts.auditMd ?? "";
    if (activeTab === "summary") return artifacts.summaryMd ?? "";
    if (activeTab === "plan" && artifacts.plan) return JSON.stringify(artifacts.plan, null, 2);
    if (activeTab === "review" && artifacts.review) return JSON.stringify(artifacts.review, null, 2);
    if (activeTab === "profile" && artifacts.repoProfile) return JSON.stringify(artifacts.repoProfile, null, 2);
    return "";
  }, [activeTab, artifacts]);

  const handleCopy = async () => {
    if (!activeCopyText) return;
    try {
      await navigator.clipboard.writeText(activeCopyText);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const canHandoff =
    Boolean(mode?.handoff) &&
    (run.status === "ready" || run.status === "done") &&
    (run.mode !== "design" || artifacts.plan?.status === "ready");

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 8,
          flexWrap: "wrap",
        }}
      >
        <div className="artifact-tabs">
          {availableTabs.map((t) => (
            <button
              key={t.id}
              type="button"
              className={`artifact-tab ${activeTab === t.id ? "active" : ""}`}
              onClick={() => setActiveTab(t.id)}
            >
              {t.id === "diff" ? <FileCode2 size={12} style={{ marginRight: 4 }} /> : null}
              {t.label}
            </button>
          ))}
        </div>

        <div style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
          {activeCopyText && (
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => void handleCopy()}
              title="Скопировать содержимое артефакта"
            >
              {copied ? <Check size={12} color="#86efac" /> : <Copy size={12} />}
              <span>{copied ? "Скопировано" : "Копировать"}</span>
            </button>
          )}

          {canHandoff && mode?.handoff && (
            <button type="button" className="btn btn-primary btn-sm" disabled={handoffBusy} onClick={() => void onHandoff()}>
              <span>{handoffBusy ? "Передача..." : mode.handoff.label}</span>
              <ArrowRight size={13} />
            </button>
          )}
        </div>
      </div>

      {availableTabs.length === 0 ? (
        <div
          style={{
            padding: 20,
            borderRadius: "var(--radius-md)",
            border: "1px dashed var(--border)",
            color: "var(--text-muted)",
            textAlign: "center",
            fontSize: 13,
          }}
        >
          <FileText size={20} style={{ marginBottom: 6, opacity: 0.6 }} />
          <div>
            {run.cleanedAt
              ? "Временные артефакты очищены после завершения задачи («Готово»)."
              : "Артефакты появятся по мере завершения этапов."}
          </div>
        </div>
      ) : activeTab === "diff" && artifacts.diff ? (
        renderDiff(artifacts.diff)
      ) : activeTab === "research" && artifacts.researchMd ? (
        <div className="artifact-markdown-card">
          <MarkdownView content={artifacts.researchMd} />
        </div>
      ) : activeTab === "design" && artifacts.designMd ? (
        <div className="artifact-markdown-card">
          <MarkdownView content={artifacts.designMd} />
        </div>
      ) : activeTab === "audit" && artifacts.auditMd ? (
        <div className="artifact-markdown-card">
          <MarkdownView content={artifacts.auditMd} />
        </div>
      ) : activeTab === "summary" && artifacts.summaryMd ? (
        <div className="artifact-markdown-card">
          <MarkdownView content={artifacts.summaryMd} />
        </div>
      ) : activeTab === "plan" && artifacts.plan ? (
        <pre className="code-pre">{JSON.stringify(artifacts.plan, null, 2)}</pre>
      ) : activeTab === "profile" && artifacts.repoProfile ? (
        <pre className="code-pre">{JSON.stringify(artifacts.repoProfile, null, 2)}</pre>
      ) : activeTab === "review" && artifacts.review ? (
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <span className={`badge ${artifacts.review.approved ? "badge-ready" : "badge-failed"}`}>
              {artifacts.review.approved ? (
                <>
                  <CheckCircle2 size={12} /> Approved
                </>
              ) : (
                <>
                  <XCircle size={12} /> Changes Requested
                </>
              )}
            </span>
            <span style={{ fontSize: 13 }}>{artifacts.review.summary}</span>
          </div>

          {artifacts.review.issues.length === 0 ? (
            <div style={{ fontSize: 12, color: "var(--text-muted)" }}>Замечаний не найдено.</div>
          ) : (
            artifacts.review.issues.map((issue, idx) => (
              <div key={idx} className="review-issue">
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <span
                    className={`badge ${
                      issue.severity === "blocker" ? "badge-failed" : issue.severity === "major" ? "badge-hitl" : "badge-stopped"
                    }`}
                  >
                    {issue.severity}
                  </span>
                  {issue.file && (
                    <span className="mono" style={{ fontSize: 12, color: "var(--text-secondary)" }}>
                      {issue.file}
                      {issue.line ? `:${issue.line}` : ""}
                    </span>
                  )}
                </div>
                <div style={{ fontSize: 13 }}>{issue.message}</div>
                {issue.suggestion && (
                  <div style={{ fontSize: 12, color: "var(--text-secondary)" }}>Рекомендация: {issue.suggestion}</div>
                )}
              </div>
            ))
          )}
        </div>
      ) : null}
    </div>
  );
}
