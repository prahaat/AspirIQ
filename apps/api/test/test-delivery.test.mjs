import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { createApp } from "../dist/main.js";
import { AccessTokens } from "../dist/features/identity/access-tokens.js";
import {
  checkTemplateSettings,
  readTemplateSettings,
} from "../dist/features/test-delivery/template-input.js";
import {
  IdempotencyKeyReusedError,
  SELECTION_VERSION,
  snapshotHash,
  TestGenerator,
  TestNotFoundError,
  TestShortageError,
} from "../dist/features/test-delivery/test-generation.js";
import {
  TemplateConflictError,
  TemplateNotFoundError,
  TemplateValidationError,
  TestTemplates,
} from "../dist/features/test-delivery/test-templates.js";
import { toApiError } from "../dist/features/test-delivery/delivery-errors.js";

const EXAM = "c0daec52-32c2-48f8-a4c7-ea921ad988ce";
const TEMPLATE = "a9d8e6e2-9049-4b79-97bd-9718854d11d7";
const TEST = "ec57a19a-29ba-4c49-9ce7-a6f35af11877";
const SEED = "0123456789abcdef0123456789abcdef";

const valid = {
  title: "Physics drill",
  mode: "subject",
  durationSeconds: 600,
  marksCorrect: 4,
  marksIncorrect: 1,
  sections: [{ subjectCode: "PHY", questionCount: 3 }],
};

// ---- Input ----

test("template settings are bounded and checked together", () => {
  const ok = [];
  assert.deepEqual(readTemplateSettings(valid, ok), valid);
  assert.deepEqual(ok, []);
  for (const [fields, field, issue] of [
    [{ title: " " }, "title", "invalid"],
    [{ title: "x".repeat(201) }, "title", "invalid"],
    [{ title: "a\u0007b" }, "title", "invalid"],
    [{ mode: "random" }, "mode", "invalid"],
    [{ durationSeconds: 59 }, "durationSeconds", "invalid"],
    [{ marksCorrect: 0 }, "marksCorrect", "invalid"],
    [{ marksIncorrect: -1 }, "marksIncorrect", "invalid"],
    [{ sections: [] }, "sections", "invalid"],
    [{ sections: "PHY" }, "sections", "invalid"],
    [{ sections: [5] }, "sections[0]", "invalid"],
    [
      { sections: [{ subjectCode: "PHY", questionCount: 1, extra: 1 }] },
      "sections[0]",
      "invalid",
    ],
    [
      { sections: [{ subjectCode: "P Y", questionCount: 1 }] },
      "sections[0].subjectCode",
      "invalid",
    ],
    [
      { sections: [{ subjectCode: "PHY", questionCount: 201 }] },
      "sections[0].questionCount",
      "invalid",
    ],
    [
      {
        sections: [
          { subjectCode: "PHY", questionCount: 1 },
          { subjectCode: "PHY", questionCount: 1 },
        ],
      },
      "sections[1].subjectCode",
      "duplicate",
    ],
    [
      {
        sections: [
          { subjectCode: "PHY", questionCount: 200 },
          { subjectCode: "CHE", questionCount: 101 },
        ],
      },
      "sections",
      "too-many-questions",
    ],
  ]) {
    const issues = [];
    readTemplateSettings({ ...valid, ...fields }, issues);
    assert.deepEqual(issues, [{ field, issue }], JSON.stringify(fields));
  }
  const partial = [];
  assert.deepEqual(readTemplateSettings({ title: "New" }, partial, true), {
    title: "New",
  });
  assert.deepEqual(partial, []);
  const missing = [];
  readTemplateSettings({}, missing);
  assert.equal(missing.length, 6);
  const cross = [];
  checkTemplateSettings(
    {
      ...valid,
      sections: [
        { subjectCode: "PHY", questionCount: 1 },
        { subjectCode: "CHE", questionCount: 1 },
      ],
    },
    cross,
  );
  assert.deepEqual(cross, [
    { field: "sections", issue: "subject-mode-needs-one" },
  ]);
});

test("the snapshot hash covers the selection inputs", () => {
  const item = {
    position: 1,
    questionVersionId: "q1",
    sectionCode: "PHY",
    marks: 4,
    negativeMarks: 1,
  };
  const base = {
    templateVersionId: "tv",
    examVersionId: "ev",
    seed: SEED,
    items: [item],
  };
  const hash = snapshotHash(base);
  assert.match(hash, /^[0-9a-f]{64}$/);
  assert.equal(snapshotHash(base), hash);
  assert.notEqual(snapshotHash({ ...base, seed: "f".repeat(32) }), hash);
  assert.notEqual(
    snapshotHash({ ...base, items: [{ ...item, marks: 3 }] }),
    hash,
  );
});

test("domain errors map to stable API errors", () => {
  assert.equal(toApiError(new TemplateNotFoundError()).getStatus(), 404);
  assert.equal(toApiError(new TestNotFoundError()).getStatus(), 404);
  const conflict = toApiError(new TemplateConflictError("no-draft"));
  assert.equal(conflict.getStatus(), 409);
  assert.equal(conflict.code, "no-draft");
  const invalid = toApiError(
    new TemplateValidationError([{ field: "x", issue: "y" }]),
  );
  assert.equal(invalid.getStatus(), 422);
  assert.equal(
    toApiError(new IdempotencyKeyReusedError()).code,
    "idempotency-key-reused",
  );
  const short = toApiError(
    new TestShortageError([{ subjectCode: "PHY", needed: 5, available: 2 }]),
  );
  assert.equal(short.code, "insufficient-questions");
  assert.deepEqual(short.details, [
    { field: "sections.PHY", issue: "needs-5-has-2" },
  ]);
  const other = new Error("x");
  assert.equal(toApiError(other), other);
});

// ---- Generator ----

function generatorPool({
  active = true,
  existing = null,
  template = true,
  available = 5,
  insertError = null,
} = {}) {
  const calls = [];
  const run = async (sql, params) => {
    calls.push({ sql, params });
    if (["BEGIN", "COMMIT", "ROLLBACK"].includes(sql)) return {};
    if (/FROM app_user WHERE id/.test(sql))
      return { rowCount: active ? 1 : 0, rows: [] };
    if (/t.idempotency_key = \$2/.test(sql))
      return { rows: existing ? [existing] : [] };
    if (/FROM test_template t/.test(sql)) {
      return {
        rows: template
          ? [
              {
                versionId: "tv1",
                templateId: TEMPLATE,
                version: 2,
                examId: EXAM,
                title: "Drill",
                durationSeconds: 600,
                marksCorrect: 4,
                marksIncorrect: 1,
                sections: [
                  { subjectCode: "PHY", questionCount: 2 },
                  { subjectCode: "CHE", questionCount: 1 },
                ],
                examVersionId: "ev1",
              },
            ]
          : [],
      };
    }
    if (/FROM question_version v/.test(sql)) {
      const count = Math.min(params[3], available);
      return {
        rows: Array.from({ length: count }, (_, i) => ({
          id: `${params[1]}-${i}`,
        })),
      };
    }
    if (/INSERT INTO test\b/.test(sql) && !/test_item/.test(sql)) {
      if (insertError) throw insertError;
      return { rows: [{ id: TEST, generatedAt: new Date(0) }] };
    }
    if (/WHERE t.id = \$1 AND t.user_id = \$2/.test(sql)) {
      return existing ? { rows: [existing] } : { rows: [] };
    }
    if (/FROM test_item i/.test(sql)) {
      return {
        rows: [
          {
            position: 1,
            questionVersionId: "q1",
            sectionCode: "PHY",
            marks: 4,
            negativeMarks: 1,
            type: "single-choice",
            stem: "Stem",
            options: [{ id: "a", text: "A" }],
          },
        ],
      };
    }
    return { rowCount: 1, rows: [] };
  };
  return {
    calls,
    pool: { connect: async () => ({ query: run, release() {} }), query: run },
  };
}

const receiptRow = {
  testId: TEST,
  templateId: TEMPLATE,
  templateVersion: 2,
  examId: EXAM,
  title: "Drill",
  questionCount: 3,
  durationSeconds: 600,
  selectionVersion: SELECTION_VERSION,
  generatedAt: new Date(0),
};

test("generation stores items in section order and audits", async () => {
  const fake = generatorPool();
  const generator = new TestGenerator(fake.pool, () => SEED);
  const receipt = await generator.generate("u1", TEMPLATE, null);
  assert.equal(receipt.questionCount, 3);
  assert.equal(receipt.replayed, false);
  const items = fake.calls.find((call) =>
    /INSERT INTO test_item/.test(call.sql),
  );
  assert.deepEqual(items.params[1], [1, 2, 3]);
  assert.deepEqual(items.params[2], ["PHY-0", "PHY-1", "CHE-0"]);
  assert.deepEqual(items.params[3], ["PHY", "PHY", "CHE"]);
  const selections = fake.calls.filter((call) =>
    /FROM question_version v/.test(call.sql),
  );
  assert.ok(selections.every((call) => call.params[2] === SEED));
  assert.ok(selections.every((call) => /FOR SHARE OF v/.test(call.sql)));
  const audit = fake.calls.find((call) =>
    /INSERT INTO audit_event/.test(call.sql),
  );
  assert.equal(audit.params[1], "test.generated");
});

test("generation reports every short section and stores nothing", async () => {
  const fake = generatorPool({ available: 1 });
  const generator = new TestGenerator(fake.pool, () => SEED);
  await assert.rejects(generator.generate("u1", TEMPLATE, null), (error) => {
    assert.ok(error instanceof TestShortageError);
    assert.deepEqual(error.shortfalls, [
      { subjectCode: "PHY", needed: 2, available: 1 },
    ]);
    return true;
  });
  assert.ok(!fake.calls.some((call) => /INSERT INTO test/.test(call.sql)));
  assert.ok(fake.calls.some((call) => call.sql === "ROLLBACK"));
});

test("inactive users and unpublished templates look the same", async () => {
  for (const options of [{ active: false }, { template: false }]) {
    const generator = new TestGenerator(generatorPool(options).pool);
    await assert.rejects(
      generator.generate("u1", TEMPLATE, null),
      TestNotFoundError,
    );
  }
});

test("idempotency keys replay the same test or refuse another template", async () => {
  const replay = new TestGenerator(
    generatorPool({ existing: receiptRow }).pool,
  );
  const again = await replay.generate("u1", TEMPLATE, "key-12345");
  assert.equal(again.testId, TEST);
  assert.equal(again.replayed, true);
  const other = new TestGenerator(
    generatorPool({
      existing: { ...receiptRow, templateId: "other" },
    }).pool,
  );
  await assert.rejects(
    other.generate("u1", TEMPLATE, "key-12345"),
    IdempotencyKeyReusedError,
  );
});

test("a lost idempotency race returns the winner's test", async () => {
  const race = Object.assign(new Error("dup"), {
    code: "23505",
    constraint: "test_idempotency_unique",
  });
  let lookups = 0;
  const fake = generatorPool({ insertError: race });
  const query = fake.pool.query;
  fake.pool.query = async (sql, params) => {
    if (/t.idempotency_key = \$2/.test(sql)) {
      lookups += 1;
      return { rows: lookups > 1 ? [receiptRow] : [] };
    }
    return query(sql, params);
  };
  const connect = fake.pool.connect;
  fake.pool.connect = async () => {
    const client = await connect();
    return { ...client, query: fake.pool.query };
  };
  const generator = new TestGenerator(fake.pool, () => SEED);
  const receipt = await generator.generate("u1", TEMPLATE, "key-12345");
  assert.equal(receipt.testId, TEST);
  assert.equal(receipt.replayed, true);
  // Without a key the error is not swallowed.
  const plain = new TestGenerator(
    generatorPool({ insertError: race }).pool,
    () => SEED,
  );
  await assert.rejects(plain.generate("u1", TEMPLATE, null), /dup/);
});

test("reading a test returns items for the owner only", async () => {
  const mine = new TestGenerator(generatorPool({ existing: receiptRow }).pool);
  const view = await mine.get("u1", TEST);
  assert.equal(view.items.length, 1);
  assert.equal("answerKey" in view.items[0], false);
  const theirs = new TestGenerator(generatorPool().pool);
  await assert.rejects(theirs.get("u2", TEST), TestNotFoundError);
});

// ---- Templates ----

function templatePool({
  granted = true,
  status = "draft",
  subjects = ["PHY"],
  insertError = null,
} = {}) {
  const calls = [];
  const row = {
    versionId: "tv1",
    templateId: TEMPLATE,
    examId: EXAM,
    code: "MOCK",
    version: 1,
    status,
    ...valid,
    questionCount: 3,
    publishedAt: status === "published" ? new Date(0) : null,
    updatedAt: new Date(0),
  };
  const run = async (sql, params) => {
    calls.push({ sql, params });
    if (["BEGIN", "COMMIT", "ROLLBACK"].includes(sql)) return {};
    if (/JOIN permission p/.test(sql))
      return { rowCount: granted ? 1 : 0, rows: [] };
    if (/SELECT exam_id AS "examId" FROM test_template/.test(sql))
      return { rows: params[0] === TEMPLATE ? [{ examId: EXAM }] : [] };
    if (/SELECT 1 FROM exam WHERE/.test(sql)) return { rowCount: 1, rows: [] };
    if (/INSERT INTO test_template \(/.test(sql)) {
      if (insertError) throw insertError;
      return { rows: [{ id: TEMPLATE }] };
    }
    if (/INSERT INTO test_template_version/.test(sql))
      return { rows: [{ id: "tv2" }] };
    if (/node_type = 'subject'/.test(sql))
      return {
        rowCount: subjects.length,
        rows: subjects.map((code) => ({ code })),
      };
    if (/FROM test_template t/.test(sql)) return { rows: [row] };
    return { rowCount: 1, rows: [] };
  };
  return {
    calls,
    pool: { connect: async () => ({ query: run, release() {} }), query: run },
  };
}

test("templates need an exam grant and a draft to change", async () => {
  const denied = new TestTemplates(templatePool({ granted: false }).pool);
  await assert.rejects(
    denied.create("u1", EXAM, "MOCK", valid),
    TemplateNotFoundError,
  );
  await assert.rejects(denied.get("u1", TEMPLATE), TemplateNotFoundError);
  const unknown = new TestTemplates(templatePool().pool);
  await assert.rejects(
    unknown.publish("u1", "00000000-0000-4000-8000-000000000000"),
    TemplateNotFoundError,
  );
  const frozen = new TestTemplates(templatePool({ status: "published" }).pool);
  await assert.rejects(
    frozen.updateDraft("u1", TEMPLATE, { title: "x" }),
    (error) =>
      error instanceof TemplateConflictError && error.reason === "no-draft",
  );
  await assert.rejects(
    frozen.publish("u1", TEMPLATE),
    (error) => error.reason === "no-draft",
  );
  const drafting = new TestTemplates(templatePool().pool);
  await assert.rejects(
    drafting.createDraft("u1", TEMPLATE),
    (error) => error.reason === "draft-exists",
  );
});

test("template writes validate, audit and translate conflicts", async () => {
  const fake = templatePool();
  const templates = new TestTemplates(fake.pool);
  const created = await templates.create("u1", EXAM, "MOCK", valid);
  assert.equal(created.code, "MOCK");
  await assert.rejects(
    templates.create("u1", EXAM, "MOCK", {
      ...valid,
      sections: [
        { subjectCode: "PHY", questionCount: 1 },
        { subjectCode: "CHE", questionCount: 1 },
      ],
    }),
    TemplateValidationError,
  );
  await assert.rejects(
    templates.updateDraft("u1", TEMPLATE, {
      sections: [
        { subjectCode: "PHY", questionCount: 1 },
        { subjectCode: "CHE", questionCount: 1 },
      ],
    }),
    TemplateValidationError,
  );
  await templates.updateDraft("u1", TEMPLATE, { title: "New" });
  const update = fake.calls.find((call) =>
    /UPDATE test_template_version\s+SET title/.test(call.sql),
  );
  assert.equal(update.params[1], "New");
  const published = await templates.publish("u1", TEMPLATE);
  assert.equal(published.id, TEMPLATE);
  const actions = fake.calls
    .filter((call) => /INSERT INTO audit_event/.test(call.sql))
    .map((call) => call.params[1]);
  assert.deepEqual(actions, [
    "test.template.created",
    "test.template.updated",
    "test.template.published",
  ]);

  const taken = new TestTemplates(
    templatePool({
      insertError: Object.assign(new Error("dup"), {
        code: "23505",
        constraint: "test_template_code_unique",
      }),
    }).pool,
  );
  await assert.rejects(
    taken.create("u1", EXAM, "MOCK", valid),
    (error) => error.reason === "code-taken",
  );
  const broken = new TestTemplates(
    templatePool({ insertError: new Error("boom") }).pool,
  );
  await assert.rejects(broken.create("u1", EXAM, "MOCK", valid), /boom/);
});

test("publishing checks the exam's published subjects", async () => {
  const none = new TestTemplates(templatePool({ subjects: [] }).pool);
  await assert.rejects(
    none.publish("u1", TEMPLATE),
    (error) => error.reason === "exam-not-published",
  );
  const wrong = new TestTemplates(templatePool({ subjects: ["CHE"] }).pool);
  await assert.rejects(wrong.publish("u1", TEMPLATE), (error) => {
    assert.deepEqual(error.issues, [
      { field: "sections[0].subjectCode", issue: "unknown-subject" },
    ]);
    return true;
  });
  const fake = templatePool({ status: "published" });
  const templates = new TestTemplates(fake.pool);
  const next = await templates.createDraft("u1", TEMPLATE);
  assert.equal(next.id, TEMPLATE);
  assert.equal((await templates.list("u1", EXAM)).length, 1);
  assert.equal((await templates.listPublished(EXAM)).length, 1);
});

// ---- HTTP contract ----

let app;
let root;
const original = {
  AUTH_ENABLED: process.env.AUTH_ENABLED,
  DATABASE_URL: process.env.DATABASE_URL,
};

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
  await app.listen(0, "127.0.0.1");
  root = `http://127.0.0.1:${app.getHttpServer().address().port}/api/v1`;
});

after(async () => {
  await app.close();
  for (const [key, value] of Object.entries(original)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});

const call = (method, path, body, headers = {}, token = "A".repeat(43)) =>
  fetch(`${root}${path}`, {
    method,
    headers: {
      "content-type": "application/json",
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...headers,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

const templateView = {
  id: TEMPLATE,
  examId: EXAM,
  code: "MOCK",
  versionId: "tv1",
  version: 1,
  status: "draft",
  ...valid,
  questionCount: 3,
  publishedAt: null,
  updatedAt: new Date(0),
};

test("test routes need a bearer token", async () => {
  for (const [method, path] of [
    ["GET", `/test-templates?examId=${EXAM}`],
    ["POST", "/tests"],
    ["GET", `/tests/${TEST}`],
    ["GET", `/admin/test-templates?examId=${EXAM}`],
  ]) {
    assert.equal(
      (await call(method, path, undefined, {}, null)).status,
      401,
      path,
    );
  }
});

test("admin template routes validate and return the template view", async () => {
  const templates = app.get(TestTemplates);
  templates.create = async () => templateView;
  templates.get = async () => templateView;
  templates.list = async () => [templateView];
  templates.updateDraft = async () => templateView;
  templates.createDraft = async () => ({ ...templateView, version: 2 });
  templates.publish = async () => ({
    ...templateView,
    status: "published",
    publishedAt: new Date(0),
  });
  const bad = await call("POST", "/admin/test-templates", {
    examId: "x",
    code: "lower",
    ...valid,
    mode: "x",
  });
  assert.equal(bad.status, 422);
  assert.deepEqual(
    (await bad.json()).error.details.map((detail) => detail.field),
    ["examId", "code", "mode"],
  );
  const created = await call("POST", "/admin/test-templates", {
    examId: EXAM,
    code: "MOCK",
    ...valid,
  });
  assert.equal(created.status, 201);
  assert.equal(
    (await created.json()).data.updatedAt,
    new Date(0).toISOString(),
  );
  assert.equal(
    (await call("GET", "/admin/test-templates?examId=nope")).status,
    422,
  );
  assert.equal(
    (await (await call("GET", `/admin/test-templates?examId=${EXAM}`)).json())
      .data.length,
    1,
  );
  assert.equal(
    (await call("GET", `/admin/test-templates/${TEMPLATE}`)).status,
    200,
  );
  assert.equal((await call("GET", "/admin/test-templates/nope")).status, 404);
  assert.equal(
    (await call("PATCH", `/admin/test-templates/${TEMPLATE}/draft`, {})).status,
    422,
  );
  assert.equal(
    (
      await call("PATCH", `/admin/test-templates/${TEMPLATE}/draft`, {
        title: "New",
      })
    ).status,
    200,
  );
  assert.equal(
    (await call("PATCH", "/admin/test-templates/nope/draft", { title: "x" }))
      .status,
    404,
  );
  assert.equal(
    (await call("POST", `/admin/test-templates/${TEMPLATE}/drafts`)).status,
    201,
  );
  assert.equal(
    (await call("POST", "/admin/test-templates/nope/drafts")).status,
    404,
  );
  const published = await call(
    "POST",
    `/admin/test-templates/${TEMPLATE}/publish`,
  );
  assert.equal(published.status, 200);
  assert.equal(
    (await published.json()).data.publishedAt,
    new Date(0).toISOString(),
  );
  assert.equal(
    (await call("POST", "/admin/test-templates/nope/publish")).status,
    404,
  );
  templates.publish = async () => {
    throw new TemplateConflictError("exam-not-published");
  };
  const conflict = await call(
    "POST",
    `/admin/test-templates/${TEMPLATE}/publish`,
  );
  assert.equal(conflict.status, 409);
  assert.equal((await conflict.json()).error.code, "exam-not-published");
});

test("student routes generate, replay and read tests without keys", async () => {
  const templates = app.get(TestTemplates);
  const generator = app.get(TestGenerator);
  templates.listPublished = async () => [
    { ...templateView, status: "published", publishedAt: new Date(0) },
  ];
  assert.equal((await call("GET", "/test-templates?examId=x")).status, 422);
  assert.equal(
    (await (await call("GET", `/test-templates?examId=${EXAM}`)).json()).data[0]
      .status,
    "published",
  );

  let seenKey;
  generator.generate = async (_actor, _template, key) => {
    seenKey = key;
    return { ...receiptRow, replayed: key === "replayed-key" };
  };
  const bad = await call(
    "POST",
    "/tests",
    { templateId: "x" },
    { "idempotency-key": "short" },
  );
  assert.equal(bad.status, 422);
  assert.deepEqual(
    (await bad.json()).error.details.map((detail) => detail.field),
    ["templateId", "Idempotency-Key"],
  );
  const fresh = await call("POST", "/tests", { templateId: TEMPLATE });
  assert.equal(fresh.status, 201);
  assert.equal(seenKey, null);
  assert.equal((await fresh.json()).data.testId, TEST);
  const replayed = await call(
    "POST",
    "/tests",
    { templateId: TEMPLATE },
    { "idempotency-key": "replayed-key" },
  );
  assert.equal(replayed.status, 200);
  generator.generate = async () => {
    throw new TestShortageError([
      { subjectCode: "PHY", needed: 3, available: 1 },
    ]);
  };
  const short = await call("POST", "/tests", { templateId: TEMPLATE });
  assert.equal(short.status, 409);
  assert.equal((await short.json()).error.code, "insufficient-questions");

  generator.get = async () => ({
    ...receiptRow,
    items: [
      {
        position: 1,
        questionVersionId: "q1",
        sectionCode: "PHY",
        marks: 4,
        negativeMarks: 1,
        type: "single-choice",
        stem: "Stem",
        options: [{ id: "a", text: "A", correct: true }],
      },
    ],
  });
  const read = await call("GET", `/tests/${TEST}`);
  assert.equal(read.status, 200);
  const body = await read.json();
  assert.deepEqual(body.data.items[0].options, [{ id: "a", text: "A" }]);
  assert.equal((await call("GET", "/tests/nope")).status, 404);
  generator.get = async () => {
    throw new TestNotFoundError();
  };
  assert.equal((await call("GET", `/tests/${TEST}`)).status, 404);
});
