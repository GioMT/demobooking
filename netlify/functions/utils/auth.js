const { createClient } = require('@supabase/supabase-js');

const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SERVICE_KEY
);

/**
 * Verifies that the request has a valid staff session (Bearer token)
 * and that the authenticated user belongs to the given resort.
 * 
 * @param {Object} event - The Netlify function event object.
 * @param {string} resortId - The resolved tenant/resort ID.
 * @param {Object} [options] - Optional configuration.
 * @param {boolean} [options.requireMaster] - If true, requires role === 'master'.
 * @returns {Promise<{user: Object, profile: Object}>} The authenticated user and their staff profile.
 * @throws {Error} If authentication or authorization fails.
 */
async function requireStaffAuth(event, resortId, options = {}) {
  const authHeader = event.headers.authorization || event.headers.Authorization;
  if (!authHeader) throw new Error('Unauthorized: Missing authorization token.');
  const token = authHeader.replace('Bearer ', '');

  const { data: { user }, error: authErr } = await supabase.auth.getUser(token);
  if (authErr || !user) throw new Error('Unauthorized: Invalid or expired session.');

  const { data: profile } = await supabase
    .from('staff_profiles')
    .select('role, resort_id')
    .eq('id', user.id)
    .single();

  if (!profile || (profile.resort_id !== resortId && profile.role !== 'master')) {
    throw new Error('Unauthorized: You do not belong to this resort.');
  }

  if (options.requireMaster && profile.role !== 'master') {
    throw new Error('Unauthorized: Master admin privileges required.');
  }

  return { user, profile };
}

/**
 * Sanitizes a string by stripping all HTML tags.
 * Use for any user-supplied text that will be rendered in the browser.
 * 
 * @param {string} str - The input string to sanitize.
 * @returns {string} The string with HTML tags removed.
 */
function sanitizeText(str) {
  if (typeof str !== 'string') return str;
  return str.replace(/<[^>]*>/g, '');
}

module.exports = { requireStaffAuth, sanitizeText };
