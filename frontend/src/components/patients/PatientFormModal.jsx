import { useEffect, useState } from 'react';
import { Modal } from '../common/Modal.jsx';
import { ErrorAlert } from '../common/StateFeedback.jsx';
import { extractErrorMessage } from '../../utils/formatters.js';

const INITIAL_FORM = {
  externalPatientCode: '',
  fullName: '',
  dateOfBirth: '',
  sexAtBirth: 'unknown',
  demographicGroup: '',
  contactPhone: '',
  contactEmail: '',
  consentStatus: 'pending',
};

export function PatientFormModal({ open, onClose, onSubmit, initialPatient = null }) {
  const [form, setForm] = useState(INITIAL_FORM);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (initialPatient) {
      setForm({
        externalPatientCode: initialPatient.external_patient_code || '',
        fullName: initialPatient.full_name || '',
        dateOfBirth: initialPatient.date_of_birth || '',
        sexAtBirth: initialPatient.sex_at_birth || 'unknown',
        demographicGroup: initialPatient.demographic_group || '',
        contactPhone: initialPatient.contact_phone || '',
        contactEmail: initialPatient.contact_email || '',
        consentStatus: initialPatient.consent_status || 'pending',
      });
    } else {
      setForm(INITIAL_FORM);
    }
    setError('');
  }, [initialPatient, open]);

  const handleChange = (field, value) => {
    setForm((prev) => ({ ...prev, [field]: value }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    setError('');
    try {
      const payload = {
        externalPatientCode: form.externalPatientCode.trim(),
        fullName: form.fullName.trim(),
        dateOfBirth: form.dateOfBirth || null,
        sexAtBirth: form.sexAtBirth,
        demographicGroup: form.demographicGroup.trim() || null,
        contactPhone: form.contactPhone.trim() || null,
        contactEmail: form.contactEmail.trim() || null,
        consentStatus: form.consentStatus,
      };
      await onSubmit(payload);
      onClose();
    } catch (err) {
      setError(extractErrorMessage(err, 'Failed to save patient record'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={initialPatient ? 'Edit Patient Record' : 'Register New Patient'}
      subtitle="Patient records are protected by user ownership and Supabase RLS policies."
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && <ErrorAlert title="Validation Error" message={error} />}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="patient-code" className="ui-label">
              Patient Code *
            </label>
            <input
              id="patient-code"
              type="text"
              required
              value={form.externalPatientCode}
              onChange={(e) => handleChange('externalPatientCode', e.target.value)}
              placeholder="e.g. PAT-2026-001"
              className="ui-input"
            />
          </div>

          <div>
            <label htmlFor="patient-name" className="ui-label">
              Full Name *
            </label>
            <input
              id="patient-name"
              type="text"
              required
              value={form.fullName}
              onChange={(e) => handleChange('fullName', e.target.value)}
              placeholder="Full legal name"
              className="ui-input"
            />
          </div>

          <div>
            <label htmlFor="patient-dob" className="ui-label">
              Date of Birth
            </label>
            <input
              id="patient-dob"
              type="date"
              value={form.dateOfBirth}
              onChange={(e) => handleChange('dateOfBirth', e.target.value)}
              className="ui-input"
            />
          </div>

          <div>
            <label htmlFor="patient-sex" className="ui-label">
              Sex at Birth
            </label>
            <select
              id="patient-sex"
              value={form.sexAtBirth}
              onChange={(e) => handleChange('sexAtBirth', e.target.value)}
              className="ui-input"
            >
              <option value="unknown">Unknown</option>
              <option value="female">Female</option>
              <option value="male">Male</option>
              <option value="intersex">Intersex</option>
              <option value="prefer_not_to_say">Prefer not to say</option>
            </select>
          </div>

          <div>
            <label htmlFor="patient-phone" className="ui-label">
              Contact Phone
            </label>
            <input
              id="patient-phone"
              type="tel"
              value={form.contactPhone}
              onChange={(e) => handleChange('contactPhone', e.target.value)}
              className="ui-input"
            />
          </div>

          <div>
            <label htmlFor="patient-email" className="ui-label">
              Contact Email
            </label>
            <input
              id="patient-email"
              type="email"
              value={form.contactEmail}
              onChange={(e) => handleChange('contactEmail', e.target.value)}
              className="ui-input"
            />
          </div>

          <div>
            <label htmlFor="patient-consent" className="ui-label">
              Screening Consent Status
            </label>
            <select
              id="patient-consent"
              value={form.consentStatus}
              onChange={(e) => handleChange('consentStatus', e.target.value)}
              className="ui-input"
            >
              <option value="pending">Pending</option>
              <option value="granted">Granted</option>
              <option value="revoked">Revoked</option>
            </select>
          </div>

          <div>
            <label htmlFor="patient-demo" className="ui-label">
              Demographic Group (Optional)
            </label>
            <input
              id="patient-demo"
              type="text"
              value={form.demographicGroup}
              onChange={(e) => handleChange('demographicGroup', e.target.value)}
              placeholder="Self-reported only"
              className="ui-input"
            />
          </div>
        </div>

        <div className="flex justify-end gap-2 border-t border-[var(--color-border-subtle)] pt-4">
          <button
            type="button"
            onClick={onClose}
            className="ui-btn-secondary"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="ui-btn-primary"
          >
            {submitting ? 'Saving...' : initialPatient ? 'Update Patient' : 'Register Patient'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
