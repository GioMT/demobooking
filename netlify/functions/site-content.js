// netlify/functions/site-content.js
// Handles: GET /site-content, PATCH /site-content (bulk upsert)

const { createClient } = require('@supabase/supabase-js');
const { getTenantId } = require('./utils/tenant');
const { requireStaffAuth } = require('./utils/auth');

const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SERVICE_KEY
);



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

  try {
    // 1. Identify the Resort (Tenant)
    const resortId = await getTenantId(event);

    if (method === 'GET') {
      const [contentRes, resortRes] = await Promise.all([
        supabase
          .from('site_content')
          .select('*')
          .eq('resort_id', resortId)
          .order('section', { ascending: true }),
        supabase
          .from('resorts')
          .select('name, license_number, license_expires_at')
          .eq('id', resortId)
          .single()
      ]);

      if (contentRes.error) throw contentRes.error;

      // Return both the content items and the resort metadata
      return { statusCode: 200, headers: getHeaders(event),
        body: JSON.stringify({
          items: contentRes.data,
          resort: resortRes.data || {}
        })
      };
    }

    if (method === 'PATCH') {
      await requireStaffAuth(event, resortId, { requireMaster: true });
      // Bulk upsert — expects an array of { key, value, section, label }
      const items = JSON.parse(event.body);

      if (!Array.isArray(items) || items.length === 0) {
        return { statusCode: 400, headers: getHeaders(event), body: JSON.stringify({ error: 'Expected array of items' }) };
      }

      // Add resort_id to every item for the upsert
      const rows = items.map(i => ({
        key: i.key,
        value: i.value,
        section: i.section,
        label: i.label,
        resort_id: resortId,
        updated_at: new Date().toISOString(),
      }));

      // We upsert based on the combination of key and resort_id
      const { data, error } = await supabase
        .from('site_content')
        .upsert(rows, { onConflict: 'key,resort_id' })
        .select();

      if (error) throw error;
      return { statusCode: 200, headers: getHeaders(event), body: JSON.stringify(data) };
    }

    return { statusCode: 405, headers: getHeaders(event), body: JSON.stringify({ error: 'Method not allowed' }) };

  } catch (err) {
    console.error('site-content function error:', err);
    const statusCode = err.message.includes('Unauthorized') || err.message.includes('Subscription') ? 401 : 500;
    return { statusCode, headers: getHeaders(event), body: JSON.stringify({ error: err.message }) };
  }
};
