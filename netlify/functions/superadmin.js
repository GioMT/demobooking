const { createClient } = require('@supabase/supabase-js');

// Initialize Supabase with the Service Key (Master Key) to safely manage tenants
const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SERVICE_KEY
);

// Standard CORS headers for serverless functions

// ── Helper: Generate Valk Horizo License Key ──────────────────────────────
function generateLicenseKey() {
  const prefix = 'VLKHRZN';
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  let randomPart = '';
  
  for (let i = 0; i < 13; i++) {
    randomPart += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  
  return prefix + randomPart; 
}

// ── Helper: Update Netlify Domain Aliases ────────────────────────────────
async function updateNetlifyAliases(newDomain, oldDomainToRemove = null) {
  const siteId = process.env.NETLIFY_SITE_ID;
  const token = process.env.NETLIFY_API_TOKEN;
  
  // Failsafe for local testing without Netlify tokens
  if (!siteId || !token) {
    console.warn("Netlify API credentials missing. Skipping domain alias update.");
    return { skipped: true };
  }

  const baseUrl = `https://api.netlify.com/api/v1/sites/${siteId}`;

  // 1. Fetch current aliases
  const siteReq = await fetch(baseUrl, { headers: { 'Authorization': `Bearer ${token}` } });
  if (!siteReq.ok) throw new Error('Failed to fetch Netlify site data');
  const siteData = await siteReq.json();
  
  let aliases = siteData.domain_aliases || [];

  // 2. Remove old domain if we are renaming
  if (oldDomainToRemove) {
    aliases = aliases.filter(d => d !== oldDomainToRemove);
  }

  // 3. Add new domain
  if (newDomain && !aliases.includes(newDomain)) {
    aliases.push(newDomain);
  }

  // 4. Send updated list to Netlify
  const updateReq = await fetch(baseUrl, {
    method: 'PUT',
    headers: { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ domain_aliases: aliases })
  });

  if (!updateReq.ok) throw new Error('Failed to update Netlify domain aliases');
  return await updateReq.json();
}

// ── Main Handler ─────────────────────────────────────────────────────────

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
  // Handle CORS Preflight request
  if (event.httpMethod === 'OPTIONS') return { statusCode: 204, headers: getHeaders(event) };

  // SECURITY CHECK: Ensure only you (the Superadmin) can trigger this
  const authHeader = event.headers['authorization'];
  if (authHeader !== `Bearer ${process.env.SUPERADMIN_SECRET}`) {
    return { statusCode: 401, headers: getHeaders(event), body: JSON.stringify({ error: 'Unauthorized Access' }) };
  }

  const method = event.httpMethod;

  try {
    // ── GET: Fetch all active/inactive resorts for the dashboard
    if (method === 'GET') {
      const { data, error } = await supabase
        .from('resorts')
        .select('*')
        .order('created_at', { ascending: false });

      if (error) throw error;
      return { statusCode: 200, headers: getHeaders(event), body: JSON.stringify(data) };
    }

    // ── POST: Provision a Brand New Resort (With Owner Details)
    if (method === 'POST') {
      const { 
        name, 
        domain, 
        owner_name, 
        owner_phone, 
        owner_email, 
        owner_address 
      } = JSON.parse(event.body);
      
      if (!name || !domain) throw new Error("Missing name or domain");

      // Generate the custom enterprise license key
      const newLicense = generateLicenseKey();

      // 1. Add to Supabase with all owner details included
      const { data: resort, error } = await supabase
        .from('resorts')
        .insert([{ 
          name: name, 
          domain: domain, 
          is_active: true,
          license_number: newLicense,
          owner_name: owner_name || null,
          owner_phone: owner_phone || null,
          owner_email: owner_email || null,
          owner_address: owner_address || null,
          license_expires_at: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString()
        }])
        .select()
        .single();
      
      if (error) throw error;

      // 2. Add Domain to Netlify automatically (Non-blocking for testing)
      try {
        await updateNetlifyAliases(domain);
      } catch (netlifyErr) {
        console.warn("Netlify domain update failed, but resort was provisioned:", netlifyErr.message);
        // We don't throw here so the user can still test locally
      }

      return { statusCode: 201, headers: getHeaders(event), body: JSON.stringify(resort) };
    }

    // ── PATCH: Edit Details or Toggle License Status
    if (method === 'PATCH') {
      const payload = JSON.parse(event.body);
      const { id, action, isActive } = payload;
      
      if (!id) throw new Error("Missing resort ID");

      // Action: Edit All Resort Details (from Modal)
      if (action === 'edit_details') {
        const { name, newDomain, oldDomain, owner_name, owner_phone, owner_email, owner_address } = payload;
        
        // 1. Update Supabase with all fields
        const { data, error } = await supabase
          .from('resorts')
          .update({ 
            name: name,
            domain: newDomain,
            owner_name: owner_name,
            owner_phone: owner_phone,
            owner_email: owner_email,
            owner_address: owner_address
          })
          .eq('id', id)
          .select()
          .single();
        
        if (error) throw error;

        // 2. Swap domains in Netlify ONLY if the domain was actually changed
        if (newDomain && oldDomain && newDomain !== oldDomain) {
          await updateNetlifyAliases(newDomain, oldDomain);
        }

        return { statusCode: 200, headers: getHeaders(event), body: JSON.stringify(data) };
      }

      // Action: Toggle License (The Kill Switch)
      if (action === 'toggle_license') {
        if (typeof isActive !== 'boolean') throw new Error("Invalid active state");

        // We only update Supabase. RLS blocks data if false; Netlify domains remain active but empty.
        const { data, error } = await supabase
          .from('resorts')
          .update({ is_active: isActive })
          .eq('id', id)
          .select()
          .single();
        
        if (error) throw error;

        return { statusCode: 200, headers: getHeaders(event), body: JSON.stringify(data) };
      }
    }

    // Reject any other HTTP methods (PUT, DELETE)
    return { statusCode: 405, headers: getHeaders(event), body: JSON.stringify({ error: 'Method not allowed' }) };

  } catch (err) {
    console.error('Superadmin API Error:', err);
    return { statusCode: 500, headers: getHeaders(event), body: JSON.stringify({ error: err.message }) };
  }
};
