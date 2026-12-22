import { NotFoundError } from '../../utils/errors.js';
import { getPaginationRange } from '../../utils/pagination.js';

export async function insertConversation(supabase, row) {
  const { data, error } = await supabase
    .from('assistant_conversations')
    .insert(row)
    .select('*')
    .single();
  if (error) throw error;
  return data;
}

export async function listUserConversations(supabase, { page = 1, limit = 30, screeningSessionId = null }) {
  const { from, to } = getPaginationRange(page, limit);
  let query = supabase
    .from('assistant_conversations')
    .select('*', { count: 'exact' })
    .order('last_message_at', { ascending: false })
    .range(from, to);

  if (screeningSessionId) {
    query = query.eq('screening_session_id', screeningSessionId);
  }

  const { data, error, count } = await query;
  if (error) throw error;
  return { items: data || [], total: count || 0 };
}

export async function getConversationById(supabase, conversationId) {
  const { data, error } = await supabase
    .from('assistant_conversations')
    .select('*')
    .eq('id', conversationId)
    .maybeSingle();

  if (error) throw error;
  if (!data) throw new NotFoundError(`Conversation not found: ${conversationId}`);
  return data;
}

export async function listConversationMessages(supabase, conversationId) {
  const { data, error } = await supabase
    .from('assistant_messages')
    .select('*')
    .eq('conversation_id', conversationId)
    .order('created_at', { ascending: true });

  if (error) throw error;
  return data || [];
}

export async function listRecentCompletedMessages(supabase, conversationId, limit = 12) {
  const { data, error } = await supabase
    .from('assistant_messages')
    .select('id, role, content, status, created_at')
    .eq('conversation_id', conversationId)
    .eq('status', 'completed')
    .order('created_at', { ascending: false })
    .limit(limit);

  if (error) throw error;
  return (data || []).reverse();
}

export async function insertConversationMessage(supabase, row) {
  const { data, error } = await supabase
    .from('assistant_messages')
    .insert(row)
    .select('*')
    .single();
  if (error) throw error;
  return data;
}

export async function updateConversationMeta(supabase, conversationId, updates) {
  const { data, error } = await supabase
    .from('assistant_conversations')
    .update(updates)
    .eq('id', conversationId)
    .select('*')
    .single();
  if (error) throw error;
  return data;
}

export async function deleteConversationById(supabase, conversationId) {
  const { data, error } = await supabase
    .from('assistant_conversations')
    .delete()
    .eq('id', conversationId)
    .select('id')
    .maybeSingle();

  if (error) throw error;
  if (!data) throw new NotFoundError(`Conversation not found: ${conversationId}`);
  return data;
}
