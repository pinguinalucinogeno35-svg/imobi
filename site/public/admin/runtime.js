// Resolve assets from this copy of the site, including ZIPs and subdirectories.
export const siteRoot = new URL(document.querySelector('meta[name="torre-root"]')?.content || './', document.baseURI);
export const localFile = location.protocol === 'file:';
export const siteURL = path => new URL(String(path).replace(/^\/+/, ''), siteRoot).href;
export function imageURL(value) {
  const path = String(value || '');
  if (/^\/?(assets\/[A-Za-z0-9_.-]+\.(jpg|jpeg|png|webp)|api\/media\/[a-f0-9-]+\.(jpg|png|webp))$/.test(path)) return siteURL(path);
  // Fotos vindas do CRM (Arbo) são endereços HTTPS externos, já filtrados no servidor.
  if (/^https:\/\/[a-z0-9.-]+\/[^\s"'<>]*$/i.test(path)) return path;
  if (/^data:image\/(jpeg|png|webp);base64,/.test(path)) return path;
  return '';
}
