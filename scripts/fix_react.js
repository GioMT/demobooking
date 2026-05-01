const fs = require('fs');
let content = fs.readFileSync('public/js/guest.js', 'utf8');

const target = `window.reactToPost = async function(id, type) {
  try {
    const res = await fetch('/api/guest-feed', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'react', id, type })
    });
    if (res.ok) loadApprovedFeed(); // Refresh the feed dynamically
  } catch(e) {
    console.error("Reaction failed", e);
  }
};`;

const replacement = `window.reactToPost = async function(id, type) {
  try {
    const res = await fetch('/api/guest-feed', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'react', id, type })
    });
    if (res.ok) {
      // Just re-fetch the data and render without resetting pagination
      const newDataRes = await fetch('/api/guest-feed?status=approved');
      allFeedPosts = await newDataRes.json();
      renderFeedPosts();
    }
  } catch(e) {
    console.error("Reaction failed", e);
  }
};`;

content = content.replace(target, replacement);
fs.writeFileSync('public/js/guest.js', content);
console.log('Fixed reactToPost');
