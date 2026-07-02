import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { EVENT_CATEGORIES } from '../constants/eventCategories';

export default function CreateEvent() {
    const navigate = useNavigate();
    const getCurrentDateTimeLocal = () => {
        const now = new Date();
        const timezoneOffset = now.getTimezoneOffset() * 60000;
        return new Date(now.getTime() - timezoneOffset).toISOString().slice(0, 16);
    };

    const [formData, setFormData] = useState({
        title: '',
        description: '',
        eventDatetime: '',
        selectedVenue: 'Main Auditorium',
        customVenue: '',
        organizingDepartment: '',
        category: 'Academic',
        capacity: ''
    });
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [isLoadingVenues, setIsLoadingVenues] = useState(true);
    const [venues, setVenues] = useState([]);
    const [errorMsg, setErrorMsg] = useState('');
    const [successMsg, setSuccessMsg] = useState('');
    const [errors, setErrors] = useState({});
    const [currentDateTime, setCurrentDateTime] = useState(getCurrentDateTimeLocal());
    const [ticketType, setTicketType] = useState('free');
    const [price, setPrice] = useState(0);
    const [eventImage, setEventImage] = useState(null);

    const categoryOptions = EVENT_CATEGORIES;

    useEffect(() => {
        const loadVenues = async () => {
            try {
                const res = await fetch('http://localhost:5001/api/venues');
                const data = await res.json();
                if (!res.ok) {
                    throw new Error(data.message || 'Failed to load venues.');
                }

                const mapped = (data.venues || []).map((venue) => ({
                    id: venue.id,
                    roomName: venue.room_name || '',
                    building: venue.building || '',
                    onlineLink: venue.online_link || ''
                }));

                setVenues(mapped);
            } catch (err) {
                setErrorMsg(err.message || 'Failed to load venues.');
            } finally {
                setIsLoadingVenues(false);
            }
        };

        loadVenues();
    }, []);

    useEffect(() => {
        const intervalId = setInterval(() => {
            setCurrentDateTime(getCurrentDateTimeLocal());
        }, 60000);

        return () => clearInterval(intervalId);
    }, []);

    const handleChange = (e) => {
        const { name, value } = e.target;
        setFormData((prev) => ({ ...prev, [name]: value }));
        setErrors((prev) => ({ ...prev, [name]: '' }));

        if (name === 'selectedVenue' && value !== '__OTHER__') {
            setErrors((prev) => ({ ...prev, customVenue: '' }));
        }
    };

    const handleTicketTypeChange = (e) => {
        const value = e.target.value;
        setTicketType(value);
        setErrors((prev) => ({ ...prev, ticketType: '', price: '' }));

        if (value === 'free') {
            setPrice(0);
        }
    };

    const handlePriceChange = (e) => {
        setPrice(e.target.value);
        setErrors((prev) => ({ ...prev, price: '' }));
    };

    const handleImageChange = (e) => {
        const file = e.target.files?.[0] || null;
        setEventImage(file);
        setErrors((prev) => ({ ...prev, image: '' }));
    };

    const handleSubmit = async (e) => {
        e.preventDefault();
        setErrorMsg('');
        setSuccessMsg('');
        setErrors({});

        const trimmedTitle = formData.title.trim();
        const trimmedDescription = formData.description.trim();
        const trimmedDepartment = formData.organizingDepartment.trim();
        const trimmedCustomVenue = formData.customVenue.trim();
        const parsedCapacity = Number(formData.capacity);
        const parsedPrice = Number(price);

        const nextErrors = {};

        if (trimmedTitle.length < 5) {
            nextErrors.title = 'Title must be at least 5 characters long.';
        }

        if (trimmedDescription && trimmedDescription.length < 10) {
            nextErrors.description = 'Description must be at least 10 characters long.';
        }

        if (!formData.eventDatetime) {
            nextErrors.eventDatetime = 'Please select an event date and time.';
        } else if (formData.eventDatetime < currentDateTime) {
            nextErrors.eventDatetime = 'Event date and time cannot be in the past.';
        }

        if (trimmedDepartment && trimmedDepartment.length < 3) {
            nextErrors.organizingDepartment = 'Organizing department must be at least 3 characters long.';
        }

        if (!Number.isInteger(parsedCapacity) || parsedCapacity < 1) {
            nextErrors.capacity = 'Capacity must be a whole number greater than or equal to 1.';
        }

        if (ticketType === 'paid' && (!Number.isFinite(parsedPrice) || parsedPrice <= 0)) {
            nextErrors.price = 'Ticket price must be a valid amount greater than 0 for paid events.';
        }

        if (eventImage && !eventImage.type.startsWith('image/')) {
            nextErrors.image = 'Please upload a valid image file.';
        }

        if (formData.selectedVenue === '__OTHER__' && !trimmedCustomVenue) {
            nextErrors.customVenue = 'Please enter a custom venue name.';
        }

        if (Object.keys(nextErrors).length > 0) {
            setErrors(nextErrors);
            setErrorMsg('Please correct the highlighted fields and try again.');
            return;
        }

        const token = localStorage.getItem('token');
        if (!token) {
            setErrorMsg('You are not authenticated. Please log in again.');
            return;
        }

        const selectedVenueName = formData.selectedVenue === '__OTHER__'
            ? trimmedCustomVenue
            : formData.selectedVenue;

        if (!selectedVenueName) {
            setErrorMsg('Please choose or enter a venue name.');
            return;
        }

        const normalize = (value) => (value || '').toString().trim().toLowerCase();
        const matchedVenue = venues.find((venue) => {
            const room = normalize(venue.roomName);
            const building = normalize(venue.building);
            const online = normalize(venue.onlineLink);
            const selected = normalize(selectedVenueName);
            return room === selected || building === selected || online === selected;
        });

        const fallbackVenueId = venues[0]?.id;
        const resolvedVenueId = matchedVenue?.id || fallbackVenueId;
        if (!resolvedVenueId) {
            setErrorMsg('No valid venue record exists in the database. Ask an admin to add venues first.');
            return;
        }

        const normalizedEventDatetime = formData.eventDatetime.replace('T', ' ');
        const formattedEventDatetime = normalizedEventDatetime.length === 16
            ? `${normalizedEventDatetime}:00`
            : normalizedEventDatetime;

        setIsSubmitting(true);
        try {
            const payload = new FormData();
            payload.append('title', trimmedTitle);
            payload.append('description', trimmedDescription);
            payload.append('event_datetime', formattedEventDatetime);
            payload.append('venue_id', String(Number(resolvedVenueId)));
            payload.append('organizing_department', trimmedDepartment);
            payload.append('category', formData.category);
            payload.append('capacity', String(parsedCapacity));
            payload.append('max_capacity', String(parsedCapacity));
            payload.append('club_category', trimmedDepartment || formData.category);
            payload.append('ticketType', ticketType);
            payload.append('price', String(ticketType === 'paid' ? parsedPrice : 0));

            if (eventImage) {
                payload.append('image', eventImage);
            }

            const res = await fetch('http://localhost:5001/api/events', {
                method: 'POST',
                headers: {
                    Authorization: `Bearer ${token}`
                },
                body: payload
            });

            const data = await res.json();
            if (!res.ok) {
                throw new Error(data.message || 'Failed to publish event.');
            }

            setSuccessMsg('Event published successfully! Redirecting to dashboard...');
            setTimeout(() => {
                navigate('/dashboard', {
                    state: {
                        refreshEvents: true,
                        refreshStamp: Date.now(),
                    },
                });
            }, 600);
        } catch (err) {
            setErrorMsg(err.message || 'Failed to publish event.');
        } finally {
            setIsSubmitting(false);
        }
    };

    return (
        <div className="min-h-screen bg-gradient-to-br from-slate-50 via-white to-amber-50/20 px-6 py-10">
            <div className="mx-auto max-w-4xl rounded-2xl border border-[#D4AF37]/50 bg-white p-6 shadow-lg shadow-amber-100/40 sm:p-8">
                <p className="mb-2 inline-flex items-center rounded-full border border-[#D4AF37]/60 bg-amber-50 px-3 py-1 text-[11px] font-extrabold uppercase tracking-[0.22em] text-[#7A1C31]">
                    UniEvents Kenya
                </p>
                <h1 className="text-3xl font-extrabold tracking-tight text-[#7A1C31]">Create Event</h1>
                <p className="mt-3 text-sm text-slate-600">
                    Publish an event for your campus community. All fields below are required except the cover image URL.
                </p>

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
                            <label className="mb-1.5 block text-[11px] font-extrabold uppercase tracking-[0.18em] text-slate-700">
                                Event Title
                            </label>
                            <input
                                name="title"
                                type="text"
                                value={formData.title}
                                onChange={handleChange}
                                placeholder="e.g., Inter-University Robotics Challenge"
                                className="w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm font-medium text-slate-700 shadow-sm outline-none transition-all placeholder:text-slate-400 focus:border-transparent focus:ring-2 focus:ring-[#7A1C31]"
                                required
                            />
                            {errors.title && (
                                <p className="mt-1.5 text-xs font-bold text-rose-700">{errors.title}</p>
                            )}
                        </div>

                        <div className="md:col-span-2">
                            <label className="mb-1.5 block text-[11px] font-extrabold uppercase tracking-[0.18em] text-slate-700">
                                Description
                            </label>
                            <textarea
                                name="description"
                                value={formData.description}
                                onChange={handleChange}
                                rows={4}
                                placeholder="Briefly describe the event agenda, audience, and purpose"
                                className="w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm font-medium text-slate-700 shadow-sm outline-none transition-all placeholder:text-slate-400 focus:border-transparent focus:ring-2 focus:ring-[#7A1C31]"
                                required
                            />
                            {errors.description && (
                                <p className="mt-1.5 text-xs font-bold text-rose-700">{errors.description}</p>
                            )}
                        </div>

                        <div>
                            <label className="mb-1.5 block text-[11px] font-extrabold uppercase tracking-[0.18em] text-slate-700">
                                Date And Time
                            </label>
                            <input
                                name="eventDatetime"
                                type="datetime-local"
                                value={formData.eventDatetime}
                                onChange={handleChange}
                                min={currentDateTime}
                                className="w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm font-medium text-slate-700 shadow-sm outline-none transition-all focus:border-transparent focus:ring-2 focus:ring-[#7A1C31]"
                                required
                            />
                            {errors.eventDatetime && (
                                <p className="mt-1.5 text-xs font-bold text-rose-700">{errors.eventDatetime}</p>
                            )}
                        </div>

                        <div>
                            <label className="mb-1.5 block text-[11px] font-extrabold uppercase tracking-[0.18em] text-slate-700">
                                Venue
                            </label>
                            <select
                                name="selectedVenue"
                                value={formData.selectedVenue}
                                onChange={handleChange}
                                className="w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm font-bold text-slate-700 shadow-sm outline-none transition-all focus:border-transparent focus:ring-2 focus:ring-[#7A1C31]"
                                required
                            >
                                <option value="Main Auditorium">Main Auditorium</option>
                                <option value="Science Complex Hall">Science Complex Hall</option>
                                <option value="Graduation Square">Graduation Square</option>
                                <option value="Student Center Clinic">Student Center Clinic</option>
                                <option value="AMPHI Theatre">AMPHI Theatre</option>
                                <option value="__OTHER__">-- Other (Type Custom Venue) --</option>
                            </select>

                            {formData.selectedVenue === '__OTHER__' && (
                                <input
                                    name="customVenue"
                                    type="text"
                                    value={formData.customVenue}
                                    onChange={handleChange}
                                    placeholder="Type custom venue"
                                    className="mt-2 w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm font-medium text-slate-700 shadow-sm outline-none transition-all placeholder:text-slate-400 focus:border-transparent focus:ring-2 focus:ring-[#7A1C31]"
                                    required
                                />
                            )}
                            {errors.customVenue && (
                                <p className="mt-1.5 text-xs font-bold text-rose-700">{errors.customVenue}</p>
                            )}

                            {!isLoadingVenues && venues.length === 0 && (
                                <p className="mt-1 text-[11px] font-semibold text-rose-700">
                                    No venues found in backend. Publish requires at least one venue record.
                                </p>
                            )}
                            {isLoadingVenues && (
                                <p className="mt-1 text-[11px] font-semibold text-slate-500">
                                    Loading backend venue records for ID mapping...
                                </p>
                            )}
                        </div>

                        <div>
                            <label className="mb-1.5 block text-[11px] font-extrabold uppercase tracking-[0.18em] text-slate-700">
                                Organizing Club Or Department
                            </label>
                            <input
                                name="organizingDepartment"
                                type="text"
                                value={formData.organizingDepartment}
                                onChange={handleChange}
                                placeholder="e.g., Engineering Students Association"
                                className="w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm font-medium text-slate-700 shadow-sm outline-none transition-all placeholder:text-slate-400 focus:border-transparent focus:ring-2 focus:ring-[#7A1C31]"
                                required
                            />
                            {errors.organizingDepartment && (
                                <p className="mt-1.5 text-xs font-bold text-rose-700">{errors.organizingDepartment}</p>
                            )}
                        </div>

                        <div>
                            <label className="mb-1.5 block text-[11px] font-extrabold uppercase tracking-[0.18em] text-slate-700">
                                Event Category
                            </label>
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
                            <label className="mb-1.5 block text-[11px] font-extrabold uppercase tracking-[0.18em] text-slate-700">
                                Seating Or Ticket Capacity
                            </label>
                            <input
                                name="capacity"
                                type="number"
                                min="1"
                                value={formData.capacity}
                                onChange={handleChange}
                                placeholder="e.g., 120"
                                className="w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm font-medium text-slate-700 shadow-sm outline-none transition-all placeholder:text-slate-400 focus:border-transparent focus:ring-2 focus:ring-[#7A1C31]"
                                required
                            />
                            {errors.capacity && (
                                <p className="mt-1.5 text-xs font-bold text-rose-700">{errors.capacity}</p>
                            )}
                        </div>

                        <div className="md:col-span-2">
                            <label className="mb-1.5 block text-[11px] font-extrabold uppercase tracking-[0.18em] text-slate-700">
                                Is This Event Free Or Paid?
                            </label>

                            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                                <label className={`cursor-pointer rounded-xl border px-4 py-3 text-sm font-extrabold uppercase tracking-[0.14em] transition ${ticketType === 'free' ? 'border-[#7A1C31] bg-amber-50 text-[#7A1C31]' : 'border-slate-200 bg-white text-slate-600 hover:border-[#D4AF37]/70'}`}>
                                    <input
                                        type="radio"
                                        name="ticketType"
                                        value="free"
                                        checked={ticketType === 'free'}
                                        onChange={handleTicketTypeChange}
                                        className="sr-only"
                                    />
                                    Free Event
                                </label>

                                <label className={`cursor-pointer rounded-xl border px-4 py-3 text-sm font-extrabold uppercase tracking-[0.14em] transition ${ticketType === 'paid' ? 'border-[#7A1C31] bg-amber-50 text-[#7A1C31]' : 'border-slate-200 bg-white text-slate-600 hover:border-[#D4AF37]/70'}`}>
                                    <input
                                        type="radio"
                                        name="ticketType"
                                        value="paid"
                                        checked={ticketType === 'paid'}
                                        onChange={handleTicketTypeChange}
                                        className="sr-only"
                                    />
                                    Paid Event
                                </label>
                            </div>
                        </div>

                        {ticketType === 'paid' && (
                            <div className="md:col-span-2">
                                <label className="mb-1.5 block text-[11px] font-extrabold uppercase tracking-[0.18em] text-slate-700">
                                    Ticket Price (KES)
                                </label>
                                <input
                                    name="price"
                                    type="number"
                                    min="1"
                                    step="0.01"
                                    value={price}
                                    onChange={handlePriceChange}
                                    placeholder="Enter amount (e.g., 500)"
                                    className="w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm font-medium text-slate-700 shadow-sm outline-none transition-all placeholder:text-slate-400 focus:border-transparent focus:ring-2 focus:ring-[#7A1C31]"
                                    required
                                />
                                {errors.price && (
                                    <p className="mt-1.5 text-xs font-bold text-rose-700">{errors.price}</p>
                                )}
                            </div>
                        )}

                        <div className="md:col-span-2">
                            <label className="mb-1.5 block text-[11px] font-extrabold uppercase tracking-[0.18em] text-slate-700">
                                Event Poster Image (Optional)
                            </label>
                            <input
                                name="image"
                                type="file"
                                accept="image/*"
                                onChange={handleImageChange}
                                className="w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm font-medium text-slate-700 shadow-sm outline-none transition-all file:mr-3 file:rounded-lg file:border-0 file:bg-amber-50 file:px-3 file:py-2 file:text-xs file:font-extrabold file:uppercase file:tracking-[0.12em] file:text-[#7A1C31] hover:file:bg-amber-100"
                            />
                            {errors.image && (
                                <p className="mt-1.5 text-xs font-bold text-rose-700">{errors.image}</p>
                            )}
                        </div>

                    </div>

                    <div className="flex flex-col gap-3 pt-2 sm:flex-row sm:items-center sm:justify-between">
                        <Link
                            to="/"
                            className="inline-flex justify-center rounded-xl border border-[#D4AF37]/80 bg-amber-50 px-4 py-2 text-xs font-extrabold uppercase tracking-[0.16em] text-[#7A1C31] transition hover:bg-amber-100"
                        >
                            Back To Dashboard
                        </Link>

                        <button
                            type="submit"
                            disabled={isSubmitting || isLoadingVenues || venues.length === 0}
                            className="rounded-xl bg-gradient-to-r from-[#7A1C31] to-[#91263F] px-5 py-2.5 text-xs font-extrabold uppercase tracking-[0.16em] text-white transition hover:-translate-y-0.5 hover:shadow-lg hover:shadow-[#7A1C31]/25 disabled:cursor-not-allowed disabled:opacity-70"
                        >
                            {isSubmitting ? 'Publishing...' : 'Publish Event'}
                        </button>
                    </div>
                </form>
            </div>
        </div>
    );
}
