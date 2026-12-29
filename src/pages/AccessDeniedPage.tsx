import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ShieldAlert, ArrowLeft, Home } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { ROLE_LABELS, roleHomePath } from '../types/hms';

export function AccessDeniedPage({ requiredRoles }: { requiredRoles: string[] }) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [secondsLeft, setSecondsLeft] = useState(3);

  useEffect(() => {
    if (!user) return;
    const target = roleHomePath(user.role);
    const interval = window.setInterval(() => {
      setSecondsLeft((prev) => (prev > 1 ? prev - 1 : 0));
    }, 1000);
    const timer = window.setTimeout(() => {
      navigate(target, { replace: true });
    }, 3000);
    return () => {
      window.clearInterval(interval);
      window.clearTimeout(timer);
    };
  }, [user, navigate]);

  const handleSwitchAccount = async () => {
    await logout();
    navigate('/login', { replace: true });
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center p-6">
      <div className="w-full max-w-lg bg-white border border-red-200 rounded-2xl p-8 text-center shadow-sm">
        <div className="w-14 h-14 mx-auto rounded-full bg-red-50 border border-red-200 flex items-center justify-center">
          <ShieldAlert className="w-7 h-7 text-red-600" />
        </div>
        <h1 className="mt-5 text-2xl font-bold text-slate-900 font-display">Access Denied</h1>
        <p className="mt-2 text-sm text-slate-600 leading-relaxed">
          You do not have permission to open this page.
          {user && (
            <>
              {' '}
              Your account is signed in as{' '}
              <span className="font-semibold text-slate-900">{ROLE_LABELS[user.role]}</span>, while
              this area is restricted to{' '}
              <span className="font-semibold text-slate-900">{requiredRoles.join(', ')}</span>.
            </>
          )}
        </p>

        {user && (
          <p className="mt-3 text-xs font-medium text-slate-500">
            Redirecting to your {ROLE_LABELS[user.role]} dashboard in {secondsLeft}s...
          </p>
        )}

        <div className="mt-7 flex flex-col sm:flex-row items-center justify-center gap-3">
          {user && (
            <Link
              to={roleHomePath(user.role)}
              replace
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-[#0B4F8C] rounded-lg hover:bg-[#093E70] transition-colors"
            >
              <ArrowLeft className="w-4 h-4" />
              Go to My Dashboard
            </Link>
          )}
          <Link
            to="/"
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors"
          >
            <Home className="w-4 h-4" />
            Home
          </Link>
          <button
            type="button"
            onClick={handleSwitchAccount}
            className="w-full sm:w-auto inline-flex items-center justify-center px-5 py-2.5 text-sm font-semibold text-red-700 bg-red-50 border border-red-200 rounded-lg hover:bg-red-100 transition-colors cursor-pointer"
          >
            Switch Account
          </button>
        </div>
      </div>
    </div>
  );
}
