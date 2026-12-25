import { Outlet } from 'react-router-dom';

const css = `
.auth{min-height:100vh;display:grid;place-items:center;padding:24px;position:relative;overflow:hidden;isolation:isolate;background:linear-gradient(180deg,#12304D,#0A1A2B)}
.auth::before,.auth::after{content:"";position:absolute;width:460px;height:460px;border-radius:50%;background:radial-gradient(circle,rgb(95 165 220/.5),transparent 70%);animation:auth-float 4s ease-in-out infinite alternate;pointer-events:none}
.auth::before{top:-120px;left:-100px}
.auth::after{bottom:-140px;right:-100px;animation-delay:-2s}
.auth-wrap{position:relative;z-index:1;width:min(400px,100%);animation:auth-in .6s ease-out}
.auth-wrap::before{content:"";position:absolute;z-index:-1;top:50%;left:50%;width:680px;height:680px;margin:-340px;border-radius:50%;border:2px solid transparent;border-top-color:#D2AE69;border-bottom-color:rgb(143 184 216/.5);animation:auth-spin 10s linear infinite;pointer-events:none}
.auth-brand{text-align:center;color:#fff;font-size:24px;font-weight:600;margin-bottom:20px}
.auth-card{background:#fff;color:#14253A;border-radius:14px;padding:36px 32px;box-shadow:0 24px 48px -24px rgb(0 0 0/.5)}
.auth-card>*{animation:auth-in .5s .2s ease-out backwards}
.auth-title{font-size:20px;font-weight:600;margin-bottom:4px;color:#14253A}
.auth-sub{color:#5C6B7D;font-size:13px;line-height:1.5;margin-bottom:20px}
.auth-card input:not([type=checkbox]){width:100%;min-height:44px;border:1px solid #D5DEE8;border-radius:8px;background-color:#fff;color:#14253A;transition:border-color .2s,box-shadow .2s}
.auth-card input:focus{outline:none;border-color:#1F5C8B;box-shadow:0 0 0 3px rgb(31 92 139/.18)}
.auth-card button[type=submit]{width:100%;min-height:46px;border:0;border-radius:8px;background:#163A5F;color:#fff;font-weight:600;cursor:pointer;transition:background-color .2s,translate .2s}
.auth-card button[type=submit]:hover:not(:disabled){background:#1F5C8B;translate:0 -2px}
.auth-card button[type=submit]:disabled{opacity:.6;cursor:wait}
.auth-card a{color:#1F5C8B;font-weight:500}
.auth-note{text-align:center;color:#A9C1D6;font-size:13px;margin-top:16px}
@keyframes auth-in{from{opacity:0;translate:0 14px}}
@keyframes auth-float{to{translate:50px 40px;scale:1.15}}
@keyframes auth-spin{to{rotate:360deg}}
@media (prefers-reduced-motion:reduce){.auth,.auth *,.auth::before,.auth::after,.auth-wrap::before{animation:none!important;transition:none!important}}
.auth{background:linear-gradient(180deg,#26243F,#17162A)}
.auth::before,.auth::after{background:radial-gradient(circle,rgb(139 124 214/.25),transparent 70%)}
.auth-card{color:#1F1D33}
.auth-sub{color:#64627A}
.auth-card input:not([type=checkbox]){border-color:#DAD9E6;color:#1F1D33}
.auth-card input:focus{border-color:#5B4BA8;box-shadow:0 0 0 3px rgb(91 75 168/.18)}
.auth-card button[type=submit]{background:#4C3F91}
.auth-card button[type=submit]:hover:not(:disabled){background:#5B4BA8}
.auth-card a{color:#4C3F91}
.auth-note{color:#B7B5CC}
`;

export default function AuthPageShell({ title, description, subtitle, children, footer }) {
  const leadText = subtitle ?? description;
  return (
    <main className="auth">
      <style>{css}</style>
      <div className="auth-wrap">
        <p className="auth-brand">FundasImg</p>
        <div className="auth-card">
          {title && <h1 className="auth-title">{title}</h1>}
          {leadText && <p className="auth-sub">{leadText}</p>}
          {children ?? <Outlet />}
          {footer}
        </div>
        <p className="auth-note">Decision support only</p>
      </div>
    </main>
  );
}

export { AuthPageShell };