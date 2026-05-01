# Goal
Enable the Site Editor to accept `.gif` and `.mp4` files for all image upload fields, and ensure they render correctly in both the Admin Panel and the Guest Site.

## Background Context
Currently, the Site Editor uses CSS `background-image` or `<img src="...">` to render uploaded images. `.gif` files natively work with these, but `.mp4` files require a `<video>` element. Furthermore, the Site Editor saves uploaded files as Base64 strings in the database.

## ✅ Implementation Complete

### 1. Video Detection Helper
- Added `isVideoData(str)` function in both `admin.js` and `guest.js`
- Detects `data:video/mp4` and `data:video/webm` prefixes

### 2. Updated File Inputs (accept attributes)
- `seSectionBgImgInput_${sectionId}` → `accept="image/*,video/mp4"`
- `seCustomCardImg_${sIdx}_${bIdx}` → `accept="image/*,video/mp4"`
- `seDiningImg_${idx}` → `accept="image/*,video/mp4"`

### 3. Video Size Limit
- Enforced **5MB max** for video uploads across all handlers:
  - `handleSectionBgImageUpload`
  - `handleCustomCardImage`
  - `handleDiningImageUpload`

### 4. Admin Editor Video Backgrounds
- **Admin CSS:** Added `.bg-video` class (absolute positioned, object-fit cover, z-index 0)
- **Admin JS:**
  - `handleSectionBgImageUpload` → injects `<video>` for mp4 data instead of CSS background
  - `getSectionStyle` → skips `background-image` for video data
  - `injectSectionBgVideos()` → injects `<video>` elements on initial site editor render
  - `resetSectionBg` → removes video elements on reset
  - `renderCustomSections` → renders `<video>` for custom section bg
  - `renderCustomBlock` (card) → renders `<video>` inside card image area for mp4
  - `renderDiningEditor` → renders `<video>` inside dining image area for mp4

### 5. Guest Site Video Backgrounds
- **Guest CSS:** Added `.bg-video` class + `section { position: relative; overflow: hidden; }`
- **Guest JS:**
  - Section background loop → injects `<video>` for mp4 data instead of CSS background
  - Custom sections → renders `<video class="bg-video">` for section bg + card image videos
  - Dining cards → renders `<video>` for mp4 dining images
  - Content z-index managed to keep text above videos

## Verification Plan
1. Upload a small `.mp4` file as a Hero Background in the Site Editor.
2. Verify it plays in the Admin Panel preview.
3. Save changes.
4. Open the Guest Site and verify the video plays automatically behind the Hero content.
5. Repeat for a Custom Card image and verify it renders inside the card.
