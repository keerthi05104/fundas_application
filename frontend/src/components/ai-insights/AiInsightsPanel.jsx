import { useEffect, useState } from 'react';
import { BookOpen, Bot, FileText, Loader2, Send } from 'lucide-react';
import { screeningService } from '../../services/screening/screeningService.js';
import { extractErrorMessage } from '../../utils/formatters.js';
import { ClinicalDisclaimer } from '../common/ClinicalDisclaimer.jsx';
import { ErrorAlert } from '../common/StateFeedback.jsx';
import { StatusBadge } from '../common/StatusBadge.jsx';

export function AiInsightsPanel({ predictionId, initialAnalysis = null }) {
  const [analysis, setAnalysis] = useState(initialAnalysis);
  const [audience, setAudience] = useState('clinician');
  const [generating, setGenerating] = useState(false);
  const [sendingMsg, setSendingMsg] = useState(false);
  const [question, setQuestion] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    setAnalysis(initialAnalysis);
    setError('');
    setQuestion('');
  }, [predictionId, initialAnalysis]);

  const handleGenerate = async () => {
    if (!predictionId) return;
    setGenerating(true);
    setError('');
    try {
      const res = await screeningService.createAiAnalysis({
        predictionId,
        audience,
        includePatientContext: true,
      });
      setAnalysis(res);
    } catch (err) {
      setError(extractErrorMessage(err, 'Failed to generate AI screening explanation'));
    } finally {
      setGenerating(false);
    }
  };

  const handleAskFollowUp = async (e) => {
    e.preventDefault();
    const sessionId = analysis?.analysisSession?.id || analysis?.id;
    const trimmed = question.trim();
    if (!sessionId || trimmed.length < 2) return;
    setSendingMsg(true);
    setError('');
    try {
      const reply = await screeningService.sendAiFollowUp(sessionId, {
        question: trimmed,
        useRagIfEnabled: true,
      });
      const newMessages = [reply?.questionMessage, reply?.answerMessage].filter(Boolean);
      setAnalysis((prev) => ({
        ...prev,
        messages: [...(prev?.messages || []), ...newMessages],
        retrievedEvidence: [
          ...(prev?.retrievedEvidence || prev?.evidence || []),
          ...(reply?.evidence || []),
        ],
      }));
      setQuestion('');
    } catch (err) {
      setError(extractErrorMessage(err, 'Failed to send follow-up question'));
    } finally {
      setSendingMsg(false);
    }
  };

  const sessionObj = analysis?.analysisSession || analysis;
  const llmSummary = analysis?.llmExplanation?.text || sessionObj?.summary_text || '';
  const llmStatus = analysis?.llmExplanation?.status || sessionObj?.status;
  const llmModelName =
    analysis?.llmExplanation?.modelName || sessionObj?.llm_model_name || 'Qwen2.5-3B-Instruct';
  const ragStatus = sessionObj?.rag_status || 'disabled';
  const evidence = analysis?.retrievedEvidence || analysis?.evidence || [];
  const messages = (analysis?.messages || []).filter((m) => m.role !== 'system');
  const followUpMessages = messages.slice(2); // initial prompt & summary are already shown above

  return (
    <section className="ui-surface space-y-4 p-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-2.5">
          <Bot className="mt-0.5 h-4 w-4 shrink-0 text-[var(--color-secondary)]" aria-hidden="true" />
          <div>
            <h3 className="text-sm font-semibold text-[var(--color-text-strong)]">
              AI-Assisted Screening Explanation (LLM)
            </h3>
            <p className="mt-0.5 text-xs text-[var(--color-muted)]">
              Interprets supplied model outputs without altering predictions.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Explanation audience"
            value={audience}
            onChange={(e) => setAudience(e.target.value)}
            disabled={generating}
            className="ui-input h-9 w-auto text-xs font-medium"
          >
            <option value="clinician">Clinician Summary</option>
            <option value="patient">Patient-Friendly</option>
            <option value="research">Research Detail</option>
          </select>

          <button
            type="button"
            onClick={handleGenerate}
            disabled={generating || !predictionId}
            className="ui-btn-primary"
          >
            {generating ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <FileText className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            {generating ? 'Generating...' : analysis ? 'Regenerate Explanation' : 'Generate Explanation'}
          </button>
        </div>
      </div>

      {error && <ErrorAlert title="AI Insights Request Failed" message={error} />}

      {generating && !analysis && (
        <div className="flex items-center gap-2 rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-surface-subtle)] px-4 py-3 text-xs text-[var(--color-muted)]">
          <Loader2 className="h-3.5 w-3.5 animate-spin text-[var(--color-secondary)]" aria-hidden="true" />
          <span>Generating grounded explanation from the supplied prediction outputs...</span>
        </div>
      )}

      {!analysis && !generating && !error && (
        <p className="text-xs text-[var(--color-muted)]">
          Select an audience perspective and click <strong>Generate Explanation</strong> to produce a
          grounded interpretation of this prediction.
        </p>
      )}

      {analysis && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <StatusBadge tone={llmStatus === 'completed' ? 'info' : 'warning'}>
              {llmStatus === 'completed'
                ? `AI-Generated (${llmModelName})`
                : `Fallback Notice (${llmModelName} Offline)`}
            </StatusBadge>
            <StatusBadge tone={ragStatus === 'used' ? 'success' : 'neutral'}>
              RetinaRAG: {ragStatus}
            </StatusBadge>
          </div>

          <div className="whitespace-pre-wrap rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-surface-subtle)] p-4 text-xs leading-relaxed text-[var(--color-text)]">
            {llmSummary}
          </div>

          {/* Evidence References (Future RetinaRAG compatible) */}
          <div className="space-y-2">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--color-text)]">
              <BookOpen className="h-3.5 w-3.5 text-[var(--color-secondary)]" aria-hidden="true" />
              <span>Evidence References</span>
            </div>
            {evidence.length > 0 ? (
              <div className="space-y-2">
                {evidence.map((ev, idx) => (
                  <div
                    key={ev.id || idx}
                    className="rounded-lg border border-[var(--color-border-subtle)] bg-white p-3 text-xs"
                  >
                    <p className="font-semibold text-[var(--color-text-strong)]">{ev.source_title || ev.sourceTitle}</p>
                    <p className="mt-1 text-[var(--color-muted)]">{ev.excerpt}</p>
                    {(ev.source_url || ev.sourceUrl) && (
                      <a
                        href={ev.source_url || ev.sourceUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="mt-1 inline-block text-[11px] font-medium text-[var(--color-secondary)] hover:underline"
                      >
                        View source
                      </a>
                    )}
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-[var(--color-muted)]">
                No external RAG references attached (RetinaRAG is currently {ragStatus}).
              </p>
            )}
          </div>

          {/* Follow-up Q&A */}
          {followUpMessages.length > 0 && (
            <div className="space-y-2 border-t border-[var(--color-border-subtle)] pt-3">
              <p className="text-xs font-semibold text-[var(--color-text)]">Follow-up Questions</p>
              {followUpMessages.map((msg) => (
                <div
                  key={msg.id}
                  className={`rounded-lg p-3 text-xs ${
                    msg.role === 'user'
                      ? 'bg-[var(--color-secondary)]/10 text-[var(--color-text-strong)]'
                      : 'border border-[var(--color-border-subtle)] bg-white text-[var(--color-text)]'
                  }`}
                >
                  <p className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-[var(--color-muted)]">
                    {msg.role === 'user' ? 'Clinician Question' : 'AI Explanation'}
                  </p>
                  <p className="whitespace-pre-wrap leading-relaxed">{msg.content}</p>
                </div>
              ))}
            </div>
          )}

          <form onSubmit={handleAskFollowUp} className="flex gap-2">
            <label htmlFor={`ai-followup-${predictionId}`} className="sr-only">
              Follow-up question about these screening results
            </label>
            <input
              id={`ai-followup-${predictionId}`}
              type="text"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="Ask a follow-up question about these screening results..."
              className="ui-input flex-1 text-xs"
            />
            <button
              type="submit"
              disabled={sendingMsg || question.trim().length < 2}
              className="ui-btn-accent shrink-0"
            >
              <Send className="h-3.5 w-3.5" aria-hidden="true" />
              {sendingMsg ? 'Sending...' : 'Ask'}
            </button>
          </form>

          <ClinicalDisclaimer title="AI Explanation Notice">
            {sessionObj?.safety_disclaimer ||
              'AI-generated explanation based strictly on supplied prediction data. Clinical decisions remain with qualified professionals.'}
          </ClinicalDisclaimer>
        </div>
      )}
    </section>
  );
}
