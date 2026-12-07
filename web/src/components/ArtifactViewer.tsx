import { ArrowRight, CheckCircle2, FileCode2, FileText, XCircle } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import type { ModeConfig } from '../../../core/modes';
import type { RunRecord } from '../../../core/types';
import type { RunArtifactsResponse } from '../api/client';

type ArtifactTabId =
  | 'diff'
  | 'research'
  | 'design'
  | 'plan'
  | 'review'
  | 'audit'
  | 'summary'
  | 'profile';

export interface ArtifactViewerProps {
  run: RunRecord;
  mode?: ModeConfig;
  artifacts: RunArtifactsResponse;
  onHandoff: () => Promise<void>;
  handoffBusy: boolean;
}

function renderDiff(diff: string) {
  const lines = diff.split('\n');
  return (
    <div className="diff-view">
      {lines.map((line, idx) => {
        let cls = 'diff-line';
        if (line.startsWith('+++') || line.startsWith('---') || line.startsWith('diff --git')) {
          cls += ' meta';
        } else if (line.startsWith('@@')) {
          cls += ' hunk';
        } else if (line.startsWith('+')) {
          cls += ' add';
        } else if (line.startsWith('-')) {
          cls += ' del';
        }
        return (
          <div key={idx} className={cls}>
            {line || ' '}
          </div>
        );
      })}
    </div>
  );
}

export function ArtifactViewer({
  run,
  mode,
  artifacts,
  onHandoff,
  handoffBusy,
}: ArtifactViewerProps) {
  const availableTabs = useMemo(() => {
    const tabs: Array<{ id: ArtifactTabId; label: string }> = [];
    if (artifacts.diff) tabs.push({ id: 'diff', label: 'git diff' });
    if (artifacts.researchMd) tabs.push({ id: 'research', label: 'research.md' });
    if (artifacts.designMd) tabs.push({ id: 'design', label: 'design.md' });
    if (artifacts.plan) tabs.push({ id: 'plan', label: 'plan.json' });
    if (artifacts.review) tabs.push({ id: 'review', label: 'review.json' });
    if (artifacts.auditMd) tabs.push({ id: 'audit', label: 'audit.md' });
    if (artifacts.summaryMd) tabs.push({ id: 'summary', label: 'summary.md' });
    if (artifacts.repoProfile) tabs.push({ id: 'profile', label: 'repo-profile.json' });
    return tabs;
  }, [artifacts]);

  const [activeTab, setActiveTab] = useState<ArtifactTabId | null>(null);

  useEffect(() => {
    if (availableTabs.length === 0) {
      setActiveTab(null);
      return;
    }
    if (!activeTab || !availableTabs.some((t) => t.id === activeTab)) {
      setActiveTab(availableTabs[0]!.id);
    }
  }, [availableTabs, activeTab]);

  const canHandoff =
    Boolean(mode?.handoff) &&
    (run.status === 'ready' || run.status === 'done') &&
    (run.mode !== 'design' || artifacts.plan?.status === 'ready');

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 8,
          flexWrap: 'wrap',
        }}
      >
        <div className="artifact-tabs">
          {availableTabs.map((t) => (
            <button
              key={t.id}
              type="button"
              className={`artifact-tab ${activeTab === t.id ? 'active' : ''}`}
              onClick={() => setActiveTab(t.id)}
            >
              {t.id === 'diff' ? <FileCode2 size={12} style={{ marginRight: 4 }} /> : null}
              {t.label}
            </button>
          ))}
        </div>

        {canHandoff && mode?.handoff && (
          <button
            type="button"
            className="btn btn-primary btn-sm"
            disabled={handoffBusy}
            onClick={() => void onHandoff()}
          >
            <span>{handoffBusy ? 'Передача...' : mode.handoff.label}</span>
            <ArrowRight size={13} />
          </button>
        )}
      </div>

      {availableTabs.length === 0 ? (
        <div
          style={{
            padding: 20,
            borderRadius: 'var(--radius-md)',
            border: '1px dashed var(--border)',
            color: 'var(--text-muted)',
            textAlign: 'center',
            fontSize: 13,
          }}
        >
          <FileText size={20} style={{ marginBottom: 6, opacity: 0.6 }} />
          <div>
            {run.cleanedAt
              ? 'Временные артефакты очищены после завершения задачи («Готово»).'
              : 'Артефакты появятся по мере завершения этапов.'}
          </div>
        </div>
      ) : activeTab === 'diff' && artifacts.diff ? (
        renderDiff(artifacts.diff)
      ) : activeTab === 'research' && artifacts.researchMd ? (
        <pre className="code-pre" style={{ fontFamily: 'var(--font-sans)', fontSize: 13 }}>
          {artifacts.researchMd}
        </pre>
      ) : activeTab === 'design' && artifacts.designMd ? (
        <pre className="code-pre" style={{ fontFamily: 'var(--font-sans)', fontSize: 13 }}>
          {artifacts.designMd}
        </pre>
      ) : activeTab === 'audit' && artifacts.auditMd ? (
        <pre className="code-pre" style={{ fontFamily: 'var(--font-sans)', fontSize: 13 }}>
          {artifacts.auditMd}
        </pre>
      ) : activeTab === 'summary' && artifacts.summaryMd ? (
        <pre className="code-pre" style={{ fontFamily: 'var(--font-sans)', fontSize: 13 }}>
          {artifacts.summaryMd}
        </pre>
      ) : activeTab === 'plan' && artifacts.plan ? (
        <pre className="code-pre">{JSON.stringify(artifacts.plan, null, 2)}</pre>
      ) : activeTab === 'profile' && artifacts.repoProfile ? (
        <pre className="code-pre">{JSON.stringify(artifacts.repoProfile, null, 2)}</pre>
      ) : activeTab === 'review' && artifacts.review ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span className={`badge ${artifacts.review.approved ? 'badge-ready' : 'badge-failed'}`}>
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
            <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>Замечаний не найдено.</div>
          ) : (
            artifacts.review.issues.map((issue, idx) => (
              <div key={idx} className="review-issue">
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span
                    className={`badge ${
                      issue.severity === 'blocker'
                        ? 'badge-failed'
                        : issue.severity === 'major'
                          ? 'badge-hitl'
                          : 'badge-stopped'
                    }`}
                  >
                    {issue.severity}
                  </span>
                  {issue.file && (
                    <span className="mono" style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                      {issue.file}
                      {issue.line ? `:${issue.line}` : ''}
                    </span>
                  )}
                </div>
                <div style={{ fontSize: 13 }}>{issue.message}</div>
                {issue.suggestion && (
                  <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                    Рекомендация: {issue.suggestion}
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      ) : null}
    </div>
  );
}
