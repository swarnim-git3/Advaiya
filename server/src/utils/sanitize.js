/**
 * Strips PostgREST filter delimiters and SQL-comment / equality tokens
 * so search inputs cannot break PostgREST filter syntax or trigger upstream WAF 403s.
 */
function sanitizeSearchTerm(raw) {
  if (!raw || typeof raw !== 'string') return '';
  return raw
    .replace(/--/g, ' ')
    .replace(/[%_,()\\"'`;=<>]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

module.exports = {
  sanitizeSearchTerm,
};
