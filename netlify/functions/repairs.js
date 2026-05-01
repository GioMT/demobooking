// netlify/functions/repairs.js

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
    await requireStaffAuth(event, resortId);

    if (method === 'GET') {
      const { data, error } = await supabase
        .from('repairs')
        .select('*')
        .eq('resort_id', resortId)
        .order('date', { ascending: false });

      if (error) throw error;

      const mapped = data.map(r => ({
        id: r.id,
        ref: r.ref,
        date: r.date,
        category: r.category,
        description: r.description,
        amount: r.amount,
        createdAt: r.created_at,
      }));

      return { statusCode: 200, headers: getHeaders(event), body: JSON.stringify(mapped) };
    }

    if (method === 'POST') {
      const repair = JSON.parse(event.body);
      const { data, error } = await supabase.from('repairs').insert([{
        ref: repair.ref || '',
        date: repair.date,
        category: repair.category,
        description: repair.description,
        amount: repair.amount,
        resort_id: resortId // Multi-tenancy tagging
      }]).select().single();

      if (error) throw error;
      return { statusCode: 201, headers: getHeaders(event), body: JSON.stringify(data) };
    }

    if (method === 'DELETE' && id) {
      const { error } = await supabase
        .from('repairs')
        .delete()
        .eq('id', id)
        .eq('resort_id', resortId);

      if (error) throw error;
      return { statusCode: 200, headers: getHeaders(event), body: JSON.stringify({ success: true }) };
    }

    return { statusCode: 405, headers: getHeaders(event), body: JSON.stringify({ error: 'Method not allowed' }) };

  } catch (err) {
    console.error('repairs function error:', err);
    const statusCode = err.message.includes('Unauthorized') || err.message.includes('Subscription') ? 401 : 500;
    return { statusCode, headers: getHeaders(event), body: JSON.stringify({ error: err.message }) };
  }
};
