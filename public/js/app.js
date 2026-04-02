/* ============================================================
   EventSync – Frontend Application
   ============================================================ */

'use strict';

// ── State ──────────────────────────────────────────────────
let state = {
    token: localStorage.getItem('es_token') || null,
    user: JSON.parse(localStorage.getItem('es_user') || 'null'),
    events: [],
    selectedEventId: null,
    editingEventId: null,
    currentSection: 'dashboard',
    filterCategory: 'all',
    filterQuery: '',
    currentInviteEventId: null,
    searchDebounceTimer: null,
};

// ── Socket.io ───────────────────────────────────────────────
const socket = io();

socket.on('connect', () => {
    if (state.user) socket.emit('join-room', state.user.id);
});

socket.on('event:created', (event) => {
    if (!state.events.find(e => String(e.id) === String(event.id))) {
        state.events.unshift(event);
        renderAllViews();
        showLiveNotification(`📅 New event: "${event.title}" was created`);
    }
});

socket.on('event:updated', (event) => {
    const idx = state.events.findIndex(e => e.id === event.id);
    if (idx !== -1) {
        state.events[idx] = { ...state.events[idx], ...event };
        renderAllViews();
        if (state.selectedEventId === event.id) renderDetailPanel(event.id);
    }
});

socket.on('event:deleted', ({ id }) => {
    state.events = state.events.filter(e => e.id !== id);
    if (state.selectedEventId === id) {
        state.selectedEventId = null;
        document.getElementById('detail-placeholder').classList.remove('hidden');
        document.getElementById('detail-content').classList.add('hidden');
    }
    renderAllViews();
    showLiveNotification(`🗑️ An event was deleted`);
});

socket.on('participant:invited', ({ eventId, participant }) => {
    const ev = state.events.find(e => e.id === eventId);
    if (ev) {
        if (!ev.participants) ev.participants = [];
        if (!ev.participants.find(p => p.id === participant.id)) {
            ev.participants.push(participant);
            ev.participant_count = (ev.participant_count || 0) + 1;
        }
        renderAllViews();
        if (state.selectedEventId === eventId) renderDetailPanel(eventId);
    }
    showLiveNotification(`👤 ${participant.username} was invited to an event`);
});

socket.on('participant:statusUpdated', ({ eventId, participant }) => {
    const ev = state.events.find(e => e.id === eventId);
    if (ev) {
        // Update the participant in the list
        if (ev.participants) {
            const idx = ev.participants.findIndex(p => p.id === participant.id);
            if (idx !== -1) {
                ev.participants[idx] = participant;
            } else {
                ev.participants.push(participant);
            }
        }
        
        // Update your own local status if you are the participant
        if (participant.user_id === state.user?.id) {
            ev.my_status = participant.status;
        }

        // Recalculate counts
        ev.accepted_count = ev.participants ? ev.participants.filter(p => p.status === 'accepted').length : 0;
        ev.participant_count = ev.participants ? ev.participants.length : 0;

        renderAllViews();
    }
    // Update invitation in-place if it's the current user
    if (participant.user_id === state.user?.id) {
        const invCard = document.querySelector(`[data-participant-id="${participant.id}"]`);
        if (invCard) {
            const actions = invCard.querySelector('.invitation-actions');
            if (actions) actions.innerHTML = `<span class="status-badge status-${participant.status}">${ucFirst(participant.status)}</span>`;
        }
        updatePendingBadge();
    }
    if (state.selectedEventId === eventId) renderDetailPanel(eventId);
    showLiveNotification(`✅ ${participant.username} ${participant.status} the invitation`);
});

socket.on('participant:removed', ({ eventId, participantId, userId }) => {
    const ev = state.events.find(e => e.id === eventId);
    if (ev && ev.participants) {
        ev.participants = ev.participants.filter(p => p.id !== participantId);
        ev.participant_count = Math.max(0, (ev.participant_count || 1) - 1);
    }
    if (state.selectedEventId === eventId) renderDetailPanel(eventId);
    if (userId === state.user?.id) {
        // If current user was removed, remove from invitations
        loadEvents();
    }
    renderAllViews();
});

socket.on('invitation:received', ({ event }) => {
    showLiveNotification(`📨 You've been invited to "${event.title}"!`);
    loadEvents();
});

// ── Init ────────────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', () => {
    if (state.token && state.user) {
        showApp();
        loadEvents();
    } else {
        showAuth();
    }

    // Set today as default date
    const dateInput = document.getElementById('ev-date');
    if (dateInput) dateInput.min = new Date().toISOString().split('T')[0];
});

// ── Auth ────────────────────────────────────────────────────
function switchAuthTab(tab) {
    const isLogin = tab === 'login';
    document.getElementById('tab-login').classList.toggle('active', isLogin);
    document.getElementById('tab-register').classList.toggle('active', !isLogin);
    document.getElementById('login-form').classList.toggle('hidden', !isLogin);
    document.getElementById('register-form').classList.toggle('hidden', isLogin);
    document.getElementById('login-error').classList.add('hidden');
    document.getElementById('reg-error').classList.add('hidden');
}

async function handleLogin(e) {
    e.preventDefault();
    const btn = document.getElementById('login-btn');
    const emailEl = document.getElementById('login-email');
    const passEl = document.getElementById('login-password');
    const errEl = document.getElementById('login-error');

    setLoading(btn, true);
    errEl.classList.add('hidden');

    try {
        const res = await api('/auth/login', 'POST', { email: emailEl.value.trim(), password: passEl.value });
        if (res.error) throw new Error(res.error);
        saveAuth(res.token, res.user);
        showApp();
        loadEvents();
    } catch (err) {
        errEl.textContent = err.message;
        errEl.classList.remove('hidden');
    } finally {
        setLoading(btn, false);
    }
}

async function handleRegister(e) {
    e.preventDefault();
    const btn = document.getElementById('reg-btn');
    const errEl = document.getElementById('reg-error');
    const username = document.getElementById('reg-username').value.trim();
    const email = document.getElementById('reg-email').value.trim();
    const password = document.getElementById('reg-password').value;

    setLoading(btn, true);
    errEl.classList.add('hidden');

    try {
        const res = await api('/auth/register', 'POST', { username, email, password });
        if (res.error) throw new Error(res.error);

        alert("Account created successfully! Please sign in.");

        switchAuthTab('login');   // go to login page

    } catch (err) {
        errEl.textContent = err.message;
        errEl.classList.remove('hidden');
    } finally {
        setLoading(btn, false);
    }
}n
function saveAuth(token, user) {
    state.token = token;
    state.user = user;
    localStorage.setItem('es_token', token);
    localStorage.setItem('es_user', JSON.stringify(user));
    socket.emit('join-room', user.id);
}

function handleLogout() {
    localStorage.removeItem('es_token');
    localStorage.removeItem('es_user');
    state.token = null;
    state.user = null;
    state.events = [];
    showAuth();
}

function showApp() {
    document.getElementById('auth-container').classList.add('hidden');
    document.getElementById('app-container').classList.remove('hidden');
    renderUserProfile();
}

function showAuth() {
    document.getElementById('app-container').classList.add('hidden');
    document.getElementById('auth-container').classList.remove('hidden');
}

function renderUserProfile() {
    const { user } = state;
    if (!user) return;
    const avatarEl = document.getElementById('sidebar-avatar');
    avatarEl.textContent = user.username[0].toUpperCase();
    avatarEl.style.background = user.avatarColor;
    document.getElementById('sidebar-username').textContent = user.username;
    document.getElementById('sidebar-email').textContent = user.email;
}

// ── Events Loading ──────────────────────────────────────────
async function loadEvents() {
    try {
        const events = await api('/events', 'GET');
        if (!Array.isArray(events)) return;
        state.events = events;
        renderAllViews();
    } catch (err) {
        console.error('Failed to load events:', err);
    }
}

async function loadEventDetails(eventId) {
    try {
        const data = await api(`/events/${eventId}`, 'GET');
        if (data.error) return;
        const idx = state.events.findIndex(e => e.id === eventId);
        if (idx !== -1) state.events[idx] = { ...state.events[idx], ...data };
        else state.events.push(data);
        return state.events.find(e => e.id === eventId);
    } catch (err) {
        console.error(err);
    }
}

// ── Navigation ──────────────────────────────────────────────
function showSection(name) {
    state.currentSection = name;
    const sections = ['dashboard', 'my-events', 'invitations'];
    sections.forEach(s => {
        const el = document.getElementById(`section-${s}`);
        if (el) el.classList.toggle('hidden', s !== name);
        const nav = document.getElementById(`nav-${s}`);
        if (nav) nav.classList.toggle('active', s === name);
    });

    const titles = {
        dashboard: ['Dashboard', "Welcome back! Here's what's happening."],
        'my-events': ['My Events', 'Manage your created and joined events'],
        invitations: ['Invitations', 'View and respond to event invitations'],
    };
    document.getElementById('page-title').textContent = titles[name]?.[0] || name;
    document.getElementById('page-subtitle').textContent = titles[name]?.[1] || '';

    if (name === 'my-events') renderEventsList();
    if (name === 'invitations') renderInvitations();
    if (name === 'dashboard') renderDashboard();

    // Close mobile sidebar
    document.getElementById('sidebar').classList.remove('open');
}

function toggleMobileSidebar() {
    document.getElementById('sidebar').classList.toggle('open');
}
function toggleSidebar() {
    document.getElementById('sidebar').classList.toggle('open');
}

// ── Render All Views ────────────────────────────────────────
function renderAllViews() {
    renderDashboard();
    if (state.currentSection === 'my-events') renderEventsList();
    if (state.currentSection === 'invitations') renderInvitations();
    updatePendingBadge();
    updateMyEventsBadge();
}

// ── Dashboard ───────────────────────────────────────────────
function renderDashboard() {
    const { events, user } = state;
    const myCreated = events.filter(e => e.created_by === user?.id);
    const upcoming = events.filter(e => new Date(`${e.date}T${e.time}`) >= new Date());
    const pending = events.filter(e => e.my_status === 'pending' && e.created_by !== user?.id);

    document.getElementById('stat-total-val').textContent = events.length;
    document.getElementById('stat-created-val').textContent = myCreated.length;
    document.getElementById('stat-upcoming-val').textContent = upcoming.length;
    document.getElementById('stat-pending-val').textContent = pending.length;

    const grid = document.getElementById('dashboard-events-grid');
    const empty = document.getElementById('dashboard-empty');
    const recent = [...events].sort((a, b) => new Date(b.created_at) - new Date(a.created_at)).slice(0, 6);

    // Remove existing cards
    grid.querySelectorAll('.event-card').forEach(el => el.remove());

    if (recent.length === 0) {
        empty.classList.remove('hidden');
        return;
    }
    empty.classList.add('hidden');

    recent.forEach(ev => {
        const card = createEventCard(ev);
        grid.appendChild(card);
    });
}

function createEventCard(ev) {
    const div = document.createElement('div');
    div.className = 'event-card';
    div.setAttribute('data-event-id', ev.id);
    div.onclick = () => {
        showSection('my-events');
        selectEvent(ev.id);
    };

    const catIcon = categoryIcon(ev.category);
    const dateStr = formatDate(ev.date);
    const isOwner = ev.created_by === state.user?.id;

    div.innerHTML = `
    <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:.5rem;">
      <div class="event-card-title">${escHtml(ev.title)}</div>
      <span class="event-category-badge cat-${ev.category || 'general'}">${catIcon} ${ucFirst(ev.category || 'general')}</span>
    </div>
    <div class="event-card-meta">
      <div class="event-card-meta-row">📅 <span>${dateStr}</span></div>
      <div class="event-card-meta-row">⏰ <span>${formatTime(ev.time)}</span></div>
      ${ev.location ? `<div class="event-card-meta-row">📍 <span>${escHtml(ev.location)}</span></div>` : ''}
    </div>
    <div class="event-card-footer">
      <div class="creator-chip">
        <div class="creator-dot" style="background:${ev.creator_color || '#6c63ff'}">${(ev.creator_name || 'U')[0].toUpperCase()}</div>
        <span>${isOwner ? 'You' : escHtml(ev.creator_name || '')}</span>
      </div>
      ${ev.participant_count > 0 ? `<span class="participant-count-text">👥 ${ev.participant_count}</span>` : ''}
    </div>
  `;
    return div;
}

// ── Events List ──────────────────────────────────────────────
function renderEventsList() {
    const { events, user, filterCategory, filterQuery } = state;
    let filtered = [...events];

    if (filterCategory !== 'all') {
        filtered = filtered.filter(e => e.category === filterCategory);
    }
    if (filterQuery) {
        const q = filterQuery.toLowerCase();
        filtered = filtered.filter(e =>
            e.title.toLowerCase().includes(q) ||
            (e.description || '').toLowerCase().includes(q) ||
            (e.location || '').toLowerCase().includes(q)
        );
    }

    // Sort by date
    filtered.sort((a, b) => new Date(`${a.date}T${a.time}`) - new Date(`${b.date}T${b.time}`));

    const list = document.getElementById('my-events-list');
    const empty = document.getElementById('my-events-empty');
    list.innerHTML = '';

    if (filtered.length === 0) {
        empty.classList.remove('hidden');
        return;
    }
    empty.classList.add('hidden');

    filtered.forEach(ev => {
        const item = createEventListItem(ev);
        list.appendChild(item);
    });

    // Re-select if needed
    if (state.selectedEventId) {
        const el = list.querySelector(`[data-event-id="${state.selectedEventId}"]`);
        if (el) el.classList.add('selected');
    }
}

function createEventListItem(ev) {
    const div = document.createElement('div');
    div.className = 'event-item';
    div.setAttribute('data-event-id', ev.id);
    if (ev.id === state.selectedEventId) div.classList.add('selected');
    div.onclick = () => selectEvent(ev.id);

    const isOwner = ev.created_by === state.user?.id;
    const catIcon = categoryIcon(ev.category);
    const dateStr = formatDate(ev.date);
    const pc = ev.participant_count || 0;

    let avatarsHtml = '';
    if (ev.participants && ev.participants.length > 0) {
        const shown = ev.participants.slice(0, 4);
        avatarsHtml = `<div class="participant-avatars">` +
            shown.map(p => `<div class="mini-avatar" style="background:${p.avatar_color || '#6c63ff'}" title="${escHtml(p.username)}">${p.username[0].toUpperCase()}</div>`).join('') +
            `</div>`;
    }

    div.innerHTML = `
    <div class="event-item-header">
      <div class="event-item-title">${escHtml(ev.title)}</div>
      <span class="event-category-badge cat-${ev.category || 'general'}">${catIcon}</span>
    </div>
    <div class="event-item-meta">
      <span class="event-meta-item">📅 ${dateStr}</span>
      <span class="event-meta-item">⏰ ${formatTime(ev.time)}</span>
      ${ev.location ? `<span class="event-meta-item">📍 ${escHtml(ev.location)}</span>` : ''}
    </div>
    <div class="event-item-footer">
      <div style="display:flex;align-items:center;gap:.5rem;">
        ${avatarsHtml}
        ${pc > 0 ? `<span class="participant-count-text">${pc} participant${pc !== 1 ? 's' : ''}</span>` : '<span class="participant-count-text">No participants yet</span>'}
      </div>
      ${!isOwner && ev.my_status ? `<span class="status-badge status-${ev.my_status}">${ucFirst(ev.my_status)}</span>` : ''}
      ${isOwner ? `<span style="font-size:.72rem;color:var(--accent);font-weight:600">Owner</span>` : ''}
    </div>
  `;
    return div;
}

async function selectEvent(eventId) {
    state.selectedEventId = eventId;

    // Mark selected
    document.querySelectorAll('.event-item').forEach(el => {
        el.classList.toggle('selected', el.getAttribute('data-event-id') === eventId);
    });

    // Load details if not already loaded
    const ev = state.events.find(e => e.id === eventId);
    if (!ev?.participants) {
        await loadEventDetails(eventId);
    }

    renderDetailPanel(eventId);
}

function renderDetailPanel(eventId) {
    const ev = state.events.find(e => e.id === eventId);
    if (!ev) return;

    const placeholder = document.getElementById('detail-placeholder');
    const content = document.getElementById('detail-content');
    placeholder.classList.add('hidden');
    content.classList.remove('hidden');

    const isOwner = ev.created_by === state.user?.id;
    const dateStr = formatDate(ev.date);
    const participants = ev.participants || [];

    content.innerHTML = `
    <div class="detail-header">
      <div class="detail-header-top">
        <div class="detail-title">${escHtml(ev.title)}</div>
        <div class="detail-actions">
          ${isOwner ? `
            <button class="btn-icon" onclick="openEditEventModal('${ev.id}')" title="Edit">✏️ Edit</button>
            <button class="btn-icon danger" onclick="deleteEvent('${ev.id}')" title="Delete">🗑️</button>
          ` : ''}
        </div>
      </div>
      <div class="detail-meta">
        <div class="detail-meta-row"><span class="detail-meta-icon">📅</span> ${dateStr}</div>
        <div class="detail-meta-row"><span class="detail-meta-icon">⏰</span> ${formatTime(ev.time)}</div>
        ${ev.location ? `<div class="detail-meta-row"><span class="detail-meta-icon">📍</span> ${escHtml(ev.location)}</div>` : ''}
        <div class="detail-meta-row"><span class="detail-meta-icon">📋</span> <span class="event-category-badge cat-${ev.category || 'general'}">${categoryIcon(ev.category)} ${ucFirst(ev.category || 'general')}</span></div>
        <div class="detail-meta-row"><span class="detail-meta-icon">👤</span> Created by ${isOwner ? '<strong>You</strong>' : escHtml(ev.creator_name || '')}</div>
      </div>
    </div>
    ${ev.description ? `<div class="detail-description">${escHtml(ev.description)}</div>` : ''}
    <div class="detail-participants">
      <div class="detail-participants-header">
        <span class="detail-participants-title">Participants (${participants.length})</span>
        ${isOwner ? `<button class="btn-invite" onclick="openInviteModal('${ev.id}', '${escHtml(ev.title)}')">＋ Invite</button>` : ''}
      </div>
      <div class="participants-list" id="participants-list-${ev.id}">
        ${participants.length === 0
            ? `<div class="no-participants">No participants yet${isOwner ? '. Invite someone!' : ''}</div>`
            : participants.map(p => renderParticipantRow(p, isOwner, ev.id)).join('')
        }
      </div>
    </div>
  `;
}

function renderParticipantRow(p, isOwner, eventId) {
    const statusClass = `status-${p.status}`;
    return `
    <div class="participant-row" data-participant-id="${p.id}">
      <div class="participant-avatar" style="background:${p.avatar_color || '#6c63ff'}">${p.username[0].toUpperCase()}</div>
      <div class="participant-info">
        <div class="participant-name">${escHtml(p.username)}</div>
        <div class="participant-email">${escHtml(p.email)}</div>
      </div>
      <span class="status-badge ${statusClass}">${ucFirst(p.status)}</span>
      ${isOwner ? `<button class="participant-remove-btn" onclick="removeParticipant('${p.id}', '${eventId}')" title="Remove">✕</button>` : ''}
    </div>
  `;
}

// ── Invitations ─────────────────────────────────────────────
function renderInvitations() {
    const { events, user } = state;
    const invitations = events.filter(e => e.created_by !== user?.id && e.my_status !== undefined);

    const list = document.getElementById('invitations-list');
    const empty = document.getElementById('invitations-empty');
    list.innerHTML = '';

    if (invitations.length === 0) {
        empty.classList.remove('hidden');
        return;
    }
    empty.classList.add('hidden');

    invitations.forEach(ev => {
        const card = document.createElement('div');
        card.className = 'invitation-card';
        card.setAttribute('data-event-id', ev.id);
        const dateStr = formatDate(ev.date);
        const isPending = ev.my_status === 'pending';

        // Find participant record for current user
        const myPart = ev.participants?.find(p => p.user_id === user.id);
        const partId = myPart?.id;

        card.innerHTML = `
      <div class="invitation-icon">${categoryIcon(ev.category)}</div>
      <div class="invitation-info">
        <div class="invitation-title">${escHtml(ev.title)}</div>
        <div class="invitation-meta">
          <span>📅 ${dateStr}</span>
          <span>⏰ ${formatTime(ev.time)}</span>
          ${ev.location ? `<span>📍 ${escHtml(ev.location)}</span>` : ''}
          <span>👤 By ${escHtml(ev.creator_name || '')}</span>
        </div>
      </div>
      <div class="invitation-actions" data-participant-id="${partId || ''}">
        ${isPending && partId ? `
          <button class="btn-accept" onclick="respondInvitation('${partId}', '${ev.id}', 'accepted')">✓ Accept</button>
          <button class="btn-reject" onclick="respondInvitation('${partId}', '${ev.id}', 'rejected')">✗ Decline</button>
        ` : `<span class="status-badge status-${ev.my_status}">${ucFirst(ev.my_status || '')}</span>`}
      </div>
    `;
        list.appendChild(card);
    });
}

async function respondInvitation(participantId, eventId, status) {
    if (!participantId) {
        // Load event details first to get participant ID
        await loadEventDetails(eventId);
        const ev = state.events.find(e => e.id === eventId);
        const part = ev?.participants?.find(p => p.user_id === state.user.id);
        if (!part) return showToast('Could not find participation record', 'error');
        participantId = part.id;
    }
    try {
        const res = await api(`/participants/${participantId}/status`, 'PUT', { status });
        if (res.error) throw new Error(res.error);

        // Update local state
        const ev = state.events.find(e => e.id === eventId);
        if (ev) {
            ev.my_status = status;
            if (ev.participants) {
                const p = ev.participants.find(p => p.id === participantId);
                if (p) p.status = status;
            }
        }
        renderInvitations();
        renderAllViews();
        showToast(status === 'accepted' ? '✅ Invitation accepted!' : '❌ Invitation declined', status === 'accepted' ? 'success' : 'warning');
    } catch (err) {
        showToast(err.message, 'error');
    }
}

// ── Event CRUD ───────────────────────────────────────────────
function openCreateEventModal() {
    state.editingEventId = null;
    document.getElementById('modal-title').textContent = 'Create New Event';
    document.getElementById('event-submit-btn').querySelector('.btn-text').textContent = 'Create Event';
    document.getElementById('event-form').reset();
    document.getElementById('event-form-error').classList.add('hidden');
    document.getElementById('event-modal-overlay').classList.remove('hidden');
}

function openEditEventModal(eventId) {
    const ev = state.events.find(e => e.id === eventId);
    if (!ev) return;
    state.editingEventId = eventId;
    document.getElementById('modal-title').textContent = 'Edit Event';
    document.getElementById('event-submit-btn').querySelector('.btn-text').textContent = 'Save Changes';
    document.getElementById('ev-title').value = ev.title;
    document.getElementById('ev-description').value = ev.description || '';
    document.getElementById('ev-date').value = ev.date;
    document.getElementById('ev-time').value = ev.time;
    document.getElementById('ev-location').value = ev.location || '';
    document.getElementById('ev-category').value = ev.category || 'general';
    document.getElementById('event-form-error').classList.add('hidden');
    document.getElementById('event-modal-overlay').classList.remove('hidden');
}

function closeEventModal() {
    document.getElementById('event-modal-overlay').classList.add('hidden');
    state.editingEventId = null;
}

async function handleEventSubmit(e) {
    e.preventDefault();
    const btn = document.getElementById('event-submit-btn');
    const errEl = document.getElementById('event-form-error');
    setLoading(btn, true);
    errEl.classList.add('hidden');

    const data = {
        title: document.getElementById('ev-title').value.trim(),
        description: document.getElementById('ev-description').value.trim(),
        date: document.getElementById('ev-date').value,
        time: document.getElementById('ev-time').value,
        location: document.getElementById('ev-location').value.trim(),
        category: document.getElementById('ev-category').value,
    };

    try {
        let res;
        if (state.editingEventId) {
            res = await api(`/events/${state.editingEventId}`, 'PUT', data);
        } else {
            res = await api('/events', 'POST', data);
        }
        if (res.error) throw new Error(res.error);

        if (!state.editingEventId) {
            // Add to local state immediately
            const idx = state.events.findIndex(e => e.id === res.id);
            if (idx === -1) state.events.unshift(res);
        }

        closeEventModal();
        renderAllViews();
        showToast(state.editingEventId ? '✅ Event updated!' : '🎉 Event created!', 'success');

        if (!state.editingEventId) {
            showSection('my-events');
            setTimeout(() => selectEvent(res.id), 100);
        }
    } catch (err) {
        errEl.textContent = err.message;
        errEl.classList.remove('hidden');
    } finally {
        setLoading(btn, false);
    }
}

async function deleteEvent(eventId) {
    if (!confirm('Are you sure you want to delete this event? This cannot be undone.')) return;
    try {
        const res = await api(`/events/${eventId}`, 'DELETE');
        if (res.error) throw new Error(res.error);
        state.events = state.events.filter(e => e.id !== eventId);
        if (state.selectedEventId === eventId) {
            state.selectedEventId = null;
            document.getElementById('detail-placeholder').classList.remove('hidden');
            document.getElementById('detail-content').classList.add('hidden');
        }
        renderAllViews();
        showToast('🗑️ Event deleted', 'warning');
    } catch (err) {
        showToast(err.message, 'error');
    }
}

// ── Participant Management ───────────────────────────────────
function openInviteModal(eventId, eventTitle) {
    state.currentInviteEventId = eventId;
    document.getElementById('invite-event-name').textContent = `📅 ${eventTitle}`;
    document.getElementById('user-search-input').value = '';
    document.getElementById('user-search-results').innerHTML = '';
    document.getElementById('invite-success').classList.add('hidden');
    document.getElementById('invite-error').classList.add('hidden');
    document.getElementById('invite-modal-overlay').classList.remove('hidden');
}

function closeInviteModal() {
    document.getElementById('invite-modal-overlay').classList.add('hidden');
    state.currentInviteEventId = null;
}

function searchUsers(query) {
    clearTimeout(state.searchDebounceTimer);
    const resultsEl = document.getElementById('user-search-results');

    if (!query || query.length < 1) {
        resultsEl.innerHTML = '';
        return;
    }

    state.searchDebounceTimer = setTimeout(async () => {
        try {
            const users = await api(`/users/search?q=${encodeURIComponent(query)}&eventId=${state.currentInviteEventId}`, 'GET');
            resultsEl.innerHTML = '';
            if (!Array.isArray(users) || users.length === 0) {
                resultsEl.innerHTML = '<div style="text-align:center;padding:1rem;color:var(--text-muted);font-size:.85rem">No matching users found</div>';
                return;
            }
            users.forEach(u => {
                const div = document.createElement('div');
                div.className = 'user-search-item';
                div.innerHTML = `
          <div class="participant-avatar" style="background:${u.avatar_color || '#6c63ff'};width:34px;height:34px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-size:.8rem;font-weight:700;color:white;flex-shrink:0">${u.username[0].toUpperCase()}</div>
          <div style="flex:1;min-width:0">
            <div class="user-search-username">${escHtml(u.username)}</div>
            <div class="user-search-email">${escHtml(u.email)}</div>
          </div>
          <button class="user-search-invite-btn" onclick="inviteUser('${u.id}', this)">+ Invite</button>
        `;
                resultsEl.appendChild(div);
            });
        } catch (err) {
            console.error(err);
        }
    }, 300);
}

async function inviteUser(userId, btnEl) {
    btnEl.textContent = '...';
    btnEl.disabled = true;
    try {
        const res = await api('/participants/invite', 'POST', {
            eventId: state.currentInviteEventId,
            userId,
        });
        if (res.error) throw new Error(res.error);

        // Update local event
        const ev = state.events.find(e => e.id === state.currentInviteEventId);
        if (ev) {
            if (!ev.participants) ev.participants = [];
            // Only add if not already there (prevents duplication with socket)
            if (!ev.participants.find(p => p.id === res.id)) {
                ev.participants.push(res);
                ev.participant_count = ev.participants.length;
            }
        }

        btnEl.textContent = '✓ Invited';
        btnEl.style.color = 'var(--accent-green)';
        btnEl.disabled = true;

        if (state.selectedEventId === state.currentInviteEventId) {
            renderDetailPanel(state.currentInviteEventId);
        }
        renderAllViews();
        showToast(`✅ Invitation sent!`, 'success');
    } catch (err) {
        btnEl.textContent = '+ Invite';
        btnEl.disabled = false;
        document.getElementById('invite-error').textContent = err.message;
        document.getElementById('invite-error').classList.remove('hidden');
    }
}

async function removeParticipant(participantId, eventId) {
    if (!confirm('Remove this participant from the event?')) return;
    try {
        const res = await api(`/participants/${participantId}`, 'DELETE');
        if (res.error) throw new Error(res.error);

        const ev = state.events.find(e => e.id === eventId);
        if (ev && ev.participants) {
            ev.participants = ev.participants.filter(p => p.id !== participantId);
            ev.participant_count = Math.max(0, (ev.participant_count || 1) - 1);
        }
        renderDetailPanel(eventId);
        renderAllViews();
        showToast('Participant removed', 'warning');
    } catch (err) {
        showToast(err.message, 'error');
    }
}

// ── Filters ─────────────────────────────────────────────────
function filterByCategory(cat, chipEl) {
    state.filterCategory = cat;
    document.querySelectorAll('#filter-chips .chip').forEach(c => c.classList.remove('active'));
    chipEl.classList.add('active');
    renderEventsList();
}

function filterEvents(query) {
    state.filterQuery = query;
    renderEventsList();
}

// ── Badges ───────────────────────────────────────────────────
function updatePendingBadge() {
    const { events, user } = state;
    const count = events.filter(e => e.my_status === 'pending' && e.created_by !== user?.id).length;
    const badge = document.getElementById('inv-badge');
    badge.textContent = count;
    badge.style.display = count > 0 ? '' : 'none';
}

function updateMyEventsBadge() {
    const { events, user } = state;
    const count = events.length;
    const badge = document.getElementById('my-events-badge');
    badge.textContent = count;
    badge.style.display = count > 0 ? '' : 'none';
}

// ── Modal Helpers ────────────────────────────────────────────
function closeModalOnOverlay(e) {
    if (e.target === e.currentTarget) {
        closeEventModal();
        closeInviteModal();
    }
}

// ── Toast Notifications ───────────────────────────────────────
function showToast(message, type = 'info') {
    const icons = { success: '✅', error: '❌', warning: '⚠️', info: 'ℹ️' };
    const container = document.getElementById('toast-container');
    const toast = document.createElement('div');
    toast.className = `toast ${type}`;
    toast.innerHTML = `<span class="toast-icon">${icons[type] || 'ℹ️'}</span>${escHtml(message)}`;
    container.appendChild(toast);

    setTimeout(() => {
        toast.classList.add('removing');
        setTimeout(() => toast.remove(), 350);
    }, 3500);
}

let liveNotifTimer = null;
function showLiveNotification(message) {
    const el = document.getElementById('live-notification');
    const txt = document.getElementById('live-notif-text');
    txt.textContent = message;
    el.classList.remove('hidden', 'fade-out');

    clearTimeout(liveNotifTimer);
    liveNotifTimer = setTimeout(() => {
        el.classList.add('fade-out');
        setTimeout(() => el.classList.add('hidden'), 400);
    }, 4000);
}

// ── UI Helpers ───────────────────────────────────────────────
function setLoading(btn, loading) {
    const text = btn.querySelector('.btn-text');
    const loader = btn.querySelector('.btn-loader');
    if (loading) {
        text?.classList.add('hidden');
        loader?.classList.remove('hidden');
        btn.disabled = true;
    } else {
        text?.classList.remove('hidden');
        loader?.classList.add('hidden');
        btn.disabled = false;
    }
}

function escHtml(str) {
    if (!str) return '';
    return String(str).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function ucFirst(str) {
    if (!str) return '';
    return str.charAt(0).toUpperCase() + str.slice(1);
}

function formatDate(dateStr) {
    if (!dateStr) return '';
    try {
        const d = new Date(dateStr + 'T00:00:00');
        return d.toLocaleDateString('en-US', { weekday: 'short', year: 'numeric', month: 'short', day: 'numeric' });
    } catch { return dateStr; }
}

function formatTime(timeStr) {
    if (!timeStr) return '';
    try {
        const [h, m] = timeStr.split(':');
        const d = new Date();
        d.setHours(+h, +m);
        return d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true });
    } catch { return timeStr; }
}

function categoryIcon(cat) {
    const icons = { general: '📋', academic: '🎓', corporate: '💼', social: '🎉', workshop: '🔧' };
    return icons[cat] || '📋';
}

// ── API Helper ───────────────────────────────────────────────
async function api(path, method = 'GET', body = null) {
    const opts = {
        method,
        headers: { 'Content-Type': 'application/json' },
    };
    if (state.token) opts.headers['Authorization'] = `Bearer ${state.token}`;
    if (body) opts.body = JSON.stringify(body);

    try {
        const res = await fetch(`/api${path}`, opts);
        const data = await res.json();
        if (res.status === 401) {
            handleLogout();
            return { error: 'Session expired. Please log in again.' };
        }
        return data;
    } catch (err) {
        console.error('API error:', err);
        return { error: 'Network error. Please try again.' };
    }
}
