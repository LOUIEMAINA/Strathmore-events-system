import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';

export default function EditEvent() {
    const { eventId } = useParams();
    const navigate = useNavigate();
    const [loading, setLoading] = useState(true);
    const [submitting, setSubmitting] = useState(false);
    const [errorMsg, setErrorMsg] = useState('');
    const [successMsg, setSuccessMsg] = useState('');
    const [formData, setFormData] = useState({
        title: '',
        description: '',
        eventDatetime: '',
        venueLabel: '',
        category: 'Academic',
        capacity: '',
        organizingDepartment: '',
    });

    const categoryOptions = ['Academic', 'Sports', 'Entertainment', 'Clubs & Societies'];

    useEffect(() => {
        const loadEvent = async () => {
            setLoading(true);
            setErrorMsg('');

            try {
                const res = await fetch(`http://localhost:5001/api/events/${eventId}`);
                const data = await res.json();
                if (!res.ok) {
                    throw new Error(data.message || 'Failed to load event details.');
                }

                const event = data.event;
                const datetime = (event.event_datetime || '').replace(' ', 'T').slice(0, 16);
                const venueLabel = event.venue_type === 'online'
                    ? (event.online_link || 'Virtual Venue')
                    : [event.room_name, event.building].filter(Boolean).join(' - ');

                const uiCategoryMap = {
                    Social: 'Entertainment',
                    Cultural: 'Clubs & Societies',
                };

                setFormData({
                    title: event.title || '',
                    description: event.description || '',
                    eventDatetime: datetime,
                    venueLabel: venueLabel || 'Campus Venue',
                    category: uiCategoryMap[event.category] || event.category || 'Academic',
                    capacity: String(event.capacity || ''),
                    organizingDepartment: event.organizing_department || '',
                });
            } catch (err) {
                setErrorMsg(err.message || 'Failed to load event details.');
            } finally {
                setLoading(false);
            }
        };

        loadEvent();
    }, [eventId]);

    const handleChange = (e) => {
        const { name, value } = e.target;
        setFormData((prev) => ({ ...prev, [name]: value }));
    };

    const handleSubmit = async (e) => {
        e.preventDefault();
        setErrorMsg('');
        setSuccessMsg('');

        const token = localStorage.getItem('token');
        if (!token) {
            setErrorMsg('You are not authenticated. Please sign in again.');
            return;
        }

        const backendCategoryMap = {
            Academic: 'Academic',
            Sports: 'Sports',
            Entertainment: 'Social',
            'Clubs & Societies': 'Cultural',
        };

        const normalizedEventDatetime = formData.eventDatetime.replace('T', ' ');
        const formattedEventDatetime = normalizedEventDatetime.length === 16
            ? `${normalizedEventDatetime}:00`
            : normalizedEventDatetime;

        setSubmitting(true);
        try {
            const res = await fetch(`http://localhost:5001/api/events/${eventId}`, {
                method: 'PATCH',
                headers: {
                    'Content-Type': 'application/json',
                    Authorization: `Bearer ${token}`,
                },
                body: JSON.stringify({
                    title: formData.title.trim(),
                    description: formData.description.trim(),
                    eventDatetime: formattedEventDatetime,
                    organizingDepartment: formData.organizingDepartment.trim(),
                    category: backendCategoryMap[formData.category] || 'Other',
                    capacity: Number(formData.capacity),
                }),
            });

            const data = await res.json();
            if (!res.ok) {
                throw new Error(data.message || 'Failed to update event.');
            }

            setSuccessMsg('Event updated successfully! Redirecting...');
            setTimeout(() => {
                navigate('/dashboard', {
                    state: { refreshEvents: true, refreshStamp: Date.now() },
                });
            }, 600);
        } catch (err) {
            setErrorMsg(err.message || 'Failed to update event.');
        } finally {
            setSubmitting(false);
        }
    };

    if (loading) {
        return (
            <div className="min-h-screen bg-gradient-to-br from-slate-50 via-white to-amber-50/20 px-6 py-10">
                <div className="mx-auto max-w-4xl rounded-2xl border border-[#D4AF37]/50 bg-white p-6 text-center text-sm font-semibold text-slate-600 shadow-lg shadow-amber-100/40">
                    Loading event details...
                </div>
            </div>
        );
    }

    return (
        <div className="min-h-screen bg-gradient-to-br from-slate-50 via-white to-amber-50/20 px-6 py-10">
            <div className="mx-auto max-w-4xl rounded-2xl border border-[#D4AF37]/50 bg-white p-6 shadow-lg shadow-amber-100/40 sm:p-8">
                <p className="mb-2 inline-flex items-center rounded-full border border-[#D4AF37]/60 bg-amber-50 px-3 py-1 text-[11px] font-extrabold uppercase tracking-[0.22em] text-[#7A1C31]">
                    UniEvents Kenya
                </p>
                <h1 className="text-3xl font-extrabold tracking-tight text-[#7A1C31]">Edit Event</h1>
                <p className="mt-3 text-sm text-slate-600">Update your event details and save changes.</p>

                {errorMsg && (
                    <div className="mt-6 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm font-semibold text-rose-700">
                        {errorMsg}
                    </div>
                )}

                {successMsg && (
                    <div className="mt-6 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm font-semibold text-emerald-700">
                        {successMsg}
                    </div>
                )}

                <form onSubmit={handleSubmit} className="mt-8 space-y-5">
                    <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
                        <div className="md:col-span-2">
                            <label className="mb-1.5 block text-[11px] font-extrabold uppercase tracking-[0.18em] text-slate-700">Event Title</label>
                            <input
                                name="title"
                                type="text"
                                value={formData.title}
                                onChange={handleChange}
                                className="w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm font-medium text-slate-700 shadow-sm outline-none transition-all focus:border-transparent focus:ring-2 focus:ring-[#7A1C31]"
                                required
                            />
                        </div>

                        <div className="md:col-span-2">
                            <label className="mb-1.5 block text-[11px] font-extrabold uppercase tracking-[0.18em] text-slate-700">Description</label>
                            <textarea
                                name="description"
                                value={formData.description}
                                onChange={handleChange}
                                rows={4}
                                className="w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm font-medium text-slate-700 shadow-sm outline-none transition-all focus:border-transparent focus:ring-2 focus:ring-[#7A1C31]"
                                required
                            />
                        </div>

                        <div>
                            <label className="mb-1.5 block text-[11px] font-extrabold uppercase tracking-[0.18em] text-slate-700">Date And Time</label>
                            <input
                                name="eventDatetime"
                                type="datetime-local"
                                value={formData.eventDatetime}
                                onChange={handleChange}
                                className="w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm font-medium text-slate-700 shadow-sm outline-none transition-all focus:border-transparent focus:ring-2 focus:ring-[#7A1C31]"
                                required
                            />
                        </div>

                        <div>
                            <label className="mb-1.5 block text-[11px] font-extrabold uppercase tracking-[0.18em] text-slate-700">Venue</label>
                            <input
                                name="venueLabel"
                                type="text"
                                value={formData.venueLabel}
                                className="w-full cursor-not-allowed rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm font-medium text-slate-500 shadow-sm outline-none"
                                disabled
                            />
                        </div>

                        <div>
                            <label className="mb-1.5 block text-[11px] font-extrabold uppercase tracking-[0.18em] text-slate-700">Organizing Club Or Department</label>
                            <input
                                name="organizingDepartment"
                                type="text"
                                value={formData.organizingDepartment}
                                onChange={handleChange}
                                className="w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm font-medium text-slate-700 shadow-sm outline-none transition-all focus:border-transparent focus:ring-2 focus:ring-[#7A1C31]"
                                required
                            />
                        </div>

                        <div>
                            <label className="mb-1.5 block text-[11px] font-extrabold uppercase tracking-[0.18em] text-slate-700">Event Category</label>
                            <select
                                name="category"
                                value={formData.category}
                                onChange={handleChange}
                                className="w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm font-bold text-slate-700 shadow-sm outline-none transition-all focus:border-transparent focus:ring-2 focus:ring-[#7A1C31]"
                                required
                            >
                                {categoryOptions.map((category) => (
                                    <option key={category} value={category}>{category}</option>
                                ))}
                            </select>
                        </div>

                        <div>
                            <label className="mb-1.5 block text-[11px] font-extrabold uppercase tracking-[0.18em] text-slate-700">Seating Or Ticket Capacity</label>
                            <input
                                name="capacity"
                                type="number"
                                min="1"
                                value={formData.capacity}
                                onChange={handleChange}
                                className="w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm font-medium text-slate-700 shadow-sm outline-none transition-all focus:border-transparent focus:ring-2 focus:ring-[#7A1C31]"
                                required
                            />
                        </div>
                    </div>

                    <div className="flex flex-col gap-3 pt-2 sm:flex-row sm:items-center sm:justify-between">
                        <Link
                            to="/dashboard"
                            className="inline-flex justify-center rounded-xl border border-[#D4AF37]/80 bg-amber-50 px-4 py-2 text-xs font-extrabold uppercase tracking-[0.16em] text-[#7A1C31] transition hover:bg-amber-100"
                        >
                            Cancel
                        </Link>

                        <button
                            type="submit"
                            disabled={submitting}
                            className="rounded-xl bg-gradient-to-r from-[#7A1C31] to-[#91263F] px-5 py-2.5 text-xs font-extrabold uppercase tracking-[0.16em] text-white transition hover:-translate-y-0.5 hover:shadow-lg hover:shadow-[#7A1C31]/25 disabled:cursor-not-allowed disabled:opacity-70"
                        >
                            {submitting ? 'Saving...' : 'Save Changes'}
                        </button>
                    </div>
                </form>
            </div>
        </div>
    );
}
