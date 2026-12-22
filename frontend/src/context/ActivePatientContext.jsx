import { createContext, useCallback, useContext, useMemo, useState } from 'react';

const ActivePatientContext = createContext(null);

export function ActivePatientProvider({ children }) {
  const [activePatient, setActivePatientState] = useState(null);
  const [dashboardRefreshVersion, setDashboardRefreshVersion] = useState(0);

  const setActivePatient = useCallback((patient) => {
    if (!patient) {
      setActivePatientState(null);
      return;
    }
    setActivePatientState({
      id: patient.id,
      external_patient_code: patient.external_patient_code,
      full_name: patient.full_name,
      consent_status: patient.consent_status,
    });
  }, []);

  const clearActivePatient = useCallback(() => {
    setActivePatientState(null);
  }, []);

  const triggerDashboardRefresh = useCallback(() => {
    setDashboardRefreshVersion((v) => v + 1);
  }, []);

  const value = useMemo(
    () => ({
      activePatient,
      setActivePatient,
      clearActivePatient,
      dashboardRefreshVersion,
      triggerDashboardRefresh,
    }),
    [
      activePatient,
      setActivePatient,
      clearActivePatient,
      dashboardRefreshVersion,
      triggerDashboardRefresh,
    ]
  );

  return (
    <ActivePatientContext.Provider value={value}>{children}</ActivePatientContext.Provider>
  );
}

export function useActivePatient() {
  const ctx = useContext(ActivePatientContext);
  if (!ctx) throw new Error('useActivePatient must be used inside ActivePatientProvider');
  return ctx;
}
