import React, { useEffect, useRef, useState } from 'react';
import html2canvas from 'html2canvas';
import jsPDF from 'jspdf';
import { Link, useLocation, useParams } from 'react-router-dom';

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

export default function TicketQrPage() {
    const location = useLocation();
    const { ticketId: ticketReferenceId } = useParams();
    const ticketCardRef = useRef(null);
    const [isDownloading, setIsDownloading] = useState(false);
    const [ticketData, setTicketData] = useState(null);
    const [isLoadingTicket, setIsLoadingTicket] = useState(true);
    const [ticketError, setTicketError] = useState('');
    const [isValidatingTicket, setIsValidatingTicket] = useState(false);
    const [validationResult, setValidationResult] = useState(null);
    const [feedbackRating, setFeedbackRating] = useState(5);
    const [feedbackComment, setFeedbackComment] = useState('');
    const [isSubmittingFeedback, setIsSubmittingFeedback] = useState(false);
    const [feedbackResult, setFeedbackResult] = useState(null);

    useEffect(() => {
        const loadTicket = async () => {
            setIsLoadingTicket(true);
            setTicketError('');

            const token = localStorage.getItem('token');
            if (!token) {
                setTicketError('You are not authenticated. Please sign in again.');
                setIsLoadingTicket(false);
                return;
            }

            try {
                const res = await fetch(`${API_BASE}/tickets/reference/${encodeURIComponent(ticketReferenceId)}`, {
                    headers: {
                        Authorization: `Bearer ${token}`,
                    },
                });
                const data = await res.json();

                if (!res.ok) {
                    throw new Error(data.message || 'Failed to load ticket details.');
                }

                setTicketData(data.ticket || null);
            } catch (err) {
                setTicketError(err.message || 'Failed to load ticket details.');
            } finally {
                setIsLoadingTicket(false);
            }
        };

        loadTicket();
    }, [ticketReferenceId]);

    const eventTitle = ticketData?.event?.title || location.state?.eventTitle || 'Your Event Ticket';
    const eventDatetime = ticketData?.event?.eventDatetime || location.state?.eventDatetime || '';
    const studentName = ticketData?.student?.name || location.state?.studentName || 'Student';
    const studentEmail = ticketData?.student?.email || location.state?.studentEmail || 'N/A';
    const paymentMethod = location.state?.paymentMethod || 'ticket booking';
    const ticketPrice = Number(location.state?.ticketPrice || 0);
    const ticketReference = ticketData?.reference || location.state?.ticketReference || ticketReferenceId;

    const validationUrl = ticketData?.validationUrl || location.state?.validationUrl || '';
    const qrImageUrl = ticketData?.qrCodeDataUrl || location.state?.qrImageUrl || '';

    const eventDatePassed = Boolean(ticketData?.event?.eventDatetime) && new Date(ticketData.event.eventDatetime) < new Date();
    const attendanceLabel = (ticketData?.attendanceStatus || '').toString().toLowerCase();
    const wasPresent = ['present', 'attended'].includes(attendanceLabel) || Boolean(ticketData?.checkedIn);
    const canLeaveReview = Boolean(ticketData?.event?.id) && eventDatePassed && wasPresent;

    const formattedDate = eventDatetime
        ? new Date(eventDatetime).toLocaleString('en-KE', {
            weekday: 'short',
            year: 'numeric',
            month: 'short',
            day: 'numeric',
            hour: '2-digit',
            minute: '2-digit',
          })
        : 'Date/time to be confirmed';

    const handleDownloadTicket = async () => {
        if (!ticketCardRef.current) return;
        setIsDownloading(true);

        try {
            const canvas = await html2canvas(ticketCardRef.current, {
                backgroundColor: '#ffffff',
                scale: 2,
                useCORS: true,
            });

            const imageData = canvas.toDataURL('image/png');
            const safeRef = (ticketReference || 'ticket').toString().replace(/[^a-zA-Z0-9-_]/g, '_');

            try {
                const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
                const pageWidth = pdf.internal.pageSize.getWidth();
                const pageHeight = pdf.internal.pageSize.getHeight();
                const imageProps = pdf.getImageProperties(imageData);
                const maxWidth = pageWidth - 20;
                const scaledHeight = (imageProps.height * maxWidth) / imageProps.width;
                const imageY = 10;

                if (scaledHeight <= pageHeight - 20) {
                    pdf.addImage(imageData, 'PNG', 10, imageY, maxWidth, scaledHeight);
                } else {
                    const scaledWidth = ((pageHeight - 20) * imageProps.width) / imageProps.height;
                    const centeredX = (pageWidth - scaledWidth) / 2;
                    pdf.addImage(imageData, 'PNG', centeredX, imageY, scaledWidth, pageHeight - 20);
                }

                pdf.save(`unievents-ticket-${safeRef}.pdf`);
            } catch {
                // Fallback to image download if PDF generation is blocked by browser/runtime quirks.
                const link = document.createElement('a');
                link.href = imageData;
                link.download = `unievents-ticket-${safeRef}.png`;
                document.body.appendChild(link);
                link.click();
                document.body.removeChild(link);
            }
        } catch (error) {
            console.error('Ticket download failed:', error);
        } finally {
            setIsDownloading(false);
        }
    };

    const handleValidateTicket = async () => {
        if (!validationUrl) return;

        const token = localStorage.getItem('token');
        if (!token) {
            setValidationResult({
                type: 'error',
                message: 'You must log in as an organizer/admin to run validation.',
            });
            return;
        }

        setIsValidatingTicket(true);
        setValidationResult(null);

        try {
            const res = await fetch(validationUrl, {
                headers: {
                    Authorization: `Bearer ${token}`,
                },
            });

            const data = await res.json();
            if (!res.ok) {
                throw new Error(data.message || 'Ticket validation failed.');
            }

            setValidationResult({
                type: 'success',
                message: data.message || 'Ticket validated successfully.',
            });
        } catch (error) {
            setValidationResult({
                type: 'error',
                message: error.message || 'Ticket validation failed.',
            });
        } finally {
            setIsValidatingTicket(false);
        }
    };

    const handleSubmitFeedback = async (e) => {
        e.preventDefault();
        setFeedbackResult(null);

        const token = localStorage.getItem('token');
        if (!token) {
            setFeedbackResult({
                type: 'error',
                message: 'You are not authenticated. Please sign in again.',
            });
            return;
        }

        if (!canLeaveReview) {
            setFeedbackResult({
                type: 'error',
                message: 'Review submission is only allowed for attended past events.',
            });
            return;
        }

        setIsSubmittingFeedback(true);
        try {
            const res = await fetch(`${API_BASE}/events/${ticketData.event.id}/feedback`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    Authorization: `Bearer ${token}`,
                },
                body: JSON.stringify({
                    rating: Number(feedbackRating),
                    comment: feedbackComment,
                }),
            });

            const data = await res.json();
            if (!res.ok) {
                throw new Error(data.message || 'Failed to submit review.');
            }

            setFeedbackResult({
                type: 'success',
                message: data.message || 'Feedback submitted successfully.',
            });
        } catch (error) {
            setFeedbackResult({
                type: 'error',
                message: error.message || 'Failed to submit review.',
            });
        } finally {
            setIsSubmittingFeedback(false);
        }
    };

    if (isLoadingTicket) {
        return (
            <div className="min-h-screen bg-gradient-to-br from-slate-50 via-white to-amber-50/20 px-6 py-10">
                <div className="mx-auto max-w-2xl rounded-2xl border border-[#D4AF37]/60 bg-white p-8 text-center text-sm font-semibold text-slate-600 shadow-lg shadow-amber-100/40">
                    Loading your ticket details...
                </div>
            </div>
        );
    }

    if (ticketError) {
        return (
            <div className="min-h-screen bg-gradient-to-br from-slate-50 via-white to-amber-50/20 px-6 py-10">
                <div className="mx-auto max-w-2xl rounded-2xl border border-rose-200 bg-rose-50 p-8 text-center text-sm font-bold text-rose-700 shadow-lg shadow-rose-100/50">
                    {ticketError}
                </div>
            </div>
        );
    }

    return (
        <div className="min-h-screen bg-gradient-to-br from-slate-50 via-white to-amber-50/20 px-6 py-10">
            <div className="mx-auto max-w-2xl space-y-5">
                <div ref={ticketCardRef} className="overflow-hidden rounded-3xl border border-[#D4AF37]/60 bg-white shadow-xl shadow-amber-100/40">
                    <div className="bg-gradient-to-r from-[#7A1C31] to-[#91263F] px-6 py-5 text-white">
                        <p className="text-[10px] font-extrabold uppercase tracking-[0.2em] text-amber-100">UniEvents Kenya</p>
                        <h1 className="mt-1 text-2xl font-extrabold tracking-tight">Student Access Ticket</h1>
                        <p className="mt-1 text-xs text-amber-100">Show this ticket at event entry for fast verification</p>
                    </div>

                    <div className="grid grid-cols-1 gap-6 p-6 md:grid-cols-[1fr_auto]">
                        <div className="space-y-4">
                            <div>
                                <p className="text-[11px] font-extrabold uppercase tracking-[0.18em] text-[#7A1C31]">Event Name</p>
                                <p className="mt-1 text-base font-bold text-slate-800">{eventTitle}</p>
                            </div>

                            <div>
                                <p className="text-[11px] font-extrabold uppercase tracking-[0.18em] text-[#7A1C31]">Date & Time</p>
                                <p className="mt-1 text-sm font-semibold text-slate-700">{formattedDate}</p>
                            </div>

                            <div className="rounded-xl border border-[#D4AF37]/50 bg-amber-50/50 px-4 py-3 text-sm text-slate-700">
                                <p><span className="font-extrabold text-[#7A1C31]">Student:</span> {studentName}</p>
                                <p className="mt-1"><span className="font-extrabold text-[#7A1C31]">Email:</span> {studentEmail}</p>
                                <p className="mt-1"><span className="font-extrabold text-[#7A1C31]">Ticket Ref:</span> {ticketReference}</p>
                                <p className="mt-1"><span className="font-extrabold text-[#7A1C31]">Payment:</span> {paymentMethod}</p>
                                {ticketPrice > 0 && (
                                    <p className="mt-1"><span className="font-extrabold text-[#7A1C31]">Amount:</span> KES {ticketPrice.toLocaleString()}</p>
                                )}
                            </div>
                        </div>

                        <div className="rounded-2xl border border-[#D4AF37]/70 bg-white p-4 text-center shadow-inner shadow-amber-50">
                            <img src={qrImageUrl} alt="Ticket QR code" className="mx-auto h-44 w-44 rounded-lg border border-amber-100 p-2" />
                            <p className="mt-2 text-[10px] font-semibold text-slate-500">Scan for validation</p>
                        </div>
                    </div>
                </div>

                <div className="flex flex-wrap justify-center gap-3">
                    <Link
                        to="/dashboard"
                        className="rounded-xl border border-[#D4AF37]/80 bg-amber-50 px-4 py-2 text-xs font-extrabold uppercase tracking-[0.16em] text-[#7A1C31] transition hover:bg-amber-100"
                    >
                        Back To Dashboard
                    </Link>
                    <button
                        onClick={handleDownloadTicket}
                        disabled={isDownloading}
                        className="rounded-xl bg-gradient-to-r from-[#7A1C31] to-[#91263F] px-4 py-2 text-xs font-extrabold uppercase tracking-[0.16em] text-white transition hover:-translate-y-0.5 hover:shadow-lg hover:shadow-[#7A1C31]/25 disabled:cursor-not-allowed disabled:opacity-70"
                    >
                        {isDownloading ? 'Preparing Download...' : 'Download Ticket'}
                    </button>
                    {validationUrl && (
                        <button
                            onClick={handleValidateTicket}
                            disabled={isValidatingTicket}
                            className="rounded-xl border border-[#7A1C31]/30 bg-white px-4 py-2 text-xs font-extrabold uppercase tracking-[0.16em] text-[#7A1C31] transition hover:bg-amber-50"
                        >
                            {isValidatingTicket ? 'Validating...' : 'Validate Now'}
                        </button>
                    )}
                </div>

                {validationResult && (
                    <div className={`rounded-xl border px-4 py-3 text-sm font-bold ${validationResult.type === 'success' ? 'border-emerald-200 bg-emerald-50 text-emerald-700' : 'border-rose-200 bg-rose-50 text-rose-700'}`}>
                        {validationResult.message}
                    </div>
                )}

                {canLeaveReview && (
                    <div className="rounded-2xl border border-[#D4AF37]/60 bg-white p-5 shadow-lg shadow-amber-100/40">
                        <p className="text-[11px] font-extrabold uppercase tracking-[0.18em] text-[#7A1C31]">Leave A Review</p>
                        <p className="mt-2 text-xs text-slate-600">Rate your attendance experience for this event.</p>

                        <form onSubmit={handleSubmitFeedback} className="mt-4 space-y-4">
                            <div>
                                <label className="mb-1.5 block text-[11px] font-extrabold uppercase tracking-[0.16em] text-slate-700">
                                    Rating (1-5 Stars)
                                </label>
                                <select
                                    value={feedbackRating}
                                    onChange={(e) => setFeedbackRating(Number(e.target.value))}
                                    className="w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm font-bold text-slate-700 shadow-sm outline-none transition-all focus:border-transparent focus:ring-2 focus:ring-[#7A1C31]"
                                >
                                    <option value={5}>5 - Excellent</option>
                                    <option value={4}>4 - Very Good</option>
                                    <option value={3}>3 - Good</option>
                                    <option value={2}>2 - Fair</option>
                                    <option value={1}>1 - Poor</option>
                                </select>
                            </div>

                            <div>
                                <label className="mb-1.5 block text-[11px] font-extrabold uppercase tracking-[0.16em] text-slate-700">
                                    Comment
                                </label>
                                <textarea
                                    value={feedbackComment}
                                    onChange={(e) => setFeedbackComment(e.target.value)}
                                    rows={4}
                                    placeholder="Tell us what you liked and what can be improved..."
                                    className="w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm font-medium text-slate-700 shadow-sm outline-none transition-all placeholder:text-slate-400 focus:border-transparent focus:ring-2 focus:ring-[#7A1C31]"
                                />
                            </div>

                            <button
                                type="submit"
                                disabled={isSubmittingFeedback}
                                className="rounded-xl bg-gradient-to-r from-[#7A1C31] to-[#91263F] px-4 py-2 text-xs font-extrabold uppercase tracking-[0.16em] text-white transition hover:-translate-y-0.5 hover:shadow-lg hover:shadow-[#7A1C31]/25 disabled:cursor-not-allowed disabled:opacity-70"
                            >
                                {isSubmittingFeedback ? 'Submitting...' : 'Submit Review'}
                            </button>
                        </form>

                        {feedbackResult && (
                            <div className={`mt-4 rounded-xl border px-4 py-3 text-sm font-bold ${feedbackResult.type === 'success' ? 'border-emerald-200 bg-emerald-50 text-emerald-700' : 'border-rose-200 bg-rose-50 text-rose-700'}`}>
                                {feedbackResult.message}
                            </div>
                        )}
                    </div>
                )}
            </div>
        </div>
    );
}
