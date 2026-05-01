// netlify/functions/guest-feed.js

const { createClient } = require('@supabase/supabase-js');
const { getTenantId } = require('./utils/tenant');
const { requireStaffAuth, sanitizeText } = require('./utils/auth');

const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SERVICE_KEY
);

const headers = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
  'Access-Control-Allow-Methods': 'GET, POST, PATCH, DELETE, OPTIONS',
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

  try {
    // 1. Identify the Resort (Tenant)
    const resortId = await getTenantId(event);

    // GET: Fetch posts
    if (method === 'GET') {
      const status = event.queryStringParameters?.status;
      let query = supabase
        .from('guest_feed')
        .select('*')
        .eq('resort_id', resortId)
        .order('created_at', { ascending: false });

      if (status) query = query.eq('status', status);

      const { data, error } = await query;
      if (error) throw error;
      return { statusCode: 200, headers: getHeaders(event), body: JSON.stringify(data) };
    }

    // POST: Upload image and create pending post
    if (method === 'POST') {
      const payload = JSON.parse(event.body);

      if (payload.action === 'get-upload-urls') {
        const { files } = payload;
        const urls = [];
        for (const file of files) {
          const fileName = `${resortId}/post_${Date.now()}_${Math.random().toString(36).substring(7)}.${file.ext}`;
          const { data, error } = await supabase.storage.from('guest-photos').createSignedUploadUrl(fileName);
          if (error) throw error;
          const { data: publicUrlData } = supabase.storage.from('guest-photos').getPublicUrl(fileName);
          urls.push({ token: data.token, path: data.path, signedUrl: data.signedUrl, publicUrl: publicUrlData.publicUrl });
        }
        return { statusCode: 200, headers: getHeaders(event), body: JSON.stringify({ urls }) };
      }

      if (payload.action === 'create-post-direct') {
        const { guestName, guestRef, caption, avatarUrl, imageUrls } = payload;
        const finalImageString = JSON.stringify(imageUrls);
        const initialReactions = { like: 0, heart: 0, wow: 0, haha: 0 };
        const finalCaption = `${sanitizeText(caption || '')}|||${JSON.stringify(initialReactions)}`;

        let { data: dbData, error: dbError } = await supabase.from('guest_feed').insert([{
          guest_name: sanitizeText(guestName),
          guest_ref: sanitizeText(guestRef || ''),
          caption: finalCaption,
          image_url: finalImageString,
          avatar_url: avatarUrl || null,
          status: 'pending',
          resort_id: resortId
        }]).select().single();
        
        if (dbError) {
          ({ data: dbData, error: dbError } = await supabase.from('guest_feed').insert([{
            guest_name: sanitizeText(guestName),
            guest_ref: sanitizeText(guestRef || ''),
            caption: finalCaption,
            image_url: finalImageString,
            avatar_url: avatarUrl || null,
            status: 'pending'
          }]).select().single());
        }

        if (dbError) throw dbError;
        return { statusCode: 201, headers: getHeaders(event), body: JSON.stringify(dbData) };
      }

      const fileExt = payload.imageExt || 'jpg';
      // Tag filename with resortId for better organization in storage
      const fileName = `${resortId}/post_${Date.now()}_${Math.random().toString(36).substring(7)}.${fileExt}`;
      const buffer = Buffer.from(payload.imageBase64.replace(/^data:image\/\w+;base64,/, ""), 'base64');

      // 1. Upload to Storage Bucket
      const { error: uploadError } = await supabase.storage
        .from('guest-photos')
        .upload(fileName, buffer, { contentType: `image/${fileExt}` });

      if (uploadError) throw uploadError;

      // 2. Get Public URL
      const { data: publicUrlData } = supabase.storage.from('guest-photos').getPublicUrl(fileName);
      const finalImageUrl = publicUrlData.publicUrl;

      // 3. Save to Database
      const { data: dbData, error: dbError } = await supabase.from('guest_feed').insert([{
        guest_name: sanitizeText(payload.guestName),
        guest_ref: sanitizeText(payload.guestRef || ''),
        caption: sanitizeText(payload.caption || ''),
        image_url: finalImageUrl,
        status: 'pending',
        resort_id: resortId // Multi-tenancy tagging
      }]).select().single();

      if (dbError) throw dbError;
      return { statusCode: 201, headers: getHeaders(event), body: JSON.stringify(dbData) };
    }

    // PATCH: Approve/Reject or React
    if (method === 'PATCH') {
      const body = JSON.parse(event.body);

      // Public reaction (no auth needed)
      if (body.action === 'react') {
        const { id, type } = body;
        const validTypes = ['like', 'heart', 'wow', 'haha'];
        if (!id || !validTypes.includes(type)) {
          return { statusCode: 400, headers: getHeaders(event), body: JSON.stringify({ error: 'Invalid reaction' }) };
        }

        // Fetch the current post
        const { data: post, error: fetchErr } = await supabase
          .from('guest_feed')
          .select('caption')
          .eq('id', id)
          .single();

        if (fetchErr) throw fetchErr;

        // Parse reactions from caption (format: "text|||{json}")
        let parts = (post.caption || '').split('|||');
        let text = parts[0];
        let reactions = { like: 0, heart: 0, wow: 0, haha: 0 };
        if (parts[1]) {
          try { reactions = JSON.parse(parts[1]); } catch(e) {}
        }

        // Increment the reaction
        reactions[type] = (reactions[type] || 0) + 1;

        // Save back
        const newCaption = `${text}|||${JSON.stringify(reactions)}`;
        const { data, error } = await supabase
          .from('guest_feed')
          .update({ caption: newCaption })
          .eq('id', id)
          .select()
          .single();

        if (error) throw error;
        return { statusCode: 200, headers: getHeaders(event), body: JSON.stringify(data) };
      }

      // Staff-only: Approve or Reject
      await requireStaffAuth(event, resortId);
      const { id, status } = body;
      const { data, error } = await supabase
        .from('guest_feed')
        .update({ status })
        .eq('id', id)
        .eq('resort_id', resortId) // Security: scope to tenant
        .select()
        .single();

      if (error) throw error;
      return { statusCode: 200, headers: getHeaders(event), body: JSON.stringify(data) };
    }

    return { statusCode: 405, headers: getHeaders(event), body: JSON.stringify({ error: 'Method not allowed' }) };

  } catch (err) {
    console.error('guest-feed function error:', err);
    const statusCode = err.message.includes('Unauthorized') || err.message.includes('Subscription') ? 401 : 500;
    return { statusCode, headers: getHeaders(event), body: JSON.stringify({ error: err.message }) };
  }
};
