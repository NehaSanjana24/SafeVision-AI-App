import React, { useState } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { UserRole } from '../types';
import { isFirebaseConfigured } from '../utils/env';
import {
  HardHat,
  Lock,
  Mail,
  User,
  ShieldAlert,
  ShieldCheck,
  CheckCircle2,
  ArrowRight,
  ArrowLeft,
  Eye,
  EyeOff,
  Sparkles,
  KeyRound,
  RefreshCw,
} from 'lucide-react';

export const LoginPage: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { login, register, requestPasswordReset, resetPassword } = useAuth();
  const { addToast } = useToast();

  const [mode, setMode] = useState<'login' | 'signup' | 'forgot'>('login');
  const [forgotStep, setForgotStep] = useState<'request' | 'verify'>('request');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [preferredRole, setPreferredRole] = useState<UserRole>('supervisor');
  const [recoveryCode, setRecoveryCode] = useState('');
  const [previewCode, setPreviewCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  // Destination after login
  const from = (location.state as any)?.from?.pathname || '/dashboard';

  const switchMode = (nextMode: 'login' | 'signup' | 'forgot') => {
    setMode(nextMode);
    setErrorMsg('');
    if (nextMode !== 'login') {
      setSuccessMsg('');
    }
    if (nextMode === 'forgot') {
      setForgotStep('request');
      setRecoveryCode('');
      setPreviewCode('');
      setNewPassword('');
      setConfirmPassword('');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');
    setLoading(true);

    try {
      if (mode === 'login') {
        await login(email, password);
        addToast('success', 'Logged in successfully', 'Welcome back to SafeVision AI');
        navigate(from, { replace: true });
      } else if (mode === 'signup') {
        await register(name, email, password, preferredRole);
        addToast('success', 'Account created', `Welcome ${name}!`);
        navigate(from, { replace: true });
      } else if (forgotStep === 'request') {
        const result = await requestPasswordReset(email);
        setEmail(result.email);
        setPreviewCode(!isFirebaseConfigured() ? result.previewCode : '');
        setRecoveryCode('');
        setNewPassword('');
        setConfirmPassword('');
        setForgotStep('verify');
        addToast(
          'info',
          'Recovery Code Issued',
          `A 6-digit verification code for ${result.email} is valid for ${result.expiresInMinutes} minutes.`
        );
      } else {
        if (newPassword !== confirmPassword) {
          throw new Error('New password and confirmation do not match.');
        }
        await resetPassword(email, recoveryCode, newPassword);
        setPreviewCode('');
        setRecoveryCode('');
        setNewPassword('');
        setConfirmPassword('');
        setPassword('');
        setForgotStep('request');
        setMode('login');
        setSuccessMsg('Password updated successfully. Sign in with your new password.');
        addToast('success', 'Password Reset Complete', 'You can now sign in using your new password.');
      }
    } catch (err: any) {
      setErrorMsg(err.message || 'Authentication error');
      addToast('error', mode === 'forgot' ? 'Recovery Failed' : 'Authentication Failed', err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleResendCode = async () => {
    setErrorMsg('');
    setLoading(true);
    try {
      const result = await requestPasswordReset(email);
      setPreviewCode(!isFirebaseConfigured() ? result.previewCode : '');
      setRecoveryCode('');
      addToast('info', 'New Code Issued', `Fresh 6-digit code generated (valid ${result.expiresInMinutes} mins).`);
    } catch (err: any) {
      setErrorMsg(err.message || 'Unable to resend recovery code');
      addToast('error', 'Resend Failed', err.message);
    } finally {
      setLoading(false);
    }
  };

  // Quick fill demo user credentials
  const fillDemoCreds = (type: 'admin' | 'supervisor') => {
    switchMode('login');
    setSuccessMsg('');
    if (type === 'admin') {
      setEmail('admin@safevision.ai');
      setPassword('admin123');
    } else {
      setEmail('supervisor@safevision.ai');
      setPassword('password');
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center p-4 bg-slate-950 relative overflow-hidden">
      {/* Background radial gradient glow */}
      <div className="absolute top-1/4 left-1/3 w-[500px] h-[500px] bg-amber-500/10 blur-[150px] rounded-full pointer-events-none" />
      <div className="absolute bottom-1/4 right-1/4 w-[400px] h-[400px] bg-blue-500/10 blur-[150px] rounded-full pointer-events-none" />

      <div className="w-full max-w-4xl bg-slate-900/90 border border-slate-800 rounded-3xl shadow-2xl overflow-hidden grid grid-cols-1 md:grid-cols-12 backdrop-blur-xl">
        {/* Branded Side Panel (5 cols) */}
        <div className="md:col-span-5 bg-gradient-to-br from-slate-950 via-slate-900 to-amber-950/40 p-8 flex flex-col justify-between border-b md:border-b-0 md:border-r border-slate-800 relative">
          <div>
            <div className="flex items-center gap-2.5 mb-8">
              <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-blue-600 via-violet-600 to-rose-500 flex items-center justify-center shadow-lg shadow-violet-500/25">
                <HardHat className="w-6 h-6 text-yellow-200" />
              </div>
              <div>
                <span className="font-extrabold text-xl tracking-tight bg-gradient-to-r from-blue-600 via-violet-600 to-rose-600 dark:from-cyan-300 dark:via-violet-400 dark:to-amber-300 bg-clip-text text-transparent">
                  SafeVision
                </span>
                <span className="ml-1.5 px-1.5 py-0.5 text-[10px] font-black rounded bg-gradient-to-r from-emerald-600 via-blue-600 to-violet-600 text-yellow-200">
                  AI
                </span>
              </div>
            </div>

            <h2 className="text-2xl font-bold text-cyan-400 tracking-tight leading-snug">
              Workplace Safety &amp; PPE Intelligence
            </h2>
            <p className="mt-3 text-sm text-indigo-400 leading-relaxed">
              Industrial computer vision verifying helmets, high-vis vests, respirators, and protective gear in real time.
            </p>

            <div className="mt-8 space-y-3.5">
              <div className="flex items-center gap-2.5 text-xs text-emerald-400">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                <span>OSHA 1926.100 &amp; 1910 PPE Compliance Rules</span>
              </div>
              <div className="flex items-center gap-2.5 text-xs text-blue-400">
                <CheckCircle2 className="w-4 h-4 text-blue-400 shrink-0" />
                <span>Sub-second Detection via YOLOv8 / Gemini</span>
              </div>
              <div className="flex items-center gap-2.5 text-xs text-violet-400">
                <CheckCircle2 className="w-4 h-4 text-violet-400 shrink-0" />
                <span>Live Video Frame Extraction &amp; Alerts</span>
              </div>
            </div>
          </div>

          <div className="mt-8 pt-6 border-t border-slate-800">
            <div className="flex items-center gap-2 text-[11px] font-mono text-amber-400/90">
              <Sparkles className="w-3.5 h-3.5" />
              <span>Multi-Role Access: Admin &amp; Supervisor</span>
            </div>
          </div>
        </div>

        {/* Auth Form Card (7 cols) */}
        <div className="md:col-span-7 p-8 sm:p-10 flex flex-col justify-center">
          {/* Demo Auth notice pill */}
          <div className="flex items-center justify-between mb-6">
            <span className="px-3 py-1 rounded-full bg-amber-500/10 border border-amber-500/20 text-amber-400 text-xs font-mono font-medium flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-amber-400 animate-pulse" />
              {isFirebaseConfigured() ? 'Firebase Auth Active' : 'Demo Auth (Local Storage)'}
            </span>

            {/* Quick-fill preset buttons */}
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => fillDemoCreds('admin')}
                className="text-[11px] px-2.5 py-1 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-300 font-mono transition-colors cursor-pointer"
                title="Fill Admin credentials"
              >
                Demo Admin
              </button>
              <button
                type="button"
                onClick={() => fillDemoCreds('supervisor')}
                className="text-[11px] px-2.5 py-1 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-300 font-mono transition-colors cursor-pointer"
                title="Fill Supervisor credentials"
              >
                Supervisor
              </button>
            </div>
          </div>

          {/* Login / Sign Up / Recovery Tabs */}
          <div className="flex border-b border-slate-800 mb-6">
            <button
              type="button"
              onClick={() => switchMode('login')}
              className={`pb-3 font-semibold text-sm transition-all relative cursor-pointer ${
                mode === 'login' ? 'text-amber-400' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Sign In
              {mode === 'login' && (
                <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-amber-500 rounded-full" />
              )}
            </button>
            <button
              type="button"
              onClick={() => switchMode('signup')}
              className={`ml-6 pb-3 font-semibold text-sm transition-all relative cursor-pointer ${
                mode === 'signup' ? 'text-amber-400' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Create Account
              {mode === 'signup' && (
                <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-amber-500 rounded-full" />
              )}
            </button>
            <button
              type="button"
              onClick={() => switchMode('forgot')}
              className={`ml-6 pb-3 font-semibold text-sm transition-all relative cursor-pointer ${
                mode === 'forgot' ? 'text-cyan-400' : 'text-slate-400 hover:text-cyan-300'
              }`}
            >
              Forgot Password
              {mode === 'forgot' && (
                <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-cyan-400 rounded-full" />
              )}
            </button>
          </div>

          {successMsg && (
            <div className="mb-4 p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-xs flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 shrink-0 text-emerald-400" />
              <span>{successMsg}</span>
            </div>
          )}

          {errorMsg && (
            <div className="mb-4 p-3 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-300 text-xs flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 shrink-0 text-rose-400" />
              <span>{errorMsg}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === 'forgot' && (
              <div className="p-3.5 rounded-xl bg-cyan-500/10 border border-cyan-500/25 text-xs text-cyan-300 space-y-1">
                <div className="font-bold text-cyan-200 flex items-center gap-1.5">
                  <KeyRound className="w-3.5 h-3.5 text-cyan-400" />
                  <span>Password Recovery</span>
                </div>
                <p className="text-[11px] text-cyan-300/90 leading-relaxed">
                  Passwords are stored as one-way SHA-256 hashes and cannot be viewed in plaintext. Verify your email with a single-use 6-digit code to set a new password.
                </p>
              </div>
            )}

            {mode === 'signup' && (
              <div>
                <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1.5">
                  Full Name
                </label>
                <div className="relative">
                  <User className="w-4 h-4 text-slate-500 absolute left-3.5 top-3" />
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. John Doe"
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl pl-10 pr-4 py-2.5 text-sm text-slate-100 placeholder-slate-500 focus:outline-none focus:border-amber-500 focus:ring-1 focus:ring-amber-500 transition-colors"
                  />
                </div>
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-blue-400 uppercase tracking-wider mb-1.5">
                Work Email
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-blue-400 absolute left-3.5 top-3" />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  disabled={mode === 'forgot' && forgotStep === 'verify'}
                  placeholder="admin@safevision.ai"
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl pl-10 pr-4 py-2.5 text-sm text-cyan-400 placeholder-slate-500 focus:outline-none focus:border-amber-500 focus:ring-1 focus:ring-amber-500 transition-colors disabled:opacity-70"
                />
              </div>
            </div>

            {mode !== 'forgot' && (
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block text-xs font-semibold text-violet-400 uppercase tracking-wider">
                    Password
                  </label>
                  {mode === 'login' && (
                    <button
                      type="button"
                      onClick={() => switchMode('forgot')}
                      className="text-xs font-semibold text-amber-400 hover:text-amber-300 transition-colors cursor-pointer"
                    >
                      Forgot password?
                    </button>
                  )}
                </div>
                <div className="relative">
                  <Lock className="w-4 h-4 text-violet-400 absolute left-3.5 top-3" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl pl-10 pr-10 py-2.5 text-sm text-cyan-400 placeholder-slate-500 focus:outline-none focus:border-amber-500 focus:ring-1 focus:ring-amber-500 transition-colors"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-3.5 top-3 text-slate-500 hover:text-slate-300 transition-colors cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
            )}

            {mode === 'forgot' && forgotStep === 'verify' && (
              <>
                {previewCode && (
                  <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-between gap-3">
                    <div>
                      <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-400">
                        Local Preview Recovery Code
                      </div>
                      <div className="text-lg font-mono font-black tracking-widest text-yellow-200 mt-0.5">
                        {previewCode}
                      </div>
                      <div className="text-[10px] text-emerald-300/90">
                        Expires in 10 minutes (single-use)
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setRecoveryCode(previewCode)}
                      className="px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-bold transition-colors cursor-pointer shrink-0"
                    >
                      Fill Code
                    </button>
                  </div>
                )}

                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="block text-xs font-semibold text-emerald-400 uppercase tracking-wider">
                      6-Digit Recovery Code
                    </label>
                    <button
                      type="button"
                      onClick={handleResendCode}
                      disabled={loading}
                      className="text-[11px] font-semibold text-cyan-400 hover:text-cyan-300 flex items-center gap-1 cursor-pointer disabled:opacity-50"
                    >
                      <RefreshCw className="w-3 h-3" />
                      Resend Code
                    </button>
                  </div>
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    required
                    value={recoveryCode}
                    onChange={(e) => setRecoveryCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    placeholder="Enter 6-digit code"
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-2.5 text-sm font-mono tracking-widest text-yellow-200 placeholder-slate-500 focus:outline-none focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500 transition-colors"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-violet-400 uppercase tracking-wider mb-1.5">
                      New Password
                    </label>
                    <div className="relative">
                      <Lock className="w-4 h-4 text-violet-400 absolute left-3.5 top-3" />
                      <input
                        type={showNewPassword ? 'text' : 'password'}
                        required
                        minLength={6}
                        value={newPassword}
                        onChange={(e) => setNewPassword(e.target.value)}
                        placeholder="Min 6 characters"
                        className="w-full bg-slate-950 border border-slate-800 rounded-xl pl-10 pr-10 py-2.5 text-sm text-cyan-400 placeholder-slate-500 focus:outline-none focus:border-amber-500 focus:ring-1 focus:ring-amber-500 transition-colors"
                      />
                      <button
                        type="button"
                        onClick={() => setShowNewPassword(!showNewPassword)}
                        aria-label={showNewPassword ? 'Hide new password' : 'Show new password'}
                        className="absolute right-3.5 top-3 text-slate-500 hover:text-slate-300 transition-colors cursor-pointer"
                      >
                        {showNewPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-violet-400 uppercase tracking-wider mb-1.5">
                      Confirm Password
                    </label>
                    <div className="relative">
                      <Lock className="w-4 h-4 text-violet-400 absolute left-3.5 top-3" />
                      <input
                        type={showNewPassword ? 'text' : 'password'}
                        required
                        minLength={6}
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        placeholder="Re-enter password"
                        className="w-full bg-slate-950 border border-slate-800 rounded-xl pl-10 pr-4 py-2.5 text-sm text-cyan-400 placeholder-slate-500 focus:outline-none focus:border-amber-500 focus:ring-1 focus:ring-amber-500 transition-colors"
                      />
                    </div>
                  </div>
                </div>
              </>
            )}

            {mode === 'signup' && (
              <div>
                <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1.5">
                  Requested Role
                </label>
                <div className="grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => setPreferredRole('supervisor')}
                    className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                      preferredRole === 'supervisor'
                        ? 'bg-blue-500/10 border-blue-500 text-blue-300'
                        : 'bg-slate-950 border-slate-800 text-slate-400 hover:border-slate-700'
                    }`}
                  >
                    <div className="text-xs font-bold">Site Supervisor</div>
                    <div className="text-[10px] opacity-75 mt-0.5">Detect, review, &amp; report</div>
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreferredRole('admin')}
                    className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                      preferredRole === 'admin'
                        ? 'bg-amber-500/10 border-amber-500 text-amber-300'
                        : 'bg-slate-950 border-slate-800 text-slate-400 hover:border-slate-700'
                    }`}
                  >
                    <div className="text-xs font-bold">Safety Admin</div>
                    <div className="text-[10px] opacity-75 mt-0.5">Full access &amp; deletion</div>
                  </button>
                </div>
                <p className="text-[10px] text-slate-400 mt-1">
                  * Note: The first registered user is automatically designated as Admin.
                </p>
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className={`w-full mt-2 py-3 rounded-xl font-bold text-sm shadow-lg flex items-center justify-center gap-2 transition-all cursor-pointer disabled:opacity-50 ${
                mode === 'forgot'
                  ? 'bg-gradient-to-r from-cyan-500 to-emerald-500 hover:from-cyan-400 hover:to-emerald-400 text-slate-950 shadow-cyan-500/20'
                  : 'bg-amber-500 hover:bg-amber-400 text-slate-950 shadow-amber-500/20'
              }`}
            >
              {loading ? (
                <div className="w-4 h-4 border-2 border-slate-950/20 border-t-slate-950 rounded-full animate-spin" />
              ) : (
                <>
                  <span>
                    {mode === 'login'
                      ? 'Sign In to SafeVision'
                      : mode === 'signup'
                      ? 'Register Safety Officer'
                      : forgotStep === 'request'
                      ? 'Send Recovery Code'
                      : 'Reset Password'}
                  </span>
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>

            {mode === 'forgot' && (
              <div className="flex items-center justify-between pt-1">
                {forgotStep === 'verify' ? (
                  <button
                    type="button"
                    onClick={() => {
                      setForgotStep('request');
                      setErrorMsg('');
                      setRecoveryCode('');
                      setPreviewCode('');
                    }}
                    className="text-xs text-cyan-400 hover:text-cyan-300 flex items-center gap-1 cursor-pointer"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    Change email
                  </button>
                ) : (
                  <span />
                )}
                <button
                  type="button"
                  onClick={() => switchMode('login')}
                  className="text-xs text-amber-400 hover:text-amber-300 font-semibold cursor-pointer"
                >
                  Back to Sign In
                </button>
              </div>
            )}
          </form>

          {/* Quick skip to home */}
          <div className="mt-6 text-center">
            <button
              type="button"
              onClick={() => navigate('/')}
              className="text-xs text-slate-400 hover:text-slate-200 transition-colors cursor-pointer"
            >
              &larr; Back to Public Overview
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
