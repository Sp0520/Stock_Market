import React, { useState, useEffect } from 'react';
import { Lock, Mail, Eye, EyeOff, User, Phone, MapPin, CreditCard, X, KeyRound } from 'lucide-react';
import { loginUser, signupUser, sendAuthOtp } from '../../services/api.js';
import { validateLoginInput, validateSignupInput, normalizeIndianMobile } from '../../utils/authValidation.js';
import { Card3D } from '../common/Card3D.jsx';

export const AuthModal = ({ isOpen, onClose, onLoginSuccess }) => {
  const [isLoginView, setIsLoginView] = useState(true);
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState(null);
  const [otpStep, setOtpStep] = useState(false);
  const [otpCode, setOtpCode] = useState('');
  const [otpInfo, setOtpInfo] = useState(null);
  const [resendCooldown, setResendCooldown] = useState(0);

  // Login Form States
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');

  // Signup Form States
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

  if (!isOpen) return null;

  const resetOtpState = () => {
    setOtpStep(false);
    setOtpCode('');
    setOtpInfo(null);
    setResendCooldown(0);
    setErrorMessage(null);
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
      resetOtpState();
      onLoginSuccess(res.user);
      onClose();
    } catch (err) {
      setErrorMessage(err.message || 'Invalid credentials or OTP');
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
      resetOtpState();
      onLoginSuccess(res.user);
      onClose();
    } catch (err) {
      setErrorMessage(err.message || 'Signup failed');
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

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-xl flex items-center justify-center p-4 overflow-y-auto">
      
      {/* Background Graphic Grid */}
      <div className="absolute inset-0 pointer-events-none opacity-20">
        <div className="w-full h-full bg-[radial-gradient(#00d4ff_1px,transparent_1px)] [background-size:20px_20px]"></div>
      </div>

      <Card3D className="max-w-lg w-full p-6 md:p-8 space-y-5 relative border border-white/10 shadow-2xl rounded-3xl bg-slate-900/60 backdrop-blur-3xl my-8">
        
        {/* Close Button */}
        <button 
          onClick={onClose} 
          className="absolute top-4 right-4 text-slate-400 hover:text-white p-1 rounded-full hover:bg-white/5 transition-all"
        >
          <X className="w-5 h-5" />
        </button>

        {/* Logo / Header */}
        <div className="text-center space-y-1.5 pt-2">
          <div className="w-12 h-12 rounded-2xl bg-gradient-to-tr from-cyan-500/20 to-blue-500/20 border border-cyan-400/40 mx-auto flex items-center justify-center text-cyan-400 shadow-lg shadow-cyan-500/10">
            <Lock className="w-6 h-6 text-cyan-300" />
          </div>
          <h2 className="text-xl font-bold text-white tracking-tight">
            {isLoginView ? 'Welcome Back to FinNexa' : 'Create Trade Account'}
          </h2>
          <p className="text-[10px] text-slate-400 font-semibold uppercase tracking-wider">
            {isLoginView ? 'Secure Trading Access Portal' : 'Register in minutes to trade NSE/BSE stocks'}
          </p>
        </div>

        {/* Error Alert Box */}
        {errorMessage && (
          <div className="bg-rose-500/10 border border-rose-500/30 text-rose-400 text-[11px] font-bold p-3.5 rounded-xl text-center">
            {errorMessage}
          </div>
        )}

        {isLoginView ? (
          /* LOGIN FORM */
          <form onSubmit={handleLoginSubmit} className="space-y-4 text-xs">
            {otpStep ? (
              <div className="space-y-3">
                <div className="p-3 rounded-xl bg-cyan-500/10 border border-cyan-500/30 text-cyan-200 text-[11px] space-y-1">
                  <div className="font-bold flex items-center gap-1.5">
                    <KeyRound className="w-3.5 h-3.5 text-cyan-400" />
                    {otpInfo?.message || '6-digit OTP sent for verification'}
                  </div>
                  {otpInfo?.demoOtp && (
                    <div className="font-mono text-amber-300 bg-black/30 px-2.5 py-1.5 rounded-lg border border-amber-500/20">
                      Verification OTP (Demo Mode): <span className="font-black text-sm tracking-widest">{otpInfo.demoOtp}</span>
                    </div>
                  )}
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label className="text-slate-300 font-semibold">Enter 6-Digit OTP</label>
                    <button type="button" onClick={resetOtpState} className="text-[10px] text-slate-400 hover:text-white underline">
                      Change Details
                    </button>
                  </div>
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    required
                    placeholder="Enter 6-digit OTP"
                    value={otpCode}
                    onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    className="w-full glass-input text-center font-mono tracking-[0.4em] text-base font-bold text-black bg-white"
                  />
                </div>

                <div className="flex justify-end">
                  <button
                    type="button"
                    disabled={resendCooldown > 0 || loading}
                    onClick={requestLoginOtp}
                    className="text-[11px] font-bold text-cyan-400 hover:underline disabled:text-slate-500 disabled:no-underline"
                  >
                    {resendCooldown > 0 ? `Resend OTP in ${resendCooldown}s` : 'Resend OTP'}
                  </button>
                </div>
              </div>
            ) : (
              <>
                <div className="space-y-1.5">
                  <label className="text-slate-300 font-semibold">Valid Email or 10-Digit Mobile</label>
                  <div className="relative">
                    <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                    <input
                      type="text"
                      required
                      placeholder="name@company.com or 10-digit mobile"
                      value={loginEmail}
                      onChange={(e) => setLoginEmail(e.target.value)}
                      className="w-full glass-input pl-10 text-black bg-white"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="text-slate-300 font-semibold">Password</label>
                  <div className="relative">
                    <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                    <input
                      type={showPassword ? "text" : "password"}
                      required
                      placeholder="••••••••"
                      value={loginPassword}
                      onChange={(e) => setLoginPassword(e.target.value)}
                      className="w-full glass-input pl-10 pr-10 text-black bg-white"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      className="absolute right-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 hover:text-white"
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
              className="w-full py-3.5 rounded-xl font-extrabold text-xs text-white bg-blue-600 hover:bg-blue-500 transition-all shadow-md shadow-blue-600/20 uppercase tracking-wider mt-2 flex items-center justify-center gap-1.5"
            >
              {loading ? (
                <span className="w-4 h-4 border-2 border-white/20 border-t-white rounded-full animate-spin"></span>
              ) : (otpStep ? 'Verify OTP & Login' : 'Send OTP & Continue')}
            </button>
          </form>
        ) : (
          /* SIGNUP FORM */
          <form onSubmit={handleSignupSubmit} className="space-y-3.5 text-xs">
            {otpStep ? (
              <div className="space-y-3">
                <div className="p-3 rounded-xl bg-cyan-500/10 border border-cyan-500/30 text-cyan-200 text-[11px] space-y-1">
                  <div className="font-bold flex items-center gap-1.5">
                    <KeyRound className="w-3.5 h-3.5 text-cyan-400" />
                    {otpInfo?.message || '6-digit verification OTP sent'}
                  </div>
                  {otpInfo?.demoOtp && (
                    <div className="font-mono text-amber-300 bg-black/30 px-2.5 py-1.5 rounded-lg border border-amber-500/20">
                      Verification OTP (Demo Mode): <span className="font-black text-sm tracking-widest">{otpInfo.demoOtp}</span>
                    </div>
                  )}
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label className="text-slate-300 font-semibold">Enter 6-Digit Verification OTP</label>
                    <button type="button" onClick={resetOtpState} className="text-[10px] text-slate-400 hover:text-white underline">
                      Edit Details
                    </button>
                  </div>
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    required
                    placeholder="Enter 6-digit OTP"
                    value={otpCode}
                    onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    className="w-full glass-input text-center font-mono tracking-[0.4em] text-base font-bold text-black bg-white"
                  />
                </div>

                <div className="flex justify-end">
                  <button
                    type="button"
                    disabled={resendCooldown > 0 || loading}
                    onClick={requestSignupOtp}
                    className="text-[11px] font-bold text-cyan-400 hover:underline disabled:text-slate-500 disabled:no-underline"
                  >
                    {resendCooldown > 0 ? `Resend OTP in ${resendCooldown}s` : 'Resend OTP'}
                  </button>
                </div>
              </div>
            ) : (
            <>
            
            {/* First & Last Name */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="text-slate-300 font-semibold">First Name</label>
                <div className="relative">
                  <User className="absolute left-3.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400" />
                  <input
                    type="text"
                    name="firstname"
                    required
                    placeholder="Rahul"
                    value={signupData.firstname}
                    onChange={handleInputChange}
                    className="w-full glass-input pl-9 text-black bg-white"
                  />
                </div>
              </div>
              <div className="space-y-1.5">
                <label className="text-slate-300 font-semibold">Last Name</label>
                <div className="relative">
                  <User className="absolute left-3.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400" />
                  <input
                    type="text"
                    name="lastname"
                    required
                    placeholder="Sharma"
                    value={signupData.lastname}
                    onChange={handleInputChange}
                    className="w-full glass-input pl-9 text-black bg-white"
                  />
                </div>
              </div>
            </div>

            {/* Email & Mobile */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="text-slate-300 font-semibold">Email Address</label>
                <div className="relative">
                  <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400" />
                  <input
                    type="email"
                    name="email"
                    required
                    placeholder="name@company.com"
                    value={signupData.email}
                    onChange={handleInputChange}
                    className="w-full glass-input pl-9 text-black bg-white"
                  />
                </div>
              </div>
              <div className="space-y-1.5">
                <label className="text-slate-300 font-semibold">Mobile Number</label>
                <div className="relative">
                  <Phone className="absolute left-3.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400" />
                  <input
                    type="text"
                    name="mobile_number"
                    required
                    placeholder="9876543210"
                    value={signupData.mobile_number}
                    onChange={handleInputChange}
                    className="w-full glass-input pl-9 text-black bg-white"
                  />
                </div>
              </div>
            </div>

            {/* PAN Card */}
            <div className="space-y-1.5">
              <label className="text-slate-300 font-semibold">PAN Card Number</label>
              <div className="relative">
                <CreditCard className="absolute left-3.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400" />
                <input
                  type="text"
                  name="pan_number"
                  required
                  placeholder="ABCDE1234F"
                  value={signupData.pan_number}
                  onChange={handleInputChange}
                  className="w-full glass-input pl-9 text-black bg-white font-mono uppercase"
                  maxLength={10}
                />
              </div>
            </div>

            {/* Address */}
            <div className="space-y-1.5">
              <label className="text-slate-300 font-semibold">Residential Address</label>
              <div className="relative">
                <MapPin className="absolute left-3.5 top-3 w-3.5 h-3.5 text-slate-400" />
                <textarea
                  name="address"
                  required
                  rows={2}
                  placeholder="Enter full billing address..."
                  value={signupData.address}
                  onChange={handleInputChange}
                  className="w-full glass-input pl-9 text-black bg-white"
                />
              </div>
            </div>

            {/* Password & Confirm */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="text-slate-300 font-semibold">Password</label>
                <div className="relative">
                  <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400" />
                  <input
                    type="password"
                    name="enter_password"
                    required
                    placeholder="••••••••"
                    value={signupData.enter_password}
                    onChange={handleInputChange}
                    className="w-full glass-input pl-9 text-black bg-white"
                  />
                </div>
              </div>
              <div className="space-y-1.5">
                <label className="text-slate-300 font-semibold">Confirm Password</label>
                <div className="relative">
                  <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400" />
                  <input
                    type="password"
                    name="confirm_password"
                    required
                    placeholder="••••••••"
                    value={signupData.confirm_password}
                    onChange={handleInputChange}
                    className="w-full glass-input pl-9 text-black bg-white"
                  />
                </div>
              </div>
            </div>
            </>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full py-3.5 rounded-xl font-extrabold text-xs text-white bg-blue-600 hover:bg-blue-500 transition-all shadow-md shadow-blue-600/20 uppercase tracking-wider mt-3 flex items-center justify-center gap-1.5"
            >
              {loading ? (
                <span className="w-4 h-4 border-2 border-white/20 border-t-white rounded-full animate-spin"></span>
              ) : (otpStep ? 'Verify OTP & Register' : 'Send Verification OTP')}
            </button>
          </form>
        )}

        {/* View Toggle */}
        <div className="text-xs text-slate-400 pt-3 border-t border-white/10 text-center">
          {isLoginView ? (
            <>
              Don't have an account?{' '}
              <button 
                type="button" 
                onClick={() => { setIsLoginView(false); resetOtpState(); }} 
                className="text-cyan-400 font-bold hover:underline"
              >
                Sign Up
              </button>
            </>
          ) : (
            <>
              Already have a trade account?{' '}
              <button 
                type="button" 
                onClick={() => { setIsLoginView(true); resetOtpState(); }} 
                className="text-cyan-400 font-bold hover:underline"
              >
                Sign In
              </button>
            </>
          )}
        </div>

      </Card3D>
    </div>
  );
};
