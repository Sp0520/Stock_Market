import React, { useState, useEffect } from 'react';
import {
  Lock,
  Mail,
  Eye,
  EyeOff,
  ShieldCheck,
  KeyRound,
  ArrowRight,
} from 'lucide-react';
import { loginUser, signupUser, sendAuthOtp } from '../../services/api.js';
import { requestPasswordResetApi, resetPasswordApi } from '../../services/api/auth.js';
import { validateLoginInput, validateSignupInput, validateOnboardingStep, normalizeIndianMobile } from '../../utils/authValidation.js';
import { useToast } from '../common/ToastProvider.jsx';
import { useLanguage } from '../../context/LanguageContext.jsx';
import { GrowwOnboardingWizard } from './GrowwOnboardingWizard.jsx';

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

  const [onboardingStep, setOnboardingStep] = useState(1);
  const [signupData, setSignupData] = useState({
    firstname: '',
    lastname: '',
    address: '',
    city: '',
    pincode: '',
    email: '',
    enter_password: '',
    confirm_password: '',
    mobile_number: '',
    pan_number: '',
    dob: '',
    gender: '',
    maritalStatus: '',
    occupation: '',
    annualIncome: '',
    tradingExperience: '',
    investorType: '',
    riskAppetite: '',
    investmentGoal: '',
    addNominee: true,
    nomineeName: '',
    nomineeRelation: '',
    isPep: false,
    indianTaxResident: true,
    kraConsent: false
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
    setOnboardingStep(1);
    setShowForgotMode(false);
    setForgotOtpSent(false);
    setForgotOtp('');
    setForgotDemoOtp(null);
    setForgotNewPassword('');
    setForgotConfirmPassword('');
  };

  const handleSetSignupValue = (field, value) => {
    setErrorMessage(null);
    setSignupData((prev) => ({ ...prev, [field]: value }));
  };

  const handleOnboardingNext = () => {
    const err = validateOnboardingStep(onboardingStep, signupData);
    if (err) {
      setErrorMessage(err);
      return;
    }
    setErrorMessage(null);
    setOnboardingStep((s) => Math.min(4, s + 1));
  };

  const handleOnboardingBack = () => {
    setErrorMessage(null);
    setOnboardingStep((s) => Math.max(1, s - 1));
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
    for (const s of [1, 2, 3, 4]) {
      const stepErr = validateOnboardingStep(s, signupData);
      if (stepErr) {
        setOnboardingStep(s);
        setErrorMessage(stepErr);
        return;
      }
    }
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
      setOnboardingStep(5);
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
      if (onboardingStep < 4) {
        handleOnboardingNext();
        return;
      }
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
        otp: otpCode.trim(),
        investorProfile: {
          dob: signupData.dob,
          gender: signupData.gender,
          maritalStatus: signupData.maritalStatus,
          city: signupData.city.trim(),
          pincode: signupData.pincode.trim(),
          occupation: signupData.occupation,
          annualIncome: signupData.annualIncome,
          tradingExperience: signupData.tradingExperience,
          investorType: signupData.investorType,
          riskAppetite: signupData.riskAppetite,
          investmentGoal: signupData.investmentGoal,
          nomineeName: signupData.addNominee ? signupData.nomineeName.trim() : '',
          nomineeRelation: signupData.addNominee ? signupData.nomineeRelation : '',
          isPep: Boolean(signupData.isPep),
          indianTaxResident: Boolean(signupData.indianTaxResident),
          kraConsent: Boolean(signupData.kraConsent)
        }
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
    'w-full bg-white border border-slate-200 rounded-xl py-2.5 px-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#047857] focus:ring-2 focus:ring-[#047857]/15 transition-all';

  return (
    <div className="min-h-screen w-full bg-[#f8fafc] text-slate-900 flex flex-col justify-between p-4 sm:p-6 lg:p-10">
      {/* Top Bar */}
      <div className="max-w-5xl w-full mx-auto flex items-center justify-between py-2">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-[#047857] flex items-center justify-center text-white text-white-keep font-bold text-base shadow-sm">
            F
          </div>
          <span className="text-lg font-bold tracking-tight text-slate-900">
            Fin<span className="text-[#047857]">Nexa</span>
          </span>
        </div>

        <button
          type="button"
          onClick={onContinueAsGuest}
          className="text-xs font-semibold text-slate-700 hover:text-[#047857] px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:border-[#047857]/40 transition-colors flex items-center gap-1.5"
        >
          Try Guest Sandbox <ArrowRight className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Main Content — Clean, simple: one headline + form */}
      <div className="max-w-5xl w-full mx-auto my-auto py-8 flex flex-col items-center">
        <div className={`w-full transition-all ${isLoginView ? 'max-w-md' : 'max-w-lg'} space-y-6`}>
          <div className="text-center space-y-2.5">
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-50 border border-amber-200 text-amber-800 text-[11px] font-semibold">
              Paper Trading Sandbox &middot; Simulated / Delayed Prices
            </div>
            <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight">
              {isLoginView
                ? 'Learn investing, risk-free.'
                : 'Open a practice account'}
            </h1>
            <p className="text-sm text-slate-500 max-w-sm mx-auto">
              {isLoginView
                ? 'Educational paper-trading terminal with ₹1,25,000 virtual cash. No real money involved.'
                : 'Start with virtual funds. Never enter real PAN, Aadhaar, or bank details.'}
            </p>
          </div>

          <div className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 shadow-sm space-y-5">
            {/* Switch Tabs */}
            <div className="grid grid-cols-2 p-1 rounded-xl bg-slate-100 border border-slate-200">
              <button
                type="button"
                onClick={() => { setIsLoginView(true); resetOtpState(); }}
                className={`py-2 text-xs font-semibold rounded-lg transition-colors ${
                  isLoginView ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                {t('signIn')}
              </button>
              <button
                type="button"
                onClick={() => { setIsLoginView(false); resetOtpState(); }}
                className={`py-2 text-xs font-semibold rounded-lg transition-colors ${
                  !isLoginView ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                {t('openAccount')}
              </button>
            </div>

            {errorMessage && (
              <div className="bg-red-50 border border-red-200 text-red-700 text-xs font-medium px-3.5 py-2.5 rounded-xl">
                {errorMessage}
              </div>
            )}

            {isLoginView ? (
              showForgotMode ? (
                <form onSubmit={handleForgotPasswordSubmit} className="space-y-4 text-xs">
                  <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs space-y-1">
                    <div className="font-semibold flex items-center gap-1.5">
                      <KeyRound className="w-3.5 h-3.5 text-[#047857]" />
                      Reset your FinNexa password
                    </div>
                    {forgotDemoOtp && (
                      <div className="font-mono text-amber-800 bg-white px-2.5 py-1.5 rounded-lg border border-amber-200">
                        Reset OTP: <span className="font-bold text-sm tracking-widest">{forgotDemoOtp}</span>
                      </div>
                    )}
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-slate-700 font-medium block">Registered Email or 10-Digit Mobile</label>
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
                        <label className="text-slate-700 font-medium block">6-Digit Reset OTP</label>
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
                        <label className="text-slate-700 font-medium block">New Password</label>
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
                        <label className="text-slate-700 font-medium block">Confirm New Password</label>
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
                    className="w-full py-2.5 rounded-xl bg-[#047857] hover:bg-[#065f46] text-white text-white-keep font-semibold text-sm transition-colors disabled:opacity-60"
                  >
                    {loading ? 'Processing...' : forgotOtpSent ? 'Reset Password' : 'Send Reset OTP'}
                  </button>

                  <button
                    type="button"
                    onClick={resetOtpState}
                    className="w-full text-center text-xs text-slate-500 hover:text-slate-900 underline"
                  >
                    Back to Sign In
                  </button>
                </form>
              ) : (
              <form onSubmit={handleLoginSubmit} className="space-y-4 text-xs">
                {otpStep ? (
                  <div className="space-y-3.5">
                    <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs space-y-1.5">
                      <div className="font-semibold flex items-center gap-1.5">
                        <KeyRound className="w-3.5 h-3.5 text-[#047857]" />
                        {otpInfo?.message || '6-digit OTP sent for verification'}
                      </div>
                      {otpInfo?.demoOtp && (
                        <div className="font-mono text-amber-800 bg-white px-2.5 py-1.5 rounded-lg border border-amber-200">
                          Verification OTP: <span className="font-bold text-sm tracking-widest">{otpInfo.demoOtp}</span>
                        </div>
                      )}
                    </div>

                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between">
                        <label className="text-slate-700 font-medium">6-Digit OTP</label>
                        <button
                          type="button"
                          onClick={resetOtpState}
                          className="text-xs text-slate-500 hover:text-slate-900 underline"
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
                        className="text-xs font-medium text-[#047857] hover:underline disabled:text-slate-400 disabled:no-underline"
                      >
                        {resendCooldown > 0 ? `Resend OTP in ${resendCooldown}s` : 'Resend OTP'}
                      </button>
                    </div>
                  </div>
                ) : (
                  <>
                    <div className="space-y-1.5">
                      <label className="text-slate-700 font-medium block">Email or 10-Digit Mobile</label>
                      <div className="relative">
                        <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                        <input
                          type="text"
                          required
                          placeholder="name@domain.com or 9876543210"
                          value={loginEmail}
                          onChange={(e) => setLoginEmail(e.target.value)}
                          className={`${inputClass} pl-10`}
                        />
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <div className="flex justify-between items-center">
                        <label className="text-slate-700 font-medium">Password</label>
                        <button
                          type="button"
                          onClick={() => {
                            setErrorMessage(null);
                            setShowForgotMode(true);
                          }}
                          className="text-xs text-[#047857] hover:underline font-medium"
                        >
                          {t('forgotPassword')}
                        </button>
                      </div>
                      <div className="relative">
                        <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                        <input
                          type={showPassword ? 'text' : 'password'}
                          required
                          placeholder="Enter password"
                          value={loginPassword}
                          onChange={(e) => setLoginPassword(e.target.value)}
                          className={`${inputClass} pl-10 pr-10`}
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword(!showPassword)}
                          className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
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
                  className="w-full py-2.5 rounded-xl font-semibold text-sm text-white text-white-keep bg-[#047857] hover:bg-[#065f46] transition-colors flex items-center justify-center gap-2 disabled:opacity-60"
                >
                  {loading ? (
                    <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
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
              <GrowwOnboardingWizard
                step={otpStep ? 5 : onboardingStep}
                signupData={signupData}
                onFieldChange={handleInputChange}
                onSetValue={handleSetSignupValue}
                onNext={handleOnboardingNext}
                onBack={handleOnboardingBack}
                onSubmit={handleSignupSubmit}
                onEditDetails={() => { setOtpStep(false); setOnboardingStep(3); setErrorMessage(null); }}
                onResendOtp={requestSignupOtp}
                otpCode={otpCode}
                onOtpCodeChange={setOtpCode}
                otpInfo={otpInfo}
                resendCooldown={resendCooldown}
                loading={loading}
                inputClass={inputClass}
              />
            )}
          </div>

          <p className="text-center text-xs text-slate-500">
            Educational sandbox only &middot; Not SEBI registered &middot; No real money is traded
          </p>
        </div>
      </div>

      {/* Footer Note */}
      <div className="max-w-5xl w-full mx-auto pt-4 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
        <span>FinNexa &bull; Educational Paper-Trading Project</span>
        <span>Market quotes may be simulated or delayed</span>
      </div>
    </div>
  );
};
