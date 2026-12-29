import React, { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Building2, LogIn, ArrowLeft, CheckCircle2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { roleHomePath } from '../types/hms';
import { FormError, inputClass } from '../components/ui/Common';

const DEMO_ACCOUNTS = [
  { role: 'Admin', email: 'admin@citycare.com', pass: 'admin123', desc: 'Full hospital control' },
  { role: 'Doctor', email: 'doctor@citycare.com', pass: 'doctor123', desc: 'Dr. Rajesh Sharma · Cardiology' },
  { role: 'Receptionist', email: 'reception@citycare.com', pass: 'reception123', desc: 'Tokens, booking & billing' },
  { role: 'Patient', email: 'patient@citycare.com', pass: 'patient123', desc: 'Aarav Patel · CC-1001' },
];

export function LoginPage() {
  const { login } = useAuth();
  const { showSuccess, showError } = useToast();
  const navigate = useNavigate();
  const [params] = useSearchParams();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [selectedDemo, setSelectedDemo] = useState<string | null>(null);
  const [errors, setErrors] = useState<{ email?: string; password?: string; form?: string }>({});
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const nextErrors: { email?: string; password?: string } = {};
    if (!email.trim()) {
      nextErrors.email = 'Please enter your email address.';
    } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      nextErrors.email = 'Please enter a valid email address.';
    }
    if (!password) {
      nextErrors.password = 'Please enter your password.';
    }
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    setSubmitting(true);
    try {
      const user = await login(email.trim(), password);
      showSuccess(`Welcome back, ${user.full_name}.`);
      const redirect = params.get('redirect');
      if (redirect === 'book' && user.role === 'patient') {
        navigate('/patient/book', { replace: true });
      } else {
        navigate(roleHomePath(user.role), { replace: true });
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Wrong email or password.';
      setErrors({ form: msg });
      showError(msg);
    } finally {
      setSubmitting(false);
    }
  };

  const fillDemo = (demoEmail: string, demoPass: string) => {
    setEmail(demoEmail);
    setPassword(demoPass);
    setSelectedDemo(demoEmail);
    setErrors({});
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] flex flex-col">
      <header className="bg-white border-b border-slate-200 px-6 h-16 flex items-center justify-between">
        <Link to="/" className="flex items-center gap-2 text-[#0B4F8C] font-bold font-display">
          <Building2 className="w-5 h-5" />
          City Care Hospital
        </Link>
        <Link to="/" className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-[#0B4F8C]">
          <ArrowLeft className="w-4 h-4" />
          Back to Home
        </Link>
      </header>

      <main className="flex-1 flex items-center justify-center p-6">
        <div className="w-full max-w-4xl grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Login Card */}
          <div className="lg:col-span-6 bg-white border border-slate-200 rounded-2xl p-7 sm:p-8">
            <h1 className="text-2xl font-bold text-slate-900 font-display">Hospital Portal Login</h1>
            <p className="mt-1.5 text-sm text-slate-600">
              One common login for Patient, Doctor, Receptionist, and Admin. You will be directed to
              your role dashboard automatically.
            </p>

            <form onSubmit={handleSubmit} noValidate className="mt-6 space-y-4">
              {errors.form && (
                <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-sm font-medium text-red-800" role="alert">
                  {errors.form}
                </div>
              )}

              <div>
                <label htmlFor="login-email" className="block text-sm font-semibold text-slate-700 mb-1.5">
                  Email Address
                </label>
                <input
                  id="login-email"
                  name="email"
                  type="email"
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    setSelectedDemo(null);
                  }}
                  placeholder="you@citycare.com"
                  className={inputClass}
                  autoComplete="email"
                />
                <FormError message={errors.email || ''} />
              </div>

              <div>
                <label htmlFor="login-password" className="block text-sm font-semibold text-slate-700 mb-1.5">
                  Password
                </label>
                <input
                  id="login-password"
                  name="password"
                  type="password"
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    setSelectedDemo(null);
                  }}
                  placeholder="Enter your password"
                  className={inputClass}
                  autoComplete="current-password"
                />
                <FormError message={errors.password || ''} />
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full h-11 inline-flex items-center justify-center gap-2 text-sm font-semibold text-white bg-[#0B4F8C] rounded-lg hover:bg-[#093E70] disabled:opacity-60 transition-colors cursor-pointer"
              >
                <LogIn className="w-4 h-4" />
                {submitting ? 'Signing in...' : 'Sign In'}
              </button>
            </form>

            <div className="mt-6 pt-5 border-t border-slate-200 text-sm text-slate-600 text-center">
              New patient?{' '}
              <Link to="/signup" className="font-semibold text-[#0F766E] hover:underline">
                Create Patient Account
              </Link>
              <p className="mt-1.5 text-xs text-slate-500">
                Doctor and Receptionist accounts are created only by the Hospital Admin.
              </p>
            </div>
          </div>

          {/* Demo Accounts Reference */}
          <div className="lg:col-span-6 bg-white border border-slate-200 rounded-2xl p-7">
            <h2 className="text-lg font-bold text-slate-900 font-display">Demo Accounts</h2>
            <p className="mt-1 text-sm text-slate-600">
              Click any card below to auto-fill the login fields, then press Sign In.
            </p>

            <div className="mt-5 space-y-3">
              {DEMO_ACCOUNTS.map((acc) => {
                const isSelected = selectedDemo === acc.email;
                return (
                  <button
                    key={acc.email}
                    type="button"
                    onClick={() => fillDemo(acc.email, acc.pass)}
                    aria-pressed={isSelected}
                    className={`w-full text-left p-4 rounded-xl border transition-all cursor-pointer select-none focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0B4F8C] active:scale-[0.99] ${
                      isSelected
                        ? 'border-[#0B4F8C] bg-sky-50 shadow-sm'
                        : 'border-slate-200 bg-white hover:border-[#0B4F8C] hover:bg-sky-50/60 hover:shadow-sm'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-bold text-slate-900 font-display">{acc.role}</span>
                      {isSelected ? (
                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#0F766E]">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Filled
                        </span>
                      ) : (
                        <span className="text-xs font-semibold text-[#0B4F8C]">Click to fill</span>
                      )}
                    </div>
                    <p className="text-xs text-slate-500 mt-0.5">{acc.desc}</p>
                    <div className="mt-2.5 flex flex-wrap gap-x-4 gap-y-1 text-xs font-mono text-slate-700">
                      <span>Email: {acc.email}</span>
                      <span>Pass: {acc.pass}</span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
