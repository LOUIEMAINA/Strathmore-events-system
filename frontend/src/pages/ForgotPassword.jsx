import React, { useState } from 'react';

const API_BASE = 'http://localhost:5001/api/auth';

const universityEmailMap = {
    'Strathmore University': '@strathmore.edu',
    'University of Nairobi (UoN)': '@students.uonbi.ac.ke',
    'Kenyatta University (KU)': '@students.ku.ac.ke',
    'Jomo Kenyatta University of Agriculture and Technology (JKUAT)': '@students.jkuat.ac.ke',
    'USIU-Africa (USIU)': '@usiu.ac.ke'
};

export default function ForgotPassword() {
    const [email, setEmail] = useState('');
    const [selectedUniversity, setSelectedUniversity] = useState('');
    const [errorMsg, setErrorMsg] = useState('');
    const [emailError, setEmailError] = useState('');
    const [successMsg, setSuccessMsg] = useState('');
    const [isSubmitting, setIsSubmitting] = useState(false);

    const handleSubmit = async (e) => {
        e.preventDefault();
        setErrorMsg('');
        setEmailError('');
        setSuccessMsg('');

        if (!selectedUniversity || selectedUniversity === 'Select your university') {
            setErrorMsg('Please select a valid university.');
            return;
        }

        const expectedDomain = universityEmailMap[selectedUniversity];
        const normalizedEmail = email.trim().toLowerCase();
        if (!normalizedEmail.endsWith(expectedDomain.toLowerCase())) {
            setEmailError(`Expected a valid institutional student email ending in ${expectedDomain}`);
            return;
        }

        setIsSubmitting(true);
        try {
            const res = await fetch(`${API_BASE}/forgot-password`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ email: normalizedEmail }),
            });
            const data = await res.json();
            if (!res.ok) {
                throw new Error(data.message || 'Failed to send password reset link.');
            }

            setSuccessMsg('Check your student inbox for the reset link!');
        } catch (err) {
            setErrorMsg(err.message || 'Failed to send password reset link.');
        } finally {
            setIsSubmitting(false);
        }
    };

    return (
        <div className="relative grid min-h-screen place-items-center overflow-hidden bg-gradient-to-br from-slate-50 via-white to-amber-50/20 px-4 py-8 sm:py-12">
            <div className="pointer-events-none absolute -left-20 -top-20 h-72 w-72 rounded-full bg-[#800020]/10 blur-3xl" />
            <div className="pointer-events-none absolute -bottom-20 -right-16 h-80 w-80 rounded-full bg-[#D4AF37]/20 blur-3xl" />

            <div className="relative w-full max-w-lg rounded-2xl border border-slate-100 bg-white/95 p-8 shadow-xl shadow-slate-200/50 backdrop-blur-sm sm:p-10">
                <div className="mb-7 text-center">
                    <p className="mb-2 inline-flex items-center rounded-full border border-[#D4AF37]/60 bg-amber-50 px-3 py-1 text-[11px] font-extrabold uppercase tracking-[0.22em] text-[#7A1C31]">
                        UniEvents Kenya
                    </p>
                    <h2 className="text-3xl font-extrabold tracking-tight text-[#7A1C31] sm:text-4xl">Forgot Password</h2>
                    <p className="mt-2 text-xs font-semibold uppercase tracking-[0.18em] text-slate-500">Recover your student account access</p>
                </div>

                {errorMsg && (
                    <div className="mb-4 rounded-xl border border-rose-200 bg-rose-50 p-3 text-center text-xs font-semibold text-rose-800">
                        {errorMsg}
                    </div>
                )}

                {successMsg && (
                    <div className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-center text-xs font-semibold text-emerald-700">
                        {successMsg}
                    </div>
                )}

                <form onSubmit={handleSubmit} className="space-y-4">
                    <div>
                        <label className="mb-1.5 block text-[11px] font-extrabold uppercase tracking-[0.18em] text-slate-700">
                            Select University
                        </label>
                        <select
                            className="w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm font-bold text-slate-700 shadow-sm outline-none focus:ring-2 focus:ring-[#7A1C31] focus:border-transparent transition-all"
                            value={selectedUniversity}
                            onChange={(e) => setSelectedUniversity(e.target.value)}
                            required
                        >
                            <option value="" disabled>Select your university</option>
                            <option value="Strathmore University">Strathmore University</option>
                            <option value="University of Nairobi (UoN)">University of Nairobi (UoN)</option>
                            <option value="Kenyatta University (KU)">Kenyatta University (KU)</option>
                            <option value="Jomo Kenyatta University of Agriculture and Technology (JKUAT)">Jomo Kenyatta University of Agriculture and Technology (JKUAT)</option>
                            <option value="USIU-Africa (USIU)">USIU-Africa (USIU)</option>
                        </select>
                    </div>

                    <div>
                        <label className="mb-1.5 block text-[11px] font-extrabold uppercase tracking-[0.18em] text-slate-700">
                            Institutional Mail Address
                        </label>
                        <input
                            type="email"
                            className="w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm font-medium text-slate-700 shadow-sm outline-none placeholder:text-slate-400 focus:ring-2 focus:ring-[#7A1C31] focus:border-transparent transition-all"
                            value={email}
                            onChange={(e) => {
                                setEmail(e.target.value);
                                setEmailError('');
                            }}
                            placeholder="user@university.ac.ke"
                            required
                        />
                        {emailError && (
                            <p className="mt-1.5 text-xs font-bold text-rose-700">{emailError}</p>
                        )}
                    </div>

                    <button
                        type="submit"
                        disabled={isSubmitting}
                        className="w-full rounded-xl bg-gradient-to-r from-[#7A1C31] to-[#91263F] py-3 text-xs font-extrabold uppercase tracking-[0.2em] text-white transition-all duration-300 transform hover:-translate-y-0.5 hover:shadow-lg hover:shadow-[#7A1C31]/20 disabled:cursor-not-allowed disabled:opacity-70"
                    >
                        {isSubmitting ? 'Sending reset link...' : 'Send Reset Link'}
                    </button>
                </form>
            </div>
        </div>
    );
}
