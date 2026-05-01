const { createClient } = require('@supabase/supabase-js');
const { getTenantId } = require('./utils/tenant');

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
  if (event.httpMethod !== 'GET') return { statusCode: 405, headers: getHeaders(event), body: 'Method Not Allowed' };

  try {
    // 1. Identify the Resort (Tenant)
    const resortId = await getTenantId(event);

    const authHeader = event.headers.authorization;
    if (!authHeader) throw new Error("Missing authorization token.");
    const token = authHeader.replace('Bearer ', '');

    const { data: { user }, error: authErr } = await supabase.auth.getUser(token);
    if (authErr || !user) throw new Error("Invalid or expired session.");

    // 2. Verify User belongs to this Resort and is Master
    const { data: profile } = await supabase
      .from('staff_profiles')
      .select('role, resort_id')
      .eq('id', user.id)
      .single();
    
    if (!profile || profile.resort_id !== resortId || profile.role !== 'master') {
      return { statusCode: 403, headers: getHeaders(event),
        body: JSON.stringify({ error: "Access Denied: You do not have permission to manage staff for this resort." }) 
      };
    }

    // 3. Fetch staff profiles for THIS resort
    const { data: staffProfiles, error: staffErr } = await supabase
      .from('staff_profiles')
      .select('*')
      .eq('resort_id', resortId)
      .order('created_at', { ascending: true });
    
    if (staffErr) throw staffErr;

    // 4. Fetch auth users (to get emails)
    const { data: authUsers, error: usersErr } = await supabase.auth.admin.listUsers();
    if (usersErr) throw usersErr;

    // Join data
    const staffList = staffProfiles.map(staff => {
      const authUser = authUsers.users.find(u => u.id === staff.id);
      return {
        ...staff,
        email: authUser ? authUser.email : 'No Email'
      };
    });

    return { statusCode: 200, headers: getHeaders(event), body: JSON.stringify(staffList) };
  } catch (err) {
    console.error('get-employees error:', err);
    const statusCode = err.message.includes('Unauthorized') || err.message.includes('Subscription') ? 401 : 400;
    return { statusCode, headers: getHeaders(event), body: JSON.stringify({ error: err.message }) };
  }
};
