// Local rules for the conventions no off-the-shelf plugin states. Import direction between layers
// is eslint-plugin-boundaries' job (see ./architecture.js); these cover what a file may contain.

const path = require("node:path");

const JS_FILE = /\.[cm]?js$/;

const isNamed = (param, name) => {
  if (!param) return false;
  if (param.type === "Identifier") return param.name === name;
  if (param.type === "AssignmentPattern") return isNamed(param.left, name);
  return false;
};

// Commands of the Redis client whose first argument is not one key.
const KEYLESS_REDIS_CALLS = new Set(["on", "keys", "eval", "scanIterator"]);

const findVariable = (scope, name) => {
  for (let current = scope; current; current = current.upper) {
    const variable = current.set.get(name);
    if (variable) return variable;
  }
  return undefined;
};

/** What a function in this file returns, when that is all it takes to know. */
const returned = fn => {
  if (fn.type === "ArrowFunctionExpression" && fn.body.type !== "BlockStatement") return [fn.body];
  if (!fn.body || fn.body.type !== "BlockStatement") return [];
  return fn.body.body.filter(s => s.type === "ReturnStatement" && s.argument).map(s => s.argument);
};

/** Whether a string is put together here, directly or through a constant or function of the file. */
const isSpelledOut = (node, scope, seen = new Set()) => {
  if (!node || seen.has(node)) return false;
  seen.add(node);
  const inner = child => isSpelledOut(child, scope, seen);
  switch (node.type) {
    case "Literal":
      return typeof node.value === "string";
    case "TemplateLiteral":
      return true;
    case "BinaryExpression":
      return node.operator === "+";
    case "LogicalExpression":
      return inner(node.left) || inner(node.right);
    case "ArrayExpression":
      return node.elements.some(inner);
    case "TSAsExpression":
      return inner(node.expression);
    case "ConditionalExpression":
      return inner(node.consequent) || inner(node.alternate);
    case "Identifier": {
      const def = findVariable(scope, node.name)?.defs[0];
      if (!def || def.type !== "Variable" || def.node.id.type !== "Identifier") return false;
      return inner(def.node.init);
    }
    case "CallExpression": {
      if (node.callee.type !== "Identifier") return false;
      const def = findVariable(scope, node.callee.name)?.defs[0];
      const fn = def?.type === "FunctionName" ? def.node : def?.node.init;
      return Boolean(fn && /Function/.test(fn.type)) && returned(fn).some(inner);
    }
    default:
      return false;
  }
};

const nameProblem = (place, rest, { name: pattern, expected }) => {
  const name = rest[rest.length - 1].replace(/\.[jt]s$/, "");
  return pattern.test(name) ? null : ["name", { name, layer: place, expected }];
};

/** A layer without domains: only the file name is checked. */
const flatProblem = (place, rest, layer) =>
  rest.includes("__tests__") || layer.except?.includes(rest.join("/"))
    ? null
    : nameProblem(place, rest, layer);

// `file` is relative to the app root, with forward slashes. Returns [messageId, data] or null.
const layoutProblem = (file, { domains, layers, topLevelTests, apiTest, helper }) => {
  const parts = file.split("/");
  if (parts[0] === "__tests__") {
    const ok = parts.length === 2 || topLevelTests.includes(parts[1]);
    if (!ok) return ["testPlace", { dir: parts[1] }];
    const test = parts[parts.length - 1].replace(/\.test\.[jt]s$/, "");
    return parts[1] !== "api" || apiTest.test(test)
      ? null
      : ["name", { name: test, layer: "__tests__/api", expected: "kebab-case, as in the URL" }];
  }
  if (parts[0] === "bin") return flatProblem("bin", parts.slice(1), layers.bin);
  if (parts[0] !== "src") return null;
  if (parts[1] === "__tests__") return ["testPlace", { dir: "src/__tests__" }];

  const layer = layers[parts[1]];
  if (!layer) return null;
  if (layer.flat) return flatProblem(`src/${parts[1]}`, parts.slice(2), layer);
  const isTest = parts.includes("__tests__");
  const [domain, ...rest] = parts.slice(2);
  // The layer root: the few files that serve every domain, and their tests.
  if (rest.length === 0) {
    return layer.root?.includes(domain) ? null : ["root", { layer: parts[1], file: domain }];
  }
  if (domain === "__tests__" && layer.root) return null;
  if (!domains.includes(domain) && !layer.shared?.includes(domain)) {
    return ["domain", { domain, layer: parts[1] }];
  }
  const inside = rest.join("/");
  if (isTest || layer.except?.includes(`${domain}/${inside}`)) return null;
  return layer.shared?.includes(domain)
    ? nameProblem(`src/${parts[1]}/${domain}`, rest, { name: helper, expected: "camelCase" })
    : nameProblem(`src/${parts[1]}`, rest, layer);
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

    // Where a file goes: src/<layer>/<domain>/<File>. The lists are in ./architecture.js.
    "folder-layout": {
      meta: {
        type: "problem",
        docs: { description: "Files are filed by layer, then domain, and named after their role." },
        schema: [{ type: "object" }],
        messages: {
          root: "src/{{layer}}/{{file}} belongs to a domain: move it to src/{{layer}}/<domain>/.",
          domain:
            "'{{domain}}' is not a domain (src/{{layer}}): use one from DOMAINS in eslint/architecture.js.",
          name: "'{{name}}' does not follow the naming of {{layer}}: {{expected}}.",
          testPlace:
            "Put a unit test in the __tests__/ beside the module it covers; '{{dir}}' is not a place for tests.",
        },
      },
      create(context) {
        return {
          Program(node) {
            const file = path.relative(context.cwd, context.filename).split(path.sep).join("/");
            const problem = layoutProblem(file, context.options[0]);
            if (!problem) return;
            const [messageId, data] = problem;
            context.report({ node, loc: { line: 1, column: 0 }, messageId, data });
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

    // Every Redis key is built in src/util/redisKeys, so that the names stay alike and a rename has
    // one place to change.
    "no-inline-redis-key": {
      meta: {
        type: "problem",
        docs: { description: "Redis keys are built in src/util/redisKeys." },
        schema: [],
        messages: { inline: "Build this key in src/util/redisKeys and use it from there." },
      },
      create(context) {
        return {
          "CallExpression[callee.type='MemberExpression'][callee.object.name=/^redis(Client)?$/]"(
            node
          ) {
            if (KEYLESS_REDIS_CALLS.has(node.callee.property.name)) return;
            const [key] = node.arguments;
            if (isSpelledOut(key, context.sourceCode.getScope(node))) {
              context.report({ node: key, messageId: "inline" });
            }
          },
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
