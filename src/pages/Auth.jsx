import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  FileText,
  KeyRound,
  Loader2,
  LockKeyhole,
  Mail,
  ReceiptText,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { api } from '../lib/api.js';
import { Field, Notice } from '../components/ui.jsx';
import RecoveryCodes from '../components/RecoveryCodes.jsx';
import { cx } from '../lib/format.js';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function cleanCode(value) {
  return String(value || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
}

export default function Auth({ onAuthed }) {
  const [mode, setMode] = useState('register');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState({});
  const [serverError, setServerError] = useState('');
  const [busy, setBusy] = useState('');
  const [issuedCodes, setIssuedCodes] = useState(null);
  const [emailRecovery, setEmailRecovery] = useState(false);

  // Recuperación de contraseña
  const [recoverMethod, setRecoverMethod] = useState('codes');
  const [recoverStep, setRecoverStep] = useState('request');
  const [recoverEmail, setRecoverEmail] = useState('');
  const [recoverCode, setRecoverCode] = useState('');
  const [recoverPassword, setRecoverPassword] = useState('');
  const [recoverErrors, setRecoverErrors] = useState({});
  const [recoverError, setRecoverError] = useState('');
  const [recoverNotice, setRecoverNotice] = useState('');
  const [recoverBusy, setRecoverBusy] = useState('');

  const isRegister = mode === 'register';
  const isLogin = mode === 'login';
  const isRecover = mode === 'recover';

  useEffect(() => {
    let active = true;
    api.authConfig()
      .then((config) => {
        if (active) setEmailRecovery(Boolean(config?.emailRecovery));
      })
      .catch(() => {
        if (active) setEmailRecovery(false);
      });
    return () => { active = false; };
  }, []);

  const resetRecoverState = () => {
    setRecoverStep('request');
    setRecoverCode('');
    setRecoverPassword('');
    setRecoverErrors({});
    setRecoverError('');
    setRecoverNotice('');
    setRecoverBusy('');
  };

  const switchMode = (next) => {
    setMode(next);
    setErrors({});
    setServerError('');
    resetRecoverState();
  };

  const startRecover = () => {
    setRecoverEmail(email);
    switchMode('recover');
  };

  const finish = async () => {
    const book = await api.bootstrap();
    await onAuthed(book);
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (busy) return;
    setServerError('');
    const nextErrors = {};
    if (isRegister && name.trim().length < 2) nextErrors.name = 'Ingresa tu nombre.';
    if (!EMAIL_RE.test(email.trim())) nextErrors.email = 'Ingresa un correo electrónico válido.';
    if (password.length < 6) nextErrors.password = 'Usa al menos 6 caracteres.';
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length) return;
    setBusy('form');
    try {
      if (isRegister) {
        const result = await api.register({ name: name.trim(), email: email.trim(), password });
        if (result?.recoveryCodes?.length) {
          setIssuedCodes(result.recoveryCodes);
          setBusy('');
          return;
        }
      } else {
        await api.login({ email: email.trim(), password });
      }
      await finish();
    } catch (error) {
      setServerError(error.message);
      setBusy('');
    }
  };

  const handleContinueAfterCodes = async () => {
    if (busy) return;
    setServerError('');
    setBusy('form');
    try {
      await finish();
    } catch (error) {
      setServerError(error.message);
      setBusy('');
    }
  };

  const handleDemo = async () => {
    if (busy) return;
    setServerError('');
    setBusy('demo');
    try {
      await api.login({ email: 'demo@cierre.pe', password: 'demo1234' });
      await finish();
    } catch (error) {
      setServerError(error.message);
      setBusy('');
    }
  };

  const validateRecover = () => {
    const next = {};
    if (!EMAIL_RE.test(recoverEmail.trim())) next.recoverEmail = 'Ingresa el correo de tu cuenta.';
    const needsCode = recoverMethod === 'codes' || recoverStep === 'sent';
    if (needsCode) {
      if (recoverMethod === 'codes' && cleanCode(recoverCode).length !== 8) {
        next.recoverCode = 'Escribe un código de 8 caracteres (por ejemplo, ABCD-EFGH).';
      }
      if (recoverMethod === 'email' && recoverStep === 'sent' && !/^\d{6}$/.test(recoverCode.replace(/\D/g, ''))) {
        next.recoverCode = 'Escribe el código de 6 dígitos que llegó a tu correo.';
      }
      if (recoverPassword.length < 6) next.recoverPassword = 'La nueva contraseña debe tener al menos 6 caracteres.';
    }
    setRecoverErrors(next);
    return Object.keys(next).length === 0;
  };

  const handleRecover = async (event) => {
    event.preventDefault();
    if (recoverBusy) return;
    setRecoverError('');
    setRecoverNotice('');
    if (!validateRecover()) return;
    setRecoverBusy('form');
    try {
      if (recoverMethod === 'codes') {
        await api.resetWithRecoveryCode({
          email: recoverEmail.trim(),
          code: recoverCode,
          newPassword: recoverPassword,
        });
        await finish();
        return;
      }
      if (recoverStep === 'request') {
        const result = await api.requestEmailRecovery(recoverEmail.trim());
        setRecoverNotice(result?.message || 'Si el correo está registrado, te enviamos un código.');
        setRecoverStep('sent');
        setRecoverCode('');
        setRecoverPassword('');
        setRecoverErrors({});
        setRecoverBusy('');
        return;
      }
      await api.resetWithEmailCode({
        email: recoverEmail.trim(),
        code: recoverCode,
        newPassword: recoverPassword,
      });
      await finish();
    } catch (error) {
      setRecoverError(error.message);
      setRecoverBusy('');
    }
  };

  return (
    <div className="onboarding auth-screen">
      <section className="onboarding-side">
        <div className="onboarding-brand">
          <span className="brand-mark brand-mark-light">C<i>.</i></span>
          <div>
            <strong>Cierre</strong>
            <span>contabilidad · perú</span>
          </div>
        </div>

        <div className="onboarding-pitch">
          <span className="eyebrow eyebrow-light">Tu cuenta, tu libro</span>
          <h1>Cada cuenta guarda su propio libro contable.</h1>
          <p>
            Crea tu cuenta, registra tus empresas y trabaja con calma. Lo que avanzas queda guardado
            en tu cuenta: puedes cerrar sesión y continuar después, incluso una factura a medio llenar.
          </p>
          <ul className="onboarding-benefits">
            <li>
              <span><FileText size={18} /></span>
              <div>
                <strong>Tus facturas siempre a mano</strong>
                <p>Las facturas emitidas y los borradores quedan en tu cuenta, no en este navegador.</p>
              </div>
            </li>
            <li>
              <span><ReceiptText size={18} /></span>
              <div>
                <strong>Retoma donde te quedaste</strong>
                <p>Al volver a entrar recuperas tu última empresa, la sección abierta y la factura sin terminar.</p>
              </div>
            </li>
            <li>
              <span><ShieldCheck size={18} /></span>
              <div>
                <strong>Contraseña protegida</strong>
                <p>Tu contraseña se guarda cifrada. Si la olvidas, recuperas el acceso con tus códigos o por correo.</p>
              </div>
            </li>
          </ul>
        </div>

        <p className="onboarding-quote">
          “Las cuentas claras también se ven bonitas.”
        </p>
      </section>

      <section className="onboarding-main">
        <div className="onboarding-card auth-card">
          {issuedCodes ? (
            <>
              <span className="eyebrow">Cuenta creada</span>
              <h2>Guarda tus códigos de recuperación</h2>
              <p className="onboarding-lead">
                Son 10 códigos para volver a entrar si olvidas tu contraseña. Cópialos o descarga el archivo
                y guárdalo en un lugar seguro. Esta lista se muestra una sola vez.
              </p>
              {serverError && <Notice tone="warn">{serverError}</Notice>}
              <RecoveryCodes
                codes={issuedCodes}
                onContinue={handleContinueAfterCodes}
                busy={busy === 'form'}
              />
            </>
          ) : isRecover ? (
            <>
              <span className="eyebrow">Recuperar acceso</span>
              <h2>Recupera tu cuenta</h2>
              <p className="onboarding-lead">
                Elige cómo recuperar tu acceso. Al definir una nueva contraseña se cierran las sesiones
                abiertas en otros equipos.
              </p>

              <div className="auth-tabs" role="tablist" aria-label="Método de recuperación">
                <button
                  type="button"
                  role="tab"
                  aria-selected={recoverMethod === 'codes'}
                  className={cx('auth-tab', recoverMethod === 'codes' && 'is-active')}
                  onClick={() => { setRecoverMethod('codes'); resetRecoverState(); }}
                >
                  Código de recuperación
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={recoverMethod === 'email'}
                  className={cx('auth-tab', recoverMethod === 'email' && 'is-active')}
                  onClick={() => { setRecoverMethod('email'); resetRecoverState(); }}
                >
                  Por correo
                </button>
              </div>

              {recoverError && <Notice tone="warn">{recoverError}</Notice>}
              {recoverNotice && <Notice tone="info">{recoverNotice}</Notice>}

              {recoverMethod === 'email' && !emailRecovery && (
                <Notice tone="info">
                  La recuperación por correo no está disponible en este servidor.
                  Usa uno de tus códigos de recuperación.
                </Notice>
              )}

              <form onSubmit={handleRecover} noValidate>
                <div className="auth-fields">
                  {recoverMethod === 'codes' && (
                    <>
                      <Field label="Correo electrónico de tu cuenta" required error={recoverErrors.recoverEmail}>
                        <input
                          type="email"
                          value={recoverEmail}
                          onChange={(event) => {
                            setRecoverEmail(event.target.value);
                            setRecoverErrors((previous) => ({ ...previous, recoverEmail: undefined }));
                          }}
                          placeholder="tucorreo@ejemplo.pe"
                          autoComplete="email"
                          aria-invalid={Boolean(recoverErrors.recoverEmail)}
                        />
                      </Field>
                      <Field
                        label="Código de recuperación"
                        required
                        error={recoverErrors.recoverCode}
                        hint="Uno de los códigos que guardaste al crear tu cuenta. Ej.: ABCD-EFGH."
                      >
                        <input
                          type="text"
                          value={recoverCode}
                          onChange={(event) => {
                            setRecoverCode(cleanCode(event.target.value));
                            setRecoverErrors((previous) => ({ ...previous, recoverCode: undefined }));
                          }}
                          placeholder="ABCD-EFGH"
                          autoComplete="one-time-code"
                          autoCapitalize="characters"
                          spellCheck={false}
                          aria-invalid={Boolean(recoverErrors.recoverCode)}
                          className="code-input"
                        />
                      </Field>
                      <Field label="Nueva contraseña" required error={recoverErrors.recoverPassword} hint="Mínimo 6 caracteres.">
                        <input
                          type="password"
                          value={recoverPassword}
                          onChange={(event) => {
                            setRecoverPassword(event.target.value);
                            setRecoverErrors((previous) => ({ ...previous, recoverPassword: undefined }));
                          }}
                          placeholder="Crea tu nueva contraseña"
                          autoComplete="new-password"
                          aria-invalid={Boolean(recoverErrors.recoverPassword)}
                        />
                      </Field>
                    </>
                  )}

                  {recoverMethod === 'email' && recoverStep === 'request' && (
                    <Field label="Correo electrónico de tu cuenta" required error={recoverErrors.recoverEmail}>
                      <input
                        type="email"
                        value={recoverEmail}
                        onChange={(event) => {
                          setRecoverEmail(event.target.value);
                          setRecoverErrors((previous) => ({ ...previous, recoverEmail: undefined }));
                        }}
                        placeholder="tucorreo@ejemplo.pe"
                        autoComplete="email"
                        aria-invalid={Boolean(recoverErrors.recoverEmail)}
                        disabled={!emailRecovery}
                      />
                    </Field>
                  )}

                  {recoverMethod === 'email' && recoverStep === 'sent' && (
                    <>
                      <Field label="Correo electrónico de tu cuenta" required error={recoverErrors.recoverEmail}>
                        <input
                          type="email"
                          value={recoverEmail}
                          onChange={(event) => {
                            setRecoverEmail(event.target.value);
                            setRecoverErrors((previous) => ({ ...previous, recoverEmail: undefined }));
                          }}
                          autoComplete="email"
                          aria-invalid={Boolean(recoverErrors.recoverEmail)}
                        />
                      </Field>
                      <Field
                        label="Código de 6 dígitos"
                        required
                        error={recoverErrors.recoverCode}
                        hint="Vence en 15 minutos y sirve una sola vez."
                      >
                        <input
                          type="text"
                          inputMode="numeric"
                          value={recoverCode}
                          onChange={(event) => {
                            setRecoverCode(event.target.value.replace(/\D/g, '').slice(0, 6));
                            setRecoverErrors((previous) => ({ ...previous, recoverCode: undefined }));
                          }}
                          placeholder="000000"
                          autoComplete="one-time-code"
                          aria-invalid={Boolean(recoverErrors.recoverCode)}
                          className="code-input"
                        />
                      </Field>
                      <Field label="Nueva contraseña" required error={recoverErrors.recoverPassword} hint="Mínimo 6 caracteres.">
                        <input
                          type="password"
                          value={recoverPassword}
                          onChange={(event) => {
                            setRecoverPassword(event.target.value);
                            setRecoverErrors((previous) => ({ ...previous, recoverPassword: undefined }));
                          }}
                          placeholder="Crea tu nueva contraseña"
                          autoComplete="new-password"
                          aria-invalid={Boolean(recoverErrors.recoverPassword)}
                        />
                      </Field>
                    </>
                  )}
                </div>

                <div className="onboarding-actions">
                  <span className="onboarding-note">
                    <ShieldCheck size={15} />
                    {recoverMethod === 'codes'
                      ? 'Cada código sirve una sola vez.'
                      : recoverStep === 'request'
                        ? 'Te enviaremos un código de 6 dígitos.'
                        : 'Revisa también la carpeta de spam.'}
                  </span>
                  {recoverMethod === 'email' && recoverStep === 'request' ? (
                    <button type="submit" className="btn btn-primary btn-lg" disabled={Boolean(recoverBusy) || !emailRecovery}>
                      {recoverBusy ? <Loader2 size={18} className="spin" /> : <Mail size={17} />}
                      {recoverBusy ? 'Enviando…' : 'Enviar código a mi correo'}
                    </button>
                  ) : (
                    <button type="submit" className="btn btn-primary btn-lg" disabled={Boolean(recoverBusy)}>
                      {recoverBusy ? <Loader2 size={18} className="spin" /> : <KeyRound size={17} />}
                      {recoverBusy ? 'Validando…' : 'Cambiar contraseña y entrar'}
                    </button>
                  )}
                </div>
              </form>

              {recoverMethod === 'email' && recoverStep === 'sent' && emailRecovery && (
                <button
                  type="button"
                  className="text-link auth-forgot"
                  onClick={() => { setRecoverStep('request'); setRecoverCode(''); setRecoverPassword(''); setRecoverErrors({}); setRecoverError(''); setRecoverNotice(''); }}
                >
                  Volver a pedir el código
                </button>
              )}

              <div className="auth-back-row">
                <button type="button" className="text-link" onClick={() => switchMode('login')}>
                  <ArrowLeft size={14} /> Volver a iniciar sesión
                </button>
              </div>
            </>
          ) : (
            <>
              <span className="eyebrow">{isRegister ? 'Primer paso' : 'Bienvenido de vuelta'}</span>
              <h2>{isRegister ? 'Crea tu cuenta' : 'Inicia sesión'}</h2>
              <p className="onboarding-lead">
                {isRegister
                  ? 'Solo necesitas tu nombre, un correo y una contraseña. Después registras tu primera empresa.'
                  : 'Entra con tu correo y continúa justo donde lo dejaste.'}
              </p>

              <div className="auth-tabs" role="tablist" aria-label="Cuenta">
                <button
                  type="button"
                  role="tab"
                  aria-selected={isRegister}
                  className={cx('auth-tab', isRegister && 'is-active')}
                  onClick={() => switchMode('register')}
                >
                  Crear cuenta
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={isLogin}
                  className={cx('auth-tab', isLogin && 'is-active')}
                  onClick={() => switchMode('login')}
                >
                  Iniciar sesión
                </button>
              </div>

              {serverError && <Notice tone="warn">{serverError}</Notice>}

              <form onSubmit={handleSubmit} noValidate>
                <div className="auth-fields">
                  {isRegister && (
                    <Field label="Tu nombre" required error={errors.name}>
                      <input
                        type="text"
                        value={name}
                        onChange={(event) => {
                          setName(event.target.value);
                          setErrors((previous) => ({ ...previous, name: undefined }));
                        }}
                        placeholder="Ej.: Lucía Ramírez"
                        autoComplete="name"
                        aria-invalid={Boolean(errors.name)}
                      />
                    </Field>
                  )}
                  <Field label="Correo electrónico" required error={errors.email}>
                    <input
                      type="email"
                      value={email}
                      onChange={(event) => {
                        setEmail(event.target.value);
                        setErrors((previous) => ({ ...previous, email: undefined }));
                      }}
                      placeholder="tucorreo@ejemplo.pe"
                      autoComplete="email"
                      aria-invalid={Boolean(errors.email)}
                    />
                  </Field>
                  <Field
                    label="Contraseña"
                    required
                    error={errors.password}
                    hint={isRegister ? 'Mínimo 6 caracteres. La guardamos cifrada.' : undefined}
                  >
                    <input
                      type="password"
                      value={password}
                      onChange={(event) => {
                        setPassword(event.target.value);
                        setErrors((previous) => ({ ...previous, password: undefined }));
                      }}
                      placeholder={isRegister ? 'Crea una contraseña' : 'Tu contraseña'}
                      autoComplete={isRegister ? 'new-password' : 'current-password'}
                      aria-invalid={Boolean(errors.password)}
                    />
                  </Field>
                  {isLogin && (
                    <button type="button" className="text-link auth-forgot" onClick={startRecover}>
                      ¿Olvidaste tu contraseña?
                    </button>
                  )}
                </div>

                <div className="onboarding-actions">
                  <span className="onboarding-note">
                    <CheckCircle2 size={15} />
                    {isRegister
                      ? 'Recibirás 10 códigos para recuperar tu cuenta si olvidas la contraseña.'
                      : 'Tu libro y tus borradores te esperan.'}
                  </span>
                  <button type="submit" className="btn btn-primary btn-lg" disabled={Boolean(busy)}>
                    {busy === 'form' ? <Loader2 size={18} className="spin" /> : <LockKeyhole size={17} />}
                    {busy === 'form'
                      ? (isRegister ? 'Creando tu cuenta…' : 'Entrando…')
                      : (isRegister ? 'Crear mi cuenta' : 'Entrar a mi libro')}
                    {!busy && <ArrowRight size={17} />}
                  </button>
                </div>
              </form>

              <div className="onboarding-demo">
                <div>
                  <strong>¿Solo quieres mirar primero?</strong>
                  <p>Entra a la cuenta de ejemplo con un estudio contable de muestra.</p>
                </div>
                <button type="button" className="btn btn-ghost" onClick={handleDemo} disabled={Boolean(busy)}>
                  {busy === 'demo' ? <Loader2 size={16} className="spin" /> : <Sparkles size={16} />}
                  {busy === 'demo' ? 'Entrando…' : 'Ver datos de ejemplo'}
                </button>
              </div>
            </>
          )}
        </div>
      </section>
    </div>
  );
}
