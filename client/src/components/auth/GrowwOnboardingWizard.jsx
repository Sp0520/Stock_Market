import React from 'react';
import {
  User,
  Mail,
  Phone,
  Lock,
  CreditCard,
  MapPin,
  Calendar,
  Briefcase,
  IndianRupee,
  TrendingUp,
  ShieldCheck,
  KeyRound,
  Check,
  ChevronLeft,
  ChevronRight,
  Users
} from 'lucide-react';
import { ONBOARDING_OPTIONS } from '../../utils/authValidation.js';

const STEPS = [
  { id: 1, label: 'Account' },
  { id: 2, label: 'KYC' },
  { id: 3, label: 'Profile' },
  { id: 4, label: 'Nominee' },
  { id: 5, label: 'OTP' }
];

const PillGrid = ({ options, value, onSelect, cols = 'grid-cols-2' }) => (
  <div className={`grid ${cols} gap-2`}>
    {options.map((opt) => {
      const selected = value === opt;
      return (
        <button
          key={opt}
          type="button"
          onClick={() => onSelect(opt)}
          className={`px-2.5 py-2 rounded-lg text-[11px] font-medium border text-left transition-all ${
            selected
              ? 'bg-emerald-500/15 border-emerald-400 text-emerald-300 shadow-sm'
              : 'bg-[#0b0f18] border-slate-700/80 text-slate-300 hover:border-slate-500 hover:text-white'
          }`}
        >
          {opt}
        </button>
      );
    })}
  </div>
);

export const GrowwOnboardingWizard = ({
  step,
  signupData,
  onFieldChange,
  onSetValue,
  onNext,
  onBack,
  onSubmit,
  onEditDetails,
  onResendOtp,
  otpCode,
  onOtpCodeChange,
  otpInfo,
  resendCooldown,
  loading,
  inputClass
}) => {
  const progressPct = Math.round(((step - 1) / (STEPS.length - 1)) * 100);

  return (
    <form onSubmit={onSubmit} className="space-y-4 text-xs">
      {/* Groww-style Step Progress Bar */}
      <div className="space-y-2">
        <div className="flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-slate-400">
          <span>Step {step} of {STEPS.length}</span>
          <span className="text-emerald-400">{STEPS[step - 1]?.label}</span>
        </div>
        <div className="h-1.5 w-full rounded-full bg-slate-800 overflow-hidden">
          <div
            className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-blue-500 transition-all duration-300"
            style={{ width: `${Math.max(12, progressPct)}%` }}
          />
        </div>
        <div className="flex items-center justify-between gap-1 pt-0.5">
          {STEPS.map((s) => {
            const done = step > s.id;
            const active = step === s.id;
            return (
              <div key={s.id} className="flex flex-col items-center gap-1 flex-1">
                <div
                  className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-bold border transition-colors ${
                    done
                      ? 'bg-emerald-500 border-emerald-400 text-slate-950'
                      : active
                      ? 'bg-blue-600 border-blue-400 text-white'
                      : 'bg-[#0b0f18] border-slate-700 text-slate-500'
                  }`}
                >
                  {done ? <Check className="w-3 h-3" /> : s.id}
                </div>
                <span className={`text-[9px] font-medium ${active ? 'text-white' : done ? 'text-emerald-400' : 'text-slate-500'}`}>
                  {s.label}
                </span>
              </div>
            );
          })}
        </div>
      </div>

      {/* STEP 1: Account & Credentials */}
      {step === 1 && (
        <div className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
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
                  onChange={onFieldChange}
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
                  onChange={onFieldChange}
                  className={`${inputClass} pl-8`}
                />
              </div>
            </div>
          </div>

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
                onChange={onFieldChange}
                className={`${inputClass} pl-8`}
              />
            </div>
          </div>

          <div className="space-y-1">
            <label className="text-slate-700 font-medium block">Mobile Number (Sample / Practice OK)</label>
            <div className="relative">
              <Phone className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-500" />
              <input
                type="text"
                name="mobile_number"
                required
                placeholder="10-digit mobile number"
                value={signupData.mobile_number}
                onChange={onFieldChange}
                className={`${inputClass} pl-8`}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div className="space-y-1">
              <label className="text-slate-300 font-medium block">Password</label>
              <div className="relative">
                <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-500" />
                <input
                  type="password"
                  name="enter_password"
                  required
                  placeholder="Min 6 characters"
                  value={signupData.enter_password}
                  onChange={onFieldChange}
                  className={`${inputClass} pl-8`}
                />
              </div>
            </div>
            <div className="space-y-1">
              <label className="text-slate-300 font-medium block">Confirm Password</label>
              <div className="relative">
                <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-500" />
                <input
                  type="password"
                  name="confirm_password"
                  required
                  placeholder="Retype password"
                  value={signupData.confirm_password}
                  onChange={onFieldChange}
                  className={`${inputClass} pl-8`}
                />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* STEP 2: PAN & Personal KYC */}
      {step === 2 && (
        <div className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div className="space-y-1">
              <label className="text-slate-700 font-medium block">Sample PAN Format (do not use real PAN)</label>
              <div className="relative">
                <CreditCard className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-500" />
                <input
                  type="text"
                  name="pan_number"
                  required
                  maxLength={10}
                  placeholder="ABCDE1234F"
                  value={signupData.pan_number}
                  onChange={onFieldChange}
                  className={`${inputClass} pl-8 font-mono uppercase`}
                />
              </div>
            </div>
            <div className="space-y-1">
              <label className="text-slate-300 font-medium block">Date of Birth (18+)</label>
              <div className="relative">
                <Calendar className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-500" />
                <input
                  type="date"
                  name="dob"
                  required
                  value={signupData.dob}
                  onChange={onFieldChange}
                  className={`${inputClass} pl-8`}
                />
              </div>
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-slate-300 font-medium block">Gender</label>
            <PillGrid
              options={ONBOARDING_OPTIONS.genders}
              value={signupData.gender}
              onSelect={(v) => onSetValue('gender', v)}
              cols="grid-cols-3"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-slate-300 font-medium block">Marital Status</label>
            <PillGrid
              options={ONBOARDING_OPTIONS.maritalStatuses}
              value={signupData.maritalStatus}
              onSelect={(v) => onSetValue('maritalStatus', v)}
              cols="grid-cols-3"
            />
          </div>

          <div className="space-y-1">
            <label className="text-slate-300 font-medium block">Residential Address</label>
            <div className="relative">
              <MapPin className="absolute left-3 top-3 w-3.5 h-3.5 text-slate-500" />
              <textarea
                name="address"
                required
                rows={2}
                placeholder="Sample street or city address"
                value={signupData.address}
                onChange={onFieldChange}
                className={`${inputClass} pl-8`}
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div className="space-y-1">
              <label className="text-slate-300 font-medium block">City</label>
              <input
                type="text"
                name="city"
                required
                placeholder="Ahmedabad / Mumbai"
                value={signupData.city}
                onChange={onFieldChange}
                className={inputClass}
              />
            </div>
            <div className="space-y-1">
              <label className="text-slate-300 font-medium block">Pincode</label>
              <input
                type="text"
                name="pincode"
                required
                inputMode="numeric"
                maxLength={6}
                placeholder="380001"
                value={signupData.pincode}
                onChange={(e) => onSetValue('pincode', e.target.value.replace(/\D/g, '').slice(0, 6))}
                className={`${inputClass} font-mono`}
              />
            </div>
          </div>
        </div>
      )}

      {/* STEP 3: Salary, Occupation & Investor Profile (Groww-style) */}
      {step === 3 && (
        <div className="space-y-3 max-h-[370px] overflow-y-auto pr-1">
          <div className="space-y-1.5">
            <label className="text-slate-300 font-medium flex items-center gap-1.5">
              <Briefcase className="w-3.5 h-3.5 text-emerald-400" /> Occupation
            </label>
            <PillGrid
              options={ONBOARDING_OPTIONS.occupations}
              value={signupData.occupation}
              onSelect={(v) => onSetValue('occupation', v)}
              cols="grid-cols-2"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-slate-300 font-medium flex items-center gap-1.5">
              <IndianRupee className="w-3.5 h-3.5 text-emerald-400" /> Annual Income / Salary
            </label>
            <PillGrid
              options={ONBOARDING_OPTIONS.annualIncomes}
              value={signupData.annualIncome}
              onSelect={(v) => onSetValue('annualIncome', v)}
              cols="grid-cols-2"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-slate-300 font-medium flex items-center gap-1.5">
              <TrendingUp className="w-3.5 h-3.5 text-blue-400" /> Trading &amp; Investing Experience
            </label>
            <PillGrid
              options={ONBOARDING_OPTIONS.tradingExperiences}
              value={signupData.tradingExperience}
              onSelect={(v) => onSetValue('tradingExperience', v)}
              cols="grid-cols-2"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-slate-300 font-medium block">Investor Type</label>
            <PillGrid
              options={ONBOARDING_OPTIONS.investorTypes}
              value={signupData.investorType}
              onSelect={(v) => onSetValue('investorType', v)}
              cols="grid-cols-2"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-slate-300 font-medium block">Risk Appetite</label>
            <PillGrid
              options={ONBOARDING_OPTIONS.riskAppetites}
              value={signupData.riskAppetite}
              onSelect={(v) => onSetValue('riskAppetite', v)}
              cols="grid-cols-3"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-slate-300 font-medium block">Primary Investment Goal</label>
            <PillGrid
              options={ONBOARDING_OPTIONS.investmentGoals}
              value={signupData.investmentGoal}
              onSelect={(v) => onSetValue('investmentGoal', v)}
              cols="grid-cols-2"
            />
          </div>
        </div>
      )}

      {/* STEP 4: Nominee & SEBI Declarations */}
      {step === 4 && (
        <div className="space-y-3">
          <div className="p-3 rounded-lg bg-[#0b0f18] border border-slate-800 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-slate-200 font-semibold flex items-center gap-1.5">
                <Users className="w-3.5 h-3.5 text-emerald-400" /> Add a Nominee (Optional)
              </span>
              <div className="flex gap-1.5">
                <button
                  type="button"
                  onClick={() => onSetValue('addNominee', true)}
                  className={`px-2.5 py-1 rounded text-[10px] font-semibold border ${
                    signupData.addNominee
                      ? 'bg-emerald-500/15 border-emerald-400 text-emerald-300'
                      : 'border-slate-700 text-slate-400'
                  }`}
                >
                  Add Now
                </button>
                <button
                  type="button"
                  onClick={() => onSetValue('addNominee', false)}
                  className={`px-2.5 py-1 rounded text-[10px] font-semibold border ${
                    !signupData.addNominee
                      ? 'bg-slate-700/60 border-slate-500 text-white'
                      : 'border-slate-700 text-slate-400'
                  }`}
                >
                  Skip
                </button>
              </div>
            </div>

            {signupData.addNominee && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                <input
                  type="text"
                  name="nomineeName"
                  placeholder="Nominee full name"
                  value={signupData.nomineeName}
                  onChange={onFieldChange}
                  className={inputClass}
                />
                <select
                  name="nomineeRelation"
                  value={signupData.nomineeRelation}
                  onChange={onFieldChange}
                  className={inputClass}
                >
                  <option value="">Select relation</option>
                  {ONBOARDING_OPTIONS.nomineeRelations.map((rel) => (
                    <option key={rel} value={rel}>{rel}</option>
                  ))}
                </select>
              </div>
            )}
          </div>

          <div className="p-3 rounded-lg bg-[#0b0f18] border border-slate-800 space-y-2">
            <div className="text-slate-300 font-medium">Are you a Politically Exposed Person (PEP)?</div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => onSetValue('isPep', false)}
                className={`py-1.5 rounded-lg text-[11px] font-medium border ${
                  !signupData.isPep ? 'bg-emerald-500/15 border-emerald-400 text-emerald-300' : 'border-slate-700 text-slate-400'
                }`}
              >
                No, I am not
              </button>
              <button
                type="button"
                onClick={() => onSetValue('isPep', true)}
                className={`py-1.5 rounded-lg text-[11px] font-medium border ${
                  signupData.isPep ? 'bg-amber-500/15 border-amber-400 text-amber-300' : 'border-slate-700 text-slate-400'
                }`}
              >
                Yes
              </button>
            </div>
          </div>

          <label className="flex items-start gap-2.5 text-[11px] text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={Boolean(signupData.indianTaxResident)}
              onChange={(e) => onSetValue('indianTaxResident', e.target.checked)}
              className="mt-0.5 accent-emerald-500"
            />
            <span>I confirm I am an Indian Citizen and Tax Resident of India.</span>
          </label>

          <label className="flex items-start gap-2.5 text-[11px] text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={Boolean(signupData.kraConsent)}
              onChange={(e) => onSetValue('kraConsent', e.target.checked)}
              className="mt-0.5 accent-emerald-500"
            />
            <span>I declare all KYC, income, and investor profile details are accurate and consent to KRA/FinNexa onboarding terms.</span>
          </label>
        </div>
      )}

      {/* STEP 5: OTP Verification & Summary */}
      {step === 5 && (
        <div className="space-y-3.5">
          <div className="p-3 rounded-lg bg-[#0b0f18] border border-slate-800 space-y-1.5 text-[11px]">
            <div className="font-semibold text-white flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" /> Application Summary
            </div>
            <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-slate-400">
              <span>Name: <strong className="text-slate-200">{signupData.firstname} {signupData.lastname}</strong></span>
              <span>PAN: <strong className="text-slate-200 font-mono uppercase">{signupData.pan_number}</strong></span>
              <span>Income: <strong className="text-slate-200">{signupData.annualIncome}</strong></span>
              <span>Type: <strong className="text-slate-200">{signupData.investorType}</strong></span>
              <span>Occupation: <strong className="text-slate-200">{signupData.occupation}</strong></span>
              <span>Risk: <strong className="text-emerald-300">{signupData.riskAppetite}</strong></span>
            </div>
          </div>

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
                onClick={onEditDetails}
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
              onChange={(e) => onOtpCodeChange(e.target.value.replace(/\D/g, '').slice(0, 6))}
              className={`${inputClass} text-center font-mono tracking-[0.4em] text-base font-bold`}
            />
          </div>

          <div className="flex justify-end">
            <button
              type="button"
              disabled={resendCooldown > 0 || loading}
              onClick={onResendOtp}
              className="text-xs font-medium text-blue-400 hover:underline disabled:text-slate-500 disabled:no-underline"
            >
              {resendCooldown > 0 ? `Resend OTP in ${resendCooldown}s` : 'Resend OTP'}
            </button>
          </div>
        </div>
      )}

      {/* Navigation Buttons */}
      <div className="flex items-center gap-2.5 pt-1">
        {step > 1 && step < 5 && (
          <button
            type="button"
            onClick={onBack}
            disabled={loading}
            className="px-3.5 py-2.5 rounded-lg border border-slate-700 bg-[#0b0f18] hover:bg-slate-800 text-slate-200 font-semibold text-xs flex items-center gap-1 transition-colors"
          >
            <ChevronLeft className="w-3.5 h-3.5" /> Back
          </button>
        )}

        {step < 4 ? (
          <button
            type="button"
            onClick={onNext}
            className="flex-1 py-2.5 rounded-lg font-semibold text-sm text-white bg-emerald-600 hover:bg-emerald-500 transition-colors flex items-center justify-center gap-1.5"
          >
            Continue <ChevronRight className="w-4 h-4" />
          </button>
        ) : (
          <button
            type="submit"
            disabled={loading}
            className="flex-1 py-2.5 rounded-lg font-semibold text-sm text-white bg-blue-600 hover:bg-blue-500 transition-colors flex items-center justify-center gap-2 disabled:opacity-60"
          >
            {loading ? (
              <span className="w-4 h-4 border-2 border-white/25 border-t-white rounded-full animate-spin" />
            ) : step === 4 ? (
              'Send Verification OTP'
            ) : (
              'Verify OTP & Open Account'
            )}
          </button>
        )}
      </div>
    </form>
  );
};
