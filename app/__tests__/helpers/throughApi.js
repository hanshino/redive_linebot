// Calls handlers the way the /api router does: what a handler throws goes through the router's
// error translation and the API error handler, so a test can assert on the response.
const { translateErrors, apiErrorHandler } = require("../../src/middleware/apiError");

function wrap(handler, toApiError) {
  return async (req, res) => {
    try {
      return await handler(req, res);
    } catch (error) {
      const respond = translated => apiErrorHandler(translated, req || {}, res, () => {});
      if (toApiError) translateErrors(toApiError)(error, req, res, respond);
      else respond(error);
    }
  };
}

/**
 * @param {Object<string, Function>} handlers a handler module (or its `api` object)
 * @param {Function} [toApiError] the error translation its router declares
 */
function throughApi(handlers, toApiError) {
  return Object.fromEntries(
    Object.entries(handlers).map(([name, value]) => [
      name,
      typeof value === "function" ? wrap(value, toApiError) : value,
    ])
  );
}

module.exports = { throughApi };
