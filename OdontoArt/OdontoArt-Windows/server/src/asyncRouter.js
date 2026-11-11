import { Router } from 'express';

function wrap(fn) {
  if (typeof fn !== 'function') return fn;
  if (fn.length >= 4) return fn;
  return (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
}

export function createRouter() {
  const router = Router();
  for (const method of ['get', 'post', 'put', 'patch', 'delete', 'all', 'use']) {
    const original = router[method].bind(router);
    router[method] = (...args) => original(...args.map(wrap));
  }
  return router;
}
