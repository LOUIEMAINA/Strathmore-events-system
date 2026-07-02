import React, { useState } from 'react';
import { Link } from 'react-router-dom';

const resolveBackendBaseUrl = () => {
    const configuredBase = (import.meta.env.VITE_API_BASE_URL || '').trim();
    if (configuredBase) {
        return configuredBase.replace(/\/+$/, '');
    }

    const protocol = window.location.protocol === 'https:' ? 'https:' : 'http:';
    const hostname = window.location.hostname || 'localhost';
    const port = (import.meta.env.VITE_API_PORT || '5001').toString().trim();
    return `${protocol}//${hostname}:${port}`;
};

const API_BASE = `${resolveBackendBaseUrl()}/api`;

export default function OrganizerPanel() {
    const [scanValue, setScanValue] = useState('');
    const [scanFeedback, setScanFeedback] = useState(null);
    const [isCheckingIn, setIsCheckingIn] = useState(false);
    const [summaryEventId, setSummaryEventId] = useState('');
    const [summaryReport, setSummaryReport] = useState(null);
    const [summaryError, setSummaryError] = useState('');
    const [isLoadingSummary, setIsLoadingSummary] = useState(false);

    const loadEventSummary = async (eventId) => {
        const normalizedId = Number.parseInt(eventId, 10);
        if (!Number.isInteger(normalizedId) || normalizedId < 1) {
            setSummaryError('Enter a valid event ID to load summary report.');
            setSummaryReport(null);
            return;
        }

        const token = localStorage.getItem('token');
        if (!token) {
            setSummaryError('You are not authenticated. Please log in again.');
            setSummaryReport(null);
            return;
        }

        setIsLoadingSummary(true);
        setSummaryError('');
        try {
            const res = await fetch(`${API_BASE}/events/${normalizedId}/summary`, {
                headers: {
                    Authorization: `Bearer ${token}`,
                },
            });
            const data = await res.json();

            if (!res.ok) {
                throw new Error(data.message || 'Failed to load event summary report.');
            }

            setSummaryReport({
                eventId: data.event?.id,
                eventTitle: data.event?.title || 'Event',
                totalTicketsIssued: Number(data.report?.totalTicketsIssued || 0),
                totalStudentsAttended: Number(data.report?.totalStudentsAttended || 0),
                turnoutPercentageRate: Number(data.report?.turnoutPercentageRate || 0),
                noShowRatePercentage: Number(data.report?.noShowRatePercentage || 0),
                ticketTierBreakdown: {
                    paid: Number(data.report?.ticketTierBreakdown?.paid || 0),
                    unpaidOrFree: Number(data.report?.ticketTierBreakdown?.unpaidOrFree || 0),
                    cancelled: Number(data.report?.ticketTierBreakdown?.cancelled || 0),
                },
                peakCheckInTime: {
                    hourBlock: data.report?.peakCheckInTime?.hourBlock || null,
                    checkInCount: Number(data.report?.peakCheckInTime?.checkInCount || 0),
                },
                totalRevenueCollected: Number(data.report?.totalRevenueCollected || 0),
            });
        } catch (error) {
            setSummaryReport(null);
            setSummaryError(error.message || 'Failed to load event summary report.');
        } finally {
            setIsLoadingSummary(false);
        }
    };

    const extractTicketId = (rawValue) => {
        const value = (rawValue || '').trim();
        if (!value) return null;

        if (/^\d+$/.test(value)) {
            return Number(value);
        }

        const matchFromText = value.match(/\/verify\/(\d+)(?:\D|$)/);
        if (matchFromText?.[1]) {
            return Number(matchFromText[1]);
        }

        try {
            const parsed = new URL(value);
            const matchFromPath = parsed.pathname.match(/\/verify\/(\d+)(?:\D|$)/);
            if (matchFromPath?.[1]) {
                return Number(matchFromPath[1]);
            }
        } catch (err) {
            return null;
        }

        return null;
    };

    const handleVerifyTicket = async (e) => {
        e.preventDefault();
        setScanFeedback(null);

        const ticketId = extractTicketId(scanValue);
        if (!ticketId || ticketId < 1) {
            setScanFeedback({ type: 'error', text: 'Invalid QR payload. Paste a valid verification URL or numeric ticket ID.' });
            return;
        }

        const token = localStorage.getItem('token');
        if (!token) {
            setScanFeedback({ type: 'error', text: 'You are not authenticated. Please log in again.' });
            return;
        }

        setIsCheckingIn(true);
        try {
            const res = await fetch(`${API_BASE}/tickets/verify/${ticketId}`, {
                headers: {
                    Authorization: `Bearer ${token}`,
                },
            });
            const data = await res.json();

            if (!res.ok) {
                throw new Error(data.message || 'Ticket could not be validated.');
            }

            setScanFeedback({ type: 'success', text: data.message || 'Valid Ticket - Checked In Successfully' });
            const eventIdFromScan = data.ticket?.event_id;
            if (eventIdFromScan) {
                const normalizedEventId = String(eventIdFromScan);
                setSummaryEventId(normalizedEventId);
                await loadEventSummary(normalizedEventId);
            }
            setScanValue('');
        } catch (err) {
            const msg = err.message || 'Ticket could not be validated.';
            const normalizedMsg = /already been used|not found/i.test(msg)
                ? msg
                : `Ticket validation failed: ${msg}`;
            setScanFeedback({ type: 'error', text: normalizedMsg });
        } finally {
            setIsCheckingIn(false);
        }
    };

    return (
        <div className="min-h-screen bg-gradient-to-br from-slate-50 via-white to-amber-50/20 px-6 py-10">
            <div className="mx-auto max-w-5xl rounded-2xl border border-[#D4AF37]/50 bg-white p-8 shadow-lg shadow-amber-100/40">
                <p className="mb-2 inline-flex items-center rounded-full border border-[#D4AF37]/60 bg-amber-50 px-3 py-1 text-[11px] font-extrabold uppercase tracking-[0.22em] text-[#7A1C31]">
                    UniEvents Kenya
                </p>
                <h1 className="text-3xl font-extrabold tracking-tight text-[#7A1C31]">Organizer Panel</h1>
                <p className="mt-3 text-sm text-slate-600">
                    Manage your university club events, attendance, and publication flow from this panel.
                </p>

                <div className="mt-8 rounded-2xl border border-[#D4AF37]/50 bg-amber-50/30 p-5">
                    <h2 className="text-sm font-extrabold uppercase tracking-[0.16em] text-[#7A1C31]">QR Ticket Validation</h2>
                    <p className="mt-2 text-xs text-slate-600">
                        Scan a participant QR code and paste the resulting verification URL (or ticket ID) below.
                    </p>

                    <form onSubmit={handleVerifyTicket} className="mt-4 space-y-3">
                        <input
                            type="text"
                            value={scanValue}
                            onChange={(e) => setScanValue(e.target.value)}
                            placeholder="Paste QR verification URL or ticket ID"
                            className="w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm font-medium text-slate-700 shadow-sm outline-none transition-all placeholder:text-slate-400 focus:border-transparent focus:ring-2 focus:ring-[#7A1C31]"
                            required
                        />

                        <button
                            type="submit"
                            disabled={isCheckingIn}
                            className="rounded-xl bg-gradient-to-r from-[#7A1C31] to-[#91263F] px-4 py-2 text-xs font-extrabold uppercase tracking-[0.16em] text-white transition hover:-translate-y-0.5 hover:shadow-lg hover:shadow-[#7A1C31]/25 disabled:cursor-not-allowed disabled:opacity-70"
                        >
                            {isCheckingIn ? 'Validating...' : 'Validate & Check In'}
                        </button>
                    </form>

                    {scanFeedback && (
                        <div
                            className={`mt-4 rounded-xl p-3 text-sm font-bold ${
                                scanFeedback.type === 'success'
                                    ? 'border border-[#D4AF37]/60 bg-amber-50 text-[#7A1C31]'
                                    : 'border border-rose-200 bg-rose-50 text-rose-700'
                            }`}
                        >
                            {scanFeedback.text}
                        </div>
                    )}
                </div>

                <div className="mt-8 rounded-2xl border border-[#D4AF37]/50 bg-white p-5">
                    <h2 className="text-sm font-extrabold uppercase tracking-[0.16em] text-[#7A1C31]">Event Summary Report</h2>
                    <p className="mt-2 text-xs text-slate-600">
                        Fetch live attendance totals for a specific event ID.
                    </p>

                    <form
                        className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center"
                        onSubmit={async (e) => {
                            e.preventDefault();
                            await loadEventSummary(summaryEventId);
                        }}
                    >
                        <input
                            type="number"
                            min="1"
                            value={summaryEventId}
                            onChange={(e) => setSummaryEventId(e.target.value)}
                            placeholder="Enter event ID"
                            className="w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm font-medium text-slate-700 shadow-sm outline-none transition-all placeholder:text-slate-400 focus:border-transparent focus:ring-2 focus:ring-[#7A1C31]"
                            required
                        />
                        <button
                            type="submit"
                            disabled={isLoadingSummary}
                            className="rounded-xl border border-[#7A1C31]/40 bg-amber-50 px-4 py-2 text-xs font-extrabold uppercase tracking-[0.16em] text-[#7A1C31] transition hover:bg-amber-100 disabled:cursor-not-allowed disabled:opacity-70"
                        >
                            {isLoadingSummary ? 'Loading...' : 'Load Report'}
                        </button>
                    </form>

                    {summaryError && (
                        <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm font-bold text-rose-700">
                            {summaryError}
                        </div>
                    )}

                    {summaryReport && (
                        <div className="mt-4 space-y-4">
                            <div className="rounded-xl border border-[#D4AF37]/50 bg-amber-50/30 px-4 py-3 text-sm font-semibold text-slate-700">
                                <span className="font-extrabold text-[#7A1C31]">Event:</span> {summaryReport.eventTitle} (ID {summaryReport.eventId})
                            </div>

                            <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                                <div className="rounded-xl border border-[#D4AF37]/50 bg-amber-50/40 p-4">
                                    <p className="text-[11px] font-extrabold uppercase tracking-[0.16em] text-[#7A1C31]">Total Tickets Issued</p>
                                    <p className="mt-2 text-2xl font-extrabold text-slate-800">{summaryReport.totalTicketsIssued}</p>
                                </div>
                                <div className="rounded-xl border border-[#D4AF37]/50 bg-amber-50/40 p-4">
                                    <p className="text-[11px] font-extrabold uppercase tracking-[0.16em] text-[#7A1C31]">Total Students Attended</p>
                                    <p className="mt-2 text-2xl font-extrabold text-slate-800">{summaryReport.totalStudentsAttended}</p>
                                </div>
                                <div className="rounded-xl border border-[#D4AF37]/50 bg-amber-50/40 p-4">
                                    <p className="text-[11px] font-extrabold uppercase tracking-[0.16em] text-[#7A1C31]">Turnout Percentage Rate</p>
                                    <p className="mt-2 text-2xl font-extrabold text-slate-800">{summaryReport.turnoutPercentageRate}%</p>
                                </div>
                            </div>

                            <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-4">
                                <div className="rounded-xl border border-slate-200 bg-white p-4">
                                    <p className="text-[11px] font-extrabold uppercase tracking-[0.14em] text-slate-600">No-Show Rate</p>
                                    <p className="mt-2 text-2xl font-extrabold text-rose-700">{summaryReport.noShowRatePercentage}%</p>
                                </div>
                                <div className="rounded-xl border border-slate-200 bg-white p-4">
                                    <p className="text-[11px] font-extrabold uppercase tracking-[0.14em] text-slate-600">Peak Check-In Time</p>
                                    <p className="mt-2 text-sm font-bold text-slate-800">
                                        {summaryReport.peakCheckInTime.hourBlock
                                            ? `${summaryReport.peakCheckInTime.hourBlock} (${summaryReport.peakCheckInTime.checkInCount})`
                                            : 'No check-ins yet'}
                                    </p>
                                </div>
                                <div className="rounded-xl border border-slate-200 bg-white p-4">
                                    <p className="text-[11px] font-extrabold uppercase tracking-[0.14em] text-slate-600">Paid Tickets</p>
                                    <p className="mt-2 text-2xl font-extrabold text-emerald-700">{summaryReport.ticketTierBreakdown.paid}</p>
                                </div>
                                <div className="rounded-xl border border-slate-200 bg-white p-4">
                                    <p className="text-[11px] font-extrabold uppercase tracking-[0.14em] text-slate-600">Revenue Collected</p>
                                    <p className="mt-2 text-2xl font-extrabold text-[#7A1C31]">KES {summaryReport.totalRevenueCollected.toLocaleString()}</p>
                                </div>
                            </div>

                            <div className="rounded-xl border border-[#D4AF37]/40 bg-white p-4">
                                <p className="text-[11px] font-extrabold uppercase tracking-[0.14em] text-[#7A1C31]">Ticket Tier / Type Breakdown</p>
                                <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-3">
                                    <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm font-bold text-emerald-700">
                                        Paid: {summaryReport.ticketTierBreakdown.paid}
                                    </div>
                                    <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm font-bold text-amber-700">
                                        Free / Unpaid: {summaryReport.ticketTierBreakdown.unpaidOrFree}
                                    </div>
                                    <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm font-bold text-slate-700">
                                        Cancelled: {summaryReport.ticketTierBreakdown.cancelled}
                                    </div>
                                </div>
                            </div>
                        </div>
                    )}
                </div>

                <div className="mt-8 flex flex-wrap gap-3">
                    <Link
                        to="/events/create"
                        className="rounded-xl bg-gradient-to-r from-[#7A1C31] to-[#91263F] px-4 py-2 text-xs font-extrabold uppercase tracking-[0.16em] text-white transition hover:-translate-y-0.5 hover:shadow-lg hover:shadow-[#7A1C31]/25"
                    >
                        Create Event
                    </Link>
                    <Link
                        to="/"
                        className="rounded-xl border border-[#D4AF37]/80 bg-amber-50 px-4 py-2 text-xs font-extrabold uppercase tracking-[0.16em] text-[#7A1C31] transition hover:bg-amber-100"
                    >
                        Back To Dashboard
                    </Link>
                </div>
            </div>
        </div>
    );
}
