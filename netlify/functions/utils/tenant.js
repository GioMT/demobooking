const { createClient } = require('@supabase/supabase-js');

// Initialize a internal supabase client for tenant lookups
const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SERVICE_KEY
);

/**
 * Identifies the tenant (resort) based on the request domain.
 * @param {Object} event - The Netlify function event object.
 * @returns {Promise<string>} - The UUID of the resort.
 */
async function getTenantId(event) {
  const host = event.headers.host || '';
  
  // 1. Handle Local Development & Netlify Previews
  if (host.includes('localhost') || host.includes('netlify.app')) {
    const queryParams = event.queryStringParameters || {};
    if (queryParams.test_resort_id) return queryParams.test_resort_id;

    // Prioritize routing by authenticated user's resort if available
    const authHeader = event.headers.authorization || event.headers.Authorization;
    if (authHeader) {
      const token = authHeader.replace('Bearer ', '');
      const { data, error } = await supabase.auth.getUser(token);
      if (data && data.user) {
        const { data: profile } = await supabase
          .from('staff_profiles')
          .select('resort_id')
          .eq('id', data.user.id)
          .single();
        if (profile && profile.resort_id) {
          return profile.resort_id;
        }
      }
    }


    // Support subdomains like "avellanosbeach.localhost:8888"
    const sub = host.split('.')[0];
    let resortData;

    if (sub && sub !== 'localhost') {
      const { data } = await supabase
        .from('resorts')
        .select('id, is_active')
        .ilike('domain', `${sub}%`)
        .single();
      resortData = data;
    }

    // Default: Fetch the most recently created resort for testing
    if (!resortData) {
      const { data } = await supabase
        .from('resorts')
        .select('id, is_active')
        .order('created_at', { ascending: false })
        .limit(1)
        .single();
      resortData = data;
    }
    
    if (resortData) {
      if (!resortData.is_active) {
        throw new Error('Subscription Suspended: Please contact Valk Horizon Ltd.');
      }
      return resortData.id;
    }
  }

  // 2. Production Domain Lookup
  const { data, error } = await supabase
    .from('resorts')
    .select('id, is_active')
    .eq('domain', host)
    .single();

  if (error || !data) {
    console.error(`Tenant lookup failed for host: ${host}`);
    throw new Error(`Unauthorized: No resort provisioned for ${host}`);
  }

  // 3. Subscription/Kill-Switch Check
  if (!data.is_active) {
    throw new Error('Subscription Suspended: Please contact Valk Horizon Ltd.');
  }

  return data.id;
}

module.exports = { getTenantId };
