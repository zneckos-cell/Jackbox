// Original decorative artwork for the room entry. It has no interactive elements.
export const entryArtwork = `<div class="entry-art" aria-hidden="true">
  <svg viewBox="0 0 360 260" xmlns="http://www.w3.org/2000/svg" focusable="false">
    <defs>
      <linearGradient id="pen" x2="0" y2="1">
        <stop stop-color="#fff"/><stop offset=".18" stop-color="#68efff"/>
        <stop offset=".45" stop-color="#3456bc"/><stop offset=".8" stop-color="#27194b"/><stop offset="1" stop-color="#ff79de"/>
      </linearGradient>
      <radialGradient id="spark">
        <stop stop-color="white"/><stop offset=".16" stop-color="#00ffff"/>
        <stop offset="1" stop-color="#009aff" stop-opacity="0"/>
      </radialGradient>
      <pattern id="grid" width="18" height="18" patternUnits="userSpaceOnUse">
        <path d="M0 18V0H18" stroke="#90dfff" stroke-opacity=".22" fill="none"/>
      </pattern>
      <linearGradient id="glass-front" x2="1" y2="1">
        <stop stop-color="#21465b"/><stop offset=".5" stop-color="#15263e"/><stop offset="1" stop-color="#29214b"/>
      </linearGradient>
      <linearGradient id="glass-edge" x2="1" y2="1">
        <stop stop-color="#00e5ff"/><stop offset=".55" stop-color="#8b5cf6"/><stop offset="1" stop-color="#ff2daa"/>
      </linearGradient>
      <radialGradient id="art-light"><stop stop-color="#8b5cf6" stop-opacity=".42"/><stop offset="1" stop-color="#8b5cf6" stop-opacity="0"/></radialGradient>
    </defs>
    <ellipse cx="185" cy="135" rx="174" ry="122" fill="url(#art-light)"/>
    <g fill="none" stroke="#63dfff">
      <ellipse cx="180" cy="225" rx="153" ry="30" opacity=".3"/>
      <ellipse cx="180" cy="225" rx="139" ry="24" stroke-dasharray="55 8 3 6" opacity=".65"/>
      <ellipse cx="180" cy="225" rx="122" ry="19" stroke="#bd73ff" stroke-width="2"/>
    </g>
    <ellipse cx="180" cy="223" rx="145" ry="28" fill="url(#spark)" opacity=".55"/>
    <g transform="translate(53 39) rotate(-12 105 85)">
      <rect x="3" y="7" width="207" height="162" rx="15" fill="#080d1a" stroke="#6747ad" stroke-width="2"/>
      <rect width="207" height="162" rx="15" fill="url(#glass-front)" stroke="#a48aff" stroke-width="2"/>
      <path d="M17 25h42M17 33h22" stroke="#a48aff" stroke-width="2" stroke-linecap="round"/>
      <path d="m23 124 40-57 39 44 31-32 48 45" fill="none" stroke="#bca9ff" stroke-width="3" stroke-linejoin="round"/>
      <circle cx="150" cy="54" r="13" fill="#ff2daa" fill-opacity=".7"/>
    </g>
    <g transform="translate(132 76) rotate(10 95 73)">
      <rect x="3" y="6" width="190" height="147" rx="14" fill="#070e19" stroke="#216578" stroke-width="2"/>
      <rect width="190" height="147" rx="14" fill="url(#glass-front)" stroke="url(#glass-edge)" stroke-width="2.5"/>
      <rect width="190" height="147" rx="14" fill="url(#grid)"/>
      <path d="M67 2h41L48 145H7zM115 2h8L63 145h-8z" fill="#abefff" opacity=".08"/>
      <path d="M16 23h39M16 30h18" stroke="#72e8f4" stroke-width="2" stroke-linecap="round"/>
      <path d="M19 106c19-48 38-54 57-21s38 32 59-15" fill="none" stroke="#00e5ff" opacity=".14" stroke-width="12" stroke-linecap="round"/>
      <g transform="translate(135 70) rotate(-65)">
        <circle r="26" fill="url(#spark)"/>
        <path d="M0 0 20-9h105q10 9 0 18H20Z" fill="url(#pen)" stroke="#bcecff"/>
        <path d="M0 0 20-9V9Z" fill="#e1fcff"/>
        <path d="M22-9V9M27-9V9M112-9V9" stroke="#00faff" stroke-width="2"/>
        <path d="M47-4h52" stroke="white" stroke-width="2" stroke-linecap="round"/>
      </g>
      <path d="M19 106c19-48 38-54 57-21s38 32 59-15" fill="none" stroke="#00e5ff" stroke-width="4" stroke-linecap="round"/>
      <path d="m145 107 11 11 21-27" fill="none" stroke="#c1a6ff" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>
    </g>
    <path d="m301 47 4 9 10 3-10 4-4 10-3-10-10-4 10-3z" fill="#00e5ff"/>
    <path d="m39 188 3 6 7 3-7 2-3 7-2-7-7-2 7-3z" fill="#ff2daa"/>
  </svg>
</div>`;
