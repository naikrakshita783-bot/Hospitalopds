import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Building2, UserPlus, ArrowLeft } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { FormError, inputClass } from '../components/ui/Common';

export function SignupPage() {
  const { signup } = useAuth();
  const { showSuccess, showError } = useToast();
  const navigate = useNavigate();

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [mobile, setMobile] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<{
    fullName?: string;
    email?: string;
    mobile?: string;
    password?: string;
    form?: string;
  }>({});
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const digits = mobile.replace(/\D/g, '');
    const next: typeof errors = {};

    if (!fullName.trim()) next.fullName = 'Full name is required.';
    if (!email.trim()) {
      next.email = 'Email address is required.';
    } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      next.email = 'Please enter a valid email address.';
    }
    if (digits.length < 10) {
      next.mobile = 'Mobile number must be at least 10 digits.';
    }
    if (!password) {
      next.password = 'Password is required.';
    } else if (password.length < 6) {
      next.password = 'Password must be at least 6 characters.';
    }

    setErrors(next);
    if (Object.keys(next).length > 0) return;

    setSubmitting(true);
    try {
      await signup({
        full_name: fullName.trim(),
        email: email.trim(),
        mobile: digits,
        password,
      });
      showSuccess('Patient account created successfully.');
      navigate('/patient', { replace: true });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Signup failed.';
      setErrors({ form: msg });
      showError(msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] flex flex-col">
      <header className="bg-white border-b border-slate-200 px-6 h-16 flex items-center justify-between">
        <Link to="/" className="flex items-center gap-2 text-[#0B4F8C] font-bold font-display">
          <Building2 className="w-5 h-5" />
          City Care Hospital
        </Link>
        <Link to="/login" className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-[#0B4F8C]">
          <ArrowLeft className="w-4 h-4" />
          Back to Login
        </Link>
      </header>

      <main className="flex-1 flex items-center justify-center p-6">
        <div className="w-full max-w-md bg-white border border-slate-200 rounded-2xl p-7 sm:p-8">
          <h1 className="text-2xl font-bold text-slate-900 font-display">Patient Registration</h1>
          <p className="mt-1.5 text-sm text-slate-600">
            Self-registration creates a <span className="font-semibold text-slate-900">Patient</span> account
            only. Your unique Patient ID is generated automatically.
          </p>

          <form onSubmit={handleSubmit} noValidate className="mt-6 space-y-4">
            {errors.form && (
              <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-sm font-medium text-red-800" role="alert">
                {errors.form}
              </div>
            )}

            <div>
              <label htmlFor="signup-name" className="block text-sm font-semibold text-slate-700 mb-1.5">
                Full Name
              </label>
              <input
                id="signup-name"
                type="text"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Enter your full name"
                className={inputClass}
              />
              <FormError message={errors.fullName || ''} />
            </div>

            <div>
              <label htmlFor="signup-email" className="block text-sm font-semibold text-slate-700 mb-1.5">
                Email Address
              </label>
              <input
                id="signup-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@example.com"
                className={inputClass}
              />
              <FormError message={errors.email || ''} />
            </div>

            <div>
              <label htmlFor="signup-mobile" className="block text-sm font-semibold text-slate-700 mb-1.5">
                Mobile Number
              </label>
              <input
                id="signup-mobile"
                type="tel"
                value={mobile}
                onChange={(e) => setMobile(e.target.value)}
                placeholder="10-digit mobile number"
                className={inputClass}
              />
              <FormError message={errors.mobile || ''} />
            </div>

            <div>
              <label htmlFor="signup-password" className="block text-sm font-semibold text-slate-700 mb-1.5">
                Password
              </label>
              <input
                id="signup-password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Minimum 6 characters"
                className={inputClass}
              />
              <FormError message={errors.password || ''} />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full h-11 inline-flex items-center justify-center gap-2 text-sm font-semibold text-white bg-[#0F766E] rounded-lg hover:bg-[#0D5F59] disabled:opacity-60 transition-colors cursor-pointer"
            >
              <UserPlus className="w-4 h-4" />
              {submitting ? 'Creating Account...' : 'Create Patient Account'}
            </button>
          </form>

          <p className="mt-6 text-center text-sm text-slate-600">
            Already registered?{' '}
            <Link to="/login" className="font-semibold text-[#0B4F8C] hover:underline">
              Sign in here
            </Link>
          </p>
        </div>
      </main>
    </div>
  );
}
