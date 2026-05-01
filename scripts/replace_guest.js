const fs = require('fs');
let content = fs.readFileSync('public/js/guest.js', 'utf8');

const target = `async function loadApprovedFeed() {
  const container = document.getElementById('liveGuestFeed');
  if (!container) return;

  // Skeleton Loader
  container.innerHTML = Array(4).fill(0).map(() => \`<div class="room-card skeleton" style="height:300px;border-radius:12px;"></div>\`).join('');

  try {
    const res = await fetch('/api/guest-feed?status=approved');
    const posts = await res.json();
    
    // Attempt to get resort name from the title or window object
    const resortName = document.title.split(' - ')[0] || "The Resort";

    container.innerHTML = posts.map(p => {
      let urls = [];
      try {
        urls = JSON.parse(p.image_url);
        if (!Array.isArray(urls)) urls = [p.image_url];
      } catch(e) {
        urls = [p.image_url];
      }

      let parts = (p.caption || '').split('|||');
      let text = parts[0];
      let r = { like: 0, heart: 0, wow: 0, haha: 0 };
      if (parts[1]) {
        try { r = JSON.parse(parts[1]); } catch(e){}
      }

      let mediaHtml = urls.map(url => {
        if (url.match(/\\.(mp4|webm|ogg)$/i)) {
          return \`<video src="\${escapeHtml(url)}" controls style="width:100%;max-height:500px;object-fit:contain;background:#000;display:block;margin-bottom:2px;"></video>\`;
        }
        return \`<img src="\${escapeHtml(url)}" style="width:100%;max-height:500px;object-fit:contain;background:#000;display:block;margin-bottom:2px;">\`;
      }).join('');

      return \`
      <div class="room-card" style="border-radius:12px;overflow:hidden;background:white;padding:1.2rem;margin-bottom:1.5rem;box-shadow:0 4px 15px rgba(0,0,0,0.03);">
        <div style="display:flex;align-items:center;margin-bottom:1rem;">
          <div style="width:45px;height:45px;border-radius:50%;background:var(--brand-main);color:white;display:flex;align-items:center;justify-content:center;font-weight:bold;font-size:1.2rem;margin-right:1rem;">
            \${escapeHtml(p.guest_name).charAt(0).toUpperCase()}
          </div>
          <div>
            <div style="font-weight:bold;color:var(--brand-text);font-size:1rem;">\${escapeHtml(p.guest_name)}</div>
            <div style="font-size:0.8rem;color:var(--brand-text-muted);">is at <strong>\${escapeHtml(resortName)}</strong></div>
          </div>
        </div>
        <p style="font-size:0.95rem;color:var(--brand-text);margin-bottom:1rem;line-height:1.5;">\${escapeHtml(text).replace(/\\n/g, '<br>')}</p>
        <div style="margin: 0 -1.2rem 1rem -1.2rem;">
          \${mediaHtml}
        </div>
        <div style="display:flex;gap:1.5rem;border-top:1px solid var(--brand-border);padding-top:1rem;">
          <button onclick="reactToPost('\${p.id}', 'like')" style="background:none;border:none;cursor:pointer;color:var(--brand-text-muted);display:flex;align-items:center;gap:0.4rem;font-size:0.9rem;transition:transform 0.2s;" onmouseover="this.style.transform='scale(1.1)'" onmouseout="this.style.transform='scale(1)'"><span style="font-size:1.3rem">👍</span> \${r.like}</button>
          <button onclick="reactToPost('\${p.id}', 'heart')" style="background:none;border:none;cursor:pointer;color:var(--brand-text-muted);display:flex;align-items:center;gap:0.4rem;font-size:0.9rem;transition:transform 0.2s;" onmouseover="this.style.transform='scale(1.1)'" onmouseout="this.style.transform='scale(1)'"><span style="font-size:1.3rem">❤️</span> \${r.heart}</button>
          <button onclick="reactToPost('\${p.id}', 'wow')" style="background:none;border:none;cursor:pointer;color:var(--brand-text-muted);display:flex;align-items:center;gap:0.4rem;font-size:0.9rem;transition:transform 0.2s;" onmouseover="this.style.transform='scale(1.1)'" onmouseout="this.style.transform='scale(1)'"><span style="font-size:1.3rem">😮</span> \${r.wow}</button>
          <button onclick="reactToPost('\${p.id}', 'haha')" style="background:none;border:none;cursor:pointer;color:var(--brand-text-muted);display:flex;align-items:center;gap:0.4rem;font-size:0.9rem;transition:transform 0.2s;" onmouseover="this.style.transform='scale(1.1)'" onmouseout="this.style.transform='scale(1)'"><span style="font-size:1.3rem">😆</span> \${r.haha}</button>
        </div>
      </div>
      \`;
    }).join('');
  } catch (e) { console.error("Failed to load feed", e); }
}`;

const replacement = `let allFeedPosts = [];
let feedDisplayCount = 3;

function generateCollageHtml(urls) {
  if (!urls || urls.length === 0) return '';
  
  const getMedia = (url, style) => {
    if (url.match(/\\.(mp4|webm|ogg)$/i)) {
      return \`<video src="\${escapeHtml(url)}" controls style="\${style}; object-fit: cover; background: #000;"></video>\`;
    }
    return \`<img src="\${escapeHtml(url)}" style="\${style}; object-fit: cover; background: #000;">\`;
  };

  if (urls.length === 1) {
    return \`<div style="width:100%; max-height:500px; overflow:hidden;">\${getMedia(urls[0], 'width:100%; height:100%; max-height:500px;')}</div>\`;
  }
  if (urls.length === 2) {
    return \`
      <div style="display:grid; grid-template-columns: 1fr 1fr; gap: 2px; height: 350px;">
        \${getMedia(urls[0], 'width:100%; height:100%;')}
        \${getMedia(urls[1], 'width:100%; height:100%;')}
      </div>
    \`;
  }
  if (urls.length === 3) {
    return \`
      <div style="display:grid; grid-template-columns: 1fr; grid-template-rows: 250px 150px; gap: 2px;">
        \${getMedia(urls[0], 'width:100%; height:100%;')}
        <div style="display:grid; grid-template-columns: 1fr 1fr; gap: 2px; height: 100%;">
          \${getMedia(urls[1], 'width:100%; height:100%;')}
          \${getMedia(urls[2], 'width:100%; height:100%;')}
        </div>
      </div>
    \`;
  }
  if (urls.length === 4) {
    return \`
      <div style="display:grid; grid-template-columns: 1fr 1fr; grid-template-rows: 200px 200px; gap: 2px;">
        \${getMedia(urls[0], 'width:100%; height:100%;')}
        \${getMedia(urls[1], 'width:100%; height:100%;')}
        \${getMedia(urls[2], 'width:100%; height:100%;')}
        \${getMedia(urls[3], 'width:100%; height:100%;')}
      </div>
    \`;
  }
  
  // 5 or more images
  const extraCount = urls.length - 5;
  const fifthMedia = getMedia(urls[4], 'width:100%; height:100%;');
  let fifthContent = fifthMedia;
  if (extraCount > 0) {
    fifthContent = \`
      <div style="position:relative; width:100%; height:100%;">
        \${fifthMedia}
        <div style="position:absolute; inset:0; background:rgba(0,0,0,0.5); display:flex; align-items:center; justify-content:center; color:white; font-size:2rem; font-weight:bold;">
          +\${extraCount}
        </div>
      </div>
    \`;
  }

  return \`
    <div style="display:grid; grid-template-columns: 1fr; grid-template-rows: 200px 150px; gap: 2px;">
      <div style="display:grid; grid-template-columns: 1fr 1fr; gap: 2px; height: 100%;">
        \${getMedia(urls[0], 'width:100%; height:100%;')}
        \${getMedia(urls[1], 'width:100%; height:100%;')}
      </div>
      <div style="display:grid; grid-template-columns: 1fr 1fr 1fr; gap: 2px; height: 100%;">
        \${getMedia(urls[2], 'width:100%; height:100%;')}
        \${getMedia(urls[3], 'width:100%; height:100%;')}
        \${fifthContent}
      </div>
    </div>
  \`;
}

async function loadApprovedFeed() {
  const container = document.getElementById('liveGuestFeed');
  if (!container) return;

  // Skeleton Loader
  container.innerHTML = Array(3).fill(0).map(() => \`<div class="room-card skeleton" style="height:300px;border-radius:12px;margin-bottom:1.5rem;"></div>\`).join('');

  try {
    const res = await fetch('/api/guest-feed?status=approved');
    allFeedPosts = await res.json();
    feedDisplayCount = 3;
    renderFeedPosts();
  } catch (e) { console.error("Failed to load feed", e); }
}

function renderFeedPosts() {
  const container = document.getElementById('liveGuestFeed');
  if (!container) return;
  const resortName = document.title.split(' - ')[0] || "The Resort";
  
  const postsToShow = allFeedPosts.slice(0, feedDisplayCount);

  container.innerHTML = postsToShow.map(p => {
    let urls = [];
    try {
      urls = JSON.parse(p.image_url);
      if (!Array.isArray(urls)) urls = [p.image_url];
    } catch(e) {
      urls = [p.image_url];
    }

    let parts = (p.caption || '').split('|||');
    let text = parts[0];
    let r = { like: 0, heart: 0, wow: 0, haha: 0 };
    if (parts[1]) {
      try { r = JSON.parse(parts[1]); } catch(e){}
    }

    let mediaHtml = generateCollageHtml(urls);

    return \`
    <div class="room-card" style="border-radius:12px;overflow:hidden;background:white;padding:1.2rem;margin-bottom:1.5rem;box-shadow:0 4px 15px rgba(0,0,0,0.03);">
      <div style="display:flex;align-items:center;margin-bottom:1rem;">
        <div style="width:45px;height:45px;border-radius:50%;background:var(--brand-main);color:white;display:flex;align-items:center;justify-content:center;font-weight:bold;font-size:1.2rem;margin-right:1rem;">
          \${escapeHtml(p.guest_name).charAt(0).toUpperCase()}
        </div>
        <div>
          <div style="font-weight:bold;color:var(--brand-text);font-size:1rem;">\${escapeHtml(p.guest_name)}</div>
          <div style="font-size:0.8rem;color:var(--brand-text-muted);">is at <strong>\${escapeHtml(resortName)}</strong></div>
        </div>
      </div>
      <p style="font-size:0.95rem;color:var(--brand-text);margin-bottom:1rem;line-height:1.5;">\${escapeHtml(text).replace(/\\n/g, '<br>')}</p>
      <div style="margin: 0 -1.2rem 1rem -1.2rem;">
        \${mediaHtml}
      </div>
      <div style="display:flex;gap:1.5rem;border-top:1px solid var(--brand-border);padding-top:1rem;">
        <button onclick="reactToPost('\${p.id}', 'like')" style="background:none;border:none;cursor:pointer;color:var(--brand-text-muted);display:flex;align-items:center;gap:0.4rem;font-size:0.9rem;transition:transform 0.2s;" onmouseover="this.style.transform='scale(1.1)'" onmouseout="this.style.transform='scale(1)'"><span style="font-size:1.3rem">👍</span> \${r.like}</button>
        <button onclick="reactToPost('\${p.id}', 'heart')" style="background:none;border:none;cursor:pointer;color:var(--brand-text-muted);display:flex;align-items:center;gap:0.4rem;font-size:0.9rem;transition:transform 0.2s;" onmouseover="this.style.transform='scale(1.1)'" onmouseout="this.style.transform='scale(1)'"><span style="font-size:1.3rem">❤️</span> \${r.heart}</button>
        <button onclick="reactToPost('\${p.id}', 'wow')" style="background:none;border:none;cursor:pointer;color:var(--brand-text-muted);display:flex;align-items:center;gap:0.4rem;font-size:0.9rem;transition:transform 0.2s;" onmouseover="this.style.transform='scale(1.1)'" onmouseout="this.style.transform='scale(1)'"><span style="font-size:1.3rem">😮</span> \${r.wow}</button>
        <button onclick="reactToPost('\${p.id}', 'haha')" style="background:none;border:none;cursor:pointer;color:var(--brand-text-muted);display:flex;align-items:center;gap:0.4rem;font-size:0.9rem;transition:transform 0.2s;" onmouseover="this.style.transform='scale(1.1)'" onmouseout="this.style.transform='scale(1)'"><span style="font-size:1.3rem">😆</span> \${r.haha}</button>
      </div>
    </div>
    \`;
  }).join('');

  const controls = document.getElementById('feedPaginationControls');
  const btnMore = document.getElementById('btnShowMoreFeed');
  const btnLess = document.getElementById('btnShowLessFeed');

  if (controls && btnMore && btnLess) {
    if (allFeedPosts.length > 3) {
      controls.style.display = 'block';
      
      if (feedDisplayCount < allFeedPosts.length) {
        btnMore.style.display = 'inline-block';
        btnMore.onclick = () => {
          feedDisplayCount += 5;
          renderFeedPosts();
        };
      } else {
        btnMore.style.display = 'none';
      }
      
      if (feedDisplayCount > 3) {
        btnLess.style.display = 'inline-block';
        btnLess.onclick = () => {
          feedDisplayCount = 3;
          renderFeedPosts();
          // Scroll up slightly so they don't lose context
          document.getElementById('liveGuestFeed').scrollIntoView({ behavior: 'smooth', block: 'start' });
        };
      } else {
        btnLess.style.display = 'none';
      }
    } else {
      controls.style.display = 'none';
    }
  }
}`;

content = content.replace(target, replacement);
fs.writeFileSync('public/js/guest.js', content);
console.log('Replaced loadApprovedFeed with renderFeedPosts and generateCollageHtml');
