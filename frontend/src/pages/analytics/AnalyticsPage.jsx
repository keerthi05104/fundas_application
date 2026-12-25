import { useCallback, useEffect, useMemo, useState } from 'react';
import { BarChart3, Cpu, Database, GitCompare, Scale } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { analyticsService } from '../../services/analytics/analyticsService.js';
import { extractErrorMessage, formatScore } from '../../utils/formatters.js';
import { ClinicalDisclaimer } from '../../components/common/ClinicalDisclaimer.jsx';
import { StatusBadge } from '../../components/common/StatusBadge.jsx';
import { PageHeader } from '../../components/common/PageHeader.jsx';
import { EmptyState, ErrorAlert, LoadingSkeleton } from '../../components/common/StateFeedback.jsx';

export function AnalyticsPage() {
  const [models, setModels] = useState([]);
  const [datasets, setDatasets] = useState([]);
  const [evaluations, setEvaluations] = useState([]);
  const [comparisons, setComparisons] = useState([]);
  const [fairness, setFairness] = useState([]);
  const [externalOnly, setExternalOnly] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadAnalytics = useCallback(
    async (signal) => {
      setLoading(true);
      setError('');
      try {
        const [mRes, dRes, eRes, cRes, fRes] = await Promise.all([
          analyticsService.listModels(signal),
          analyticsService.listDatasets(signal),
          analyticsService.listEvaluations({ externalOnly }, signal),
          analyticsService.listComparisons(signal),
          analyticsService.listFairnessEvaluations({}, signal),
        ]);
        setModels(mRes);
        setDatasets(dRes);
        setEvaluations(eRes);
        setComparisons(cRes);
        setFairness(fRes);
      } catch (err) {
        if (err.code !== 'REQUEST_CANCELLED') {
          setError(extractErrorMessage(err, 'Failed to load research & analytics metrics'));
        }
      } finally {
        setLoading(false);
      }
    },
    [externalOnly]
  );

  useEffect(() => {
    const controller = new AbortController();
    loadAnalytics(controller.signal);
    return () => controller.abort();
  }, [loadAnalytics]);

  const evalChartData = useMemo(
    () =>
      evaluations.map((ev) => ({
        name: `${ev.model_versions?.version_tag || 'Model'} (${ev.research_datasets?.dataset_key || 'Dataset'})`,
        drMacroF1: ev.dr_macro_f1 !== null ? Number(ev.dr_macro_f1) : 0,
        drQwk: ev.dr_qwk !== null ? Number(ev.dr_qwk) : 0,
        glaucomaRocAuc: ev.glaucoma_roc_auc !== null ? Number(ev.glaucoma_roc_auc) : 0,
      })),
    [evaluations]
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="Research & Model Evaluation Analytics"
        subtitle="Registered models, dataset split isolation, internal/external validation runs, fairness summaries, and version comparisons."
        actions={
          <label
            htmlFor="analytics-external-only"
            className="inline-flex h-9 items-center gap-2 rounded-[9px] border border-[var(--color-border)] bg-white px-3 text-xs font-medium text-[var(--color-text)]"
          >
            <input
              id="analytics-external-only"
              type="checkbox"
              checked={externalOnly}
              onChange={(e) => setExternalOnly(e.target.checked)}
              className="rounded border-[var(--color-border)] accent-[var(--color-secondary)]"
            />
            External Validation Runs Only
          </label>
        }
      />

      <ClinicalDisclaimer title="Research Validation Notice">
        Evaluation metrics reflect recorded retrospective dataset runs only and do not automatically demonstrate prospective real-world clinical performance or fairness parity.
      </ClinicalDisclaimer>

      {error && (
        <ErrorAlert title="Analytics Load Error" message={error} onRetry={() => loadAnalytics()} />
      )}

      {loading ? (
        <LoadingSkeleton rows={6} />
      ) : (
        <>
          {/* Registered AI Models & Foundation Candidates */}
          <section className="ui-surface space-y-4 p-5">
            <div className="flex items-center gap-2">
              <Cpu className="h-4 w-4 text-[var(--color-primary)]" aria-hidden="true" />
              <h2 className="text-sm font-semibold text-[var(--color-text-strong)]">
                Registered Models &amp; Foundation Candidates
              </h2>
            </div>

            {models.length === 0 ? (
              <EmptyState
                icon={Cpu}
                title="No models registered"
                description="Run Supabase seed migrations to populate baseline model metadata."
              />
            ) : (
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                {models.map((m) => (
                  <div
                    key={m.id}
                    className="space-y-2 rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-surface-subtle)] p-4 text-xs"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-semibold text-[var(--color-text-strong)]">{m.display_name}</p>
                        <p className="font-mono text-[11px] text-[var(--color-muted)]">{m.architecture}</p>
                      </div>
                      <StatusBadge tone={m.is_active ? 'success' : 'neutral'}>
                        {m.is_active ? 'Active Baseline' : m.is_foundation_candidate ? 'Candidate (Inactive)' : 'Inactive'}
                      </StatusBadge>
                    </div>
                    {m.description && <p className="leading-relaxed text-[var(--color-muted)]">{m.description}</p>}
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      <StatusBadge tone="info">DR: {m.supports_dr ? `${m.dr_num_classes}-class` : 'No'}</StatusBadge>
                      <StatusBadge tone="info">Glaucoma: {m.supports_glaucoma ? 'Binary' : 'No'}</StatusBadge>
                      {(m.model_versions || []).map((v) => (
                        <StatusBadge key={v.id} tone="neutral">
                          {v.version_tag} ({v.input_size}px)
                        </StatusBadge>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Dataset Split Isolation & Class Distributions */}
          <section className="ui-surface space-y-4 p-5">
            <div className="flex items-center gap-2">
              <Database className="h-4 w-4 text-[var(--color-secondary)]" aria-hidden="true" />
              <h2 className="text-sm font-semibold text-[var(--color-text-strong)]">
                Research Datasets &amp; Leakage Isolation
              </h2>
            </div>

            {datasets.length === 0 ? (
              <EmptyState
                icon={Database}
                title="No research datasets registered"
                description="Register training, validation, internal test, or locked external validation datasets via /api/v1/research/datasets."
              />
            ) : (
              <div className="overflow-x-auto rounded-lg border border-[var(--color-border-subtle)]">
                <table className="min-w-full divide-y divide-[var(--color-border-subtle)]">
                  <thead className="ui-table-head border-b border-[var(--color-border-subtle)]">
                    <tr>
                      <th scope="col" className="px-4 py-2.5 font-semibold">Dataset</th>
                      <th scope="col" className="px-4 py-2.5 font-semibold">Source</th>
                      <th scope="col" className="px-4 py-2.5 font-semibold">Split Role</th>
                      <th scope="col" className="px-4 py-2.5 font-semibold">External Lock</th>
                      <th scope="col" className="px-4 py-2.5 font-semibold">Samples (DR / Glaucoma)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--color-border-subtle)] bg-white">
                    {datasets.map((ds) => (
                      <tr key={ds.id} className="transition-colors hover:bg-[var(--color-surface-subtle)]">
                        <td className="ui-table-cell font-medium text-[var(--color-text-strong)]">
                          {ds.name}{' '}
                          <span className="font-mono text-[11px] font-normal text-[var(--color-muted)]">
                            ({ds.dataset_key})
                          </span>
                        </td>
                        <td className="ui-table-cell text-[var(--color-text)]">{ds.source_name}</td>
                        <td className="ui-table-cell">
                          <StatusBadge tone={ds.split_role === 'external_validation' ? 'info' : 'neutral'}>
                            {ds.split_role}
                          </StatusBadge>
                        </td>
                        <td className="ui-table-cell">
                          {ds.is_locked_external ? (
                            <StatusBadge tone="success">Locked External</StatusBadge>
                          ) : (
                            '—'
                          )}
                        </td>
                        <td className="ui-table-cell tabular-nums text-[var(--color-text)]">
                          {ds.total_samples ?? '—'} ({ds.dr_labeled_samples ?? '—'} /{' '}
                          {ds.glaucoma_labeled_samples ?? '—'})
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* Model Evaluation Runs & Chart */}
          <section className="ui-surface space-y-4 p-5">
            <div className="flex items-center gap-2">
              <BarChart3 className="h-4 w-4 text-[var(--color-primary)]" aria-hidden="true" />
              <h2 className="text-sm font-semibold text-[var(--color-text-strong)]">
                Dataset Evaluation Metrics &amp; Confusion Matrices
              </h2>
            </div>

            {evaluations.length === 0 ? (
              <EmptyState
                icon={BarChart3}
                title="No evaluation runs recorded"
                description="Recorded internal and external validation runs from /api/v1/research/evaluations will appear here."
              />
            ) : (
              <>
                <div className="h-64 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={evalChartData}>
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--color-border-subtle)" />
                      <XAxis dataKey="name" tick={{ fontSize: 11, fill: 'var(--color-muted)' }} />
                      <YAxis domain={[0, 1]} tick={{ fontSize: 11, fill: 'var(--color-muted)' }} />
                      <Tooltip
                        contentStyle={{
                          borderColor: 'var(--color-border)',
                          borderRadius: '8px',
                          fontSize: '12px',
                        }}
                      />
                      <Legend wrapperStyle={{ fontSize: 11 }} />
                      <Bar dataKey="drMacroF1" name="DR Macro F1" fill="var(--color-primary)" radius={[3, 3, 0, 0]} />
                      <Bar dataKey="drQwk" name="DR QWK" fill="var(--color-secondary)" radius={[3, 3, 0, 0]} />
                      <Bar dataKey="glaucomaRocAuc" name="Glaucoma ROC-AUC" fill="var(--color-positive)" radius={[3, 3, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>

                <div className="overflow-x-auto rounded-lg border border-[var(--color-border-subtle)]">
                  <table className="min-w-full divide-y divide-[var(--color-border-subtle)]">
                    <thead className="ui-table-head border-b border-[var(--color-border-subtle)]">
                      <tr>
                        <th scope="col" className="px-4 py-2.5 font-semibold">Model Version</th>
                        <th scope="col" className="px-4 py-2.5 font-semibold">Dataset</th>
                        <th scope="col" className="px-4 py-2.5 font-semibold">N</th>
                        <th scope="col" className="px-4 py-2.5 font-semibold">DR Acc / Macro F1 / QWK</th>
                        <th scope="col" className="px-4 py-2.5 font-semibold">Glaucoma Sens / Spec / ROC-AUC</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--color-border-subtle)] bg-white">
                      {evaluations.map((ev) => (
                        <tr key={ev.id} className="transition-colors hover:bg-[var(--color-surface-subtle)]">
                          <td className="ui-table-cell font-medium text-[var(--color-text-strong)]">
                            <div className="flex flex-wrap items-center gap-2">
                              <span>{ev.model_versions?.version_tag}</span>
                              {ev.is_external_validation && (
                                <StatusBadge tone="info">External</StatusBadge>
                              )}
                            </div>
                          </td>
                          <td className="ui-table-cell text-[var(--color-text)]">
                            {ev.research_datasets?.name || '—'}
                          </td>
                          <td className="ui-table-cell tabular-nums">{ev.sample_count}</td>
                          <td className="ui-table-cell tabular-nums">
                            {formatScore(ev.dr_accuracy)} / {formatScore(ev.dr_macro_f1)} /{' '}
                            {formatScore(ev.dr_qwk)}
                          </td>
                          <td className="ui-table-cell tabular-nums">
                            {formatScore(ev.glaucoma_sensitivity)} /{' '}
                            {formatScore(ev.glaucoma_specificity)} /{' '}
                            {formatScore(ev.glaucoma_roc_auc)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {evaluations.some((ev) => Array.isArray(ev.confusion_matrix)) && (
                  <div className="grid grid-cols-1 gap-4 pt-2 md:grid-cols-2">
                    {evaluations
                      .filter((ev) => Array.isArray(ev.confusion_matrix))
                      .slice(0, 2)
                      .map((ev) => (
                        <div
                          key={ev.id}
                          className="rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-surface-subtle)] p-3 text-xs"
                        >
                          <p className="mb-2 font-semibold text-[var(--color-text-strong)]">
                            Confusion Matrix — {ev.model_versions?.version_tag} on{' '}
                            {ev.research_datasets?.dataset_key}
                          </p>
                          <div className="overflow-x-auto">
                            <table className="border-collapse text-center font-mono text-[11px]">
                              <tbody>
                                {ev.confusion_matrix.map((row, rIdx) => (
                                  <tr key={rIdx}>
                                    {row.map((val, cIdx) => (
                                      <td
                                        key={cIdx}
                                        className={`border border-[var(--color-border)] px-2.5 py-1 ${
                                          rIdx === cIdx
                                            ? 'bg-[var(--color-secondary)]/10 font-semibold text-[var(--color-primary)]'
                                            : 'bg-white text-[var(--color-text)]'
                                        }`}
                                      >
                                        {val}
                                      </td>
                                    ))}
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        </div>
                      ))}
                  </div>
                )}
              </>
            )}
          </section>

          {/* Fairness & Model Comparisons */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <section className="ui-surface space-y-3 p-5">
              <div className="flex items-center gap-2">
                <Scale className="h-4 w-4 text-[var(--color-secondary)]" aria-hidden="true" />
                <h2 className="text-sm font-semibold text-[var(--color-text-strong)]">
                  Group-Wise Fairness Evaluations
                </h2>
              </div>
              {fairness.length === 0 ? (
                <EmptyState
                  icon={Scale}
                  title="No fairness evaluations recorded"
                  description="Group-wise performance summaries across available demographic or dataset metadata will appear here."
                />
              ) : (
                <div className="overflow-x-auto rounded-lg border border-[var(--color-border-subtle)]">
                  <table className="min-w-full divide-y divide-[var(--color-border-subtle)]">
                    <thead className="ui-table-head border-b border-[var(--color-border-subtle)]">
                      <tr>
                        <th scope="col" className="px-3 py-2.5 font-semibold">Attribute / Group</th>
                        <th scope="col" className="px-3 py-2.5 font-semibold">N (Missing)</th>
                        <th scope="col" className="px-3 py-2.5 font-semibold">DR F1</th>
                        <th scope="col" className="px-3 py-2.5 font-semibold">Glauc Sens / Spec</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--color-border-subtle)] bg-white">
                      {fairness.map((f) => (
                        <tr key={f.id} className="transition-colors hover:bg-[var(--color-surface-subtle)]">
                          <td className="ui-table-cell px-3 py-2 font-medium text-[var(--color-text-strong)]">
                            {f.grouping_attribute}: {f.group_value}
                          </td>
                          <td className="ui-table-cell px-3 py-2 tabular-nums">
                            {f.sample_count} ({f.missing_metadata_count})
                          </td>
                          <td className="ui-table-cell px-3 py-2 tabular-nums">
                            {formatScore(f.dr_macro_f1)}
                          </td>
                          <td className="ui-table-cell px-3 py-2 tabular-nums">
                            {formatScore(f.glaucoma_sensitivity)} / {formatScore(f.glaucoma_specificity)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            <section className="ui-surface space-y-3 p-5">
              <div className="flex items-center gap-2">
                <GitCompare className="h-4 w-4 text-[var(--color-primary)]" aria-hidden="true" />
                <h2 className="text-sm font-semibold text-[var(--color-text-strong)]">Model Version Comparisons</h2>
              </div>
              {comparisons.length === 0 ? (
                <EmptyState
                  icon={GitCompare}
                  title="No model comparisons recorded"
                  description="Comparisons between baseline models (e.g., EfficientNet-B0) and candidate architectures (e.g., RETFound) appear here."
                />
              ) : (
                <div className="space-y-3 text-xs">
                  {comparisons.map((cmp) => (
                    <div
                      key={cmp.id}
                      className="space-y-1 rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-surface-subtle)] p-3"
                    >
                      <p className="font-semibold text-[var(--color-text-strong)]">{cmp.comparison_name}</p>
                      <p className="text-[var(--color-muted)]">
                        {cmp.baseline?.version_tag} vs {cmp.candidate?.version_tag}
                      </p>
                      <pre className="mt-1 overflow-x-auto rounded border border-[var(--color-border-subtle)] bg-white p-2 font-mono text-[11px] text-[var(--color-text)]">
                        {JSON.stringify(cmp.metric_deltas, null, 2)}
                      </pre>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        </>
      )}
    </div>
  );
}
