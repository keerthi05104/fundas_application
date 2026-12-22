export async function getProfileById(supabase, userId) {
  const { data, error } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', userId)
    .single();
  if (error) throw error;
  return data;
}

export async function getUserRoles(supabase, userId) {
  const { data, error } = await supabase
    .from('user_roles')
    .select('role, granted_at, is_active')
    .eq('user_id', userId)
    .eq('is_active', true)
    .is('revoked_at', null);
  if (error) throw error;
  return data || [];
}

export async function updateProfileById(supabase, userId, updates) {
  const { data, error } = await supabase
    .from('profiles')
    .update(updates)
    .eq('id', userId)
    .select('*')
    .single();
  if (error) throw error;
  return data;
}

export async function listUserConsents(supabase, userId) {
  const { data, error } = await supabase
    .from('user_consents')
    .select('*')
    .eq('user_id', userId)
    .order('created_at', { ascending: false });
  if (error) throw error;
  return data || [];
}

export async function listLinkedPatientConsents(supabase, userId) {
  const { data: linkedPatients, error: patErr } = await supabase
    .from('patients')
    .select('id')
    .eq('patient_user_id', userId)
    .is('deleted_at', null);
  if (patErr) throw patErr;

  const patientIds = (linkedPatients || []).map((p) => p.id);
  if (patientIds.length === 0) return [];

  const { data, error } = await supabase
    .from('user_consents')
    .select('*')
    .in('patient_id', patientIds)
    .in('consent_subject', ['patient_clinical', 'research_participation'])
    .order('created_at', { ascending: false });
  if (error) throw error;
  return data || [];
}

export async function insertUserConsent(supabase, consentRow) {
  const { data, error } = await supabase
    .from('user_consents')
    .insert(consentRow)
    .select('*')
    .single();
  if (error) throw error;
  return data;
}
