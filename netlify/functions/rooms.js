// netlify/functions/rooms.js
// Handles: GET /rooms, POST /rooms, PATCH /rooms/:id, DELETE /rooms/:id

const { createClient } = require('@supabase/supabase-js');
const { getTenantId } = require('./utils/tenant');
const { requireStaffAuth } = require('./utils/auth');

const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SERVICE_KEY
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
  if (event.httpMethod === 'OPTIONS') return { statusCode: 204, headers: getHeaders(event) };

  const method = event.httpMethod;
  const id = event.queryStringParameters?.id;

  try {
    // 1. Identify the Resort (Tenant)
    const resortId = await getTenantId(event);

    if (method === 'GET') {
      const { data, error } = await supabase
        .from('rooms')
        .select('*')
        .eq('resort_id', resortId)
        .order('sort_order', { ascending: true });

      if (error) throw error;

      // Map snake_case → camelCase for frontend compatibility
      const mapped = data.map(r => ({
        id:        r.id,
        name:      r.name,
        price12h:  r.price_12h,
        price24h:  r.price_24h,
        unitIds:   r.unit_ids || [],
        cap:       r.cap,
        quantity:  r.quantity,
        img:       r.img,
        badge:     r.badge,
        amenities: r.amenities || [],
        active:    r.active,
        sortOrder: r.sort_order,
      }));

      return { statusCode: 200, headers: getHeaders(event), body: JSON.stringify(mapped) };
    }

    if (method === 'POST') {
      await requireStaffAuth(event, resortId);
      const room = JSON.parse(event.body);
      const { data, error } = await supabase.from('rooms').insert([{
        id:         room.id,
        name:       room.name,
        price_12h:  room.price12h,
        price_24h:  room.price24h,
        unit_ids:   room.unitIds || [],
        quantity:   room.unitIds && room.unitIds.length > 0 ? room.unitIds.length : 1,
        cap:        room.cap,
        img:        room.img || 'cottage',
        badge:      room.badge || '',
        amenities:  room.amenities || [],
        active:     room.active !== false,
        sort_order: room.sortOrder || 99,
        resort_id:  resortId // Multi-tenancy tagging
      }]).select().single();

      if (error) throw error;
      return { statusCode: 201, headers: getHeaders(event), body: JSON.stringify(data) };
    }

    if (method === 'PATCH' && id) {
      await requireStaffAuth(event, resortId);
      const updates = JSON.parse(event.body);
      const mapped = {};
      if (updates.name      !== undefined) mapped.name       = updates.name;
      if (updates.price12h  !== undefined) mapped.price_12h  = updates.price12h;
      if (updates.price24h  !== undefined) mapped.price_24h  = updates.price24h;
      if (updates.unitIds   !== undefined) {
        mapped.unit_ids = updates.unitIds;
        mapped.quantity = updates.unitIds.length > 0 ? updates.unitIds.length : 1;
      }
      if (updates.cap       !== undefined) mapped.cap        = updates.cap;
      if (updates.badge     !== undefined) mapped.badge      = updates.badge;
      if (updates.amenities !== undefined) mapped.amenities  = updates.amenities;
      if (updates.active    !== undefined) mapped.active     = updates.active;
      if (updates.sortOrder !== undefined) mapped.sort_order = updates.sortOrder;

      const { data, error } = await supabase
        .from('rooms')
        .update(mapped)
        .eq('id', id)
        .eq('resort_id', resortId)
        .select()
        .single();

      if (error) throw error;
      return { statusCode: 200, headers: getHeaders(event), body: JSON.stringify(data) };
    }

    if (method === 'DELETE' && id) {
      await requireStaffAuth(event, resortId);
      const { error } = await supabase
        .from('rooms')
        .delete()
        .eq('id', id)
        .eq('resort_id', resortId);

      if (error) throw error;
      return { statusCode: 200, headers: getHeaders(event), body: JSON.stringify({ success: true }) };
    }

    return { statusCode: 405, headers: getHeaders(event), body: JSON.stringify({ error: 'Method not allowed' }) };

  } catch (err) {
    console.error('rooms function error:', err);
    const statusCode = err.message.includes('Unauthorized') || err.message.includes('Subscription') ? 401 : 500;
    return { statusCode, headers: getHeaders(event), body: JSON.stringify({ error: err.message }) };
  }
};
