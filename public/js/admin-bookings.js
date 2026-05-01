// ── BOOKINGS TABLE ────────────────────────────────────────────────────────────
let bookingPage = 1;
const BPP = 10;

async function autoExpirePendingBookings() {
  const bk = await ABHC_DB.getBookings();
  const now = Date.now();
  let expiredCount = 0;
  for (let b of bk) {
    if (b.status === 'pending') {
      // Expire if today is the check in date (we'll give them until noon on check-in day)
      const ciDate = new Date(b.check_in || b.checkIn).setHours(12, 0, 0, 0);
      if (now > ciDate) {
        await ABHC_DB.updateBooking(b.id, { status: 'cancelled' });
        expiredCount++;
      }
    }
  }
  return expiredCount > 0;
}

async function renderBookings() {
  const rf = document.getElementById('roomFilter');
  if (rf.options.length <= 1) {
    const rooms = await ABHC_DB.getRooms();
    rooms.forEach(r => {
      const o = document.createElement('option');
      o.value = r.id; o.textContent = r.name; rf.appendChild(o);
    });
  }

  if (await autoExpirePendingBookings()) {
    toast('Expired pending bookings were automatically cancelled.', 'info');
  }
  renderBookingsTable();
}

async function renderBookingsTable() {
  const q = (document.getElementById('bookingSearch').value || '').toLowerCase();
  const sf = document.getElementById('statusFilter').value;
  const rf = document.getElementById('roomFilter').value;
  const fo = document.getElementById('flaggedOnly').checked;
  let bk = await ABHC_DB.getBookings();

  if (q) bk = bk.filter(b => (b.ref || '').toLowerCase().includes(q) || (b.guest_name || b.guestName || '').toLowerCase().includes(q) || (b.guest_email || b.guestEmail || '').toLowerCase().includes(q) || (b.room_name || b.roomName || '').toLowerCase().includes(q));
  if (sf) bk = bk.filter(b => b.status === sf);
  if (rf) bk = bk.filter(b => (b.room_id || b.roomId) === rf);
  if (fo) bk = bk.filter(b => b.flagged);
  bk.sort((a, b) => new Date(b.created_at || b.createdAt || 0) - new Date(a.created_at || a.createdAt || 0));

  const total = bk.length;
  const pages = Math.ceil(total / BPP) || 1;
  bookingPage = Math.min(bookingPage, pages);
  const slice = bk.slice((bookingPage - 1) * BPP, bookingPage * BPP);

  document.getElementById('bookingsTbody').innerHTML = slice.map(b => {
    const name = b.guest_name || b.guestName || '—';
    const email = b.guest_email || b.guestEmail || '';
    const room = b.room_name || b.roomName || b.room_id || b.roomId || '—';
    const ci = b.check_in || b.checkIn;
    const co = b.check_out || b.checkOut;
    const ciTime = b.check_in_time || b.checkInTime || '14:00';
    const coTime = b.check_out_time || b.checkOutTime || ((b.stay_type || b.stayType) === '12hr' ? '02:00' : '12:00');
    const rc = b.repair_cost || b.repairCost || 0;
    const reqStr = b.special_req || b.specialReq || '';
    const unitMatch = reqStr.match(/\[Preferred Unit:\s*(.*?)\]/);
    const unit = unitMatch ? unitMatch[1] : '—';
    return `<tr class="${b.flagged ? 'flagged-row' : ''}">
      <td><span style="font-family:monospace;font-size:0.78rem;color:var(--aqua-deep);">${b.ref || '—'}</span></td>
      <td>
        <div style="font-size:0.82rem;font-weight:500;">${new Date(b.created_at || b.createdAt).toLocaleDateString('en-PH', { timeZone: 'Asia/Manila', month: 'short', day: 'numeric', year: 'numeric' })}</div>
        <div style="font-size:0.72rem;color:var(--text-muted);">${new Date(b.created_at || b.createdAt).toLocaleTimeString('en-PH', { timeZone: 'Asia/Manila', hour: '2-digit', minute: '2-digit' })}</div>
      </td>
      <td>
        <div style="font-weight:500;">${name}</div>
        <div style="font-size:0.75rem;color:var(--text-muted);">${email}</div>
        ${b.flagged ? '<span class="badge badge-flagged">🚩 Flagged</span>' : ''}
      </td>
      <td>${room}</td>
      <td><span style="font-family:monospace;font-size:0.82rem;font-weight:600;color:var(--aqua-deep);">${unit}</span></td>
      <td><div>${fmt(ci)}</div><div style="font-size:0.72rem;color:var(--text-muted);">${ciTime}</div></td>
      <td><div>${fmt(co)}</div><div style="font-size:0.72rem;color:var(--text-muted);">${coTime}</div></td>
      <td style="text-align:center;">${b.stay_type === '12hr' || b.stayType === '12hr' ? '🌙 12hr' : (b.nights || 0) + ' day' + (b.nights > 1 ? 's' : '')}</td>
      <td><strong>${fmtMoney(b.total)}</strong>${rc ? `<div style="font-size:0.72rem;color:var(--danger);">Repair: ${fmtMoney(rc)}</div>` : ''}</td>
      
      <td>
        <span class="badge badge-${b.status || 'confirmed'}">${(b.status || 'confirmed').charAt(0).toUpperCase() + (b.status || 'confirmed').slice(1)}</span>
      </td>
      <td>
        ${b.created_by_staff
        ? `<div style="font-size:0.82rem;color:var(--sunset);font-weight:500;">Internal: ${b.created_by_staff}</div>`
        : `<div style="font-size:0.82rem;color:var(--aqua-deep);font-weight:500;">Guest</div>`}
      </td>

      <td style="max-width:160px;"><div style="font-size:0.78rem;color:var(--text-muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${b.notes || '—'}</div></td>
      <td>
        <div style="display:flex;gap:0.3rem;flex-wrap:wrap;">
          <button class="btn btn-ghost btn-xs"   onclick="viewBooking('${b.id}')">👁</button>
          <button class="btn btn-primary btn-xs" onclick="editBooking('${b.id}')">✏️</button>
          <button class="btn btn-${b.flagged ? 'ghost' : 'danger'} btn-xs" onclick="toggleFlag('${b.id}')">${b.flagged ? '🏳' : '🚩'}</button>
          ${_currentStaffRole === 'master' ? `<button class="btn btn-danger btn-xs" onclick="deleteBooking('${b.id}')">🗑</button>` : ''}
        </div>
      </td>
    </tr>`;
  }).join('') || '<tr><td colspan="13" style="text-align:center;color:var(--text-muted);padding:2rem;">No bookings found.</td></tr>';

  // Pagination
  const pag = document.getElementById('bookingsPag');
  pag.innerHTML = '';
  for (let i = 1; i <= pages; i++) {
    const btn = document.createElement('button');
    btn.className = 'page-btn' + (i === bookingPage ? ' active' : '');
    btn.textContent = i;
    btn.onclick = () => { bookingPage = i; renderBookingsTable(); };
    pag.appendChild(btn);
  }
  const info = document.createElement('span');
  info.className = 'page-info';
  info.textContent = `${total} booking${total !== 1 ? 's' : ''}`;
  pag.appendChild(info);
}

async function viewBooking(id) {
  const bk = await ABHC_DB.getBookings();
  const b = bk.find(b => b.id === id);
  if (!b) return;
  const name = b.guest_name || b.guestName;
  const email = b.guest_email || b.guestEmail || '—';
  const phone = b.guest_phone || b.guestPhone || '—';
  const room = b.room_name || b.roomName;
  const ci = b.check_in || b.checkIn;
  const co = b.check_out || b.checkOut;
  const rc = b.repair_cost || b.repairCost || 0;
  const req = b.special_req || b.specialReq || '';
  const unitMatch = req.match(/\[Preferred Unit:\s*(.*?)\]/);
  const preferredUnit = unitMatch ? unitMatch[1] : '';
  const cleanReq = req.replace(/\[Preferred Unit:\s*.*?\](\s*-\s*)?/, '').trim();

  // Generate Internal Notes Timeline (Locked to Manila Time)
  const notes = b.internal_notes || [];
  const notesHtml = notes.map(n => {
    const d = new Date(n.date);
    const dateStr = d.toLocaleDateString('en-PH', { timeZone: 'Asia/Manila', year: 'numeric', month: 'short', day: 'numeric' });
    const timeStr = d.toLocaleTimeString('en-PH', { timeZone: 'Asia/Manila', hour: '2-digit', minute: '2-digit' });

    return `
    <div style="background:var(--bg); border:1px solid var(--sand-mid); border-radius:8px; padding:0.8rem; margin-bottom:0.5rem;">
      <div style="display:flex; justify-content:space-between; font-size:0.75rem; color:var(--text-muted); margin-bottom:0.4rem;">
        <span style="font-weight:600; color:var(--text-main);">👤 ${n.staff}</span>
        <span>${dateStr} at ${timeStr}</span>
      </div>
      <div style="font-size:0.85rem;">${n.text}</div>
    </div>
  `}).join('');

  document.getElementById('bookingDetailContent').innerHTML = `
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:1.2rem;margin-bottom:1rem;">
      <div><div class="stat-label" style="font-size:0.72rem;">Reference</div><div style="font-family:monospace;font-size:1rem;color:var(--aqua-deep);font-weight:600;">${b.ref}</div></div>
      <div><div class="stat-label" style="font-size:0.72rem;">Status</div><span class="badge badge-${b.status}">${b.status}</span>${b.flagged ? '&nbsp;<span class="badge badge-flagged">🚩 Flagged</span>' : ''}</div>
    </div>
    <div style="background:var(--sand);border-radius:12px;padding:1rem;margin-bottom:1rem;">
      <div class="rev-line"><span style="color:var(--text-muted);">Guest</span><span><strong>${name}</strong></span></div>
      <div class="rev-line"><span style="color:var(--text-muted);">Booked By</span><span style="color:var(--sunset);font-weight:500;">${b.created_by_staff ? `👤 ${b.created_by_staff} (Staff)` : '🌐 Guest (Online)'}</span></div>
      <div class="rev-line"><span style="color:var(--text-muted);">Email</span><span>${email}</span></div>
      <div class="rev-line"><span style="color:var(--text-muted);">Phone</span><span>${phone}</span></div>
      <div class="rev-line"><span style="color:var(--text-muted);">Room</span><span>${room}</span></div>
      ${preferredUnit ? `<div class="rev-line"><span style="color:var(--text-muted);">Unit</span><span style="font-weight:600;color:var(--aqua-deep);">${preferredUnit}</span></div>` : ''}
      <div class="rev-line"><span style="color:var(--text-muted);">Check-in</span><span>${fmt(ci)}</span></div>
      <div class="rev-line"><span style="color:var(--text-muted);">Check-out</span><span>${fmt(co)}</span></div>
      <div class="rev-line"><span style="color:var(--text-muted);">Nights</span><span>${b.nights}</span></div>
      <div class="rev-line"><span style="color:var(--text-muted);">Subtotal</span><span>${fmtMoney(b.subtotal)}</span></div>
      <div class="rev-line"><span style="color:var(--text-muted);">Tax (12%)</span><span>${fmtMoney(b.tax)}</span></div>
      ${rc ? `<div class="rev-line"><span style="color:var(--danger);">Repair Cost</span><span class="rev-neg">− ${fmtMoney(rc)}</span></div>` : ''}
      <div class="rev-line"><span><strong>Total</strong></span><span style="color:var(--aqua-deep);font-weight:600;">${fmtMoney(b.total)}</span></div>
    </div>
    ${cleanReq ? `<div style="margin-bottom:0.8rem;"><div style="font-size:0.72rem;color:var(--text-muted);text-transform:uppercase;letter-spacing:0.08em;margin-bottom:0.3rem;">Special Requests</div><div style="font-size:0.85rem;">${cleanReq}</div></div>` : ''}
    ${b.notes ? `<div><div style="font-size:0.72rem;color:var(--text-muted);text-transform:uppercase;letter-spacing:0.08em;margin-bottom:0.3rem;">Admin Notes</div><div style="font-size:0.85rem;background:var(--aqua-light);padding:0.8rem;border-radius:8px;">${b.notes}</div></div>` : ''}
    
    <div style="margin-top: 2rem; border-top: 1px solid var(--sand-mid); padding-top: 1.5rem;">
      <h4 style="font-size: 1rem; margin-bottom: 1rem;">Internal Staff Notes</h4>
      
      <div style="max-height: 200px; overflow-y: auto; margin-bottom: 1rem; padding-right: 0.5rem;">
        ${notesHtml || '<div style="font-size:0.85rem; color:var(--text-muted); font-style:italic;">No internal notes for this booking yet.</div>'}
      </div>
      
      <div style="display:flex; flex-direction:column; gap:0.5rem;">
        <textarea id="newNote_${b.id}" rows="2" placeholder="Add a new internal note (e.g. 'Guest paid 50% downpayment')" style="padding:0.6rem; border-radius:8px; border:1px solid var(--sand-mid); font-family:inherit; font-size:0.85rem; resize:vertical;"></textarea>
        <button class="btn btn-primary btn-sm" id="btnNote_${b.id}" style="align-self:flex-end;" onclick="submitInternalNote('${b.id}')">+ Save Note</button>
      </div>
    </div>
  `;
  document.getElementById('editFromDetailBtn').onclick = () => { closeModal('bookingDetailModal'); editBooking(id); };
  openModal('bookingDetailModal');
}

async function deleteBooking(id) {
  if (_currentStaffRole !== 'master') {
    toast('Access Denied: Only the Master Admin can delete booking records.', 'error');
    return;
  }

  // Fetch the booking details for the log
  const bk = await ABHC_DB.getBookings();
  const b = bk.find(x => x.id === id);
  const bRef = b ? (b.ref || id) : id;

  // Show the auth modal for deletion
  showAuthModal({
    title: 'Permanently Delete Record',
    desc: `You are about to permanently delete booking <strong>${bRef}</strong>. This action cannot be undone.`,
    action: 'delete',
    bookingId: id,
    bookingRef: bRef,
  });
}

async function toggleFlag(id) {
  const bk = await ABHC_DB.getBookings();
  const b = bk.find(b => b.id === id);
  if (!b) return;
  const newFlagged = !b.flagged;
  await ABHC_DB.updateBooking(id, { flagged: newFlagged });
  toast(newFlagged ? 'Booking flagged 🚩' : 'Flag removed.', newFlagged ? 'warning' : 'success');
  await logSystemAction(`${newFlagged ? 'flagged' : 'removed the flag from'} guest booking Ref: ${b.ref}`);
  renderBookingsTable();
}

// ── BOOKING MODAL ─────────────────────────────────────────────────────────────
let _currentStayType = '12hr';
let _allRooms = []; // Global cache so the dropdown can read room data easily

function setStayType(type) {
  _currentStayType = type;
  document.getElementById('stayBtn12').classList.toggle('active', type === '12hr');
  document.getElementById('stayBtn24').classList.toggle('active', type === '24hr');
  document.getElementById('stayFields12').style.display = type === '12hr' ? '' : 'none';
  document.getElementById('stayFields24').style.display = type === '24hr' ? '' : 'none';
  calcBTotal();
}

async function populateRoomSelect(selected) {
  _allRooms = await ABHC_DB.getRooms();
  document.getElementById('bRoom').innerHTML = _allRooms.filter(r => r.active)
    .map(r => `<option value="${r.id}" data-p12="${r.price12h}" data-p24="${r.price24h}" ${r.id === selected ? 'selected' : ''}>${r.name} — ₱${r.price12h}/12h | ₱${r.price24h}/24h</option>`).join('');

  // Inject the Unit/Quantity container if it doesn't exist
  if (!document.getElementById('bUnitContainer')) {
    const container = document.createElement('div');
    container.id = 'bUnitContainer';
    container.style.marginTop = '1rem';
    document.getElementById('bRoom').parentNode.appendChild(container);
  }
  renderUnitDropdown();
}

// Ensure the dropdown updates when the room changes
document.getElementById('bRoom').addEventListener('change', () => {
  renderUnitDropdown();
  calcBTotal();
});

// Dynamically generate the Unit ID and Quantity picker
async function renderUnitDropdown() {
  const rid = document.getElementById('bRoom').value;
  const room = _allRooms.find(r => r.id === rid);
  const container = document.getElementById('bUnitContainer');

  if (room) {
    let availableUnits = room.unitIds ? [...room.unitIds] : [];

    // Determine the currently selected dates
    let checkIn, checkOut;
    if (_currentStayType === '12hr') {
      checkIn = document.getElementById('bCheckIn12').value;
      checkOut = checkIn;
    } else {
      checkIn = document.getElementById('bCheckIn24').value;
      checkOut = document.getElementById('bCheckOut24').value;
    }

    // Filter booked units if dates are valid
    if (checkIn && checkOut && availableUnits.length > 0) {
      const ciDate = new Date(checkIn).setHours(0, 0, 0, 0);
      let coDate = new Date(checkOut).setHours(0, 0, 0, 0);
      if (ciDate === coDate) coDate += 86400000; // Force 1 day delta for 12hr overlaps

      const allBookings = await ABHC_DB.getBookings();
      const editId = document.getElementById('editBookingId').value;

      const overlappingBookings = allBookings.filter(b => {
        if (b.status === 'cancelled' || (b.roomId || b.room_id) !== room.id) return false;
        if (editId && b.id === editId) return false; // Ignore itself when editing

        const bCi = new Date(b.checkIn || b.check_in).setHours(0, 0, 0, 0);
        const bCo = new Date(b.checkOut || b.check_out).setHours(0, 0, 0, 0);
        if (_currentStayType === '12hr') {
          return (ciDate >= bCi && ciDate <= bCo);
        }
        return (ciDate < bCo && coDate > bCi);
      });

      // Calculate max overlapping quantity manually
      let maxOverlapQty = 0;
      let d = new Date(ciDate);
      const endD = new Date(coDate);
      while (d < endD) {
        let qtyOnDay = 0;
        overlappingBookings.forEach(b => {
          const bCi = new Date(b.checkIn || b.check_in).setHours(0, 0, 0, 0);
          const bCo = new Date(b.checkOut || b.check_out).setHours(0, 0, 0, 0);
          if (d.getTime() >= bCi && d.getTime() < bCo) {
            qtyOnDay += (b.roomQuantity || b.room_quantity || 1);
          }
        });
        if (qtyOnDay > maxOverlapQty) maxOverlapQty = qtyOnDay;
        d.setDate(d.getDate() + 1);
      }

      const trueAvail = Math.max(0, (room.quantity || 1) - maxOverlapQty);

      overlappingBookings.forEach(b => {
        const reqStr = b.specialReq || b.special_req || '';
        const match = reqStr.match(/\[Preferred Unit:\s*(.*?)\]/);
        if (match) {
          const u = match[1];
          availableUnits = availableUnits.filter(availUnit => availUnit !== u);
        }
      });

      // Trim generic unassigned bookings so the dropdown options equal actual physical availability
      if (availableUnits.length > trueAvail) {
        availableUnits = availableUnits.slice(0, trueAvail);
      }
    }

    let unitHtml = '';
    if (availableUnits.length > 0) {
      const options = availableUnits.map(u => `<option value="${u}">${u}</option>`).join('');
      unitHtml = `
        <div style="flex:1;">
          <label style="font-size:0.75rem;color:var(--text-muted);display:block;margin-bottom:0.3rem;text-transform:uppercase;letter-spacing:0.04em;font-weight:500;">Unit Preference (Optional)</label>
          <select id="bUnit" style="width:100%;padding:0.65rem 0.9rem;border:1.5px solid var(--sand-mid);border-radius:8px;outline:none;font-family:var(--font-sans);">
            <option value="">Any available</option>
            ${options}
          </select>
        </div>
      `;
    }

    const maxQty = room.quantity || 1;
    const qtyHtml = `
      <div style="flex:0 0 100px;">
        <label style="font-size:0.75rem;color:var(--text-muted);display:block;margin-bottom:0.3rem;text-transform:uppercase;letter-spacing:0.04em;font-weight:500;">Quantity</label>
        <input type="number" id="bQty" value="1" min="1" max="${maxQty}" onchange="calcBTotal()" style="width:100%;padding:0.65rem 0.9rem;border:1.5px solid var(--sand-mid);border-radius:8px;outline:none;font-family:var(--font-sans);">
      </div>
    `;

    container.innerHTML = `<div style="display:flex; gap:1rem; align-items:flex-end;">${unitHtml}${qtyHtml}</div>`;
    container.style.display = 'block';
  } else {
    container.innerHTML = '';
    container.style.display = 'none';
  }
}

async function openBookingModal() {
  document.getElementById('bookingModalTitle').textContent = 'New Booking';
  document.getElementById('editBookingId').value = '';
  ['bFname', 'bLname', 'bEmail', 'bPhone', 'bReq', 'bNotes'].forEach(id => document.getElementById(id).value = '');
  document.getElementById('bCheckIn12').value = '';
  document.getElementById('bCheckInTime').value = '14:00';
  document.getElementById('bCheckIn24').value = '';
  document.getElementById('bCheckOut24').value = '';
  document.getElementById('bStatus').disabled = false;
  document.getElementById('bStatus').value = 'confirmed';
  document.getElementById('cancelBookingBtn').style.display = 'none';
  document.getElementById('bTotalPreview').innerHTML = '';
  setStayType('12hr');
  await populateRoomSelect('');
  openModal('bookingModal');
}
document.querySelector('[onclick="openModal(\'bookingModal\')"]').onclick = () => openBookingModal();

function calcBTotal() {
  const rid = document.getElementById('bRoom').value;
  if (!rid) { document.getElementById('bTotalPreview').innerHTML = ''; return; }

  const opt = document.getElementById('bRoom').selectedOptions[0];
  if (!opt) return;

  const pricePer12 = parseInt(opt.dataset.p12) || 0;
  const pricePer24 = parseInt(opt.dataset.p24) || 0;

  // Fetch the active quantity input
  const qtyInput = document.getElementById('bQty');
  const qty = qtyInput ? parseInt(qtyInput.value) || 1 : 1;

  let durationLabel = '', totalBase = 0, rateLabel = '';

  if (_currentStayType === '12hr') {
    const ci = document.getElementById('bCheckIn12').value;
    if (!ci) { document.getElementById('bTotalPreview').innerHTML = ''; return; }
    durationLabel = '12-Hour Stay';
    rateLabel = `${fmtMoney(pricePer12)} / 12h`;
    totalBase = pricePer12 * qty;
  } else {
    const ci = document.getElementById('bCheckIn24').value;
    const co = document.getElementById('bCheckOut24').value;
    if (!ci || !co) { document.getElementById('bTotalPreview').innerHTML = ''; return; }

    const d1 = new Date(ci);
    const d2 = new Date(co);
    let days = Math.round((d2 - d1) / (1000 * 60 * 60 * 24));
    if (days < 1) days = 1;

    durationLabel = `${days} Day${days > 1 ? 's' : ''}`;
    rateLabel = `${fmtMoney(pricePer24)} / 24h`;
    totalBase = (pricePer24 * days) * qty;
  }

  const tax = Math.round(totalBase - totalBase / 1.12);
  const total = totalBase;

  document.getElementById('bTotalPreview').innerHTML = `
    <div class="rev-line"><span>Stay Type</span><span>${_currentStayType === '12hr' ? '🌙 12-Hour' : '☀️ 24-Hour'}</span></div>
    <div class="rev-line"><span>Quantity</span><span>${qty}x Rooms</span></div>
    <div class="rev-line"><span>Duration</span><span>${durationLabel}</span></div>
    <div class="rev-line"><span>Room Rate</span><span>${rateLabel}</span></div>
    <div class="rev-line"><span>VAT (12% Included)</span><span>${fmtMoney(tax)}</span></div>
    <div class="rev-line"><span><strong>Total (Tax Inclusive)</strong></span><span style="color:var(--aqua-deep);"><strong>${fmtMoney(total)}</strong></span></div>`;
}

async function saveBooking() {
  const fn = document.getElementById('bFname').value.trim();
  const ln = document.getElementById('bLname').value.trim();
  const em = document.getElementById('bEmail').value.trim();
  const ph = document.getElementById('bPhone').value.trim();
  const rid = document.getElementById('bRoom').value;
  const status = document.getElementById('bStatus').value;
  const editId = document.getElementById('editBookingId').value;
  const stayType = _currentStayType;
  if (!fn || !ln || !em || !rid) { toast('Please fill all required fields.', 'error'); return; }

  // Extract Unit Preference & Quantity
  const unitDropdown = document.getElementById('bUnit');
  const preferredUnit = unitDropdown ? unitDropdown.value : '';
  let finalReq = document.getElementById('bReq').value.trim();
  if (preferredUnit) {
    finalReq = finalReq ? `[Preferred Unit: ${preferredUnit}] - ${finalReq}` : `[Preferred Unit: ${preferredUnit}]`;
  }

  const qtyInput = document.getElementById('bQty');
  const roomQuantity = qtyInput ? parseInt(qtyInput.value) || 1 : 1;

  const room = _allRooms.find(r => r.id === rid);
  let checkIn, checkOut, nights, subtotal, checkInTime = '14:00';

  if (stayType === '12hr') {
    checkIn = document.getElementById('bCheckIn12').value;
    checkInTime = document.getElementById('bCheckInTime').value || '14:00';
    if (!checkIn) { toast('Please select a check-in date.', 'error'); return; }
    checkOut = checkIn;
    nights = 0.5;
    subtotal = room.price12h * roomQuantity;
  } else {
    checkIn = document.getElementById('bCheckIn24').value;
    checkOut = document.getElementById('bCheckOut24').value;
    if (!checkIn || !checkOut) { toast('Please select check-in and check-out dates.', 'error'); return; }

    const d1 = new Date(checkIn);
    const d2 = new Date(checkOut);
    let days = Math.round((d2 - d1) / (1000 * 60 * 60 * 24));
    if (days < 1) { toast('Check-out date must be after check-in date.', 'error'); return; }

    nights = days;
    subtotal = room.price24h * days * roomQuantity;
  }

  const tax = Math.round(subtotal - subtotal / 1.12), total = subtotal;
  let staffStamp = null;

  if (!editId) {
    const { data: { session } } = await window.supa.auth.getSession();
    if (session) {
      const { data: profile } = await window.supa.from('staff_profiles').select('first_name, last_name').eq('id', session.user.id).single();
      if (profile) staffStamp = `${profile.first_name} ${profile.last_name}`;
    }
  }

  const payload = {
    guestFname: fn, guestLname: ln, guestName: fn + ' ' + ln,
    guestEmail: em, guestPhone: ph, roomId: rid, roomName: room.name,
    roomQuantity: roomQuantity, // Attach the quantity!
    checkIn, checkOut, checkInTime, checkOutTime, nights, stayType,
    subtotal, tax, total, specialReq: finalReq, // Special request holds the unit ID!
    notes: document.getElementById('bNotes').value.trim(),
    status, createdByStaff: staffStamp
  };

  try {
    if (editId) {
      await ABHC_DB.updateBooking(editId, payload);
      toast('Booking updated! ✅', 'success');
      await logSystemAction(`updated booking details for ${fn} ${ln} (Status: ${status.toUpperCase()})`);
    } else {
      const newRef = 'ABHC-' + Date.now().toString(36).toUpperCase().slice(-6);
      await ABHC_DB.addBooking({
        ...payload,
        ref: newRef,
        repairCost: 0, flagged: false, createdAt: new Date().toISOString(),
      });
      toast('Booking created! ✅', 'success');
      await logSystemAction(`manually created a new booking for ${fn} ${ln} (Ref: ${newRef})`);
    }
    closeModal('bookingModal');
    renderBookingsTable();
    renderDashboard();

    // ── AUTOMATIC EMAIL CONFIRMATION (Simulated) ──
    if (payload.status === 'confirmed') {
      const emailHtml = generateConfirmationEmail({ ...payload, ref: editId ? (b.ref || editId) : 'NEW-BOOKING' });
      console.log("Confirmation Email Generated:", emailHtml);
      toast('Confirmation email prepared and "sent" to guest. ✅', 'info');
    }

  } catch (err) { toast('Error: ' + err.message, 'error'); }
}

function generateConfirmationEmail(b) {
  const bizName = _seData['business_name'] || "the Resort";
  const mapsLink = _seData['business_gmaps_url'] || "#";
  const rules = _seData['house_rules'] || "Please follow all resort guidelines for a safe stay.";
  const roomName = b.roomName || "Your Room";
  const guestName = b.guestName || "Valued Guest";
  const ciStr = fmt(b.checkIn);
  const coStr = fmt(b.checkOut);

  return `
    <div style="font-family: sans-serif; max-width: 600px; margin: 0 auto; border: 1px solid #eee; border-radius: 12px; overflow: hidden; box-shadow: 0 4px 12px rgba(0,0,0,0.05);">
      <div style="background: #0D6E6A; color: white; padding: 2.5rem 2rem; text-align: center;">
        <h1 style="margin: 0; font-size: 1.8rem; letter-spacing: 1px;">Stay Confirmed!</h1>
        <p style="margin: 0.6rem 0 0; opacity: 0.85; font-size: 1.1rem;">We're getting everything ready for you at ${bizName}.</p>
      </div>
      <div style="padding: 2.5rem; color: #334155; line-height: 1.7;">
        <p style="font-size: 1.1rem;">Warm greetings, <strong>${guestName}</strong>!</p>
        <p>Your booking for <strong>${roomName}</strong> is officially confirmed. We are thrilled to have you as our guest.</p>
        
        <div style="background: #F8FAFC; padding: 1.5rem; border-radius: 10px; margin: 2rem 0; border: 1px solid #E2E8F0;">
          <div style="display: flex; justify-content: space-between; margin-bottom: 0.6rem; border-bottom: 1px solid #EDF2F7; padding-bottom: 0.6rem;">
            <span style="color: #64748B;">Reference No.</span> <strong style="color: #0D6E6A;">${b.ref}</strong>
          </div>
          <div style="display: flex; justify-content: space-between; margin-bottom: 0.6rem; border-bottom: 1px solid #EDF2F7; padding-bottom: 0.6rem;">
            <span style="color: #64748B;">Check-In</span> <strong>${ciStr}</strong>
          </div>
          <div style="display: flex; justify-content: space-between;">
            <span style="color: #64748B;">Check-Out</span> <strong>${coStr}</strong>
          </div>
        </div>

        <h3 style="color: #0D6E6A; margin-top: 2rem; display: flex; align-items: center; gap: 0.5rem;">🏠 Guest House Rules</h3>
        <div style="background: #FFF8F5; padding: 1.5rem; border-radius: 10px; border-left: 5px solid #FF7043; font-size: 0.95rem; color: #4A5568;">
          <div style="white-space: pre-wrap;">${rules}</div>
        </div>

        <div style="text-align: center; margin: 3rem 0;">
          <a href="${mapsLink}" style="background: #FF7043; color: white; padding: 1.2rem 2.5rem; border-radius: 50px; text-decoration: none; font-weight: 700; font-size: 1rem; display: inline-block; box-shadow: 0 4px 15px rgba(255,112,67,0.3);">📍 Navigate to Resort</a>
        </div>
        
        <div style="text-align: center; padding-top: 1rem; border-top: 1px solid #E2E8F0;">
          <p style="font-size: 0.9rem; color: #64748B;">Need help with your trip?</p>
          <a href="${window.location.origin}" style="color: #0D6E6A; font-weight: 600; text-decoration: none; border-bottom: 2px solid #0D6E6A; padding-bottom: 2px;">Chat with our Concierge</a>
        </div>
      </div>
      <div style="background: #F1F5F9; padding: 1.5rem; text-align: center; font-size: 0.75rem; color: #94A3B8;">
        Sent with ☀️ from ${bizName}
      </div>
    </div>
  `;
}

async function editBooking(id) {
  const bk = await ABHC_DB.getBookings();
  const b = bk.find(b => b.id === id);
  if (!b) return;
  document.getElementById('bookingModalTitle').textContent = 'Edit Booking';
  document.getElementById('editBookingId').value = id;
  document.getElementById('bFname').value = b.guest_fname || b.guestFname || '';
  document.getElementById('bLname').value = b.guest_lname || b.guestLname || '';
  document.getElementById('bEmail').value = b.guest_email || b.guestEmail || '';
  document.getElementById('bPhone').value = b.guest_phone || b.guestPhone || '';

  const bStatus = document.getElementById('bStatus');
  const cancelBtn = document.getElementById('cancelBookingBtn');

  if (b.status === 'cancelled') {
    cancelBtn.style.display = 'none';
    if (![...bStatus.options].some(o => o.value === 'cancelled')) {
      bStatus.add(new Option('Cancelled', 'cancelled'));
    }
    bStatus.value = 'cancelled';
    bStatus.disabled = true;
  } else {
    for (let i = bStatus.options.length - 1; i >= 0; i--) {
      if (bStatus.options[i].value === 'cancelled') bStatus.remove(i);
    }
    bStatus.value = b.status || 'confirmed';

    // Confirmed bookings lock the status dropdown — use Cancel button instead
    bStatus.disabled = (b.status === 'confirmed');

    // Role-based cancellation rules
    const ciDate = new Date(b.check_in || b.checkIn).getTime();
    const hoursUntilCheckin = ciDate - Date.now();

    if (_currentStaffRole === 'master') {
      // Master Admin: can cancel anything EXCEPT confirmed bookings on or past check-in date
      if (b.status === 'confirmed' && hoursUntilCheckin <= 0) {
        cancelBtn.style.display = 'inline-block';
        cancelBtn.disabled = true;
        cancelBtn.title = 'This confirmed booking is already on or past its check-in date and cannot be cancelled.';
        cancelBtn.style.opacity = '0.5';
        cancelBtn.style.cursor = 'not-allowed';
      } else {
        cancelBtn.style.display = 'inline-block';
        cancelBtn.disabled = false;
        cancelBtn.title = '';
        cancelBtn.style.opacity = '1';
        cancelBtn.style.cursor = 'pointer';
      }
    } else {
      // Normal Staff: can only cancel pending bookings before check-in date
      if (b.status === 'pending' && hoursUntilCheckin > 0) {
        cancelBtn.style.display = 'inline-block';
        cancelBtn.disabled = false;
        cancelBtn.title = '';
        cancelBtn.style.opacity = '1';
        cancelBtn.style.cursor = 'pointer';
      } else {
        cancelBtn.style.display = 'none'; // Hide entirely for staff when not allowed
      }
    }
  }

  document.getElementById('bNotes').value = b.notes || '';

  const stayType = b.stay_type || b.stayType || '24hr';
  setStayType(stayType);

  // Populate unified datetime fields
  const ciDate = b.check_in || b.checkIn || '';
  const coDate = b.check_out || b.checkOut || '';
  const ciTime = b.check_in_time || b.checkInTime || '14:00';
  const coTime = b.check_out_time || b.checkOutTime || (stayType === '12hr' ? '02:00' : '12:00');
  if (ciDate) document.getElementById('bCheckInDT').value = ciDate + 'T' + ciTime;
  if (coDate) document.getElementById('bCheckOutDT').value = coDate + 'T' + coTime;

  // Wait for dropdown to be built so we can populate the unit
  await populateRoomSelect(b.room_id || b.roomId);

  // Extract the preferred unit from the special request if it exists
  const reqText = b.special_req || b.specialReq || '';
  const match = reqText.match(/\[Preferred Unit:\s*(.*?)\]/);
  if (match) {
    const unit = match[1];
    const unitDropdown = document.getElementById('bUnit');
    if (unitDropdown) unitDropdown.value = unit;
    // Strip it out of the visible textbox so they don't duplicate it
    document.getElementById('bReq').value = reqText.replace(/\[Preferred Unit:\s*.*?\](?: -\s*)?/, '').trim();
  } else {
    document.getElementById('bReq').value = reqText;
  }

  // Extract Quantity
  const qtyInput = document.getElementById('bQty');
  if (qtyInput) qtyInput.value = b.room_quantity || 1;

  // Lock unit dropdown based on status and check-in deadline
  const unitDropdownEl = document.getElementById('bUnit');
  if (unitDropdownEl) {
    const ciNoon = new Date(b.check_in || b.checkIn);
    ciNoon.setHours(12, 0, 0, 0);
    const isPastNoon = Date.now() >= ciNoon.getTime();

    if ((b.status === 'confirmed' || b.status === 'pending') && !isPastNoon) {
      // Confirmed or pending and before noon cutoff — editable
      unitDropdownEl.disabled = false;
      unitDropdownEl.title = '';
      unitDropdownEl.style.opacity = '1';
    } else {
      // Locked: past noon (expired/locked) or cancelled
      unitDropdownEl.disabled = true;
      unitDropdownEl.style.opacity = '0.6';
      if (b.status === 'cancelled') {
        unitDropdownEl.title = 'This booking has been cancelled.';
      } else if (b.status === 'pending') {
        unitDropdownEl.title = 'This pending booking has expired.';
      } else {
        unitDropdownEl.title = 'Unit cannot be changed past 12:00 noon on the check-in date.';
      }
    }
  }

  calcBTotal();
  openModal('bookingModal');
}

async function doCancelBooking() {
  const editId = document.getElementById('editBookingId').value;
  if (!editId) return;

  // Fetch booking to display in auth modal
  const bk = await ABHC_DB.getBookings();
  const b = bk.find(x => x.id === editId);
  if (!b) return;
  const bRef = b.ref || editId;

  closeModal('bookingModal');
  showAuthModal({
    title: 'Cancel Booking',
    desc: `You are about to cancel booking <strong>${bRef}</strong> (${b.guest_name || b.guestName}).`,
    action: 'cancel',
    bookingId: editId,
    bookingRef: bRef,
  });
}

// ── AUTH MODAL CONTROLLER ─────────────────────────────────────────────────────
let _authModalExtra = {}; // store extra data passed between showAuthModal and executeAuthAction

function showAuthModal({ title, desc, action, bookingId, bookingRef, extra }) {
  document.getElementById('cancelAuthTitle').textContent = title;
  document.getElementById('cancelAuthDesc').innerHTML = desc;
  document.getElementById('cancelAuthPassword').value = '';
  _authModalExtra = extra || {};

  const isBookingAction = (action === 'cancel' || action === 'delete');
  const needsReason = (action !== 'toggleRoom');

  // Toggle the correct reason input
  document.getElementById('cancelReasonDropdownGroup').style.display = isBookingAction ? 'block' : 'none';
  document.getElementById('cancelReasonFreeTextGroup').style.display = (!isBookingAction && needsReason) ? 'block' : 'none';

  const needsPassword = (action === 'delete' || action === 'deleteRoom');
  document.getElementById('cancelAuthPasswordGroup').style.display = needsPassword ? 'block' : 'none';

  // Reset values
  document.getElementById('cancelReasonSelect').value = 'Guest requested cancellation';
  document.getElementById('cancelReasonText').value = '';
  document.getElementById('cancelReasonText').style.display = 'none';
  document.getElementById('cancelReasonFreeText').value = '';

  const submitBtn = document.getElementById('cancelAuthSubmitBtn');
  const labels = {
    delete: '🗑 Permanently Delete',
    deleteRoom: '🗑 Permanently Delete',
    cancel: '⚠️ Cancel Booking',
    toggleRoom: '✅ Confirm',
  };
  submitBtn.textContent = labels[action] || 'Confirm';

  // Clone to remove old event listeners
  const newBtn = submitBtn.cloneNode(true);
  submitBtn.parentNode.replaceChild(newBtn, submitBtn);

  newBtn.addEventListener('click', () => executeAuthAction(action, bookingId, bookingRef));
  openModal('cancelAuthModal');
}

async function executeAuthAction(action, bookingId, bookingRef) {
  const needsPassword = (action === 'delete' || action === 'deleteRoom');
  const password = document.getElementById('cancelAuthPassword').value;
  if (needsPassword && !password) { toast('Password is required.', 'error'); return; }

  let reason = '';
  if (action === 'cancel' || action === 'delete') {
    const reasonSelect = document.getElementById('cancelReasonSelect').value;
    const reasonCustom = document.getElementById('cancelReasonText').value.trim();
    reason = reasonSelect === 'Other' ? (reasonCustom || 'No reason provided') : reasonSelect;
  } else if (action === 'deleteRoom') {
    reason = document.getElementById('cancelReasonFreeText').value.trim() || 'No reason provided';
  }

  const btn = document.getElementById('cancelAuthSubmitBtn');
  btn.disabled = true;
  btn.textContent = 'Verifying...';

  try {
    if (needsPassword) {
      // Authenticate with Supabase using current user's email + the entered password
      const { error: authErr } = await window.supa.auth.signInWithPassword({
        email: _currentStaffEmail,
        password: password,
      });
      if (authErr) throw new Error('Invalid password. Authentication failed.');
    }

    if (action === 'delete') {
      await ABHC_DB.deleteBooking(bookingId);
      toast('Booking permanently deleted.', 'success');
      await logSystemAction(`permanently deleted booking ${bookingRef} — Reason: ${reason}`);
    } else if (action === 'deleteRoom') {
      await ABHC_DB.deleteRoom(bookingId);
      toast('Room permanently deleted.', 'success');
      await logSystemAction(`permanently deleted room/cottage "${bookingRef}" — Reason: ${reason}`);
    } else if (action === 'toggleRoom') {
      const newActive = _authModalExtra.newActive;
      await ABHC_DB.updateRoom(bookingId, { active: newActive });
      const word = newActive ? 'activated' : 'deactivated';
      toast(`Room ${word}.`, 'success');
      await logSystemAction(`${word} the room/cottage: ${bookingRef}`);
    } else {
      await ABHC_DB.cancelBooking(bookingId);
      toast('Booking cancelled.', 'success');
      await logSystemAction(`cancelled booking ${bookingRef} — Reason: ${reason}`);
    }

    closeModal('cancelAuthModal');
    if (action === 'deleteRoom' || action === 'toggleRoom') {
      renderRoomCards();
    } else {
      renderBookingsTable();
    }
    renderDashboard();
  } catch (err) {
    toast('Error: ' + err.message, 'error');
  } finally {
    btn.disabled = false;
    const labels = { delete: '🗑 Permanently Delete', deleteRoom: '🗑 Permanently Delete', cancel: '⚠️ Cancel Booking', toggleRoom: '✅ Confirm' };
    btn.textContent = labels[action] || 'Confirm';
  }
}
