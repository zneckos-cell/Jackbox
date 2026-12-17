// Each column repeats at one depth interval. Mirror the whole strip around its baseline.
const wall = '<div class="strip">' + "<div><i></i><i></i><i></i><i></i></div>".repeat(15) + "</div>";
const side = `<div class="side">${wall}<div class="mirror">${wall}</div></div>`;
export const tunnel = `<div class="tunnel" aria-hidden="true">${side}${side}</div>`;
