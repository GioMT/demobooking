const fs = require('fs');
let code = fs.readFileSync('public/js/admin.js', 'utf8');

const regex = /<!-- ── TEMPLATE SELECTOR ── -->[\s\S]*?<\/div>\s*<\/div>/m;

const replacement = `  <!-- ── TOP NAVIGATION BAR ── -->
  <div class="se-section">
    <div class="se-section-label">Top Navigation Bar</div>
    <div id="seSection_navbar" style="position:relative; border-radius:16px; padding:2rem; background:var(--brand-surface); border:1px solid var(--brand-border); margin-bottom: 2rem;">
      \${getSectionBgActionsHtml('navbar')}
      <div style="display:flex; justify-content:space-between; align-items:center;">
        <div class="se-editable nav-logo" contenteditable="true" data-se-key="nav_brand" style="font-family: var(--font-heading); font-size:1.5rem; font-weight:600; color:var(--brand-text);text-decoration:none;">\${v('nav_brand', "Your <span>Resort</span>")}</div>
        <div class="nav-links" style="display:flex; gap:2.5rem; list-style:none; margin:0; padding:0;">
          <span class="se-editable" contenteditable="true" data-se-key="header_nav_1" style="font-size:0.9rem; font-weight:500; color:var(--brand-text-muted);text-decoration:none;">\${v('header_nav_1', 'Rooms')}</span>
          <span class="se-editable" contenteditable="true" data-se-key="header_nav_2" style="font-size:0.9rem; font-weight:500; color:var(--brand-text-muted);text-decoration:none;">\${v('header_nav_2', 'Activities')}</span>
          <span class="se-editable" contenteditable="true" data-se-key="header_nav_3" style="font-size:0.9rem; font-weight:500; color:var(--brand-text-muted);text-decoration:none;">\${v('header_nav_3', 'Places')}</span>
          <span class="se-editable" contenteditable="true" data-se-key="header_nav_4" style="font-size:0.9rem; font-weight:500; color:var(--brand-text-muted);text-decoration:none;">\${v('header_nav_4', 'Stories')}</span>
          <span class="se-editable" contenteditable="true" data-se-key="header_nav_5" style="font-size:0.9rem; font-weight:500; color:var(--brand-text-muted);text-decoration:none;">\${v('header_nav_5', 'Location')}</span>
        </div>
      </div>
    </div>
  </div>`;

code = code.replace(regex, replacement);

// Wait, I need to make sure the inline styles match guest.css because .nav-logo and .nav-links are NOT in templates.css usually, they are in guest.css.
// Actually, earlier I said NOT to use inline styles if templates.css handles them. But templates.css ONLY handles .section-title, etc. 
// For .nav-logo, templates.css has: `[data-template] .nav-logo { font-family: var(--font-serif); }`
// So I should keep the HTML clean so it picks up the CSS classes!
// Oh wait, `admin.html` already loads `guest.css` and `templates.css`. So I don't need ANY inline styles for nav-logo or nav-links!

const cleanReplacement = `  <!-- ── TOP NAVIGATION BAR ── -->
  <div class="se-section">
    <div class="se-section-label">Top Navigation Bar</div>
    <div id="seSection_navbar" style="position:relative; border-radius:16px; padding:2rem; background:var(--brand-surface); border:1px solid var(--brand-border); margin-bottom: 2rem;">
      \${getSectionBgActionsHtml('navbar')}
      <div style="display:flex; justify-content:space-between; align-items:center;">
        <a class="nav-logo se-editable" href="#" onclick="return false;" contenteditable="true" data-se-key="nav_brand">\${v('nav_brand', "Your <span>Resort</span>")}</a>
        <ul class="nav-links">
          <li><a class="se-editable" href="#" onclick="return false;" contenteditable="true" data-se-key="header_nav_1">\${v('header_nav_1', 'Rooms')}</a></li>
          <li><a class="se-editable" href="#" onclick="return false;" contenteditable="true" data-se-key="header_nav_2">\${v('header_nav_2', 'Activities')}</a></li>
          <li><a class="se-editable" href="#" onclick="return false;" contenteditable="true" data-se-key="header_nav_3">\${v('header_nav_3', 'Places')}</a></li>
          <li><a class="se-editable" href="#" onclick="return false;" contenteditable="true" data-se-key="header_nav_4">\${v('header_nav_4', 'Stories')}</a></li>
          <li><a class="se-editable" href="#" onclick="return false;" contenteditable="true" data-se-key="header_nav_5">\${v('header_nav_5', 'Location')}</a></li>
        </ul>
      </div>
    </div>
  </div>`;

code = code.replace(regex, cleanReplacement);

fs.writeFileSync('public/js/admin.js', code);
