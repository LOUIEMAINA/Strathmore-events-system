import React, { useState, useContext, useEffect } from 'react';
import { AuthContext } from '../context/AuthContext';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { EVENT_CATEGORIES } from '../constants/eventCategories';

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

const toEventImageUrl = (rawImagePath) => {
    const pathValue = (rawImagePath || '').toString().trim();
    if (!pathValue) {
        return '';
    }

    if (/^https?:\/\//i.test(pathValue)) {
        return pathValue;
    }

    const normalizedPath = pathValue.startsWith('/') ? pathValue : `/${pathValue}`;
    return `${resolveBackendBaseUrl()}${normalizedPath}`;
};

export default function Dashboard() {
    const { user, logout } = useContext(AuthContext);
    const location = useLocation();
    const navigate = useNavigate();
    const [categoryFilter, setCategoryFilter] = useState('');
    const [statusBanner, setStatusBanner] = useState(null);
    const [activeQR, setActiveQR] = useState(null);
    const [events, setEvents] = useState([]);
    const [loadingEvents, setLoadingEvents] = useState(true);
    const [eventsError, setEventsError] = useState('');
    const [showPaymentModal, setShowPaymentModal] = useState(false);
    const [selectedPaymentEvent, setSelectedPaymentEvent] = useState(null);
    const [paymentForm, setPaymentForm] = useState({
        phoneNumber: '',
    });
    const [paymentStage, setPaymentStage] = useState('idle');
    const [paymentError, setPaymentError] = useState('');

    const rawRole = (user?.role_name || user?.role || '').toString().toLowerCase().trim();
    const normalizedRole = rawRole.replace(/[\s-]+/g, '_');
    const isStudent = normalizedRole === 'student';
    const isOrganizer = ['club_leader', 'organizer', 'staff/organizer', 'staff_organizer'].includes(normalizedRole);
    const userName = user?.full_name || user?.name || 'User';
    const userRoleLabel = user?.role_name || user?.role || 'User';
    const campusLabel = user?.department || 'Kenya Campus Network';

    useEffect(() => {
        const loadEvents = async () => {
            setLoadingEvents(true);
            setEventsError('');

            try {
                const params = new URLSearchParams({ limit: '100' });
                if (categoryFilter) {
                    params.set('category', categoryFilter);
                }

                const res = await fetch(`${API_BASE}/events?${params.toString()}`);
                const data = await res.json();

                if (!res.ok) {
                    throw new Error(data.message || 'Failed to load events.');
                }

                const mappedEvents = (data.events || []).map((event) => {
                    const parsedPrice = Number(event.ticket_price ?? event.ticketPrice ?? event.price ?? 0);
                    const normalizedPrice = Number.isFinite(parsedPrice) && parsedPrice > 0 ? parsedPrice : 0;

                    return {
                    id: event.id,
                    title: event.title,
                    description: event.description,
                    eventDatetime: event.event_datetime,
                    category: event.category || 'Other',
                    organizer_id: Number(event.organizer_id || 0),
                    venue:
                        event.venue_type === 'online'
                            ? (event.online_link || 'Virtual Venue')
                            : [event.room_name, event.building].filter(Boolean).join(' - ') || 'Campus Venue',
                    current_rsvp: Number(event.attendee_count || 0),
                    max_capacity: Number(event.capacity || 0),
                    price: normalizedPrice,
                    isPaid: normalizedPrice > 0,
                    ticketPrice: normalizedPrice,
                    imageUrl: toEventImageUrl(event.image_url || event.cover_image || ''),
                };
                });

                setEvents(mappedEvents);

                if (location.state?.refreshEvents) {
                    setStatusBanner({ type: 'success', text: 'Dashboard refreshed. New event data loaded.' });
                }
            } catch (err) {
                setEventsError(err.message || 'Failed to load events.');
            } finally {
                setLoadingEvents(false);
            }
        };

        loadEvents();
    }, [location.state?.refreshEvents, location.state?.refreshStamp, categoryFilter]);

    const requestRsvp = async (eventId) => {
        const token = localStorage.getItem('token');
        if (!token) {
            throw new Error('You are not authenticated. Please sign in again.');
        }

        const res = await fetch(`${API_BASE}/events/${eventId}/rsvp`, {
            method: 'POST',
            headers: {
                Authorization: `Bearer ${token}`,
            },
        });
        const data = await res.json();

        if (!res.ok) {
            throw new Error(data.message || 'Failed to RSVP for this event.');
        }

        let qrImageUrl = null;
        if (data.rsvpStatus === 'confirmed' && data.ticketId) {
            qrImageUrl = data.ticket?.qrCodeDataUrl || null;
        }

        return {
            data,
            qrImageUrl,
            ticketReference: data.ticket?.reference || '',
            validationUrl: data.ticket?.validationUrl || '',
        };
    };

    const syncEventCounts = (eventId, attendeeCount) => {
        setEvents((prevEvents) =>
            prevEvents.map((event) =>
                event.id === eventId
                    ? {
                        ...event,
                        current_rsvp: Number(attendeeCount ?? event.current_rsvp),
                    }
                    : event
            )
        );
    };

    const handleRSVPAction = async (eventId) => {
        setStatusBanner(null);
        setActiveQR(null);

        try {
            const selectedEvent = events.find((item) => item.id === eventId);
            const { data, qrImageUrl, ticketReference, validationUrl } = await requestRsvp(eventId);

            if (data.rsvpStatus === 'confirmed' && data.ticketId) {
                setStatusBanner({ type: 'success', text: `Success! Your seat has been secured for this event.` });
                navigate(`/tickets/${encodeURIComponent(ticketReference || String(data.ticketId))}`, {
                    state: {
                        eventTitle: selectedEvent?.title || 'UniEvents Kenya Event',
                        eventDatetime: selectedEvent?.eventDatetime || '',
                        studentName: user?.full_name || user?.name || 'Student',
                        studentEmail: user?.email || '',
                        qrImageUrl,
                        paymentMethod: Number(selectedEvent?.price || 0) > 0 ? 'Paid Booking' : 'Free Ticket',
                        ticketPrice: Number(selectedEvent?.price || 0),
                        ticketReference,
                        validationUrl,
                    },
                });
            } else if (data.rsvpStatus === 'waitlisted') {
                setStatusBanner({ type: 'success', text: data.message || 'Event is full. You have been placed on the waitlist.' });
                setActiveQR(null);
            }

            syncEventCounts(eventId, data.event?.attendeeCount);
        } catch (err) {
            setStatusBanner({ type: 'error', text: err.message || 'Failed to RSVP for this event.' });
        }
    };

    const openCheckoutModal = (eventItem) => {
        setSelectedPaymentEvent(eventItem);
        setShowPaymentModal(true);
        setPaymentForm({ phoneNumber: '' });
        setPaymentError('');
        setPaymentStage('idle');
    };

    const closeCheckoutModal = () => {
        if (paymentStage === 'processing') return;
        setShowPaymentModal(false);
        setSelectedPaymentEvent(null);
        setPaymentError('');
        setPaymentStage('idle');
    };

    const handleBookTicket = async (eventItem) => {
        const selectedPrice = Number(eventItem?.price || 0);
        const isFull = Number(eventItem?.current_rsvp || 0) >= Number(eventItem?.max_capacity || 0);

        if (isFull) {
            await handleRSVPAction(eventItem.id);
            return;
        }

        if (!selectedPrice || selectedPrice <= 0) {
            await handleRSVPAction(eventItem.id);
            return;
        }

        openCheckoutModal(eventItem);
    };

    const handlePaymentInputChange = (e) => {
        const { name, value } = e.target;
        setPaymentForm((prev) => ({ ...prev, [name]: value }));
    };

    const handlePaymentSubmit = async (e) => {
        e.preventDefault();
        setPaymentError('');

        const normalizedPhone = paymentForm.phoneNumber.replace(/\s+/g, '');
        const validPhone = /^(2547\d{8}|07\d{8})$/.test(normalizedPhone);
        if (!validPhone) {
            setPaymentError('Enter a valid M-Pesa number in format 2547XXXXXXXX or 07XXXXXXXX.');
            return;
        }

        const selectedEvent = selectedPaymentEvent;
        if (!selectedEvent) {
            setPaymentError('No event selected for payment.');
            return;
        }

        setPaymentStage('processing');

        try {
            const { data, qrImageUrl, ticketReference, validationUrl } = await requestRsvp(selectedEvent.id);

            if (data.rsvpStatus !== 'confirmed' || !data.ticketId || !qrImageUrl) {
                throw new Error(data.message || 'Payment completed but ticket could not be issued.');
            }

            const token = localStorage.getItem('token');
            if (!token) {
                throw new Error('You are not authenticated. Please sign in again.');
            }

            const paymentRes = await fetch(`${API_BASE}/payments/stk-simulate`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    Authorization: `Bearer ${token}`,
                },
                body: JSON.stringify({
                    ticketId: data.ticketId,
                    phoneNumber: normalizedPhone,
                }),
            });
            const paymentData = await paymentRes.json();

            if (!paymentRes.ok) {
                throw new Error(paymentData.message || 'M-Pesa STK simulation failed.');
            }

            syncEventCounts(selectedEvent.id, data.event?.attendeeCount);
            setPaymentStage('success');

            setShowPaymentModal(false);
            setSelectedPaymentEvent(null);
            setPaymentStage('idle');
            setStatusBanner({ type: 'success', text: 'M-Pesa payment confirmed. Your paid ticket is ready.' });
            navigate(`/tickets/${encodeURIComponent(ticketReference || String(data.ticketId))}`, {
                state: {
                    eventTitle: selectedEvent.title,
                    eventDatetime: selectedEvent.eventDatetime || '',
                    studentName: user?.full_name || user?.name || 'Student',
                    studentEmail: user?.email || '',
                    qrImageUrl,
                    paymentMethod: 'M-Pesa (Paid)',
                    ticketPrice: selectedEvent.ticketPrice,
                    ticketReference,
                    validationUrl,
                },
            });
        } catch (err) {
            setPaymentStage('idle');
            setPaymentError(err.message || 'Payment failed. Please try again.');
        }
    };

    const handleDelete = async (eventId) => {
        const confirmed = window.confirm('Are you sure you want to delete this event?');
        if (!confirmed) return;

        const token = localStorage.getItem('token');
        if (!token) {
            setStatusBanner({ type: 'error', text: 'You are not authenticated. Please sign in again.' });
            return;
        }

        try {
            const res = await fetch(`${API_BASE}/events/${eventId}`, {
                method: 'DELETE',
                headers: {
                    Authorization: `Bearer ${token}`,
                },
            });

            const data = await res.json();
            if (!res.ok) {
                throw new Error(data.message || 'Failed to delete event.');
            }

            setEvents((prev) => prev.filter((event) => event.id !== eventId));
            setStatusBanner({ type: 'success', text: 'Event deleted successfully.' });
        } catch (err) {
            setStatusBanner({ type: 'error', text: err.message || 'Failed to delete event.' });
        }
    };

    const handleEdit = (eventId) => {
        navigate(`/edit-event/${eventId}`);
    };

    const filteredEvents = events;

    return (
        <div className="min-h-screen bg-gradient-to-br from-slate-50 via-white to-amber-50/20 pb-12">
            <header className="border-b border-[#D4AF37]/50 bg-white/95 px-6 py-4 shadow-sm backdrop-blur-sm">
                <div className="mx-auto flex max-w-6xl items-center justify-between">
                    <div>
                        <h1 className="text-xl font-extrabold uppercase tracking-tight text-[#7A1C31]">UniEvents Kenya</h1>
                        <p className="text-xs font-semibold tracking-wide text-slate-500">National Multi-University Operations Panel</p>
                    </div>
                    <div className="flex flex-wrap items-center gap-3 text-xs">
                        {isOrganizer && (
                            <Link
                                to="/organizer"
                                className="rounded-lg border border-[#D4AF37] bg-amber-50 px-3 py-1.5 font-extrabold uppercase tracking-[0.14em] text-[#7A1C31] transition hover:bg-amber-100"
                            >
                                Organizer Panel
                            </Link>
                        )}
                        <span className="rounded-lg border border-[#D4AF37]/60 bg-amber-50 px-3 py-1.5 font-bold uppercase tracking-wider text-[#7A1C31]">
                            {userName} ({userRoleLabel})
                        </span>
                        <button onClick={logout} className="rounded-lg border border-[#7A1C31] bg-[#7A1C31] px-4 py-1.5 font-bold uppercase tracking-widest text-white transition hover:bg-[#91263F]">
                            Log Out
                        </button>
                    </div>
                </div>
            </header>

            <main className="mx-auto max-w-6xl px-6 mt-8">
                {statusBanner && (
                    <div className={`mb-6 rounded-xl p-4 text-center text-sm font-bold shadow-sm ${statusBanner.type === 'error' ? 'border border-rose-200 bg-rose-50 text-rose-700' : 'border border-[#D4AF37]/60 bg-amber-50 text-[#7A1C31]'}`}>
                        {statusBanner.text}
                    </div>
                )}

                {eventsError && (
                    <div className="mb-6 rounded-xl border border-rose-200 bg-rose-50 p-4 text-center text-sm font-bold text-rose-700 shadow-sm">
                        {eventsError}
                    </div>
                )}

                {activeQR && (
                    <div className="mx-auto mb-8 max-w-xs rounded-2xl border border-[#D4AF37]/70 bg-white p-6 text-center shadow-lg shadow-amber-100/50">
                        <p className="mb-3 text-xs font-bold uppercase tracking-wider text-[#7A1C31]">Your Secure Entrance Token</p>
                        <img src={activeQR} alt="Event QR Code" className="mx-auto rounded-lg border border-amber-100 p-2" />
                        <p className="mt-2 text-[10px] text-slate-500">Present this code at the door for entry validation.</p>
                    </div>
                )}

                <div className="mb-6 flex flex-col gap-4 rounded-2xl border border-[#D4AF37]/40 bg-white/90 p-5 shadow-sm sm:flex-row sm:items-center sm:justify-between">
                    <div>
                        <h2 className="text-lg font-extrabold uppercase tracking-wider text-[#7A1C31]">Event Discovery Feed</h2>
                        <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-500">{campusLabel}</p>
                    </div>
                    <div className="flex items-center gap-2">
                        <label className="text-xs font-bold uppercase tracking-wider text-slate-600">Filter Category:</label>
                        <select 
                            className="rounded-lg border border-[#D4AF37]/70 bg-amber-50 px-3 py-1.5 text-xs font-bold uppercase text-[#7A1C31] outline-none transition focus:ring-2 focus:ring-[#7A1C31]"
                            value={categoryFilter} 
                            onChange={(e) => setCategoryFilter(e.target.value)}
                        >
                            <option value="">All Categories</option>
                            {EVENT_CATEGORIES.map((category) => (
                                <option key={category} value={category}>{category}</option>
                            ))}
                        </select>
                    </div>
                    {isOrganizer && (
                        <Link
                            to="/events/create"
                            className="rounded-xl bg-gradient-to-r from-[#7A1C31] to-[#91263F] px-4 py-2 text-center text-xs font-extrabold uppercase tracking-[0.16em] text-white transition hover:-translate-y-0.5 hover:shadow-lg hover:shadow-[#7A1C31]/25"
                        >
                            Create Event
                        </Link>
                    )}
                </div>

                {loadingEvents ? (
                    <div className="rounded-2xl border border-[#D4AF37]/50 bg-white p-6 text-center text-sm font-semibold text-slate-600 shadow-sm">
                        Loading events...
                    </div>
                ) : (
                <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
                    {filteredEvents.map(item => {
                        const isFull = item.current_rsvp >= item.max_capacity;
                        const isOwner = Number(user?.id) === Number(item.organizer_id);
                        return (
                            <div key={item.id} className="flex flex-col justify-between rounded-2xl border border-[#D4AF37]/50 bg-white p-6 shadow-md shadow-amber-100/40 transition hover:-translate-y-0.5 hover:border-[#7A1C31]/40">
                                <div>
                                    <div className="mb-4 overflow-hidden rounded-xl border border-amber-100 bg-amber-50/20">
                                        {item.imageUrl ? (
                                            <img
                                                src={item.imageUrl}
                                                alt={`${item.title} poster`}
                                                className="h-40 w-full object-cover"
                                            />
                                        ) : (
                                            <div className="flex h-40 w-full items-center justify-center bg-gradient-to-br from-amber-100 via-amber-50 to-white text-xs font-bold uppercase tracking-[0.16em] text-[#7A1C31]/70">
                                                No Poster Uploaded
                                            </div>
                                        )}
                                    </div>
                                    <div className="mb-3 flex items-center justify-between">
                                        <span className="rounded border border-[#7A1C31]/30 bg-amber-50 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[#7A1C31]">
                                            {item.category}
                                        </span>
                                    </div>
                                    <h3 className="mb-2 text-base font-extrabold uppercase tracking-tight text-[#7A1C31]">{item.title}</h3>
                                    <p className="mb-4 text-xs leading-relaxed text-slate-600">{item.description}</p>
                                </div>
                                
                                <div className="mt-4 border-t border-amber-100 pt-4">
                                    <div className="mb-4 flex items-center justify-between text-xs font-medium text-slate-700">
                                        <span>Room: {item.venue}</span>
                                        <span className={isFull ? 'font-bold text-rose-700' : 'text-[#7A1C31]'}>
                                            {item.current_rsvp} / {item.max_capacity} Seats
                                        </span>
                                    </div>

                                    {item.isPaid && (
                                        <p className="mb-3 rounded-lg border border-[#D4AF37]/60 bg-amber-50 px-2 py-1 text-[10px] font-extrabold uppercase tracking-[0.16em] text-[#7A1C31]">
                                            Paid Event: KES {Number(item.price || 0).toLocaleString()}
                                        </p>
                                    )}

                                    {isStudent && (
                                        <button 
                                            onClick={() => handleBookTicket(item)}
                                            className="w-full rounded-xl bg-gradient-to-r from-[#7A1C31] to-[#91263F] py-2 text-xs font-bold uppercase tracking-widest text-white transition hover:shadow-lg hover:shadow-[#7A1C31]/25"
                                        >
                                            {isFull ? 'Join Waitlist Queue' : Number(item.price || 0) > 0 ? 'Buy Ticket' : '1-Click RSVP'}
                                        </button>
                                    )}

                                    {isOrganizer && isOwner && (
                                        <div className="grid grid-cols-2 gap-2">
                                            <button
                                                onClick={() => handleEdit(item.id)}
                                                className="w-full rounded-xl border border-[#7A1C31]/30 bg-amber-50 py-2 text-xs font-bold uppercase tracking-wide text-[#7A1C31] transition hover:bg-amber-100"
                                            >
                                                EDIT
                                            </button>
                                            <button
                                                onClick={() => handleDelete(item.id)}
                                                className="w-full rounded-xl border border-rose-200 bg-rose-50 py-2 text-xs font-bold uppercase tracking-wide text-rose-700 transition hover:bg-rose-100"
                                            >
                                                DELETE
                                            </button>
                                        </div>
                                    )}
                                </div>
                            </div>
                        );
                    })}
                </div>
                )}
            </main>

            {showPaymentModal && selectedPaymentEvent && (
                <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/55 px-4 py-6 sm:items-center">
                    <div className="w-full max-w-xl rounded-2xl border border-[#D4AF37]/60 bg-white shadow-2xl shadow-[#7A1C31]/20">
                        <div className="border-b border-amber-100 px-5 py-4 sm:px-6">
                            <div className="flex items-start justify-between gap-4">
                                <div>
                                    <p className="text-[10px] font-extrabold uppercase tracking-[0.2em] text-[#7A1C31]">UniEvents Kenya M-Pesa Sandbox</p>
                                    <h3 className="mt-1 text-lg font-extrabold text-[#7A1C31]">Enter M-Pesa Phone Number</h3>
                                    <p className="mt-1 text-xs text-slate-600">{selectedPaymentEvent.title}</p>
                                </div>
                                <button
                                    onClick={closeCheckoutModal}
                                    disabled={paymentStage === 'processing'}
                                    className="rounded-lg border border-[#D4AF37]/70 bg-amber-50 px-3 py-1.5 text-[11px] font-extrabold uppercase tracking-[0.12em] text-[#7A1C31] transition hover:bg-amber-100 disabled:cursor-not-allowed disabled:opacity-70"
                                >
                                    Close
                                </button>
                            </div>
                            <div className="mt-3 inline-flex rounded-full border border-[#D4AF37]/70 bg-amber-50 px-3 py-1 text-xs font-extrabold text-[#7A1C31]">
                                Total Amount: KES {Number(selectedPaymentEvent.price || 0).toLocaleString()}
                            </div>
                        </div>

                        <form onSubmit={handlePaymentSubmit} className="space-y-4 px-5 py-5 sm:px-6 sm:py-6">
                            <div className="rounded-xl border border-[#D4AF37]/50 bg-amber-50/40 p-4">
                                <label className="mb-1.5 block text-[11px] font-extrabold uppercase tracking-[0.15em] text-[#7A1C31]">
                                    M-Pesa Phone Number
                                </label>
                                <input
                                    name="phoneNumber"
                                    type="tel"
                                    value={paymentForm.phoneNumber}
                                    onChange={handlePaymentInputChange}
                                    placeholder="2547XXXXXXXX or 07XXXXXXXX"
                                    className="w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm font-medium text-slate-700 shadow-sm outline-none transition-all placeholder:text-slate-400 focus:border-transparent focus:ring-2 focus:ring-[#7A1C31]"
                                    required
                                />
                            </div>

                            {paymentError && (
                                <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-bold text-rose-700">
                                    {paymentError}
                                </div>
                            )}

                            {paymentStage === 'success' ? (
                                <div className="flex items-center gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3">
                                    <span className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-emerald-600 text-lg font-black text-white">✓</span>
                                    <div>
                                        <p className="text-sm font-extrabold text-emerald-700">Payment Confirmed! Your ticket has been generated.</p>
                                        <p className="text-xs text-slate-600">Redirecting to your QR code...</p>
                                    </div>
                                </div>
                            ) : (
                                <button
                                    type="submit"
                                    disabled={paymentStage === 'processing'}
                                    className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#7A1C31] to-[#91263F] px-4 py-3 text-xs font-extrabold uppercase tracking-[0.16em] text-white transition hover:-translate-y-0.5 hover:shadow-lg hover:shadow-[#7A1C31]/25 disabled:cursor-not-allowed disabled:opacity-70"
                                >
                                    {paymentStage === 'processing' && <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/30 border-t-white" />}
                                    {paymentStage === 'processing'
                                        ? 'Waiting for user to enter PIN on mobile...'
                                        : 'Initiate M-Pesa STK Push'}
                                </button>
                            )}
                        </form>
                    </div>
                </div>
            )}
        </div>
    );
}