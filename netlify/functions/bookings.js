// netlify/functions/bookings.js
// Handles: GET /bookings, POST /bookings, PATCH /bookings/:id, DELETE /bookings/:id

const { createClient } = require('@supabase/supabase-js');
const { getTenantId } = require('./utils/tenant');
const { requireStaffAuth, sanitizeText } = require('./utils/auth');

const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SERVICE_KEY  // service key — server-side only, never exposed to browser
);

const headers = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
  'Access-Control-Allow-Methods': 'GET, POST, PATCH, DELETE, OPTIONS',
  'Content-Type': 'application/json',
};


const getAllowedOrigin = (event) => {
  const allowed = ['https://bookaresorts.netlify.app', 'http://localhost:8888', 'http://localhost:3000', 'http://127.0.0.1:5500'];
  const origin = event?.headers?.origin || event?.headers?.Origin || '';
  return allowed.includes(origin) ? origin : allowed[0];
};

const getHeaders = (event) => ({
  'Access-Control-Allow-Origin': getAllowedOrigin(event),
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
  'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
  'Content-Type': 'application/json'
});

exports.handler = async (event) => {
  // CORS preflight
  if (event.httpMethod === 'OPTIONS') return { statusCode: 204, headers: getHeaders(event) };

  const method = event.httpMethod;
  const id = event.queryStringParameters?.id;

  try {
    // 1. Identify the Resort (Tenant)
    const resortId = await getTenantId(event);

    // ── GET all bookings ──────────────────────────────────────────────────────
    if (method === 'GET') {
      const { data, error } = await supabase
        .from('bookings')
        .select('*')
        .eq('resort_id', resortId)
        .order('created_at', { ascending: false });

      if (error) throw error;
      return { statusCode: 200, headers: getHeaders(event), body: JSON.stringify(data) };
    }

    // ── POST create booking ───────────────────────────────────────────────────
    if (method === 'POST') {
      const payload = JSON.parse(event.body);
      // Ensure we always process an array (cart checkout)
      const bookingsArray = Array.isArray(payload) ? payload : [payload];

      // ── SERVER-SIDE AVAILABILITY & PRICE VALIDATION ──────────────────────────
      // Fetch rooms and existing bookings to verify availability and re-compute prices
      const { data: allRooms } = await supabase.from('rooms').select('*').eq('resort_id', resortId);
      const { data: existingBookings } = await supabase.from('bookings').select('*').eq('resort_id', resortId).neq('status', 'cancelled');

      const roomMap = {};
      (allRooms || []).forEach(r => { roomMap[r.id] = r; });

      const inserts = bookingsArray.map(booking => {
        const room = roomMap[booking.roomId];
        if (!room) throw new Error(`Room not found: ${booking.roomId}`);
        if (!room.active) throw new Error(`Room is not available: ${room.name}`);

        // Verify availability: count booked units for each day in the requested range
        const ci = new Date(booking.checkIn);
        const co = new Date(booking.checkOut);
        if (isNaN(ci.getTime()) || isNaN(co.getTime()) || co <= ci) {
          throw new Error('Invalid check-in/check-out dates');
        }
        const reqQty = booking.roomQuantity || 1;
        const totalUnits = room.quantity || 1;
        let d = new Date(ci);
        while (d < co) {
          let bookedOnDay = 0;
          (existingBookings || []).forEach(b => {
            if ((b.room_id) !== booking.roomId) return;
            const bCi = new Date(b.check_in);
            const bCo = new Date(b.check_out);
            if (d >= bCi && d < bCo) bookedOnDay += (b.room_quantity || 1);
          });
          if (bookedOnDay + reqQty > totalUnits) {
            throw new Error(`Room "${room.name}" is fully booked on ${d.toISOString().split('T')[0]}`);
          }
          d.setDate(d.getDate() + 1);
        }

        // Re-compute pricing server-side to prevent tampered totals
        const nights = Math.round((co - ci) / 86400000);
        if (nights <= 0) throw new Error('Booking must be at least 1 night');
        const serverSubtotal = room.price_24h * nights * reqQty;
        const serverTax = Math.round(serverSubtotal - serverSubtotal / 1.12);
        const serverTotal = serverSubtotal;

        return {
          ref: sanitizeText(booking.ref),
          room_id: booking.roomId,
          room_name: room.name, // Use server-side room name, not client-supplied
          room_quantity: reqQty,
          guest_name: sanitizeText(booking.guestName),
          guest_fname: sanitizeText(booking.guestFname),
          guest_lname: sanitizeText(booking.guestLname),
          guest_email: sanitizeText(booking.guestEmail),
          guest_phone: sanitizeText(booking.guestPhone),
          check_in: booking.checkIn,
          check_out: booking.checkOut,
          nights: nights,
          subtotal: serverSubtotal,
          tax: serverTax,
          total: serverTotal,
          special_req: sanitizeText(booking.specialReq || ''),
          notes: sanitizeText(booking.notes || ''),
          repair_cost: 0,
          status: 'confirmed',
          flagged: booking.flagged || false,
          created_by_staff: booking.createdByStaff ? sanitizeText(booking.createdByStaff) : null,
          resort_id: resortId
        };
      });

      const { data, error } = await supabase.from('bookings').insert(inserts).select();

      // --- CREATE SYSTEM LOGS ---
      if (!error) {
        const logs = bookingsArray.map(b => {
          const isStaff = !!b.createdByStaff;
          const source = isStaff ? 'Internal' : 'Online';
          const actor = isStaff ? b.createdByStaff : b.guestName;

          // Format the stay duration
          const stayStr = b.stayType === '12hr' || b.nights === 0.5 ? '12h' : `${b.nights} day(s)`;

          // Build the message
          const msg = isStaff
            ? `booked ${b.roomQuantity || 1}x ${b.roomName} on behalf of ${b.guestName} for ${stayStr} (${b.checkIn} to ${b.checkOut}) with Ref: ${b.ref}`
            : `booked ${b.roomQuantity || 1}x ${b.roomName} for ${stayStr} (${b.checkIn} to ${b.checkOut}) with Ref: ${b.ref}`;

          return {
            source: source,
            actor: actor,
            message: msg,
            resort_id: resortId // Tag log with resort_id
          };
        });

        await supabase.from('system_logs').insert(logs);
      }

      if (error) throw error;
      return { statusCode: 201, headers: getHeaders(event), body: JSON.stringify(data) };
    }

    // ── PATCH update booking ──────────────────────────────────────────────────
    if (method === 'PATCH' && id) {
      await requireStaffAuth(event, resortId);
      const updates = JSON.parse(event.body);

      // Map camelCase → snake_case for any fields sent
      const mapped = {};
      if (updates.status !== undefined) mapped.status = updates.status;
      if (updates.notes !== undefined) mapped.notes = updates.notes;
      if (updates.repairCost !== undefined) mapped.repair_cost = updates.repairCost;
      if (updates.flagged !== undefined) mapped.flagged = updates.flagged;
      if (updates.guestPhone !== undefined) mapped.guest_phone = updates.guestPhone;
      if (updates.specialReq !== undefined) mapped.special_req = updates.specialReq;

      const { data, error } = await supabase
        .from('bookings')
        .update(mapped)
        .eq('id', id)
        .eq('resort_id', resortId) // Security: Ensure we only update this tenant's data
        .select()
        .single();

      if (error) throw error;
      return { statusCode: 200, headers: getHeaders(event), body: JSON.stringify(data) };
    }

    // ── DELETE hard delete booking ────────────────────────────────────────────
    if (method === 'DELETE' && id) {
      await requireStaffAuth(event, resortId);
      const { error } = await supabase
        .from('bookings')
        .delete()
        .eq('id', id)
        .eq('resort_id', resortId); // Security: Ensure we only delete this tenant's data

      if (error) throw error;
      return { statusCode: 200, headers: getHeaders(event), body: JSON.stringify({ success: true }) };
    }

    return { statusCode: 405, headers: getHeaders(event), body: JSON.stringify({ error: 'Method not allowed' }) };

  } catch (err) {
    console.error('bookings function error:', err);
    const statusCode = err.message.includes('Unauthorized') || err.message.includes('Subscription') ? 401 : 500;
    return { statusCode, headers: getHeaders(event), body: JSON.stringify({ error: err.message }) };
  }
};
