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
  if (event.httpMethod !== 'POST') return { statusCode: 405, headers: getHeaders(event), body: 'Method Not Allowed' };

  try {
    // 1. Identify the Resort (Tenant)
    const resortId = await getTenantId(event);

    const authHeader = event.headers.authorization;
    if (!authHeader) throw new Error("Missing authorization token.");
    const token = authHeader.replace('Bearer ', '');

    const { data: { user }, error: authErr } = await supabase.auth.getUser(token);
    if (authErr || !user) throw new Error("Invalid or expired session.");

    const { data: profile } = await supabase
      .from('staff_profiles')
      .select('role, resort_id')
      .eq('id', user.id)
      .single();
    
    if (!profile || profile.resort_id !== resortId || profile.role !== 'master') {
      return { statusCode: 403, headers: getHeaders(event),
        body: JSON.stringify({ error: "Access Denied: You do not have permission to create staff for this resort." }) 
      };
    }

    const { email, password, firstName, lastName, phone, role, avatarUrl } = JSON.parse(event.body);

    // 2. Get the custom business tag for this resort
    const { data: contentData } = await supabase
      .from('site_content')
      .select('value')
      .eq('resort_id', resortId)
      .eq('key', 'business_tag')
      .single();
    
    const tag = (contentData && contentData.value) ? contentData.value : 'VLKN';

    // 3. Find the highest existing ID with this tag for THIS resort
    const { data: existingStaff } = await supabase.from('staff_profiles')
      .select('emp_id')
      .eq('resort_id', resortId)
      .ilike('emp_id', `${tag}%`)
      .order('emp_id', { ascending: false })
      .limit(1);

    let nextNum = 1;
    if (existingStaff && existingStaff.length > 0 && existingStaff[0].emp_id) {
      const highestStr = existingStaff[0].emp_id.replace(tag, '');
      const highestNum = parseInt(highestStr, 10);
      if (!isNaN(highestNum)) nextNum = highestNum + 1;
    }
    const newEmpId = `${tag}${String(nextNum).padStart(4, '0')}`;

    // 4. Create Auth User
    const { data: newAuthUser, error: createErr } = await supabase.auth.admin.createUser({
      email: email,
      password: password,
      email_confirm: true 
    });
    if (createErr) throw createErr;

    // 5. Create Staff Profile with new emp_id, resort_id, and avatar
    const { error: profileErr } = await supabase.from('staff_profiles').insert([{
      id: newAuthUser.user.id,
      emp_id: newEmpId,
      first_name: firstName,
      last_name: lastName,
      phone: phone || '',
      role: role || 'staff',
      status: 'Probation',
      avatar_url: avatarUrl || null,
      resort_id: resortId
    }]);
    if (profileErr) throw profileErr;

    return { statusCode: 200, headers: getHeaders(event), body: JSON.stringify({ message: `Employee account created! ID: ${newEmpId}`, emp_id: newEmpId }) };
  } catch (err) {
    console.error('add-employee error:', err);
    const statusCode = err.message.includes('Unauthorized') || err.message.includes('Subscription') ? 401 : 400;
    return { statusCode, headers: getHeaders(event), body: JSON.stringify({ error: err.message }) };
  }
};