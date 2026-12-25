// Local rules for the conventions no off-the-shelf plugin states. Import direction between layers
// is eslint-plugin-boundaries' job (see ./architecture.js); these cover what a file may contain.

const JS_FILE = /\.[cm]?js$/;

const isNamed = (param, name) => {
  if (!param) return false;
  if (param.type === "Identifier") return param.name === name;
  if (param.type === "AssignmentPattern") return isNamed(param.left, name);
  return false;
};

const FUNCTIONS = "FunctionDeclaration, FunctionExpression, ArrowFunctionExpression";

module.exports = {
  meta: { name: "arch" },
  rules: {
    "no-javascript": {
      meta: {
        type: "suggestion",
        docs: { description: "Backend code is TypeScript." },
        schema: [],
        messages: { js: "Backend code is TypeScript: convert this file to .ts." },
      },
      create(context) {
        return {
          Program(node) {
            if (!JS_FILE.test(context.filename)) return;
            context.report({ node, loc: { line: 1, column: 0 }, messageId: "js" });
          },
        };
      },
    },

    // A default export compiles to `exports.default`, which a CommonJS caller has to know to
    // unwrap. Named exports read the same from .js and .ts.
    "no-default-export": {
      meta: {
        type: "problem",
        docs: { description: "Modules use named exports only." },
        schema: [],
        messages: {
          named: "Use named exports: no default export, no `export =`, no `module.exports`.",
        },
      },
      create(context) {
        const report = node => context.report({ node, messageId: "named" });
        return {
          ExportDefaultDeclaration: report,
          TSExportAssignment: report,
          "ExportSpecifier[exported.name='default']": report,
          "AssignmentExpression > MemberExpression.left[object.name='module'][property.name='exports']":
            report,
          "AssignmentExpression > MemberExpression.left[object.name='exports']": report,
        };
      },
    },

    // An Express handler is `(req, res)`. Those live in src/handler and nowhere else.
    "no-http-handler": {
      meta: {
        type: "problem",
        docs: { description: "Express request handlers live in src/handler." },
        schema: [],
        messages: {
          http: "An Express handler `(req, res)` belongs in src/handler; this layer must not take a request.",
        },
      },
      create(context) {
        return {
          [FUNCTIONS](node) {
            if (isNamed(node.params[0], "req") && isNamed(node.params[1], "res")) {
              context.report({ node, loc: node.loc.start, messageId: "http" });
            }
          },
        };
      },
    },

    // A LINE command handler takes the bot `context`. Those live in src/controller (and the bot
    // middleware); a layer below that takes plain values and returns plain values.
    "no-bot-handler": {
      meta: {
        type: "problem",
        docs: { description: "Functions taking the bot context live in src/controller." },
        schema: [],
        messages: {
          bot: "A function taking the bot `context` belongs in src/controller; pass this layer the values it needs.",
        },
      },
      create(context) {
        return {
          [FUNCTIONS](node) {
            if (isNamed(node.params[0], "context")) {
              context.report({ node, loc: node.loc.start, messageId: "bot" });
            }
          },
        };
      },
    },
  },
};
