const { createClient } = require('@supabase/supabase-js');

const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_KEY);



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
  // Xendit webhooks are usually POST
  if (event.httpMethod !== 'POST') return { statusCode: 405, body: 'Method Not Allowed' };

  try {
    // ── WEBHOOK AUTHENTICATION ────────────────────────────────────────────────
    // Verify the x-callback-token header against the known Xendit token.
    // This prevents forged/spoofed webhook payloads from activating licenses.
    const callbackToken = event.headers['x-callback-token'];
    const expectedToken = process.env.XENDIT_CALLBACK_TOKEN;

    if (!expectedToken) {
      console.error('XENDIT_CALLBACK_TOKEN env var is not set — rejecting webhook.');
      return { statusCode: 500, headers: getHeaders(event), body: JSON.stringify({ error: 'Server misconfiguration' }) };
    }

    if (!callbackToken || callbackToken !== expectedToken) {
      console.warn('Xendit webhook rejected: invalid or missing x-callback-token');
      return { statusCode: 401, headers: getHeaders(event), body: JSON.stringify({ error: 'Invalid callback token' }) };
    }

    const payload = JSON.parse(event.body);
    console.log('Xendit Webhook Received:', payload);

    const { status, external_id, amount } = payload;

    // We only care about PAID invoices
    if (status === 'PAID' || status === 'SETTLED') {
      // 1. Extract resortId from external_id (we formatted it as inv_RESORTID_TIMESTAMP)
      const parts = external_id.split('_');
      if (parts.length < 3) throw new Error("Invalid external_id format");

      // The resortId is between the first underscore and the last underscore
      // Format: inv_<resortId>_<timestamp>
      // resortId is a UUID so it contains hyphens but no underscores
      const resortId = parts.slice(1, -1).join('_');
      if (!resortId) throw new Error("Could not extract resortId from external_id");

      // 2. Reactivate and Extend License
      // Logic: If they pay in advance, add 30 days to the FUTURE expiry.
      // If they were already expired, add 30 days from NOW.
      const { data: currentResort } = await supabase
        .from('resorts')
        .select('license_expires_at')
        .eq('id', resortId)
        .single();

      if (!currentResort) throw new Error(`Resort not found: ${resortId}`);

      let newExpiry;
      const now = new Date();
      const currentExpiry = currentResort.license_expires_at ? new Date(currentResort.license_expires_at) : now;

      if (currentExpiry > now) {
        // Early payment — Add 30 days to the existing expiry date
        newExpiry = new Date(currentExpiry.getTime() + (30 * 24 * 60 * 60 * 1000));
      } else {
        // Late payment — Add 30 days from today
        newExpiry = new Date(now.getTime() + (30 * 24 * 60 * 60 * 1000));
      }

      const { data, error } = await supabase
        .from('resorts')
        .update({ 
          is_active: true,
          license_expires_at: newExpiry.toISOString(),
          last_payment_at: now.toISOString()
        })
        .eq('id', resortId)
        .select()
        .single();

      if (error) throw error;

      console.log(`Resort ${resortId} extended until ${newExpiry.toISOString()}`);
      
      // 3. Log the payment in system_logs
      await supabase.from('system_logs').insert([{
        source: 'Billing',
        actor: 'Xendit',
        message: `Payment of ${amount} PHP received. License extended until ${newExpiry.toLocaleDateString()}.`,
        resort_id: resortId
      }]);

    }

    return { statusCode: 200, headers: getHeaders(event), body: JSON.stringify({ success: true }) };

  } catch (err) {
    console.error('Xendit Webhook Error:', err);
    // Always return 200 to Xendit unless it's a critical infrastructure failure
    // Otherwise they will keep retrying and clogging your logs
    return { statusCode: 200, headers: getHeaders(event), body: JSON.stringify({ error: err.message }) };
  }
};
