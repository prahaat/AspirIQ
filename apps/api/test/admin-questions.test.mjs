import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { createApp } from "../dist/main.js";
import { AccessTokens } from "../dist/features/identity/access-tokens.js";
import { QuestionDraftAccessError } from "../dist/features/question-bank/question-author-access.js";
import {
  QuestionCodeTakenError,
  QuestionDraftConflictError,
  QuestionDraftRepository,
  QuestionTopicError,
} from "../dist/features/question-bank/question-drafts.js";
import { readDraft } from "../dist/features/question-bank/admin-questions.controller.js";

const EXAM = "c0daec52-32c2-48f8-a4c7-ea921ad988ce";
const QUESTION = "5b7f0c1e-2d3a-4b5c-8d9e-0f1a2b3c4d5e";
const TOPIC = "0b8a7f3e-6f0c-4d8e-9a43-3f1c2b9d7e10";
const content = {
  stem: "Which particle has no charge?",
  options: [
    { id: "a", text: "Proton" },
    { id: "b", text: "Neutron" },
  ],
};
const answerKey = { correctOptionId: "b" };

// ---- Input parsing ----

test("draft input is bounded and checked by the capability", () => {
  const ok = [];
  assert.deepEqual(readDraft({ content, answerKey }, ok), {
    content,
    answerKey,
  });
  assert.deepEqual(ok, []);
  for (const [fields, field, issue] of [
    [{ content: "x", answerKey }, "content", "invalid"],
    [{ content: { ...content, extra: 1 }, answerKey }, "content", "invalid"],
    [
      { content: { ...content, stem: " " }, answerKey },
      "content.stem",
      "invalid",
    ],
    [
      { content: { ...content, stem: "x".repeat(10001) }, answerKey },
      "content.stem",
      "invalid",
    ],
    [
      { content: { ...content, options: [content.options[0]] }, answerKey },
      "content.options",
      "invalid",
    ],
    [
      {
        content: {
          ...content,
          options: [{ id: "a b", text: "x" }, content.options[1]],
        },
        answerKey,
      },
      "content.options[0]",
      "invalid",
    ],
    [
      {
        content: {
          ...content,
          options: [{ id: "a", text: "bell\u0007" }, content.options[1]],
        },
        answerKey,
      },
      "content.options[0].text",
      "invalid",
    ],
    [
      {
        content: {
          ...content,
          options: [content.options[0], content.options[0]],
        },
        answerKey: { correctOptionId: "a" },
      },
      "content.options",
      "duplicate-id",
    ],
    [
      { content, answerKey: { correctOptionId: "z" } },
      "answerKey.correctOptionId",
      "unknown-option",
    ],
    [
      { content, answerKey: { correctOptionId: "b", note: 1 } },
      "answerKey",
      "invalid",
    ],
  ]) {
    const issues = [];
    readDraft(fields, issues);
    assert.equal(issues[0]?.field, field, JSON.stringify(fields).slice(0, 80));
    assert.equal(issues[0]?.issue, issue);
  }
  const multiline = [];
  readDraft(
    { content: { ...content, stem: "Line one\nLine two" }, answerKey },
    multiline,
  );
  assert.deepEqual(multiline, []);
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
    pool: { connect: async () => ({ query: run, release() {} }), query: run },
  };
}

const granted = (sql) =>
  /JOIN permission p/.test(sql) ? { rowCount: 1, rows: [{}] } : null;

test("create checks the topic before inserting and maps duplicate codes", async () => {
  const badTopic = fakePool(
    (sql) =>
      granted(sql) ??
      (/node_type = 'topic'/.test(sql)
        ? { rowCount: 0, rows: [] }
        : { rows: [] }),
  );
  await assert.rejects(
    new QuestionDraftRepository(badTopic.pool).create("u", {
      examId: EXAM,
      stableCode: "Q1",
      content,
      answerKey,
      topicNodeId: TOPIC,
    }),
    QuestionTopicError,
  );
  assert.ok(
    !badTopic.calls.some((call) => /INSERT INTO question /.test(call.sql)),
  );

  const duplicate = fakePool((sql) => {
    if (granted(sql)) return granted(sql);
    if (/INSERT INTO question \(/.test(sql)) {
      throw Object.assign(new Error("dup"), {
        code: "23505",
        constraint: "question_exam_code_unique",
      });
    }
    return { rows: [] };
  });
  await assert.rejects(
    new QuestionDraftRepository(duplicate.pool).create("u", {
      examId: EXAM,
      stableCode: "Q1",
      content,
      answerKey,
    }),
    QuestionCodeTakenError,
  );

  const other = fakePool((sql) => {
    if (granted(sql)) return granted(sql);
    if (/INSERT INTO question \(/.test(sql)) throw new Error("boom");
    return { rows: [] };
  });
  await assert.rejects(
    new QuestionDraftRepository(other.pool).create("u", {
      examId: EXAM,
      stableCode: "Q1",
      content,
      answerKey,
    }),
    /boom/,
  );
});

test("create with a topic stores it and records it in the audit event", async () => {
  const fake = fakePool((sql) => {
    if (granted(sql)) return granted(sql);
    if (/node_type = 'topic'/.test(sql)) return { rowCount: 1, rows: [{}] };
    if (/INSERT INTO question \(/.test(sql))
      return { rows: [{ id: QUESTION }] };
    if (/INSERT INTO question_version/.test(sql)) {
      return { rows: [{ id: "v1", revision: 1 }] };
    }
    return { rowCount: 1, rows: [] };
  });
  await new QuestionDraftRepository(fake.pool).create("u", {
    examId: EXAM,
    stableCode: "Q1",
    content,
    answerKey,
    topicNodeId: TOPIC,
  });
  const topic = fake.calls.find((call) => /SET topic_node_id/.test(call.sql));
  assert.deepEqual(topic.params, ["v1", TOPIC]);
  const audit = fake.calls.find((call) =>
    /INSERT INTO audit_event/.test(call.sql),
  );
  assert.equal(JSON.parse(audit.params[7]).topicNodeId, TOPIC);
});

test("update sets, clears or keeps the topic", async () => {
  const responder = (sql) => {
    if (/SELECT q\.exam_id/.test(sql)) return { rows: [{ exam_id: EXAM }] };
    if (granted(sql)) return granted(sql);
    if (/FOR UPDATE OF v/.test(sql)) return { rowCount: 1, rows: [{}] };
    if (/UPDATE question_version\s+SET stem/.test(sql)) {
      return { rows: [{ question_id: QUESTION, revision: 2 }] };
    }
    if (/UPDATE question_answer_key/.test(sql)) return { rowCount: 1 };
    if (/node_type = 'topic'/.test(sql)) return { rowCount: 1, rows: [{}] };
    return { rowCount: 1, rows: [] };
  };
  for (const [topicNodeId, expected] of [
    [TOPIC, TOPIC],
    [null, null],
  ]) {
    const fake = fakePool(responder);
    await new QuestionDraftRepository(fake.pool).update("u", "v1", 1, {
      content,
      answerKey,
      topicNodeId,
    });
    const set = fake.calls.find((call) => /SET topic_node_id/.test(call.sql));
    assert.equal(set.params[1], expected);
    assert.equal(
      fake.calls.some((call) => /node_type = 'topic'/.test(call.sql)),
      topicNodeId !== null,
    );
  }
  const keep = fakePool(responder);
  await new QuestionDraftRepository(keep.pool).update("u", "v1", 1, {
    content,
    answerKey,
  });
  assert.ok(!keep.calls.some((call) => /SET topic_node_id/.test(call.sql)));
});

test("get checks the grant on the stored exam; list is scoped too", async () => {
  const row = {
    questionId: QUESTION,
    examId: EXAM,
    stableCode: "Q1",
    versionId: "v1",
    version: 1,
    revision: 3,
    status: "draft",
    topicNodeId: null,
    stem: content.stem,
    options: content.options,
    answer: answerKey,
    createdAt: new Date(0),
    updatedAt: new Date(0),
  };
  const fake = fakePool(
    (sql) =>
      granted(sql) ??
      (/JOIN question_answer_key/.test(sql) ? { rows: [row] } : { rows: [] }),
  );
  const view = await new QuestionDraftRepository(fake.pool).get("u", QUESTION);
  assert.equal(view.answerKey.correctOptionId, "b");
  const grant = fake.calls.find((call) => /JOIN permission p/.test(call.sql));
  assert.equal(grant.params[1], EXAM);

  const missing = fakePool(() => ({ rows: [] }));
  await assert.rejects(
    new QuestionDraftRepository(missing.pool).get("u", QUESTION),
    QuestionDraftAccessError,
  );

  const denied = fakePool(() => ({ rowCount: 0, rows: [] }));
  await assert.rejects(
    new QuestionDraftRepository(denied.pool).list("u", EXAM, null),
    QuestionDraftAccessError,
  );
  const listed = fakePool(
    (sql) => granted(sql) ?? { rows: [{ questionId: QUESTION }] },
  );
  const rows = await new QuestionDraftRepository(listed.pool).list(
    "u",
    EXAM,
    TOPIC,
  );
  assert.equal(rows.length, 1);
  assert.match(listed.calls.at(-2).sql, /LIMIT 100/);
  assert.deepEqual(listed.calls.at(-2).params, [EXAM, TOPIC, null]);

  const versions = fakePool(() => ({ rows: [{ id: "v9" }] }));
  assert.equal(
    await new QuestionDraftRepository(versions.pool).draftVersionId(QUESTION),
    "v9",
  );
  const none = fakePool(() => ({ rows: [] }));
  assert.equal(
    await new QuestionDraftRepository(none.pool).draftVersionId(QUESTION),
    null,
  );
});

// ---- HTTP contract with a patched repository ----

let app;
let base;
let drafts;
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
  drafts = app.get(QuestionDraftRepository);
  await app.listen(0, "127.0.0.1");
  base = `http://127.0.0.1:${app.getHttpServer().address().port}/api/v1/admin/questions`;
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

const view = {
  questionId: QUESTION,
  examId: EXAM,
  stableCode: "Q1",
  versionId: "v1",
  version: 1,
  revision: 1,
  status: "draft",
  topicNodeId: null,
  content,
  answerKey,
  createdAt: new Date(0),
  updatedAt: new Date(0),
};

test("question routes need a bearer token", async () => {
  assert.equal(
    (await call("GET", `?examId=${EXAM}`, undefined, null)).status,
    401,
  );
});

test("create validates, then returns the draft with its key", async () => {
  let created;
  drafts.create = async (_actor, input) => {
    created = input;
    return { questionId: QUESTION, versionId: "v1", revision: 1 };
  };
  drafts.get = async () => view;
  const bad = await call("POST", "", {
    examId: "x",
    stableCode: "bad code",
    content,
    answerKey,
    topicNodeId: 5,
  });
  assert.equal(bad.status, 422);
  assert.deepEqual(
    (await bad.json()).error.details.map((detail) => detail.field),
    ["examId", "stableCode", "topicNodeId"],
  );
  assert.equal(created, undefined);
  const ok = await call("POST", "", {
    examId: EXAM,
    stableCode: "NEET.PHY.0001",
    content,
    answerKey,
  });
  assert.equal(ok.status, 201);
  const json = await ok.json();
  assert.equal(json.data.id, QUESTION);
  assert.equal(json.data.answerKey.correctOptionId, "b");
  assert.equal(json.data.type, "single-choice");
  assert.equal(created.topicNodeId, null);
});

test("domain errors map to stable codes", async () => {
  for (const [error, status, code] of [
    [new QuestionDraftAccessError(), 404, "not-found"],
    [new QuestionCodeTakenError(), 409, "code-taken"],
    [new QuestionTopicError(), 422, "validation-error"],
  ]) {
    drafts.create = async () => {
      throw error;
    };
    const response = await call("POST", "", {
      examId: EXAM,
      stableCode: "Q1",
      content,
      answerKey,
    });
    assert.equal(response.status, status);
    assert.equal((await response.json()).error.code, code);
  }
});

test("update resolves the draft and maps revision conflicts", async () => {
  drafts.draftVersionId = async () => null;
  drafts.get = async () => {
    throw new QuestionDraftAccessError();
  };
  const body = { revision: 1, content, answerKey };
  assert.equal((await call("PATCH", `/${QUESTION}/draft`, body)).status, 404);
  drafts.get = async () => ({ ...view, status: "published" });
  const locked = await call("PATCH", `/${QUESTION}/draft`, body);
  assert.equal(locked.status, 409);
  const lockedJson = await locked.json();
  assert.equal(lockedJson.error.code, "invalid-status");
  assert.deepEqual(lockedJson.error.details, [
    { field: "status", issue: "published" },
  ]);
  assert.equal((await call("PATCH", "/nope/draft", body)).status, 404);
  const invalid = await call("PATCH", `/${QUESTION}/draft`, {
    ...body,
    revision: 0,
  });
  assert.equal(invalid.status, 422);

  drafts.draftVersionId = async () => "v1";
  let updated;
  drafts.update = async (_actor, versionId, revision, draft) => {
    updated = { versionId, revision, draft };
    return { questionId: QUESTION, versionId, revision: revision + 1 };
  };
  drafts.get = async () => ({ ...view, revision: 2, topicNodeId: TOPIC });
  const ok = await call("PATCH", `/${QUESTION}/draft`, {
    ...body,
    topicNodeId: TOPIC,
  });
  assert.equal(ok.status, 200);
  assert.equal((await ok.json()).data.revision, 2);
  assert.equal(updated.draft.topicNodeId, TOPIC);
  await call("PATCH", `/${QUESTION}/draft`, body);
  assert.equal("topicNodeId" in updated.draft, false);
  await call("PATCH", `/${QUESTION}/draft`, { ...body, topicNodeId: null });
  assert.equal(updated.draft.topicNodeId, null);

  drafts.update = async () => {
    throw new QuestionDraftConflictError();
  };
  const conflict = await call("PATCH", `/${QUESTION}/draft`, body);
  assert.equal(conflict.status, 409);
  assert.equal((await conflict.json()).error.code, "revision-conflict");
});

test("list and get validate IDs and never return keys in the list", async () => {
  assert.equal((await call("GET", "")).status, 422);
  assert.equal(
    (await call("GET", `?examId=${EXAM}&topicNodeId=x`)).status,
    422,
  );
  assert.equal((await call("GET", `?examId=${EXAM}&other=1`)).status, 422);
  drafts.list = async (_actor, _exam, topic) => [
    {
      questionId: QUESTION,
      stableCode: "Q1",
      versionId: "v1",
      revision: 1,
      status: "draft",
      topicNodeId: topic,
      stem: content.stem,
      updatedAt: new Date(0),
    },
  ];
  const list = await (
    await call("GET", `?examId=${EXAM}&topicNodeId=${TOPIC}`)
  ).json();
  assert.equal(list.data[0].id, QUESTION);
  assert.equal(list.data[0].topicNodeId, TOPIC);
  assert.equal("answerKey" in list.data[0], false);
  drafts.get = async () => view;
  assert.equal((await call("GET", "/nope")).status, 404);
  const one = await (await call("GET", `/${QUESTION}`)).json();
  assert.equal(one.data.stableCode, "Q1");
});
