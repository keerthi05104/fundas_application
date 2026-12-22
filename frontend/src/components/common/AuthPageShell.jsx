import { ClipboardCheck, Eye, Image, Users } from 'lucide-react';
import { APP_NAME } from '../../constants/clinical.js';

const WORKFLOW_ITEMS = [
  { icon: Users, label: 'Patient records and screening history' },
  { icon: Image, label: 'Retinal image quality review' },
  { icon: ClipboardCheck, label: 'DR and glaucoma decision support' },
];

export function AuthPageShell({ title, description, children }) {
  return (
    <main className="min-h-screen bg-bg lg:grid lg:grid-cols-[minmax(320px,0.82fr)_minmax(0,1.18fr)]">
      <aside className="flex items-center justify-between gap-5 bg-navy-900 px-5 py-4 text-white sm:px-8 lg:min-h-screen lg:flex-col lg:items-stretch lg:px-12 lg:py-10">
        <div className="flex items-center gap-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-blue-700 text-white">
            <Eye className="h-[18px] w-[18px]" aria-hidden="true" />
          </span>
          <div>
            <p className="text-sm font-semibold tracking-tight">{APP_NAME}</p>
            <p className="text-[11px] text-slate-300">Clinical screening workspace</p>
          </div>
        </div>

        <section className="hidden max-w-xl lg:block">
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-teal-200">
            Retinal screening
          </p>
          <h2 className="mt-4 max-w-md text-3xl font-semibold leading-tight tracking-tight text-white">
            Clear clinical workflows, from image to review.
          </h2>
          <p className="mt-4 max-w-md text-sm leading-6 text-slate-300">
            Keep patient context, screening quality, and model-supported findings together for
            clinician review.
          </p>
          <ul className="mt-8 space-y-4">
            {WORKFLOW_ITEMS.map(({ icon: Icon, label }) => (
              <li key={label} className="flex items-center gap-3 text-sm text-slate-200">
                <Icon className="h-4 w-4 shrink-0 text-teal-200" aria-hidden="true" />
                {label}
              </li>
            ))}
          </ul>
        </section>

        <p className="hidden border-t border-white/15 pt-5 text-xs leading-relaxed text-slate-300 lg:block">
          Screening results support clinical review and are not a standalone diagnosis.
        </p>
      </aside>

      <section className="flex min-w-0 items-center justify-center px-4 py-8 sm:px-8 lg:px-12 lg:py-10">
        <div className="w-full max-w-md">
          <header className="mb-5">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-secondary">
              Secure clinical access
            </p>
            <h1 className="mt-1 text-2xl font-semibold tracking-tight text-text-strong">
              {title}
            </h1>
            <p className="mt-1.5 text-sm leading-relaxed text-muted">{description}</p>
          </header>
          <div className="space-y-4">{children}</div>
        </div>
      </section>
    </main>
  );
}
