const fs = require('fs');

const payload = fs.readFileSync('guest_replacement_payload.txt', 'utf8');
let content = fs.readFileSync('public/js/guest.js', 'utf8');

const regex = /async function loadApprovedFeed\(\) \{[\s\S]*?window\.reactToPost = async function\(id, type\) \{[\s\S]*?\n\};\n?/;

content = content.replace(regex, payload + '\n');
fs.writeFileSync('public/js/guest.js', content);
console.log('Successfully injected guest.js updates!');
