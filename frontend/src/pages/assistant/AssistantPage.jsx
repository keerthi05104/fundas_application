import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  Bot,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Loader2,
  Menu,
  MessageSquarePlus,
  MessageSquareText,
  RefreshCw,
  RotateCcw,
  Send,
  ShieldAlert,
  Square,
  Trash2,
  User,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext.jsx';
import { useNotifications } from '../../context/NotificationContext.jsx';
import { assistantService } from '../../services/assistant/assistantService.js';
import { extractErrorMessage, formatDateTime, formatPercent } from '../../utils/formatters.js';
import { StatusBadge } from '../../components/common/StatusBadge.jsx';
import { LoadingSkeleton, UnavailableBanner } from '../../components/common/StateFeedback.jsx';

const MAX_MESSAGE_LENGTH = 4000;

const GENERAL_STARTER_PROMPTS = [
  'What is the difference between diabetic retinopathy and glaucoma?',
  'Explain the five diabetic retinopathy grading levels (0 to 4).',
  'What does a probability score and uncertainty flag mean in retinal screening?',
  'Why is a clinical eye exam still needed after a negative glaucoma screen?',
];

const SCREENING_STARTER_PROMPTS = [
  'Explain this screening result in clear terms.',
  'What does the glaucoma probability mean relative to the threshold?',
  'Explain any uncertainty indicators in this screening output.',
  'What is the difference between the predicted DR grade and its probability?',
];

function formatRelativeTime(isoString) {
  if (!isoString) return '';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return '';
  const diffMin = Math.floor((Date.now() - date.getTime()) / 60000);
  if (diffMin < 1) return 'Just now';
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

function getStatusBadgeMeta(status) {
  if (!status) return { tone: 'neutral', label: 'Checking AI...' };
  if (status.status === 'ready') {
    return { tone: 'success', label: `${status.configuredModel} Ready` };
  }
  if (status.status === 'model_missing') {
    return { tone: 'warning', label: `Model Missing (${status.configuredModel})` };
  }
  return { tone: 'critical', label: 'Ollama Offline' };
}

export function AssistantPage() {
  const { isDemoMode, roles } = useAuth();
  const { notify } = useNotifications();
  const [searchParams, setSearchParams] = useSearchParams();
  const requestedScreeningId = searchParams.get('screeningId') || '';

  const defaultAudience = useMemo(() => {
    const isStaffOrResearch = roles.some((r) =>
      ['clinician', 'doctor', 'admin', 'researcher'].includes(r)
    );
    if (!isStaffOrResearch && roles.includes('unauthorized_user')) return 'patient';
    return 'clinician';
  }, [roles]);

  const [aiStatus, setAiStatus] = useState(null);
  const [checkingStatus, setCheckingStatus] = useState(false);

  const [conversations, setConversations] = useState([]);
  const [loadingList, setLoadingList] = useState(true);
  const [historyOpen, setHistoryOpen] = useState(false);

  const [activeConversation, setActiveConversation] = useState(null);
  const [messages, setMessages] = useState([]);
  const [screeningContext, setScreeningContext] = useState(null);
  const [loadingConversation, setLoadingConversation] = useState(false);
  const [showContextDetails, setShowContextDetails] = useState(true);

  const [audience, setAudience] = useState(defaultAudience);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [streamingText, setStreamingText] = useState('');
  const [error, setError] = useState('');
  const [failedPrompt, setFailedPrompt] = useState('');

  const abortRef = useRef(null);
  const messagesEndRef = useRef(null);
  const initScreeningHandledRef = useRef('');

  useEffect(() => {
    setAudience(defaultAudience);
  }, [defaultAudience]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, streamingText, sending]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const refreshStatus = useCallback(async () => {
    if (isDemoMode) {
      setAiStatus({ status: 'unreachable', configuredModel: 'qwen2.5:3b', available: false });
      return;
    }
    setCheckingStatus(true);
    try {
      const data = await assistantService.getStatus();
      setAiStatus(data);
    } catch {
      setAiStatus({ status: 'unreachable', configuredModel: 'qwen2.5:3b', available: false });
    } finally {
      setCheckingStatus(false);
    }
  }, [isDemoMode]);

  const loadConversations = useCallback(async () => {
    if (isDemoMode) {
      setLoadingList(false);
      return;
    }
    setLoadingList(true);
    try {
      const res = await assistantService.listConversations({ page: 1, limit: 50 });
      setConversations(res.items || []);
    } catch (err) {
      setError(extractErrorMessage(err, 'Failed to load conversation history'));
    } finally {
      setLoadingList(false);
    }
  }, [isDemoMode]);

  useEffect(() => {
    refreshStatus();
    loadConversations();
  }, [refreshStatus, loadConversations]);

  const openConversation = useCallback(async (conversationId) => {
    if (!conversationId) return;
    abortRef.current?.abort();
    setLoadingConversation(true);
    setError('');
    setFailedPrompt('');
    setStreamingText('');
    setHistoryOpen(false);
    try {
      const detail = await assistantService.getConversation(conversationId);
      setActiveConversation(detail.conversation);
      setMessages(detail.messages || []);
      setScreeningContext(detail.screeningContext || null);
      setAudience(detail.conversation?.audience || defaultAudience);
    } catch (err) {
      setError(extractErrorMessage(err, 'Unable to open conversation'));
    } finally {
      setLoadingConversation(false);
    }
  }, [defaultAudience]);

  const startNewConversation = useCallback(
    async (screeningSessionId = null) => {
      if (isDemoMode) return null;
      abortRef.current?.abort();
      setError('');
      setFailedPrompt('');
      setStreamingText('');
      setHistoryOpen(false);
      setLoadingConversation(true);
      try {
        const created = await assistantService.createConversation({
          screeningSessionId: screeningSessionId || null,
          audience,
        });
        setActiveConversation(created.conversation);
        setMessages(created.messages || []);
        setScreeningContext(created.screeningContext || null);
        setConversations((prev) => [
          created.conversation,
          ...prev.filter((c) => c.id !== created.conversation.id),
        ]);
        return created.conversation;
      } catch (err) {
        setError(extractErrorMessage(err, 'Unable to start a new conversation'));
        return null;
      } finally {
        setLoadingConversation(false);
      }
    },
    [audience, isDemoMode]
  );

  // Automatically create/open a screening-linked chat when opened via /assistant?screeningId=<uuid>
  useEffect(() => {
    if (isDemoMode || !requestedScreeningId) return;
    if (initScreeningHandledRef.current === requestedScreeningId) return;
    initScreeningHandledRef.current = requestedScreeningId;
    startNewConversation(requestedScreeningId).finally(() => {
      const nextParams = new URLSearchParams(searchParams);
      nextParams.delete('screeningId');
      setSearchParams(nextParams, { replace: true });
    });
  }, [isDemoMode, requestedScreeningId, startNewConversation, searchParams, setSearchParams]);

  const handleDeleteConversation = async (e, conversationId) => {
    e.stopPropagation();
    if (!window.confirm('Delete this conversation and all its messages?')) return;
    try {
      await assistantService.deleteConversation(conversationId);
      setConversations((prev) => prev.filter((c) => c.id !== conversationId));
      if (activeConversation?.id === conversationId) {
        setActiveConversation(null);
        setMessages([]);
        setScreeningContext(null);
      }
      notify({ title: 'Conversation deleted', tone: 'info' });
    } catch (err) {
      notify({ title: 'Delete failed', message: extractErrorMessage(err), tone: 'error' });
    }
  };

  const handleStopGeneration = () => {
    abortRef.current?.abort();
  };

  const submitPrompt = async (rawPrompt) => {
    const content = (rawPrompt ?? input).trim();
    if (!content || sending || isDemoMode) return;
    if (content.length > MAX_MESSAGE_LENGTH) {
      setError(`Message must be ${MAX_MESSAGE_LENGTH} characters or fewer.`);
      return;
    }

    setError('');
    setFailedPrompt('');
    setSending(true);
    setStreamingText('');

    let targetConversation = activeConversation;
    if (!targetConversation) {
      targetConversation = await startNewConversation(null);
      if (!targetConversation) {
        setSending(false);
        return;
      }
    }

    setInput('');
    const controller = new AbortController();
    abortRef.current = controller;

    const optimisticTempId = `temp-user-${Date.now()}`;
    setMessages((prev) => [
      ...prev,
      {
        id: optimisticTempId,
        role: 'user',
        content,
        status: 'completed',
        created_at: new Date().toISOString(),
      },
    ]);

    try {
      const donePayload = await assistantService.streamMessage(targetConversation.id, content, {
        signal: controller.signal,
        onUserMessage: (savedUserMsg) => {
          setMessages((prev) =>
            prev.map((m) => (m.id === optimisticTempId ? savedUserMsg : m))
          );
        },
        onDelta: (delta) => {
          setStreamingText((prev) => prev + delta);
        },
      });

      setStreamingText('');
      if (donePayload?.assistantMessage) {
        setMessages((prev) => {
          const withoutTemp = prev.filter((m) => m.id !== optimisticTempId);
          const hasUser = donePayload.userMessage && withoutTemp.some((m) => m.id === donePayload.userMessage.id);
          const next = hasUser || !donePayload.userMessage
            ? withoutTemp
            : [...withoutTemp, donePayload.userMessage];
          return [...next, donePayload.assistantMessage];
        });
      }
      if (donePayload?.conversation) {
        setActiveConversation(donePayload.conversation);
        setConversations((prev) => [
          donePayload.conversation,
          ...prev.filter((c) => c.id !== donePayload.conversation.id),
        ]);
      }
    } catch (err) {
      setStreamingText('');
      if (err?.code === 'REQUEST_CANCELLED') {
        notify({ title: 'Generation stopped', tone: 'info' });
      } else {
        setFailedPrompt(content);
        setError(extractErrorMessage(err, 'Failed to receive a response from the AI assistant.'));
      }
    } finally {
      abortRef.current = null;
      setSending(false);
    }
  };

  const handleFormSubmit = (e) => {
    e.preventDefault();
    submitPrompt(input);
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      if (!sending && input.trim()) {
        submitPrompt(input);
      }
    }
  };

  const badgeMeta = getStatusBadgeMeta(aiStatus);
  const starterPrompts = screeningContext ? SCREENING_STARTER_PROMPTS : GENERAL_STARTER_PROMPTS;

  const SidebarBody = (
    <div className="flex h-full flex-col border-r border-[var(--color-border-subtle)] bg-white">
      <div className="space-y-2.5 border-b border-[var(--color-border-subtle)] p-3.5">
        <button
          type="button"
          onClick={() => {
            setActiveConversation(null);
            setMessages([]);
            setScreeningContext(null);
            setError('');
            setFailedPrompt('');
            setHistoryOpen(false);
          }}
          disabled={isDemoMode}
          className="ui-btn-primary w-full"
        >
          <MessageSquarePlus className="h-4 w-4" aria-hidden="true" />
          New Conversation
        </button>

        {!activeConversation && (
          <div className="flex items-center justify-between gap-2 text-[11px] text-[var(--color-muted)]">
            <label htmlFor="assistant-audience" className="font-medium">
              Tone
            </label>
            <select
              id="assistant-audience"
              value={audience}
              onChange={(e) => setAudience(e.target.value)}
              className="ui-input h-7 w-auto px-2 text-[11px] font-medium"
            >
              <option value="clinician">Clinician</option>
              <option value="patient">Patient-Friendly</option>
              <option value="research">Research</option>
            </select>
          </div>
        )}
      </div>

      <div className="flex-1 space-y-1 overflow-y-auto p-2">
        {loadingList ? (
          <div className="p-2">
            <LoadingSkeleton rows={4} />
          </div>
        ) : conversations.length === 0 ? (
          <div className="px-3 py-8 text-center text-xs text-[var(--color-muted)]">
            No conversations yet. Start asking a question to build history.
          </div>
        ) : (
          conversations.map((conv) => {
            const isActive = activeConversation?.id === conv.id;
            return (
              <div
                key={conv.id}
                role="button"
                tabIndex={0}
                onClick={() => openConversation(conv.id)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    openConversation(conv.id);
                  }
                }}
                className={`group flex cursor-pointer items-start justify-between gap-2 rounded-lg border px-3 py-2.5 text-left transition-colors ${
                  isActive
                    ? 'border-[var(--color-border)] bg-[var(--color-secondary)]/10 text-[var(--color-primary)]'
                    : 'border-transparent text-[var(--color-text)] hover:bg-[var(--color-surface-subtle)]'
                }`}
              >
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-medium">{conv.title}</p>
                  <div className="mt-1 flex items-center gap-1.5">
                    {conv.screening_session_id && (
                      <span className="rounded border border-[var(--color-secondary)]/25 bg-white px-1.5 py-0.5 text-[10px] font-medium text-[var(--color-secondary)]">
                        Screening
                      </span>
                    )}
                    <span className="text-[10px] text-[var(--color-muted)]">
                      {formatRelativeTime(conv.last_message_at || conv.created_at)}
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  aria-label={`Delete conversation ${conv.title}`}
                  onClick={(e) => handleDeleteConversation(e, conv.id)}
                  className="rounded p-1 text-[var(--color-muted)] opacity-0 transition hover:bg-rose-50 hover:text-[var(--color-danger)] group-hover:opacity-100 focus:opacity-100"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            );
          })
        )}
      </div>
    </div>
  );

  return (
    <div className="ui-surface flex h-[calc(100vh-8.5rem)] min-h-[540px] flex-col overflow-hidden">
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--color-border-subtle)] bg-[var(--color-surface-subtle)] px-4 py-3">
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => setHistoryOpen(true)}
            aria-label="Open conversation history"
            className="rounded-lg border border-[var(--color-border)] bg-white p-1.5 text-[var(--color-text)] hover:bg-[var(--color-bg)] md:hidden"
          >
            <Menu className="h-4 w-4" aria-hidden="true" />
          </button>
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--color-secondary)] text-white">
            <Bot className="h-4 w-4" aria-hidden="true" />
          </div>
          <div>
            <h1 className="text-sm font-semibold text-[var(--color-text-strong)]">
              {activeConversation?.title || 'AI Screening Assistant'}
            </h1>
            <p className="text-[11px] text-[var(--color-muted)]">
              Powered by Qwen2.5-3B via Ollama · Educational &amp; screening explanation support only
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <StatusBadge tone={badgeMeta.tone}>{badgeMeta.label}</StatusBadge>
          <button
            type="button"
            onClick={refreshStatus}
            disabled={checkingStatus}
            title="Refresh AI service status"
            className="ui-btn-secondary h-7 px-2.5 text-[11px]"
          >
            <RefreshCw className={`h-3 w-3 ${checkingStatus ? 'animate-spin' : ''}`} aria-hidden="true" />
            Status
          </button>
        </div>
      </div>

      {/* Main Split Body */}
      <div className="flex min-h-0 flex-1">
        {/* Desktop Sidebar */}
        <aside className="hidden w-72 shrink-0 md:block">{SidebarBody}</aside>

        {/* Mobile History Drawer */}
        {historyOpen && (
          <div className="fixed inset-0 z-40 flex md:hidden" role="dialog" aria-modal="true">
            <div
              className="fixed inset-0 bg-[var(--color-sidebar)]/50"
              onClick={() => setHistoryOpen(false)}
              aria-hidden="true"
            />
            <div className="relative z-10 h-full w-72 max-w-[85vw] border-r border-[var(--color-border)] bg-white shadow-md">
              <button
                type="button"
                onClick={() => setHistoryOpen(false)}
                aria-label="Close history"
                className="absolute right-2 top-2 z-20 rounded p-1 text-[var(--color-muted)] hover:bg-[var(--color-bg)]"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
              {SidebarBody}
            </div>
          </div>
        )}

        {/* Chat Area */}
        <div className="flex min-w-0 flex-1 flex-col bg-[var(--color-bg)]">
          {/* Safety Notice & Screening Context Banner */}
          {isDemoMode && (
            <div className="p-4 pb-0">
              <UnavailableBanner
                title="Live Sign-In Required for AI Assistant"
                message="The conversational AI assistant connects to your backend Ollama service (qwen2.5:3b) and persists conversations in Supabase under Row Level Security. Sign in with a real Supabase account to use this feature."
              />
            </div>
          )}

          {screeningContext && (
            <div className="border-b border-[var(--color-secondary)]/25 bg-[var(--color-secondary)]/10 px-4 py-2.5 text-xs text-[var(--color-text-strong)]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 font-medium">
                  <MessageSquareText className="h-3.5 w-3.5 text-[var(--color-secondary)]" aria-hidden="true" />
                  <span>
                    Linked Screening:{' '}
                    <span className="font-mono">{screeningContext.screeningId.slice(0, 8)}</span>
                  </span>
                  <span className="text-[11px] font-normal text-[var(--color-muted)]">
                    ({screeningContext.predictionCount} model prediction
                    {screeningContext.predictionCount === 1 ? '' : 's'} — read-only context)
                  </span>
                </div>
                <div className="flex items-center gap-3">
                  <Link
                    to={`/screenings/${screeningContext.screeningId}`}
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--color-secondary)] hover:underline"
                  >
                    View Screening
                    <ExternalLink className="h-3 w-3" aria-hidden="true" />
                  </Link>
                  <button
                    type="button"
                    onClick={() => setShowContextDetails((v) => !v)}
                    className="inline-flex items-center gap-0.5 text-[11px] font-medium text-[var(--color-text)] hover:text-[var(--color-text-strong)]"
                  >
                    {showContextDetails ? 'Hide' : 'Details'}
                    {showContextDetails ? (
                      <ChevronUp className="h-3 w-3" aria-hidden="true" />
                    ) : (
                      <ChevronDown className="h-3 w-3" aria-hidden="true" />
                    )}
                  </button>
                </div>
              </div>

              {showContextDetails && (
                <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {screeningContext.predictions.length === 0 ? (
                    <p className="text-[11px] text-[var(--color-muted)]">
                      No retinal model predictions have been completed for this session yet. You can still ask general educational questions.
                    </p>
                  ) : (
                    screeningContext.predictions.map((pred) => (
                      <div
                        key={pred.predictionId}
                        className="space-y-0.5 rounded-lg border border-[var(--color-secondary)]/25 bg-white px-3 py-2 text-[11px] text-[var(--color-text)]"
                      >
                        <p className="font-semibold capitalize text-[var(--color-text-strong)]">
                          {pred.eyeSide || 'Eye'} Eye — Model Output
                        </p>
                        <p>
                          DR: <strong>{pred.diabeticRetinopathy?.predictedLabel ?? 'N/A'}</strong>{' '}
                          (conf: {formatPercent(pred.diabeticRetinopathy?.uncalibratedConfidence)})
                        </p>
                        <p>
                          Glaucoma:{' '}
                          <strong>
                            {pred.glaucoma?.detected === null || pred.glaucoma?.detected === undefined
                              ? 'N/A'
                              : pred.glaucoma.detected
                                ? 'Positive screen'
                                : 'Negative screen'}
                          </strong>{' '}
                          (p: {formatPercent(pred.glaucoma?.probability)}, thr:{' '}
                          {pred.glaucoma?.threshold ?? '—'})
                        </p>
                        {pred.uncertainty?.flagged && (
                          <p className="font-medium text-amber-800">
                            Uncertainty flagged: {pred.uncertainty.reason || 'Borderline / high entropy'}
                          </p>
                        )}
                      </div>
                    ))
                  )}
                </div>
              )}
            </div>
          )}

          {/* Message Scroll Area */}
          <div className="flex-1 space-y-4 overflow-y-auto px-4 py-5">
            {loadingConversation ? (
              <LoadingSkeleton rows={5} />
            ) : messages.length === 0 && !sending ? (
              <div className="mx-auto flex max-w-2xl flex-col items-center justify-center space-y-5 py-8 text-center">
                <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-[var(--color-primary)] text-white">
                  <Bot className="h-5 w-5" aria-hidden="true" />
                </div>
                <div className="space-y-1.5">
                  <h2 className="text-base font-semibold text-[var(--color-text-strong)]">
                    {screeningContext
                      ? 'Ask about this retinal screening'
                      : 'How can I help explain retinal screening today?'}
                  </h2>
                  <p className="max-w-lg text-xs leading-relaxed text-[var(--color-muted)]">
                    {screeningContext
                      ? 'Questions are grounded strictly in the authoritative screening output fetched from the database. No patient-identifying information is sent to the model.'
                      : 'Ask educational questions about diabetic retinopathy, glaucoma, model probabilities, or uncertainty — or open this assistant from a specific screening result.'}
                  </p>
                </div>

                <div className="grid w-full grid-cols-1 gap-2 text-left sm:grid-cols-2">
                  {starterPrompts.map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      disabled={isDemoMode || sending}
                      onClick={() => submitPrompt(prompt)}
                      className="rounded-lg border border-[var(--color-border)] bg-white px-3.5 py-3 text-xs text-[var(--color-text)] transition-colors hover:border-[var(--color-secondary)] hover:bg-[var(--color-surface-subtle)] disabled:opacity-50"
                    >
                      {prompt}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <div className="mx-auto max-w-3xl space-y-4">
                {messages.map((msg) => {
                  const isUser = msg.role === 'user';
                  return (
                    <div
                      key={msg.id}
                      className={`flex items-start gap-3 ${isUser ? 'justify-end' : 'justify-start'}`}
                    >
                      {!isUser && (
                        <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[var(--color-secondary)] text-white">
                          <Bot className="h-4 w-4" aria-hidden="true" />
                        </div>
                      )}

                      <div
                        className={`max-w-[85%] rounded-[10px] px-4 py-3 text-xs leading-relaxed ${
                          isUser
                            ? 'bg-[var(--color-primary)] text-white'
                            : 'border border-[var(--color-border)] bg-white text-[var(--color-text)]'
                        }`}
                      >
                        <p className="whitespace-pre-wrap break-words">{msg.content}</p>
                        <div
                          className={`mt-2 flex flex-wrap items-center gap-2 text-[10px] ${
                            isUser ? 'text-white/75' : 'text-[var(--color-muted)]'
                          }`}
                        >
                          <span>{formatDateTime(msg.created_at)}</span>
                          {!isUser && <span>· AI-generated explanation (not a diagnosis)</span>}
                          {msg.status === 'cancelled' && (
                            <span className="font-medium text-amber-700">· Partial (stopped)</span>
                          )}
                        </div>
                      </div>

                      {isUser && (
                        <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[var(--color-border-subtle)] text-[var(--color-text)]">
                          <User className="h-4 w-4" aria-hidden="true" />
                        </div>
                      )}
                    </div>
                  );
                })}

                {sending && (
                  <div className="flex items-start justify-start gap-3">
                    <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[var(--color-secondary)] text-white">
                      <Bot className="h-4 w-4" aria-hidden="true" />
                    </div>
                    <div className="max-w-[85%] rounded-[10px] border border-[var(--color-secondary)]/25 bg-white px-4 py-3 text-xs leading-relaxed text-[var(--color-text)]">
                      {streamingText ? (
                        <p className="whitespace-pre-wrap break-words">
                          {streamingText}
                          <span className="ml-0.5 inline-block h-3.5 w-1 bg-[var(--color-secondary)] align-middle" />
                        </p>
                      ) : (
                        <div className="flex items-center gap-2 text-[var(--color-muted)]">
                          <Loader2 className="h-3.5 w-3.5 animate-spin text-[var(--color-secondary)]" aria-hidden="true" />
                          <span>Generating response...</span>
                        </div>
                      )}
                    </div>
                  </div>
                )}

                <div ref={messagesEndRef} />
              </div>
            )}
          </div>

          {/* Error + Retry Bar */}
          {error && (
            <div className="border-t border-rose-200 bg-rose-50 px-4 py-2.5">
              <div className="mx-auto flex max-w-3xl flex-wrap items-center justify-between gap-2 text-xs text-rose-800">
                <div className="flex items-center gap-2">
                  <AlertCircle className="h-4 w-4 shrink-0 text-rose-700" aria-hidden="true" />
                  <span>{error}</span>
                </div>
                {failedPrompt && !sending && (
                  <button
                    type="button"
                    onClick={() => submitPrompt(failedPrompt)}
                    className="inline-flex items-center gap-1 rounded-md border border-rose-200 bg-white px-2.5 py-1 text-[11px] font-medium text-rose-800 hover:bg-rose-100"
                  >
                    <RotateCcw className="h-3 w-3" aria-hidden="true" />
                    Retry
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Composer */}
          <div className="border-t border-[var(--color-border-subtle)] bg-white px-4 py-3">
            <form onSubmit={handleFormSubmit} className="mx-auto max-w-3xl space-y-2">
              <div className="flex items-end gap-2">
                <label htmlFor="assistant-composer" className="sr-only">
                  Message the AI screening assistant
                </label>
                <textarea
                  id="assistant-composer"
                  rows={2}
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  onKeyDown={handleKeyDown}
                  maxLength={MAX_MESSAGE_LENGTH}
                  disabled={isDemoMode || sending}
                  placeholder={
                    isDemoMode
                      ? 'Sign in with a live Supabase account to message Qwen2.5-3B...'
                      : screeningContext
                        ? 'Ask about this screening result, probabilities, or uncertainty...'
                        : 'Ask a question about diabetic retinopathy, glaucoma, or screening...'
                  }
                  className="flex-1 resize-none rounded-[9px] border border-[var(--color-border)] bg-white px-3.5 py-2.5 text-xs text-[var(--color-text-strong)] placeholder:text-[var(--color-muted)] focus:border-[var(--color-secondary)] focus:outline-none focus:ring-2 focus:ring-[var(--color-secondary)]/25 disabled:bg-[var(--color-surface-subtle)]"
                />

                {sending ? (
                  <button
                    type="button"
                    onClick={handleStopGeneration}
                    className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-[9px] bg-rose-700 px-4 text-xs font-medium text-white hover:bg-rose-800"
                  >
                    <Square className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                    Stop
                  </button>
                ) : (
                  <button
                    type="submit"
                    disabled={isDemoMode || !input.trim()}
                    className="ui-btn-accent h-10 shrink-0 px-4"
                  >
                    <Send className="h-3.5 w-3.5" aria-hidden="true" />
                    Send
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-[var(--color-muted)]">
                <span className="inline-flex items-center gap-1">
                  <ShieldAlert className="h-3 w-3 text-[var(--color-muted)]" aria-hidden="true" />
                  Educational screening support only — not a medical diagnosis or treatment recommendation.
                </span>
                <span className="tabular-nums">
                  {input.length}/{MAX_MESSAGE_LENGTH}
                </span>
              </div>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
}
