// An error whose message is meant for the user. "fields" are the inputs to mark in red.
export class HttpError extends Error {
  constructor(status, message, fields) {
    super(message);
    this.status = status;
    this.fields = fields;
  }
}

const CHANGED = 'Someone else changed this record meanwhile. Reload the page and make your change again.';

// Stops when the record was saved by someone else after this user opened it.
export function sameVersion(saved, sent) {
  if (sent !== saved) throw new HttpError(409, CHANGED);
}
export const checkVersion = (doc, body) => sameVersion(doc.__v, body?.__v);

// within: path of one part, e.g. "payments.2"; messages and fields are then about that part
export async function validateDoc(doc, within) {
  try {
    await doc.validate();
  } catch (err) {
    throw err.name === 'ValidationError' ? validationError(doc.schema, err, within) : err;
  }
}

// Saves a document and turns database errors into messages for the user.
// duplicates: { firstFieldOfTheUniqueIndex: message }
export async function saveDoc(doc, duplicates = {}) {
  await validateDoc(doc);
  try {
    await doc.save();
  } catch (err) {
    if (err.name === 'VersionError') throw new HttpError(409, CHANGED);
    const field = err.code === 11000 && Object.keys(err.keyPattern ?? {})[0];
    if (field && duplicates[field]) throw new HttpError(409, duplicates[field], [field]);
    throw err;
  }
}

// "fabrics.0.gsm" is field gsm in line 1 of fabrics; "name" is in no line
const LINE = /^(\w+)\.(\d+)\.(\w+)$/;

function validationError(root, err, within) {
  const base = within ? root.path(within.split('.')[0]).schema : root;
  const all = Object.entries(err.errors).map(([fullPath, problem]) => {
    const path = within ? fullPath.slice(within.length + 1) : fullPath;
    const [, list, line, field] = LINE.exec(path) ?? [];
    const schema = list ? base.path(list).schema : base;
    const name = field ?? path;
    return {
      path, line, kind: problem.kind, cast: problem.name === 'CastError', message: problem.message,
      label: schema.path(name)?.options.label ?? name, order: Object.keys(schema.paths).indexOf(name),
    };
  });
  const { line } = all[0];
  const problems = all.filter((p) => p.line === line).sort((a, b) => a.order - b.order); // one line at a time
  const missing = problems.filter((p) => p.kind === 'required');
  const shown = missing.length ? missing : problems.slice(0, 1);
  let { message } = shown[0];
  if (missing.length) message = `Please fill in: ${missing.map((p) => p.label).join(', ')}.`;
  else if (shown[0].cast || shown[0].kind === 'enum') message = `${shown[0].label} is not valid.`;
  if (line !== undefined) message = `Line ${Number(line) + 1}: ${message}`;
  return new HttpError(400, message, shown.map((p) => p.path));
}
