import React, { useState, useEffect } from 'react';
import {
  Lock,
  Mail,
  Eye,
  EyeOff,
  User,
  Phone,
  MapPin,
  CreditCard,
  ShieldCheck,
  KeyRound,
  TrendingUp,
  BarChart3,
  CheckCircle2,
  ArrowRight,
} from 'lucide-react';
import { loginUser, signupUser, sendAuthOtp } from '../../services/api.js';
import { requestPasswordResetApi, resetPasswordApi } from '../../services/api/auth.js';
import { validateLoginInput, validateSignupInput, normalizeIndianMobile } from '../../utils/authValidation.js';
import { useToast } from '../common/ToastProvider.jsx';
import { useLanguage } from '../../context/LanguageContext.jsx';

export const LoginView = ({ onLoginSuccess, onContinueAsGuest }) => {
  const { t } = useLanguage();
  const toast = useToast();
  const [isLoginView, setIsLoginView] = useState(true);
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState(null);
  const [otpStep, setOtpStep] = useState(false);
  const [otpCode, setOtpCode] = useState('');
  const [otpInfo, setOtpInfo] = useState(null);
  const [resendCooldown, setResendCooldown] = useState(0);

  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [showForgotMode, setShowForgotMode] = useState(false);
  const [forgotOtpSent, setForgotOtpSent] = useState(false);
  const [forgotOtp, setForgotOtp] = useState('');
  const [forgotDemoOtp, setForgotDemoOtp] = useState(null);
  const [forgotNewPassword, setForgotNewPassword] = useState('');
  const [forgotConfirmPassword, setForgotConfirmPassword] = useState('');

  const [signupData, setSignupData] = useState({
    firstname: '',
    lastname: '',
    address: '',
    email: '',
    enter_password: '',
    confirm_password: '',
    mobile_number: '',
    pan_number: ''
  });

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = setTimeout(() => setResendCooldown((c) => c - 1), 1000);
    return () => clearTimeout(timer);
  }, [resendCooldown]);

  const resetOtpState = () => {
    setOtpStep(false);
    setOtpCode('');
    setOtpInfo(null);
    setResendCooldown(0);
    setErrorMessage(null);
    setShowForgotMode(false);
    setForgotOtpSent(false);
    setForgotOtp('');
    setForgotDemoOtp(null);
    setForgotNewPassword('');
    setForgotConfirmPassword('');
  };

  const handleForgotPasswordSubmit = async (e) => {
    e.preventDefault();
    setErrorMessage(null);
    const id = loginEmail.trim();
    if (!id) {
      setErrorMessage('Enter your registered email address or 10-digit mobile number.');
      return;
    }
    setLoading(true);
    try {
      if (!forgotOtpSent) {
        const res = await requestPasswordResetApi(id);
        setForgotOtpSent(true);
        setForgotDemoOtp(res?.demoOtp || null);
        setResendCooldown(20);
        toast.info(res?.message || 'Password reset OTP sent.');
      } else {
        if (!/^\d{6}$/.test(forgotOtp.trim())) {
          setErrorMessage('Enter the 6-digit verification OTP.');
          setLoading(false);
          return;
        }
        if (forgotNewPassword.length < 6) {
          setErrorMessage('New password must be at least 6 characters long.');
          setLoading(false);
          return;
        }
        if (forgotNewPassword !== forgotConfirmPassword) {
          setErrorMessage('Passwords do not match.');
          setLoading(false);
          return;
        }
        const res = await resetPasswordApi({
          identifier: id,
          otp: forgotOtp.trim(),
          newPassword: forgotNewPassword,
          confirmPassword: forgotConfirmPassword
        });
        toast.success(res?.message || 'Password updated! Please sign in.');
        resetOtpState();
      }
    } catch (err) {
      setErrorMessage(err.message || 'Password reset failed.');
    } finally {
      setLoading(false);
    }
  };

  const requestLoginOtp = async () => {
    const validationErr = validateLoginInput(loginEmail, loginPassword);
    if (validationErr) {
      setErrorMessage(validationErr);
      return;
    }
    setErrorMessage(null);
    setLoading(true);
    try {
      const res = await sendAuthOtp({
        purpose: 'LOGIN',
        email: loginEmail.trim(),
        password: loginPassword
      });
      setOtpInfo(res);
      setOtpStep(true);
      setResendCooldown(20);
    } catch (err) {
      setErrorMessage(err.message || 'Unable to send login OTP.');
    } finally {
      setLoading(false);
    }
  };

  const handleLoginSubmit = async (e) => {
    e.preventDefault();
    if (!otpStep) {
      await requestLoginOtp();
      return;
    }
    if (!/^\d{6}$/.test(otpCode.trim())) {
      setErrorMessage('Please enter the 6-digit verification OTP.');
      return;
    }
    setErrorMessage(null);
    setLoading(true);

    try {
      const res = await loginUser(loginEmail.trim(), loginPassword, otpCode.trim());
      localStorage.setItem('authToken', res.token);
      localStorage.setItem('currentUser', JSON.stringify(res.user));
      onLoginSuccess(res.user);
    } catch (err) {
      setErrorMessage(err.message || 'Invalid OTP or credentials');
    } finally {
      setLoading(false);
    }
  };

  const requestSignupOtp = async () => {
    const validationErr = validateSignupInput(signupData);
    if (validationErr) {
      setErrorMessage(validationErr);
      return;
    }
    setErrorMessage(null);
    setLoading(true);
    try {
      const normalizedPhone = normalizeIndianMobile(signupData.mobile_number);
      const res = await sendAuthOtp({
        purpose: 'SIGNUP',
        firstname: signupData.firstname.trim(),
        lastname: signupData.lastname.trim(),
        email: signupData.email.trim().toLowerCase(),
        mobile_number: normalizedPhone,
        pan_number: signupData.pan_number.trim().toUpperCase(),
        address: signupData.address.trim(),
        password: signupData.enter_password,
        confirm_password: signupData.confirm_password
      });
      setOtpInfo(res);
      setOtpStep(true);
      setResendCooldown(20);
    } catch (err) {
      setErrorMessage(err.message || 'Unable to send verification OTP.');
    } finally {
      setLoading(false);
    }
  };

  const handleSignupSubmit = async (e) => {
    e.preventDefault();
    if (!otpStep) {
      await requestSignupOtp();
      return;
    }
    if (!/^\d{6}$/.test(otpCode.trim())) {
      setErrorMessage('Please enter the 6-digit verification OTP.');
      return;
    }

    setErrorMessage(null);
    setLoading(true);

    try {
      const normalizedPhone = normalizeIndianMobile(signupData.mobile_number);
      const res = await signupUser({
        firstname: signupData.firstname.trim(),
        lastname: signupData.lastname.trim(),
        email: signupData.email.trim().toLowerCase(),
        mobile_number: normalizedPhone,
        pan_number: signupData.pan_number.trim().toUpperCase(),
        address: signupData.address.trim(),
        password: signupData.enter_password,
        confirm_password: signupData.confirm_password,
        otp: otpCode.trim()
      });

      localStorage.setItem('authToken', res.token);
      localStorage.setItem('currentUser', JSON.stringify(res.user));
      onLoginSuccess(res.user);
    } catch (err) {
      setErrorMessage(err.message || 'Signup failed. Please check inputs.');
    } finally {
      setLoading(false);
    }
  };

  const handleInputChange = (e) => {
    const { name, value } = e.target;
    setSignupData(prev => ({
      ...prev,
      [name]: value
    }));
  };

  const inputClass =
    'w-full bg-[#0b0f18] border border-slate-700/80 rounded-lg py-2.5 px-3 text-sm text-slate-100 placeholder-slate-500 focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500/40 transition-colors';

  return (
    <div className="min-h-screen w-full bg-[#0b0e14] text-slate-100 flex flex-col justify-between p-4 sm:p-6 lg:p-10">
      {/* Top Bar */}
      <div className="max-w-6xl w-full mx-auto flex items-center justify-between py-2">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-blue-600 flex items-center justify-center text-white font-bold text-sm">
            F
          </div>
          <span className="text-lg font-bold tracking-tight text-white">
            Fin<span className="text-blue-400">Nexa</span>
          </span>
          <span className="hidden sm:inline-block text-[11px] font-mono text-slate-400 border-l border-slate-800 pl-2.5 ml-1">
            NSE &bull; BSE &bull; F&amp;O &bull; Mutual Funds
          </span>
        </div>

        <button
          type="button"
          onClick={onContinueAsGuest}
          className="text-xs font-medium text-slate-300 hover:text-white px-3 py-1.5 rounded-lg border border-slate-800 bg-[#111622] hover:bg-[#161d2d] transition-colors flex items-center gap-1.5"
        >
          Guest Sandbox <ArrowRight className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Main Content */}
      <div className="max-w-6xl w-full mx-auto my-auto py-8 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
        {/* Left Value Panel */}
        <div className="hidden lg:flex lg:col-span-6 flex-col space-y-8 pr-4">
          <div className="space-y-4">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-md bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 text-xs font-medium">
              <ShieldCheck className="w-3.5 h-3.5" />
              Two-Factor OTP Protected Terminal
            </div>
            <h1 className="text-3xl xl:text-4xl font-bold text-white leading-tight tracking-tight">
              Trade Indian Equities, F&amp;O &amp; Mutual Funds from one unified desk.
            </h1>
            <p className="text-sm text-slate-400 leading-relaxed max-w-lg">
              Access live NSE &amp; BSE market feeds, option chain analytics, ASBA IPO applications, and real-time portfolio valuation with statutory brokerage breakdowns.
            </p>
            <div className="flex flex-wrap items-center gap-2 pt-2 text-[10px] font-mono text-slate-300">
              <span className="px-2.5 py-1 rounded-full bg-slate-900/80 border border-slate-700/80">🔒 AES-256 Encrypted</span>
              <span className="px-2.5 py-1 rounded-full bg-slate-900/80 border border-slate-700/80">📈 7,900+ NSE / BSE</span>
              <span className="px-2.5 py-1 rounded-full bg-slate-900/80 border border-slate-700/80">⚡ Live SSE Stream</span>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="p-4 rounded-xl bg-[#111622] border border-slate-800/90 space-y-1.5">
              <div className="flex items-center gap-2 text-xs font-semibold text-white">
                <TrendingUp className="w-4 h-4 text-blue-400" />
                7,900+ Listed Equities
              </div>
              <p className="text-xs text-slate-400 leading-relaxed">
                Complete NSE &amp; BSE equity directory with live quotes and candlestick charts.
              </p>
            </div>
            <div className="p-4 rounded-xl bg-[#111622] border border-slate-800/90 space-y-1.5">
              <div className="flex items-center gap-2 text-xs font-semibold text-white">
                <BarChart3 className="w-4 h-4 text-emerald-400" />
                F&amp;O, IPOs &amp; Direct SIPs
              </div>
              <p className="text-xs text-slate-400 leading-relaxed">
                Live AMFI mutual fund NAVs, SIP tracking, and SEBI-style charge calculators.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-6 text-xs text-slate-400 pt-2 border-t border-slate-800/80">
            <span className="flex items-center gap-1.5">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" /> PAN Verified Onboarding
            </span>
            <span className="flex items-center gap-1.5">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" /> Real-Time Margin Ledger
            </span>
          </div>
        </div>

        {/* Right Auth Card */}
        <div className="lg:col-span-6 w-full max-w-md mx-auto lg:ml-auto lg:mr-0">
          <div className="bg-[#111622] border border-slate-800 rounded-xl p-6 sm:p-8 shadow-xl space-y-5">
            {/* Switch Tabs */}
            <div className="grid grid-cols-2 p-1 rounded-lg bg-[#0b0e14] border border-slate-800">
              <button
                type="button"
                onClick={() => { setIsLoginView(true); resetOtpState(); }}
                className={`py-2 text-xs font-semibold rounded-md transition-colors ${
                  isLoginView ? 'bg-[#1b2232] text-white' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {t('signIn')}
              </button>
              <button
                type="button"
                onClick={() => { setIsLoginView(false); resetOtpState(); }}
                className={`py-2 text-xs font-semibold rounded-md transition-colors ${
                  !isLoginView ? 'bg-[#1b2232] text-white' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {t('openAccount')}
              </button>
            </div>

            <div>
              <h2 className="text-lg font-bold text-white">
                {isLoginView ? 'Login to FinNexa' : 'Open Trading Account'}
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                {isLoginView
                  ? 'Enter your registered email or mobile number and password.'
                  : 'Complete KYC details to start with ₹1,25,000 virtual margin.'}
              </p>
            </div>

            {errorMessage && (
              <div className="bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs font-medium px-3.5 py-2.5 rounded-lg">
                {errorMessage}
              </div>
            )}

            {isLoginView ? (
              showForgotMode ? (
                <form onSubmit={handleForgotPasswordSubmit} className="space-y-4 text-xs">
                  <div className="p-3 rounded-lg bg-blue-500/10 border border-blue-500/25 text-blue-200 text-xs space-y-1">
                    <div className="font-semibold flex items-center gap-1.5">
                      <KeyRound className="w-3.5 h-3.5 text-blue-400" />
                      Reset your FinNexa password
                    </div>
                    {forgotDemoOtp && (
                      <div className="font-mono text-amber-300 bg-[#0b0e14] px-2.5 py-1.5 rounded border border-amber-500/25">
                        Reset OTP: <span className="font-bold text-sm tracking-widest">{forgotDemoOtp}</span>
                      </div>
                    )}
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-slate-300 font-medium block">Registered Email or 10-Digit Mobile</label>
                    <input
                      type="text"
                      required
                      disabled={forgotOtpSent}
                      placeholder="name@domain.com or 9876543210"
                      value={loginEmail}
                      onChange={(e) => setLoginEmail(e.target.value)}
                      className={inputClass}
                    />
                  </div>

                  {forgotOtpSent && (
                    <>
                      <div className="space-y-1.5">
                        <label className="text-slate-300 font-medium block">6-Digit Reset OTP</label>
                        <input
                          type="text"
                          inputMode="numeric"
                          maxLength={6}
                          required
                          placeholder="000000"
                          value={forgotOtp}
                          onChange={(e) => setForgotOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
                          className={`${inputClass} text-center font-mono tracking-[0.4em] text-base font-bold`}
                        />
                      </div>
                      <div className="space-y-1.5">
                        <label className="text-slate-300 font-medium block">New Password</label>
                        <input
                          type="password"
                          required
                          minLength={6}
                          placeholder="At least 6 characters"
                          value={forgotNewPassword}
                          onChange={(e) => setForgotNewPassword(e.target.value)}
                          className={inputClass}
                        />
                      </div>
                      <div className="space-y-1.5">
                        <label className="text-slate-300 font-medium block">Confirm New Password</label>
                        <input
                          type="password"
                          required
                          minLength={6}
                          placeholder="Re-enter new password"
                          value={forgotConfirmPassword}
                          onChange={(e) => setForgotConfirmPassword(e.target.value)}
                          className={inputClass}
                        />
                      </div>
                    </>
                  )}

                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full py-2.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-semibold text-xs transition-colors disabled:opacity-60"
                  >
                    {loading ? 'Processing...' : forgotOtpSent ? 'Reset Password' : 'Send Reset OTP'}
                  </button>

                  <button
                    type="button"
                    onClick={resetOtpState}
                    className="w-full text-center text-[11px] text-slate-400 hover:text-white underline"
                  >
                    Back to Sign In
                  </button>
                </form>
              ) : (
              <form onSubmit={handleLoginSubmit} className="space-y-4 text-xs">
                {otpStep ? (
                  <div className="space-y-3.5">
                    <div className="p-3 rounded-lg bg-blue-500/10 border border-blue-500/25 text-blue-200 text-xs space-y-1.5">
                      <div className="font-semibold flex items-center gap-1.5">
                        <KeyRound className="w-3.5 h-3.5 text-blue-400" />
                        {otpInfo?.message || '6-digit OTP sent for verification'}
                      </div>
                      {otpInfo?.demoOtp && (
                        <div className="font-mono text-amber-300 bg-[#0b0e14] px-2.5 py-1.5 rounded border border-amber-500/25">
                          Verification OTP: <span className="font-bold text-sm tracking-widest">{otpInfo.demoOtp}</span>
                        </div>
                      )}
                    </div>

                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between">
                        <label className="text-slate-300 font-medium">6-Digit OTP</label>
                        <button
                          type="button"
                          onClick={resetOtpState}
                          className="text-[11px] text-slate-400 hover:text-white underline"
                        >
                          Change Email / Mobile
                        </button>
                      </div>
                      <input
                        type="text"
                        inputMode="numeric"
                        maxLength={6}
                        required
                        placeholder="000000"
                        value={otpCode}
                        onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                        className={`${inputClass} text-center font-mono tracking-[0.4em] text-base font-bold`}
                      />
                    </div>

                    <div className="flex justify-end">
                      <button
                        type="button"
                        disabled={resendCooldown > 0 || loading}
                        onClick={requestLoginOtp}
                        className="text-xs font-medium text-blue-400 hover:underline disabled:text-slate-500 disabled:no-underline"
                      >
                        {resendCooldown > 0 ? `Resend OTP in ${resendCooldown}s` : 'Resend OTP'}
                      </button>
                    </div>
                  </div>
                ) : (
                  <>
                    <div className="space-y-1.5">
                      <label className="text-slate-300 font-medium block">Email or 10-Digit Mobile</label>
                      <div className="relative">
                        <Mail className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500" />
                        <input
                          type="text"
                          required
                          placeholder="name@domain.com or 9876543210"
                          value={loginEmail}
                          onChange={(e) => setLoginEmail(e.target.value)}
                          className={`${inputClass} pl-9`}
                        />
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <div className="flex justify-between items-center">
                        <label className="text-slate-300 font-medium">Password</label>
                        <button
                          type="button"
                          onClick={() => {
                            setErrorMessage(null);
                            setShowForgotMode(true);
                          }}
                          className="text-[11px] text-blue-400 hover:underline font-medium"
                        >
                          {t('forgotPassword')}
                        </button>
                      </div>
                      <div className="relative">
                        <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500" />
                        <input
                          type={showPassword ? 'text' : 'password'}
                          required
                          placeholder="Enter password"
                          value={loginPassword}
                          onChange={(e) => setLoginPassword(e.target.value)}
                          className={`${inputClass} pl-9 pr-9`}
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword(!showPassword)}
                          className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-200"
                          aria-label="Toggle password visibility"
                        >
                          {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                      </div>
                    </div>
                  </>
                )}

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full py-2.5 rounded-lg font-semibold text-sm text-white bg-blue-600 hover:bg-blue-500 transition-colors flex items-center justify-center gap-2 disabled:opacity-60"
                >
                  {loading ? (
                    <span className="w-4 h-4 border-2 border-white/25 border-t-white rounded-full animate-spin" />
                  ) : (
                    <>
                      <ShieldCheck className="w-4 h-4" />
                      {otpStep ? 'Verify & Sign In' : 'Continue with OTP'}
                    </>
                  )}
                </button>
              </form>
              )
            ) : (
              <form onSubmit={handleSignupSubmit} className="space-y-3 text-xs">
                {otpStep ? (
                  <div className="space-y-3.5">
                    <div className="p-3 rounded-lg bg-blue-500/10 border border-blue-500/25 text-blue-200 text-xs space-y-1.5">
                      <div className="font-semibold flex items-center gap-1.5">
                        <KeyRound className="w-3.5 h-3.5 text-blue-400" />
                        {otpInfo?.message || '6-digit verification OTP sent'}
                      </div>
                      {otpInfo?.demoOtp && (
                        <div className="font-mono text-amber-300 bg-[#0b0e14] px-2.5 py-1.5 rounded border border-amber-500/25">
                          Verification OTP: <span className="font-bold text-sm tracking-widest">{otpInfo.demoOtp}</span>
                        </div>
                      )}
                    </div>

                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between">
                        <label className="text-slate-300 font-medium">6-Digit Verification OTP</label>
                        <button
                          type="button"
                          onClick={resetOtpState}
                          className="text-[11px] text-slate-400 hover:text-white underline"
                        >
                          Edit Details
                        </button>
                      </div>
                      <input
                        type="text"
                        inputMode="numeric"
                        maxLength={6}
                        required
                        placeholder="000000"
                        value={otpCode}
                        onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                        className={`${inputClass} text-center font-mono tracking-[0.4em] text-base font-bold`}
                      />
                    </div>

                    <div className="flex justify-end">
                      <button
                        type="button"
                        disabled={resendCooldown > 0 || loading}
                        onClick={requestSignupOtp}
                        className="text-xs font-medium text-blue-400 hover:underline disabled:text-slate-500 disabled:no-underline"
                      >
                        {resendCooldown > 0 ? `Resend OTP in ${resendCooldown}s` : 'Resend OTP'}
                      </button>
                    </div>
                  </div>
                ) : (
                  <>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="space-y-1">
                        <label className="text-slate-300 font-medium block">First Name</label>
                        <div className="relative">
                          <User className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-500" />
                          <input
                            type="text"
                            name="firstname"
                            required
                            placeholder="Rahul"
                            value={signupData.firstname}
                            onChange={handleInputChange}
                            className={`${inputClass} pl-8`}
                          />
                        </div>
                      </div>
                      <div className="space-y-1">
                        <label className="text-slate-300 font-medium block">Last Name</label>
                        <div className="relative">
                          <User className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-500" />
                          <input
                            type="text"
                            name="lastname"
                            required
                            placeholder="Sharma"
                            value={signupData.lastname}
                            onChange={handleInputChange}
                            className={`${inputClass} pl-8`}
                          />
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="space-y-1">
                        <label className="text-slate-300 font-medium block">Email Address</label>
                        <div className="relative">
                          <Mail className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-500" />
                          <input
                            type="email"
                            name="email"
                            required
                            placeholder="name@domain.com"
                            value={signupData.email}
                            onChange={handleInputChange}
                            className={`${inputClass} pl-8`}
                          />
                        </div>
                      </div>
                      <div className="space-y-1">
                        <label className="text-slate-300 font-medium block">Mobile Number</label>
                        <div className="relative">
                          <Phone className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-500" />
                          <input
                            type="text"
                            name="mobile_number"
                            required
                            placeholder="10-digit mobile"
                            value={signupData.mobile_number}
                            onChange={handleInputChange}
                            className={`${inputClass} pl-8`}
                          />
                        </div>
                      </div>
                    </div>

                    <div className="space-y-1">
                      <label className="text-slate-300 font-medium block">PAN Card Number</label>
                      <div className="relative">
                        <CreditCard className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-500" />
                        <input
                          type="text"
                          name="pan_number"
                          required
                          placeholder="ABCDE1234F"
                          value={signupData.pan_number}
                          onChange={handleInputChange}
                          className={`${inputClass} pl-8 font-mono uppercase`}
                          maxLength={10}
                        />
                      </div>
                    </div>

                    <div className="space-y-1">
                      <label className="text-slate-300 font-medium block">Residential Address</label>
                      <div className="relative">
                        <MapPin className="absolute left-3 top-3 w-3.5 h-3.5 text-slate-500" />
                        <textarea
                          name="address"
                          required
                          rows={2}
                          placeholder="Full residential address"
                          value={signupData.address}
                          onChange={handleInputChange}
                          className={`${inputClass} pl-8`}
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="space-y-1">
                        <label className="text-slate-300 font-medium block">Password</label>
                        <input
                          type="password"
                          name="enter_password"
                          required
                          placeholder="Min 6 characters"
                          value={signupData.enter_password}
                          onChange={handleInputChange}
                          className={inputClass}
                        />
                      </div>
                      <div className="space-y-1">
                        <label className="text-slate-300 font-medium block">Confirm Password</label>
                        <input
                          type="password"
                          name="confirm_password"
                          required
                          placeholder="Retype password"
                          value={signupData.confirm_password}
                          onChange={handleInputChange}
                          className={inputClass}
                        />
                      </div>
                    </div>
                  </>
                )}

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full py-2.5 rounded-lg font-semibold text-sm text-white bg-blue-600 hover:bg-blue-500 transition-colors flex items-center justify-center gap-2 disabled:opacity-60"
                >
                  {loading ? (
                    <span className="w-4 h-4 border-2 border-white/25 border-t-white rounded-full animate-spin" />
                  ) : (
                    otpStep ? 'Verify OTP & Open Account' : 'Send Verification OTP'
                  )}
                </button>
              </form>
            )}
          </div>
        </div>
      </div>

      {/* Footer Note */}
      <div className="max-w-6xl w-full mx-auto pt-4 border-t border-slate-800/70 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
        <span>FinNexa Markets &bull; Simulated Equity, F&amp;O, IPO &amp; Mutual Fund Terminal</span>
        <span>Market prices are sourced from live exchange feeds with resilient fallback</span>
      </div>
    </div>
  );
};
