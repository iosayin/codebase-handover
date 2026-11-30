import { CliError } from './util.mjs';

/**
 * Minimal argument parser.
 * spec = { flags: ['json'], options: ['out'], multi: ['ignore'], optional: ['strict'] }
 * `optional` names work as a flag (`--strict` -> true) or with an inline value (`--strict=all`).
 * Returns { _: positionals, ...values }. Unknown options are an error.
 */
export function parseArgs(argv, spec = {}) {
  const flags = new Set(['help', ...(spec.flags || [])]);
  const options = new Set(spec.options || []);
  const multi = new Set(spec.multi || []);
  const optional = new Set(spec.optional || []);
  const result = { _: [] };
  for (const m of multi) result[m] = [];
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--') {
      result._.push(...argv.slice(i + 1));
      break;
    }
    if (arg === '-h') {
      result.help = true;
      continue;
    }
    if (!arg.startsWith('--')) {
      result._.push(arg);
      continue;
    }
    let name = arg.slice(2);
    let value;
    const eq = name.indexOf('=');
    if (eq !== -1) {
      value = name.slice(eq + 1);
      name = name.slice(0, eq);
    }
    if (optional.has(name)) {
      result[camel(name)] = value === undefined ? true : value;
    } else if (flags.has(name)) {
      if (value !== undefined) throw new CliError(`--${name} does not take a value`);
      result[camel(name)] = true;
    } else if (options.has(name) || multi.has(name)) {
      if (value === undefined) {
        value = argv[++i];
        if (value === undefined) throw new CliError(`--${name} needs a value`);
      }
      if (multi.has(name)) result[name].push(value);
      else result[camel(name)] = value;
    } else {
      throw new CliError(`Unknown option --${name} (see --help)`);
    }
  }
  return result;
}

function camel(s) {
  return s.replace(/-([a-z])/g, (_, c) => c.toUpperCase());
}

export function intOption(value, name, { min = 0 } = {}) {
  if (value === undefined) return undefined;
  const n = Number(value);
  if (!Number.isInteger(n) || n < min) throw new CliError(`--${name} must be an integer >= ${min}`);
  return n;
}
