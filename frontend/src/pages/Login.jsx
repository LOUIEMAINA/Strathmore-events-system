import React, { useState, useContext } from 'react';
import { AuthContext } from '../context/AuthContext';
import { Link, useLocation, useNavigate } from 'react-router-dom';

const universityEmailMap = {
    'Strathmore University': '@strathmore.edu',
    'University of Nairobi (UoN)': '@students.uonbi.ac.ke',
    'Kenyatta University (KU)': '@students.ku.ac.ke',
    'Jomo Kenyatta University of Agriculture and Technology (JKUAT)': '@students.jkuat.ac.ke',
    'USIU-Africa (USIU)': '@usiu.ac.ke'
};

export default function Login() {
    const location = useLocation();
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [fullName, setFullName] = useState('');
    const [roleName, setRoleName] = useState('Student');
    const [selectedUniversity, setSelectedUniversity] = useState('');
    const [isSignUp, setIsSignUp] = useState(false);
    const [errorMsg, setErrorMsg] = useState('');
    const [emailError, setEmailError] = useState('');
    const [authNotice, setAuthNotice] = useState(location.state?.authNotice || '');
    const { login, register } = useContext(AuthContext);
    const navigate = useNavigate();

    const handleFormSubmit = async (e) => {
        e.preventDefault();
        setErrorMsg('');
        setEmailError('');

        if (isSignUp) {
            const currentUniversity = selectedUniversity;
            const currentEmail = email.trim();

            if (!currentUniversity || currentUniversity === 'Select your university') {
                setErrorMsg('Please select a valid university.');
                return;
            }

            const expectedDomain = universityEmailMap[currentUniversity];
            const matchesDomain = expectedDomain
                ? currentEmail.toLowerCase().endsWith(expectedDomain.toLowerCase())
                : false;

            if (!matchesDomain) {
                setEmailError(`Expected a valid institutional student email ending in ${universityEmailMap[currentUniversity]}`);
                return;
            }
        }

        try {
            if (isSignUp) {
                await register(fullName, email, password, roleName, null, selectedUniversity);
            } else {
                await login(email, password);
            }
            navigate('/');
        } catch (err) {
            setErrorMsg(err.message || 'Authentication failed.');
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
                    <h2 className="text-3xl font-extrabold tracking-tight text-[#7A1C31] sm:text-4xl">UniEvents Kenya</h2>
                    <p className="mt-2 text-xs font-semibold uppercase tracking-[0.18em] text-slate-500">Multi-University Event Authentication Gateway</p>
                </div>

                {errorMsg && (
                    <div className="mb-4 rounded-xl border border-rose-200 bg-rose-50 p-3 text-center text-xs font-semibold text-rose-800">
                        {errorMsg}
                    </div>
                )}

                {authNotice && (
                    <div className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-center text-xs font-semibold text-emerald-700">
                        {authNotice}
                    </div>
                )}

                <form onSubmit={handleFormSubmit} className="space-y-4">
                    {isSignUp && (
                        <>
                            <div>
                                <label className="mb-1.5 block text-[11px] font-extrabold uppercase tracking-[0.18em] text-slate-700">
                                    Full Name
                                </label>
                                <input
                                    type="text"
                                    className="w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm font-medium text-slate-700 shadow-sm outline-none placeholder:text-slate-400 focus:ring-2 focus:ring-[#7A1C31] focus:border-transparent transition-all"
                                    value={fullName}
                                    onChange={(e) => setFullName(e.target.value)}
                                    placeholder="e.g., John Doe"
                                    required
                                />
                            </div>

                            <div>
                                <label className="mb-1.5 block text-[11px] font-extrabold uppercase tracking-[0.18em] text-slate-700">
                                    Select Your Institutional Role
                                </label>
                                <select
                                    className="w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm font-bold text-slate-700 shadow-sm outline-none focus:ring-2 focus:ring-[#7A1C31] focus:border-transparent transition-all"
                                    value={roleName}
                                    onChange={(e) => setRoleName(e.target.value)}
                                >
                                    <option value="Student">Student</option>
                                    <option value="Staff/Organizer">Staff/Organizer</option>
                                </select>
                            </div>
                        </>
                    )}

                    <div>
                        <label className="mb-1.5 block text-[11px] font-extrabold uppercase tracking-[0.18em] text-slate-700">
                            Select University
                        </label>
                        <select
                            className="w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm font-bold text-slate-700 shadow-sm outline-none focus:ring-2 focus:ring-[#7A1C31] focus:border-transparent transition-all"
                            value={selectedUniversity}
                            onChange={(e) => {
                                setSelectedUniversity(e.target.value);
                                setErrorMsg('');
                            }}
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

                    <div>
                        <label className="mb-1.5 block text-[11px] font-extrabold uppercase tracking-[0.18em] text-slate-700">
                            Password
                        </label>
                        <input
                            type="password"
                            className="w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm font-medium text-slate-700 shadow-sm outline-none placeholder:text-slate-400 focus:ring-2 focus:ring-[#7A1C31] focus:border-transparent transition-all"
                            value={password}
                            onChange={(e) => setPassword(e.target.value)}
                            placeholder="Enter your password"
                            minLength={8}
                            required
                        />
                    </div>

                    {!isSignUp && (
                        <div className="text-right">
                            <Link
                                to="/forgot-password"
                                className="text-xs font-bold text-[#7A1C31] underline decoration-[#D4AF37] decoration-2 underline-offset-4 transition-colors hover:text-[#91263F]"
                            >
                                Forgot Password?
                            </Link>
                        </div>
                    )}

                    <button
                        type="submit"
                        className="w-full rounded-xl bg-gradient-to-r from-[#7A1C31] to-[#91263F] py-3 text-xs font-extrabold uppercase tracking-[0.2em] text-white transition-all duration-300 transform hover:-translate-y-0.5 hover:shadow-lg hover:shadow-[#7A1C31]/20"
                    >
                        {isSignUp ? 'CREATE YOUR ACCOUNT' : 'SIGN IN TO YOUR ACCOUNT'}
                    </button>

                    <button
                        type="button"
                        onClick={() => {
                            setErrorMsg('');
                            setEmailError('');
                            setAuthNotice('');
                            setIsSignUp((prev) => !prev);
                        }}
                        className="mx-auto block text-center text-xs font-bold text-[#7A1C31] underline decoration-[#D4AF37] decoration-2 underline-offset-4 transition-colors hover:text-[#91263F]"
                    >
                        {isSignUp
                            ? 'Already have an account? Sign in'
                            : 'New to UniEvents? Create an account'}
                    </button>
                </form>

                <div className="mt-6 border-t border-slate-100 pt-4 text-center">
                    <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-slate-500">CAMPUS EVENT MANAGEMENT FOR STUDENTS, CLUBS, AND ADMINISTRATION</p>
                </div>
            </div>
        </div>
    );
}