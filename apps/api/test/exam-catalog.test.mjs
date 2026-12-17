import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { createApp } from "../dist/main.js";
import { AccessTokens } from "../dist/features/identity/access-tokens.js";
import {
  CatalogValidationError,
  publishIssues,
  validateExamConfig,
} from "../dist/features/exam-catalog/capabilities.js";
import {
  FieldReader,
  isUuid,
  parseVersion,
  readNodeType,
} from "../dist/features/exam-catalog/catalog-input.js";
import { toApiError } from "../dist/features/exam-catalog/catalog-errors.js";
import {
  ExamCatalog,
  ExamConflictError,
  ExamForbiddenError,
  ExamNotFoundError,
} from "../dist/features/exam-catalog/exam-catalog.js";
import { buildTree } from "../dist/features/exam-catalog/exams.controller.js";

const EXAM = "c0daec52-32c2-48f8-a4c7-ea921ad988ce";
const NODE = "0b8a7f3e-6f0c-4d8e-9a43-3f1c2b9d7e10";

// ---- Capability registry and input ----

test("exam config accepts registered capabilities only", () => {
  assert.deepEqual(validateExamConfig({}), {});
  assert.deepEqual(validateExamConfig({ questionTypes: ["single-choice"] }), {
    questionTypes: ["single-choice"],
  });
  for (const [value, issue] of [
    [[], "must-be-object"],
    [null, "must-be-object"],
    [{ scoring: "x" }, "unknown-field"],
    [{ questionTypes: "single-choice" }, "invalid"],
    [{ questionTypes: ["single-choice", "single-choice"] }, "invalid"],
    [{ questionTypes: ["script"] }, "unregistered-capability"],
  ]) {
    assert.throws(
      () => validateExamConfig(value),
      (error) =>
        error instanceof CatalogValidationError &&
        error.issues[0].issue === issue,
    );
  }
});

test("publishing needs question types and at least one subject", () => {
  assert.deepEqual(
    publishIssues({ questionTypes: ["single-choice"] }, ["subject"]),
    [],
  );
  assert.deepEqual(
    publishIssues({}, ["chapter"]).map((issue) => issue.issue),
    ["required", "subject-required"],
  );
});

test("input helpers bound their values", () => {
  assert.equal(isUuid(EXAM), true);
  assert.equal(isUuid("nope"), false);
  assert.equal(parseVersion("3"), 3);
  for (const bad of ["0", "-1", "1.5", "abc", "10000000", undefined]) {
    assert.equal(parseVersion(bad), null);
  }
  const reader = new FieldReader({
    code: "NEET",
    name: " Physics ",
    bad: "a\u0007b",
    sortOrder: 2.5,
    nodeType: "unit",
  });
  assert.equal(reader.pattern("code", /^[A-Z]+$/), "NEET");
  assert.equal(reader.text("name", 10), "Physics");
  reader.text("bad", 10);
  reader.integer("sortOrder", 0, 10);
  readNodeType(reader);
  assert.deepEqual(
    reader.issues.map((issue) => `${issue.field}:${issue.issue}`),
    ["bad:invalid", "sortOrder:invalid", "nodeType:unregistered-capability"],
  );
  assert.throws(
    () => reader.done(),
    (error) => error.getStatus() === 422,
  );
});

test("curriculum trees nest in the given order", () => {
  const tree = buildTree([
    {
      id: "s",
      parentId: null,
      nodeType: "subject",
      code: "PHY",
      name: "Physics",
      sortOrder: 0,
    },
    {
      id: "c",
      parentId: "s",
      nodeType: "chapter",
      code: "KIN",
      name: "Kinematics",
      sortOrder: 0,
    },
    {
      id: "t",
      parentId: "c",
      nodeType: "topic",
      code: "VEL",
      name: "Velocity",
      sortOrder: 0,
    },
  ]);
  assert.equal(tree.length, 1);
  assert.equal(tree[0].children[0].children[0].code, "VEL");
});

test("domain errors map to the API envelope", () => {
  assert.equal(toApiError(new ExamNotFoundError()).getStatus(), 404);
  assert.equal(toApiError(new ExamForbiddenError()).getStatus(), 403);
  const conflict = toApiError(new ExamConflictError("draft-exists"));
  assert.equal(conflict.getStatus(), 409);
  assert.equal(conflict.code, "draft-exists");
  const invalid = toApiError(
    new CatalogValidationError([{ field: "code", issue: "invalid" }]),
  );
  assert.equal(invalid.getStatus(), 422);
  const other = new Error("x");
  assert.equal(toApiError(other), other);
});

// ---- Repository against a scripted pool ----

function fakePool(respond) {
  const calls = [];
  const run = async (sql, params) => {
    calls.push({ sql, params });
    if (["BEGIN", "COMMIT", "ROLLBACK"].includes(sql)) return {};
    return respond(sql, params);
  };
  return {
    calls,
    pool: {
      connect: async () => ({ query: run, release() {} }),
      query: run,
    },
  };
}

const granted = (sql) =>
  /FROM app_user u/.test(sql) && /FOR SHARE/.test(sql)
    ? { rowCount: 1, rows: [{}] }
    : null;

const detailRows = (sql) => {
  if (/FROM exam_version v JOIN exam e/.test(sql)) {
    return {
      rows: [
        {
          id: "v1",
          examCode: "NEET",
          status: "draft",
          title: "NEET UG",
          locale: "en-IN",
          config: {},
          publishedAt: null,
        },
      ],
    };
  }
  if (/FROM exam_node\s+WHERE exam_version_id = \$1 ORDER BY/.test(sql)) {
    return { rows: [] };
  }
  return null;
};

test("creating an exam needs a global grant", async () => {
  const fake = fakePool(() => ({ rowCount: 0, rows: [] }));
  await assert.rejects(
    new ExamCatalog(fake.pool).createExam("u", {
      code: "NEET",
      title: "NEET UG",
      locale: "en-IN",
    }),
    ExamForbiddenError,
  );
  assert.equal(fake.calls[1].params[2], null);
  assert.equal(fake.calls.at(-1).sql, "ROLLBACK");
});

test("creating an exam inserts draft version 1 and maps duplicate codes", async () => {
  const fake = fakePool(
    (sql) =>
      granted(sql) ??
      detailRows(sql) ??
      (/INSERT INTO exam \(code\)/.test(sql)
        ? { rows: [{ id: EXAM }] }
        : { rowCount: 1, rows: [] }),
  );
  const detail = await new ExamCatalog(fake.pool).createExam("u", {
    code: "NEET",
    title: "NEET UG",
    locale: "en-IN",
  });
  assert.equal(detail.version, 1);
  assert.equal(detail.status, "draft");

  const duplicate = fakePool((sql) => {
    if (granted(sql)) return granted(sql);
    const error = Object.assign(new Error("dup"), {
      code: "23505",
      constraint: "exam_code_key",
    });
    throw error;
  });
  await assert.rejects(
    new ExamCatalog(duplicate.pool).createExam("u", {
      code: "NEET",
      title: "t",
      locale: "en",
    }),
    (error) =>
      error instanceof ExamConflictError && error.reason === "code-taken",
  );
});

test("exams outside the actor's grants look missing", async () => {
  const fake = fakePool(() => ({ rowCount: 0, rows: [] }));
  await assert.rejects(
    new ExamCatalog(fake.pool).getVersion("u", EXAM, 1),
    ExamNotFoundError,
  );
});

test("published versions refuse edits", async () => {
  const fake = fakePool(
    (sql) =>
      granted(sql) ??
      (/FOR UPDATE/.test(sql)
        ? { rows: [{ id: "v1", status: "published" }] }
        : { rowCount: 1, rows: [{}] }),
  );
  await assert.rejects(
    new ExamCatalog(fake.pool).updateVersion("u", EXAM, 1, { title: "x" }),
    (error) =>
      error instanceof ExamConflictError &&
      error.reason === "version-published",
  );
});

test("a new draft is refused while one exists", async () => {
  const fake = fakePool(
    (sql) =>
      granted(sql) ??
      (/ORDER BY version DESC LIMIT 1/.test(sql)
        ? { rows: [{ id: "v1", version: 1, status: "draft" }] }
        : { rowCount: 1, rows: [{}] }),
  );
  await assert.rejects(
    new ExamCatalog(fake.pool).createDraftVersion("u", EXAM),
    (error) =>
      error instanceof ExamConflictError && error.reason === "draft-exists",
  );
});

function draftPool(extra) {
  return fakePool(
    (sql, params) =>
      granted(sql) ??
      extra(sql, params) ??
      detailRows(sql) ??
      (/FOR UPDATE/.test(sql)
        ? { rows: [{ id: "v1", status: "draft" }] }
        : { rowCount: 1, rows: [{}] }),
  );
}

test("nodes must sit under the registered parent type", async () => {
  const topLevelTopic = draftPool((sql) =>
    /count\(\*\)/.test(sql) ? { rows: [{ total: 0 }] } : null,
  );
  await assert.rejects(
    new ExamCatalog(topLevelTopic.pool).addNode("u", EXAM, 1, {
      parentId: null,
      nodeType: "topic",
      code: "VEL",
      name: "Velocity",
      sortOrder: 0,
    }),
    (error) =>
      error instanceof CatalogValidationError &&
      error.issues[0].issue === "invalid-parent-type",
  );

  const missingParent = draftPool((sql) => {
    if (/count\(\*\)/.test(sql)) return { rows: [{ total: 0 }] };
    if (/SELECT node_type/.test(sql)) return { rows: [] };
    return null;
  });
  await assert.rejects(
    new ExamCatalog(missingParent.pool).addNode("u", EXAM, 1, {
      parentId: NODE,
      nodeType: "chapter",
      code: "KIN",
      name: "Kinematics",
      sortOrder: 0,
    }),
    (error) =>
      error instanceof CatalogValidationError &&
      error.issues[0].issue === "not-found",
  );

  const full = draftPool((sql) =>
    /count\(\*\)/.test(sql) ? { rows: [{ total: 5000 }] } : null,
  );
  await assert.rejects(
    new ExamCatalog(full.pool).addNode("u", EXAM, 1, {
      parentId: null,
      nodeType: "subject",
      code: "PHY",
      name: "Physics",
      sortOrder: 0,
    }),
    (error) =>
      error instanceof ExamConflictError && error.reason === "node-limit",
  );
});

test("a valid chapter is inserted under its subject", async () => {
  const fake = draftPool((sql) => {
    if (/count\(\*\)/.test(sql)) return { rows: [{ total: 1 }] };
    if (/SELECT node_type/.test(sql))
      return { rows: [{ nodeType: "subject" }] };
    if (/INSERT INTO exam_node/.test(sql)) {
      return { rows: [{ id: "n2", parentId: NODE, nodeType: "chapter" }] };
    }
    return null;
  });
  const node = await new ExamCatalog(fake.pool).addNode("u", EXAM, 1, {
    parentId: NODE,
    nodeType: "chapter",
    code: "KIN",
    name: "Kinematics",
    sortOrder: 1,
  });
  assert.equal(node.id, "n2");
});

test("node edits and deletes report missing nodes and children", async () => {
  const missing = draftPool((sql) =>
    /UPDATE exam_node/.test(sql) ? { rows: [] } : null,
  );
  await assert.rejects(
    new ExamCatalog(missing.pool).updateNode("u", EXAM, 1, NODE, { name: "x" }),
    ExamNotFoundError,
  );

  const parent = draftPool((sql) =>
    /parent_id = \$2 LIMIT 1/.test(sql) ? { rowCount: 1, rows: [{}] } : null,
  );
  await assert.rejects(
    new ExamCatalog(parent.pool).deleteNode("u", EXAM, 1, NODE),
    (error) =>
      error instanceof ExamConflictError &&
      error.reason === "node-has-children",
  );

  const gone = draftPool((sql) => {
    if (/parent_id = \$2 LIMIT 1/.test(sql)) return { rowCount: 0, rows: [] };
    if (/DELETE FROM exam_node/.test(sql)) return { rowCount: 0, rows: [] };
    return null;
  });
  await assert.rejects(
    new ExamCatalog(gone.pool).deleteNode("u", EXAM, 1, NODE),
    ExamNotFoundError,
  );
});

test("incomplete drafts cannot be published", async () => {
  const fake = draftPool((sql) => {
    if (/SELECT config_json AS config/.test(sql))
      return { rows: [{ config: {} }] };
    if (/SELECT DISTINCT node_type/.test(sql)) return { rows: [] };
    return null;
  });
  await assert.rejects(
    new ExamCatalog(fake.pool).publish("u", EXAM, 1),
    (error) =>
      error instanceof CatalogValidationError && error.issues.length === 2,
  );
  assert.ok(
    !fake.calls.some((call) => /SET status = 'published'/.test(call.sql)),
  );
});

test("publishing a complete draft records an audit event in the same transaction", async () => {
  const fake = draftPool((sql) => {
    if (/SELECT config_json AS config/.test(sql)) {
      return { rows: [{ config: { questionTypes: ["single-choice"] } }] };
    }
    if (/SELECT DISTINCT node_type/.test(sql)) {
      return { rows: [{ nodeType: "subject" }] };
    }
    return null;
  });
  await new ExamCatalog(fake.pool).publish("u", EXAM, 1);
  const sqls = fake.calls.map((call) => call.sql);
  const audit = fake.calls.find((call) =>
    /INSERT INTO audit_event/.test(call.sql),
  );
  assert.equal(audit.params[1], "exam.version.published");
  assert.equal(audit.params[5], EXAM);
  assert.ok(sqls.indexOf(audit.sql) < sqls.lastIndexOf("COMMIT"));
});

test("trigger failures during a race become version-published", async () => {
  const fake = draftPool((sql) => {
    if (/UPDATE exam_version SET/.test(sql)) {
      throw Object.assign(new Error("immutable"), { code: "23514" });
    }
    return null;
  });
  await assert.rejects(
    new ExamCatalog(fake.pool).updateVersion("u", EXAM, 1, { title: "x" }),
    (error) =>
      error instanceof ExamConflictError &&
      error.reason === "version-published",
  );
});

// ---- HTTP contract with patched services ----

let app;
let base;
const original = {
  AUTH_ENABLED: process.env.AUTH_ENABLED,
  DATABASE_URL: process.env.DATABASE_URL,
};
let catalog;

before(async () => {
  process.env.AUTH_ENABLED = "true";
  delete process.env.DATABASE_URL;
  app = await createApp({
    logSink: () => {},
    overrides: {
      rateLimiter: {
        consume: async () => ({ allowed: true, retryAfterSeconds: 0 }),
      },
      emailSender: { sendVerification: async () => {} },
    },
  });
  app.get(AccessTokens).resolve = async (token) =>
    token === "A".repeat(43)
      ? { userId: "u1", sessionId: "s1", familyId: "f1" }
      : null;
  catalog = app.get(ExamCatalog);
  await app.listen(0, "127.0.0.1");
  base = `http://127.0.0.1:${app.getHttpServer().address().port}/api/v1`;
});

after(async () => {
  await app.close();
  for (const [key, value] of Object.entries(original)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});

const call = (method, path, body, token = "A".repeat(43)) =>
  fetch(`${base}${path}`, {
    method,
    headers: {
      "content-type": "application/json",
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

const detail = {
  examId: EXAM,
  examCode: "NEET",
  version: 1,
  status: "draft",
  title: "NEET UG",
  locale: "en-IN",
  config: {},
  publishedAt: null,
  nodes: [],
};

test("admin endpoints need a bearer token", async () => {
  const response = await call("GET", "/admin/exams", undefined, null);
  assert.equal(response.status, 401);
  assert.equal(response.headers.get("www-authenticate"), "Bearer");
});

test("admin create validates its body before touching the catalog", async () => {
  let called = false;
  catalog.createExam = async () => {
    called = true;
    return detail;
  };
  for (const [body, field] of [
    [{ code: "neet", title: "t", locale: "en" }, "code"],
    [{ code: "NEET", title: "", locale: "en" }, "title"],
    [{ code: "NEET", title: "t", locale: "English" }, "locale"],
    [{ code: "NEET", title: "t", locale: "en", extra: 1 }, "body"],
  ]) {
    const response = await call("POST", "/admin/exams", body);
    assert.equal(response.status, 422);
    assert.equal((await response.json()).error.details[0].field, field);
  }
  assert.equal(called, false);
  const created = await call("POST", "/admin/exams", {
    code: "NEET",
    title: "NEET UG",
    locale: "en-IN",
  });
  assert.equal(created.status, 201);
  assert.equal((await created.json()).data.examCode, "NEET");
});

test("admin errors use stable codes", async () => {
  catalog.createExam = async () => {
    throw new ExamForbiddenError();
  };
  const forbidden = await call("POST", "/admin/exams", {
    code: "NEET",
    title: "t",
    locale: "en",
  });
  assert.equal(forbidden.status, 403);
  catalog.createDraftVersion = async () => {
    throw new ExamConflictError("draft-exists");
  };
  const conflict = await call("POST", `/admin/exams/${EXAM}/versions`);
  assert.equal(conflict.status, 409);
  assert.equal((await conflict.json()).error.code, "draft-exists");
  const badId = await call("GET", "/admin/exams/not-a-uuid/versions/1");
  assert.equal(badId.status, 404);
  const badVersion = await call("GET", `/admin/exams/${EXAM}/versions/zero`);
  assert.equal(badVersion.status, 404);
});

test("admin version and node edits validate fields", async () => {
  catalog.updateVersion = async (_actor, _exam, _version, input) => ({
    ...detail,
    ...input,
  });
  const empty = await call("PATCH", `/admin/exams/${EXAM}/versions/1`, {});
  assert.equal(empty.status, 422);
  const badConfig = await call("PATCH", `/admin/exams/${EXAM}/versions/1`, {
    config: { questionTypes: ["essay"] },
  });
  assert.equal(
    (await badConfig.json()).error.details[0].issue,
    "unregistered-capability",
  );
  const ok = await call("PATCH", `/admin/exams/${EXAM}/versions/1`, {
    title: "NEET UG 2027",
    config: { questionTypes: ["single-choice"] },
  });
  assert.equal(ok.status, 200);
  assert.equal((await ok.json()).data.title, "NEET UG 2027");

  catalog.addNode = async (_a, _e, _v, input) => ({ id: NODE, ...input });
  const badNode = await call("POST", `/admin/exams/${EXAM}/versions/1/nodes`, {
    parentId: "x",
    nodeType: "unit",
    code: "",
    name: "Physics",
  });
  assert.deepEqual(
    (await badNode.json()).error.details.map((d) => d.field),
    ["parentId", "nodeType", "code"],
  );
  const node = await call("POST", `/admin/exams/${EXAM}/versions/1/nodes`, {
    nodeType: "subject",
    code: "PHY",
    name: "Physics",
  });
  assert.equal(node.status, 201);
  assert.equal((await node.json()).data.sortOrder, 0);

  catalog.updateNode = async (_a, _e, _v, id, input) => ({ id, ...input });
  const renamed = await call(
    "PATCH",
    `/admin/exams/${EXAM}/versions/1/nodes/${NODE}`,
    { sortOrder: 3 },
  );
  assert.equal((await renamed.json()).data.sortOrder, 3);
  const noChange = await call(
    "PATCH",
    `/admin/exams/${EXAM}/versions/1/nodes/${NODE}`,
    {},
  );
  assert.equal(noChange.status, 422);

  catalog.deleteNode = async () => {};
  const deleted = await call(
    "DELETE",
    `/admin/exams/${EXAM}/versions/1/nodes/${NODE}`,
  );
  assert.equal(deleted.status, 204);
  const badNodeId = await call(
    "DELETE",
    `/admin/exams/${EXAM}/versions/1/nodes/nope`,
  );
  assert.equal(badNodeId.status, 404);
});

test("admin list, read and publish return the version view", async () => {
  catalog.listForAdmin = async () => [{ id: EXAM, code: "NEET" }];
  assert.equal(
    (await (await call("GET", "/admin/exams")).json()).data.length,
    1,
  );
  catalog.getVersion = async () => detail;
  const read = await call("GET", `/admin/exams/${EXAM}/versions/1`);
  assert.equal((await read.json()).data.publishedAt, null);
  const publishedAt = new Date("2026-12-13T00:00:00Z");
  catalog.publish = async () => ({
    ...detail,
    status: "published",
    publishedAt,
  });
  const published = await call(
    "POST",
    `/admin/exams/${EXAM}/versions/1/publish`,
  );
  assert.equal(published.status, 200);
  assert.equal(
    (await published.json()).data.publishedAt,
    publishedAt.toISOString(),
  );
});

test("the public catalog serves published exams and curricula", async () => {
  const exam = {
    id: EXAM,
    code: "NEET",
    version: 2,
    title: "NEET UG",
    locale: "en-IN",
    config: { questionTypes: ["single-choice"] },
    publishedAt: new Date("2026-12-13T00:00:00Z"),
  };
  catalog.listPublished = async () => [exam];
  const list = await call("GET", "/exams", undefined, null);
  assert.equal((await list.json()).data[0].version, 2);
  catalog.getPublished = async () => exam;
  const one = await call("GET", `/exams/${EXAM}`, undefined, null);
  assert.equal((await one.json()).data.code, "NEET");
  catalog.publishedCurriculum = async () => ({
    exam,
    nodes: [
      {
        id: "s",
        parentId: null,
        nodeType: "subject",
        code: "PHY",
        name: "Physics",
        sortOrder: 0,
      },
    ],
  });
  const tree = await call("GET", `/exams/${EXAM}/curriculum`, undefined, null);
  assert.equal((await tree.json()).data.subjects[0].code, "PHY");
  catalog.getPublished = async () => {
    throw new ExamNotFoundError();
  };
  assert.equal(
    (await call("GET", `/exams/${EXAM}`, undefined, null)).status,
    404,
  );
  assert.equal(
    (await call("GET", "/exams/bad/curriculum", undefined, null)).status,
    404,
  );
});
