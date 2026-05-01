// netlify/functions/flagged-guests.js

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
  'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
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
      await requireStaffAuth(event, resortId);
      
      // Lightweight check: GET ?email=...&name=...
      if (event.queryStringParameters?.email || event.queryStringParameters?.name) {
        const email = (event.queryStringParameters.email || '').toLowerCase().trim();
        const name = (event.queryStringParameters.name || '').toLowerCase().trim();

        let query = supabase
          .from('flagged_guests')
          .select('*')
          .eq('resort_id', resortId);

        if (email) query = query.ilike('email', email);

        const { data, error } = await query;
        if (error) throw error;

        // Also check by name in JS since ilike on one field at a time
        const match = data.find(f =>
          (email && f.email && f.email.toLowerCase() === email) ||
          (name && f.name && f.name.toLowerCase() === name)
        ) || null;

        return { statusCode: 200, headers: getHeaders(event), body: JSON.stringify({ flagged: match }) };
      }

      // Default GET: Fetch all
      const { data, error } = await supabase
        .from('flagged_guests')
        .select('*')
        .eq('resort_id', resortId)
        .order('created_at', { ascending: false });

      if (error) throw error;

      const mapped = data.map(f => ({
        id: f.id,
        name: f.name,
        email: f.email,
        reason: f.reason,
        severity: f.severity,
        flaggedAt: f.flagged_at,
        createdAt: f.created_at,
      }));

      return { statusCode: 200, headers: getHeaders(event), body: JSON.stringify(mapped) };
    }

    if (method === 'POST') {
      await requireStaffAuth(event, resortId);
      const guest = JSON.parse(event.body);
      const { data, error } = await supabase.from('flagged_guests').insert([{
        name: guest.name,
        email: guest.email,
        reason: guest.reason,
        severity: guest.severity || 'medium',
        flagged_at: guest.flaggedAt || new Date().toISOString().split('T')[0],
        resort_id: resortId // Multi-tenancy tagging
      }]).select().single();

      if (error) throw error;
      return { statusCode: 201, headers: getHeaders(event), body: JSON.stringify(data) };
    }

    if (method === 'DELETE' && id) {
      await requireStaffAuth(event, resortId);
      const { error } = await supabase
        .from('flagged_guests')
        .delete()
        .eq('id', id)
        .eq('resort_id', resortId);

      if (error) throw error;
      return { statusCode: 200, headers: getHeaders(event), body: JSON.stringify({ success: true }) };
    }

    return { statusCode: 405, headers: getHeaders(event), body: JSON.stringify({ error: 'Method not allowed' }) };

  } catch (err) {
    console.error('flagged-guests function error:', err);
    const statusCode = err.message.includes('Unauthorized') || err.message.includes('Subscription') ? 401 : 500;
    return { statusCode, headers: getHeaders(event), body: JSON.stringify({ error: err.message }) };
  }
};
