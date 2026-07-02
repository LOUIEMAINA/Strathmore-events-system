import React, { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';

const API_BASE = 'http://localhost:5001/api/auth';

export default function ResetPassword() {
    const { token } = useParams();
    const navigate = useNavigate();

    const [newPassword, setNewPassword] = useState('');
    const [confirmPassword, setConfirmPassword] = useState('');
    const [errorMsg, setErrorMsg] = useState('');
    const [successMsg, setSuccessMsg] = useState('');
    const [isSubmitting, setIsSubmitting] = useState(false);

    const handleSubmit = async (e) => {
        e.preventDefault();
        setErrorMsg('');
        setSuccessMsg('');

        if (newPassword.length < 6) {
            setErrorMsg('Password must be at least 6 characters long.');
            return;
        }

        if (newPassword !== confirmPassword) {
            setErrorMsg('Passwords do not match.');
            return;
        }

        setIsSubmitting(true);
        try {
            const res = await fetch(`${API_BASE}/reset-password/${token}`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ newPassword }),
            });
            const data = await res.json();
            if (!res.ok) {
                throw new Error(data.message || 'Failed to reset password.');
            }

            setSuccessMsg('Password reset successful. Redirecting to login...');
            setTimeout(() => {
                navigate('/login', {
                    state: {
                        authNotice: 'Password reset successful. Please sign in with your new password.',
                    },
                });
            }, 1000);
        } catch (err) {
            setErrorMsg(err.message || 'Failed to reset password.');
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
                    <h2 className="text-3xl font-extrabold tracking-tight text-[#7A1C31] sm:text-4xl">Reset Password</h2>
                    <p className="mt-2 text-xs font-semibold uppercase tracking-[0.18em] text-slate-500">Set your new secure account password</p>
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
                            New Password
                        </label>
                        <input
                            type="password"
                            className="w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm font-medium text-slate-700 shadow-sm outline-none placeholder:text-slate-400 focus:ring-2 focus:ring-[#7A1C31] focus:border-transparent transition-all"
                            value={newPassword}
                            onChange={(e) => setNewPassword(e.target.value)}
                            placeholder="Enter new password"
                            required
                        />
                    </div>

                    <div>
                        <label className="mb-1.5 block text-[11px] font-extrabold uppercase tracking-[0.18em] text-slate-700">
                            Confirm New Password
                        </label>
                        <input
                            type="password"
                            className="w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm font-medium text-slate-700 shadow-sm outline-none placeholder:text-slate-400 focus:ring-2 focus:ring-[#7A1C31] focus:border-transparent transition-all"
                            value={confirmPassword}
                            onChange={(e) => setConfirmPassword(e.target.value)}
                            placeholder="Confirm new password"
                            required
                        />
                    </div>

                    <button
                        type="submit"
                        disabled={isSubmitting}
                        className="w-full rounded-xl bg-gradient-to-r from-[#7A1C31] to-[#91263F] py-3 text-xs font-extrabold uppercase tracking-[0.2em] text-white transition-all duration-300 transform hover:-translate-y-0.5 hover:shadow-lg hover:shadow-[#7A1C31]/20 disabled:cursor-not-allowed disabled:opacity-70"
                    >
                        {isSubmitting ? 'Resetting password...' : 'Reset Password'}
                    </button>
                </form>
            </div>
        </div>
    );
}
