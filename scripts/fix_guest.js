const fs = require('fs');

let content = fs.readFileSync('public/js/guest.js', 'utf8');

// The new collage HTML generator
const collageFunc = `
let allFeedPosts = [];
let feedDisplayCount = 3;

function generateCollageHtml(urls, postId) {
  if (!urls || urls.length === 0) return '';
  
  const getMedia = (url, style, index) => {
    const isVideo = url.match(/\\.(mp4|webm|ogg)$/i);
    const mediaTag = isVideo 
      ? \`<video src="\${escapeHtml(url)}" style="\${style}; object-fit: cover; background: #000; cursor:pointer;" onclick="openLightbox('\${postId}', \${index})"></video>\`
      : \`<img src="\${escapeHtml(url)}" style="\${style}; object-fit: cover; background: #000; cursor:pointer;" onclick="openLightbox('\${postId}', \${index})">\`;
    
    if (isVideo) {
      return \`<div style="position:relative; width:100%; height:100%;">\${mediaTag}<div style="position:absolute; inset:0; display:flex; align-items:center; justify-content:center; pointer-events:none;"><div style="width:50px;height:50px;background:rgba(0,0,0,0.6);border-radius:50%;display:flex;align-items:center;justify-content:center;"><div style="width:0;height:0;border-top:10px solid transparent;border-left:15px solid white;border-bottom:10px solid transparent;margin-left:5px;"></div></div></div></div>\`;
    }
    return mediaTag;
  };

  if (urls.length === 1) {
    return \`<div style="width:100%; max-height:500px; overflow:hidden;">\${getMedia(urls[0], 'width:100%; height:100%; max-height:500px;', 0)}</div>\`;
  }
  if (urls.length === 2) {
    return \`
      <div style="display:grid; grid-template-columns: 1fr 1fr; gap: 2px; height: 350px;">
        \${getMedia(urls[0], 'width:100%; height:100%;', 0)}
        \${getMedia(urls[1], 'width:100%; height:100%;', 1)}
      </div>
    \`;
  }
  if (urls.length === 3) {
    return \`
      <div style="display:grid; grid-template-columns: 1fr; grid-template-rows: 250px 150px; gap: 2px;">
        \${getMedia(urls[0], 'width:100%; height:100%;', 0)}
        <div style="display:grid; grid-template-columns: 1fr 1fr; gap: 2px; height: 100%;">
          \${getMedia(urls[1], 'width:100%; height:100%;', 1)}
          \${getMedia(urls[2], 'width:100%; height:100%;', 2)}
        </div>
      </div>
    \`;
  }
  
  // 4 or more images: 2x2 grid. If > 4, the 4th image gets a "+X" overlay
  const extraCount = urls.length - 4;
  const fourthMedia = getMedia(urls[3], 'width:100%; height:100%;', 3);
  let fourthContent = fourthMedia;
  if (extraCount > 0) {
    fourthContent = \`
      <div style="position:relative; width:100%; height:100%; cursor:pointer;" onclick="openLightbox('\${postId}', 3)">
        \${fourthMedia}
        <div style="position:absolute; inset:0; background:rgba(0,0,0,0.6); display:flex; align-items:center; justify-content:center; color:white; font-size:2.5rem; font-weight:bold; pointer-events:none;">
          +\${extraCount}
        </div>
      </div>
    \`;
  }

  return \`
    <div style="display:grid; grid-template-columns: 1fr 1fr; grid-template-rows: 200px 200px; gap: 2px;">
      \${getMedia(urls[0], 'width:100%; height:100%;', 0)}
      \${getMedia(urls[1], 'width:100%; height:100%;', 1)}
      \${getMedia(urls[2], 'width:100%; height:100%;', 2)}
      \${fourthContent}
    </div>
  \`;
}
`;

// Replace loadApprovedFeed with the new pagination logic
const matchRegex = /async function loadApprovedFeed\(\) \{[\s\S]*?catch \(e\) \{ console\.error\("Failed to load feed", e\); \}\n\}/;

const renderFuncs = `async function loadApprovedFeed() {
  const container = document.getElementById('liveGuestFeed');
  if (!container) return;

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

    let mediaHtml = generateCollageHtml(urls, p.id);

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

content = content.replace(matchRegex, collageFunc + '\\n' + renderFuncs);

const reactRegex = /window\.reactToPost = async function\\(id, type\\) \\{[\\s\\S]*?\\};/;
const newReact = `window.reactToPost = async function(id, type) {
  try {
    const res = await fetch('/api/guest-feed', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'react', id, type })
    });
    if (res.ok) {
      const newDataRes = await fetch('/api/guest-feed?status=approved');
      allFeedPosts = await newDataRes.json();
      renderFeedPosts();
    }
  } catch(e) {
    console.error("Reaction failed", e);
  }
};`;

content = content.replace(reactRegex, newReact);

const lightboxCode = `
// ── LIGHTBOX LOGIC ────────────────────────────────────────────────────────────
let lightboxUrls = [];
let lightboxCurrentIndex = 0;

window.openLightbox = function(postId, index) {
  const post = allFeedPosts.find(p => p.id === postId);
  if (!post) return;
  try {
    lightboxUrls = JSON.parse(post.image_url);
    if (!Array.isArray(lightboxUrls)) lightboxUrls = [post.image_url];
  } catch(e) {
    lightboxUrls = [post.image_url];
  }
  lightboxCurrentIndex = index || 0;
  
  const lightbox = document.getElementById('mediaLightbox');
  if (lightbox) {
    lightbox.style.display = 'flex';
    document.body.style.overflow = 'hidden';
    renderLightboxMedia();
  }
};

window.closeLightbox = function() {
  const lightbox = document.getElementById('mediaLightbox');
  if (lightbox) {
    lightbox.style.display = 'none';
    document.body.style.overflow = '';
    document.getElementById('lightboxContent').innerHTML = ''; // Stop video
  }
};

window.prevLightboxMedia = function() {
  if (lightboxCurrentIndex > 0) {
    lightboxCurrentIndex--;
    renderLightboxMedia();
  }
};

window.nextLightboxMedia = function() {
  if (lightboxCurrentIndex < lightboxUrls.length - 1) {
    lightboxCurrentIndex++;
    renderLightboxMedia();
  }
};

window.renderLightboxMedia = function() {
  const url = lightboxUrls[lightboxCurrentIndex];
  const container = document.getElementById('lightboxContent');
  const controls = document.getElementById('lightboxControls');
  
  if (url.match(/\\.(mp4|webm|ogg)$/i)) {
    container.innerHTML = \`<video src="\${escapeHtml(url)}" controls autoplay style="max-width:100%; max-height:80vh; object-fit:contain;"></video>\`;
  } else {
    container.innerHTML = \`<img src="\${escapeHtml(url)}" style="max-width:100%; max-height:80vh; object-fit:contain;">\`;
  }
  
  if (lightboxUrls.length > 1) {
    controls.style.display = 'flex';
    controls.children[0].disabled = (lightboxCurrentIndex === 0);
    controls.children[1].disabled = (lightboxCurrentIndex === lightboxUrls.length - 1);
    controls.children[0].style.opacity = (lightboxCurrentIndex === 0) ? '0.5' : '1';
    controls.children[1].style.opacity = (lightboxCurrentIndex === lightboxUrls.length - 1) ? '0.5' : '1';
    controls.children[0].style.cursor = (lightboxCurrentIndex === 0) ? 'default' : 'pointer';
    controls.children[1].style.cursor = (lightboxCurrentIndex === lightboxUrls.length - 1) ? 'default' : 'pointer';
  } else {
    controls.style.display = 'none';
  }
};

document.addEventListener('keydown', (e) => {
  if (document.getElementById('mediaLightbox') && document.getElementById('mediaLightbox').style.display === 'flex') {
    if (e.key === 'Escape') closeLightbox();
    if (e.key === 'ArrowLeft') prevLightboxMedia();
    if (e.key === 'ArrowRight') nextLightboxMedia();
  }
});
`;

if (!content.includes('window.openLightbox')) {
  content += '\\n' + lightboxCode;
} else {
  // Replace existing lightbox code if it somehow exists
  content = content.replace(/\/\/ ── LIGHTBOX LOGIC[\s\S]*$/, lightboxCode);
}

fs.writeFileSync('public/js/guest.js', content);
console.log('Successfully rewrote guest.js!');
