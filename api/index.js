// Vercel function: every /api/* request is rewritten here (see vercel.json).
// The TypeScript is compiled to dist/ by the build command.
module.exports = require('../dist/serverless.js').default;
