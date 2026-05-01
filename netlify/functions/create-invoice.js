const { createClient } = require('@supabase/supabase-js');
// Use built-in fetch (available in Node 18+)

const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_KEY);
const XENDIT_SECRET_KEY = process.env.XENDIT_SECRET_KEY;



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
  if (event.httpMethod !== 'POST') return { statusCode: 405, headers: getHeaders(event), body: 'Method Not Allowed' };

  try {
    // SECURITY: Only Superadmin can create invoices via this endpoint
    const authHeader = event.headers['authorization'];
    if (authHeader !== `Bearer ${process.env.SUPERADMIN_SECRET}`) {
      return { statusCode: 401, headers: getHeaders(event), body: JSON.stringify({ error: 'Unauthorized' }) };
    }

    const { resortId, amount, description } = JSON.parse(event.body);

    if (!resortId || !amount) throw new Error("Missing resortId or amount");

    // 1. Fetch Resort details
    const { data: resort, error: resortErr } = await supabase
      .from('resorts')
      .select('*')
      .eq('id', resortId)
      .single();

    if (resortErr || !resort) throw new Error("Resort not found");

    // 2. Prepare Xendit Invoice Request
    const externalId = `inv_${resortId}_${Date.now()}`;
    const xenditPayload = {
      external_id: externalId,
      amount: parseFloat(amount),
      description: description || `Monthly SaaS License Fee for ${resort.name}`,
      customer: {
        given_names: resort.owner_name || resort.name,
        email: resort.owner_email || 'billing@valkhorizon.com',
        mobile_number: resort.owner_phone || ''
      },
      // Redirect after payment
      success_redirect_url: `https://${resort.domain}/admin.html`,
      failure_redirect_url: `https://${resort.domain}/admin.html`,
      currency: 'PHP',
      items: [
        {
          name: 'Monthly SaaS License',
          quantity: 1,
          price: parseFloat(amount)
        }
      ]
    };

    // 3. Call Xendit API
    // We use basic auth with the Secret Key as the username and an empty password
    const authBuffer = Buffer.from(`${XENDIT_SECRET_KEY}:`).toString('base64');
    
    const response = await fetch('https://api.xendit.co/v2/invoices', {
      method: 'POST',
      headers: {
        'Authorization': `Basic ${authBuffer}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(xenditPayload)
    });

    const xenditData = await response.json();

    if (!response.ok) {
      console.error('Xendit Error:', xenditData);
      throw new Error(xenditData.message || 'Failed to create Xendit invoice');
    }

    // 4. Record the invoice in our DB (Optional but recommended)
    // You might want a 'billing_history' table eventually. 
    // For now, we just return the link.

    return { statusCode: 200, headers: getHeaders(event),
      body: JSON.stringify({
        invoice_url: xenditData.invoice_url,
        external_id: xenditData.external_id,
        expiry_date: xenditData.expiry_date
      })
    };

  } catch (err) {
    console.error('create-invoice error:', err);
    return { statusCode: 500, headers: getHeaders(event), body: JSON.stringify({ error: err.message }) };
  }
};
