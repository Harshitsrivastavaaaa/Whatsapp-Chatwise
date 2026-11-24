// Friendly message when an upload goes over the size limit
function errorHandler(err, req, res, next) {
  if (err.type === 'entity.too.large') {
    const limit = req.path === '/api/bulk/image' ? '5 MB' : '10 MB';
    return res.status(413).json({ ok: false, error: `This file is too large. The limit is ${limit}.` });
  }
  next(err);
}

module.exports = errorHandler;
