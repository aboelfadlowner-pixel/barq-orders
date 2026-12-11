// مسارات محلية <-> file:// URL بشكل يشتغل على Linux/Mac/Windows.
// الـ opts.windows بتسمح باختبار منطق Windows على أي نظام (paths-selftest.js).
const url = require('url');
function toFileUrl(p, opts) {
  const win = !!(opts && opts.windows);
  return url.pathToFileURL(p, win ? { windows: true } : undefined).href;
}
// الجزء النسبي من URL ملف تحت ROOT (أو الـURL كما هو لو مش تحته). بيفك ترميز %xx.
function relFromUrl(u, rootUrl) {
  const base = rootUrl.endsWith('/') ? rootUrl : rootUrl + '/';
  const s = u.startsWith(base) ? u.slice(base.length) : u;
  try { return decodeURIComponent(s); } catch (e) { return s; }
}
module.exports = { toFileUrl, relFromUrl };
