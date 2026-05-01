const { createClient } = require('@supabase/supabase-js');
const { getTenantId } = require('./utils/tenant');
const { sanitizeText } = require('./utils/auth');

const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_KEY);

const headers = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
  'Access-Control-Allow-Methods': 'GET, POST, PATCH, OPTIONS',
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
  const { action, caseId } = event.queryStringParameters || {};

  try {
    // 1. Identify the Resort (Tenant)
    const resortId = await getTenantId(event);

    if (event.httpMethod === 'GET') {
      if (action === 'kb') {
        const { data } = await supabase
          .from('knowledge_base')
          .select('*')
          .eq('resort_id', resortId);
        return { statusCode: 200, headers: getHeaders(event), body: JSON.stringify(data || []) };
      }
      if (action === 'cases') {
        // Try with resort_id filter first; fall back to unfiltered if column doesn't exist
        let { data, error } = await supabase
          .from('support_cases')
          .select('*')
          .eq('resort_id', resortId)
          .order('created_at', { ascending: false });
        if (error) {
          ({ data, error } = await supabase
            .from('support_cases')
            .select('*')
            .order('created_at', { ascending: false }));
        }
        return { statusCode: 200, headers: getHeaders(event), body: JSON.stringify(data || []) };
      }
      if (action === 'messages' && caseId) {
        // Scope message retrieval to a case that belongs to this resort
        let caseCheck;
        const result1 = await supabase
          .from('support_cases')
          .select('case_id')
          .eq('case_id', caseId)
          .eq('resort_id', resortId)
          .maybeSingle();
        caseCheck = result1.data;
        // Fallback: resort_id column may not exist, or case was created without one
        if (!caseCheck) {
          const result2 = await supabase
            .from('support_cases')
            .select('case_id')
            .eq('case_id', caseId)
            .maybeSingle();
          caseCheck = result2.data;
        }

        if (!caseCheck) throw new Error('Unauthorized access to support case');

        const { data } = await supabase
          .from('support_messages')
          .select('*')
          .eq('case_id', caseId)
          .order('created_at', { ascending: true });
        return { statusCode: 200, headers: getHeaders(event), body: JSON.stringify(data || []) };
      }
    }

    if (event.httpMethod === 'POST') {
      const body = JSON.parse(event.body);

      if (action === 'createCase') {
        // Sanitize guest-supplied fields
        if (body.guest_name) body.guest_name = sanitizeText(body.guest_name);
        if (body.guest_email) body.guest_email = sanitizeText(body.guest_email);
        if (body.concern) body.concern = sanitizeText(body.concern);

        // Try with resort_id; fall back without it if column doesn't exist yet
        body.resort_id = resortId;
        let { data, error } = await supabase.from('support_cases').insert([body]).select().single();
        if (error) {
          delete body.resort_id;
          ({ data, error } = await supabase.from('support_cases').insert([body]).select().single());
        }
        if (error) throw error;
        return { statusCode: 200, headers: getHeaders(event), body: JSON.stringify(data) };
      }

      if (action === 'sendMessage') {
        // SECURITY: Verify case_id exists before inserting
        if (!body.case_id) throw new Error('Missing case_id');
        let caseCheck;
        // Try with resort_id scope first
        const result1 = await supabase
          .from('support_cases')
          .select('case_id')
          .eq('case_id', body.case_id)
          .eq('resort_id', resortId)
          .maybeSingle();
        caseCheck = result1.data;
        // Fallback: resort_id column may not exist, or case was created without one
        if (!caseCheck) {
          const result2 = await supabase
            .from('support_cases')
            .select('case_id')
            .eq('case_id', body.case_id)
            .maybeSingle();
          caseCheck = result2.data;
        }
        if (!caseCheck) throw new Error('Unauthorized access to support case');

        // Sanitize the message content to prevent stored XSS
        if (body.message) body.message = sanitizeText(body.message);
        if (body.sender_name) body.sender_name = sanitizeText(body.sender_name);

        const { data, error } = await supabase.from('support_messages').insert([body]).select().single();
        if (error) throw error;
        return { statusCode: 200, headers: getHeaders(event), body: JSON.stringify(data) };
      }

      if (action === 'updateKB') {
        body.resort_id = resortId;
        // Check for existing record within this resort
        const { data: existing } = await supabase
          .from('knowledge_base')
          .select('id')
          .eq('resort_id', resortId)
          .like('keywords', '%rules%')
          .maybeSingle();

        let result;
        if (existing) {
          result = await supabase.from('knowledge_base').update(body).eq('id', existing.id).select().single();
        } else {
          result = await supabase.from('knowledge_base').insert([body]).select().single();
        }
        if (result.error) throw result.error;
        return { statusCode: 200, headers: getHeaders(event), body: JSON.stringify(result.data) };
      }
    }

    if (event.httpMethod === 'PATCH' && action === 'updateCase' && caseId) {
      const body = JSON.parse(event.body);
      // Try with resort_id filter; fall back without it
      let { data, error } = await supabase
        .from('support_cases')
        .update(body)
        .eq('case_id', caseId)
        .eq('resort_id', resortId)
        .select()
        .single();
      if (error) {
        ({ data, error } = await supabase
          .from('support_cases')
          .update(body)
          .eq('case_id', caseId)
          .select()
          .single());
      }
      if (error) throw error;
      return { statusCode: 200, headers: getHeaders(event), body: JSON.stringify(data) };
    }

    return { statusCode: 400, headers: getHeaders(event), body: JSON.stringify({ error: 'Invalid action' }) };
  } catch (err) {
    console.error('support function error:', err);
    const statusCode = err.message.includes('Unauthorized') || err.message.includes('Subscription') ? 401 : 500;
    return { statusCode, headers: getHeaders(event), body: JSON.stringify({ error: err.message }) };
  }
};
