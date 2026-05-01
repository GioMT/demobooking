const fs = require('fs');
const env = fs.readFileSync('.env', 'utf8').split('\n').reduce((acc, line) => {
  const [k, ...v] = line.split('=');
  if (k) acc[k.trim()] = v.join('=').trim().replace(/^['"]|['"]$/g, '');
  return acc;
}, {});
const { createClient } = require('@supabase/supabase-js');
const supabase = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_KEY);
async function run() {
  // Count bookings per resort
  const { data: allBookings } = await supabase.from('bookings').select('resort_id');
  const counts = {};
  (allBookings || []).forEach(b => { counts[b.resort_id] = (counts[b.resort_id] || 0) + 1; });
  console.log('BOOKINGS PER RESORT:', JSON.stringify(counts, null, 2));

  // Count rooms per resort
  const { data: allRooms } = await supabase.from('rooms').select('resort_id');
  const rCounts = {};
  (allRooms || []).forEach(r => { rCounts[r.resort_id] = (rCounts[r.resort_id] || 0) + 1; });
  console.log('ROOMS PER RESORT:', JSON.stringify(rCounts, null, 2));
  
  // Check the staff profile resort_id and the resorts list
  const { data: resorts } = await supabase.from('resorts').select('id, name, domain').order('created_at', { ascending: false });
  console.log('RESORTS (newest first):', JSON.stringify(resorts, null, 2));
}
run();
