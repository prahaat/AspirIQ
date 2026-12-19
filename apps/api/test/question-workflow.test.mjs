import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { createApp } from "../dist/main.js";
import { AccessTokens } from "../dist/features/identity/access-tokens.js";
import { QuestionDraftAccessError } from "../dist/features/question-bank/question-author-access.js";
import {
  QuestionWorkflow,
  QuestionWorkflowError,
} from "../dist/features/question-bank/question-workflow.js";

const EXAM = "c0daec52-32c2-48f8-a4c7-ea921ad988ce";
const QUESTION = "5b7f0c1e-2d3a-4b5c-8d9e-0f1a2b3c4d5e";

function fakePool(version, { granted = true, live = false } = {}) {
  const calls = [];
  const run = async (sql, params) => {
    calls.push({ sql, params });
    if (["BEGIN", "COMMIT", "ROLLBACK"].includes(sql)) return {};
    if (/SELECT exam_id AS "examId" FROM question/.test(sql)) {
      return { rows: version === null ? [] : [{ examId: EXAM }] };
    }
    if (/JOIN permission p/.test(sql)) {
      return granted ? { rowCount: 1, rows: [{}] } : { rowCount: 0, rows: [] };
    }
    if (/FOR UPDATE OF v/.test(sql)) return { rows: version ? [version] : [] };
    if (/INSERT INTO question_review/.test(sql))
      return { rows: [{ id: "r1" }] };
    if (/status = 'published' AND id <> \$2/.test(sql)) {
      return { rowCount: live ? 1 : 0, rows: [] };
    }
    if (/FROM question_review r/.test(sql)) {
      return {
        rows: [
          {
            id: "r1",
            revision: 2,
            reviewerId: "rev",
            decision: "rejected",
            reason: "Fix option B",
            createdAt: new Date(0),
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

const version = (overrides = {}) => ({
  id: "v1",
  questionId: QUESTION,
  examId: EXAM,
  version: 1,
  revision: 2,
  status: "draft",
  createdBy: "author",
  updatedBy: "author",
  submittedBy: null,
  ...overrides,
});

const audited = (fake) =>
  fake.calls.filter((call) => /INSERT INTO audit_event/.test(call.sql));
const conflict = (reason) => (error) =>
  error instanceof QuestionWorkflowError && error.reason === reason;

test("submit moves the matching draft revision to review and audits it", async () => {
  const fake = fakePool(version());
  const receipt = await new QuestionWorkflow(fake.pool).submit(
    "author",
    QUESTION,
    2,
  );
  assert.equal(receipt.status, "in_review");
  const grant = fake.calls.find((call) => /JOIN permission p/.test(call.sql));
  assert.deepEqual(grant.params, ["author", EXAM, ["question.author"]]);
  const [event] = audited(fake);
  assert.equal(event.params[1], "question.submitted");
  assert.deepEqual(JSON.parse(event.params[7]), {
    questionId: QUESTION,
    version: 1,
    revision: 2,
    from: "draft",
    to: "in_review",
  });

  await assert.rejects(
    new QuestionWorkflow(fakePool(version()).pool).submit(
      "author",
      QUESTION,
      1,
    ),
    conflict("revision-conflict"),
  );
  await assert.rejects(
    new QuestionWorkflow(
      fakePool(version({ status: "in_review" })).pool,
    ).submit("author", QUESTION, 2),
    (error) =>
      conflict("invalid-status")(error) && error.status === "in_review",
  );
});

test("unknown questions and missing grants look the same", async () => {
  for (const fake of [
    fakePool(null),
    fakePool(version(), { granted: false }),
  ]) {
    await assert.rejects(
      new QuestionWorkflow(fake.pool).publish("p", QUESTION),
      QuestionDraftAccessError,
    );
    assert.equal(audited(fake).length, 0);
    assert.equal(fake.calls.at(-1).sql, "ROLLBACK");
  }
  const noVersion = fakePool(undefined);
  await assert.rejects(
    new QuestionWorkflow(noVersion.pool).retire("p", QUESTION),
    QuestionDraftAccessError,
  );
});

test("reviewers cannot review what they wrote, edited or submitted", async () => {
  for (const who of ["createdBy", "updatedBy", "submittedBy"]) {
    const fake = fakePool(
      version({ status: "in_review", submittedBy: "author", [who]: "rev" }),
    );
    await assert.rejects(
      new QuestionWorkflow(fake.pool).review(
        "rev",
        QUESTION,
        2,
        "approved",
        "ok",
      ),
      conflict("self-review"),
    );
    assert.ok(
      !fake.calls.some((call) => /INSERT INTO question_review/.test(call.sql)),
    );
  }
});

test("approval and rejection record the review and keep the reason out of audit", async () => {
  const approve = fakePool(
    version({ status: "in_review", submittedBy: "author" }),
  );
  const approved = await new QuestionWorkflow(approve.pool).review(
    "rev",
    QUESTION,
    2,
    "approved",
    "Clear and correct",
  );
  assert.equal(approved.status, "approved");
  assert.equal(approved.reviewId, "r1");
  const insert = approve.calls.find((call) =>
    /INSERT INTO question_review/.test(call.sql),
  );
  assert.deepEqual(insert.params, [
    "v1",
    2,
    "rev",
    "approved",
    "Clear and correct",
  ]);
  const grant = approve.calls.find((call) =>
    /JOIN permission p/.test(call.sql),
  );
  assert.deepEqual(grant.params[2], ["question.review"]);
  assert.equal(audited(approve)[0].params[1], "question.approved");
  assert.doesNotMatch(audited(approve)[0].params[7], /Clear and correct/);

  const reject = fakePool(
    version({ status: "in_review", submittedBy: "author" }),
  );
  const rejected = await new QuestionWorkflow(reject.pool).review(
    "rev",
    QUESTION,
    2,
    "rejected",
    "Fix option B",
  );
  assert.equal(rejected.status, "draft");
  assert.equal(audited(reject)[0].params[1], "question.rejected");
  assert.ok(
    reject.calls.some((call) =>
      /SET status = 'draft', submitted_by = NULL/.test(call.sql),
    ),
  );

  await assert.rejects(
    new QuestionWorkflow(
      fakePool(version({ status: "in_review" })).pool,
    ).review("rev", QUESTION, 1, "approved", "ok"),
    conflict("revision-conflict"),
  );
});

test("publish needs an approved version and no other live version", async () => {
  const fake = fakePool(version({ status: "approved" }));
  const receipt = await new QuestionWorkflow(fake.pool).publish(
    "pub",
    QUESTION,
  );
  assert.equal(receipt.status, "published");
  assert.equal(audited(fake)[0].params[1], "question.published");
  assert.deepEqual(
    fake.calls.find((call) => /JOIN permission p/.test(call.sql)).params[2],
    ["question.publish"],
  );
  await assert.rejects(
    new QuestionWorkflow(
      fakePool(version({ status: "in_review" })).pool,
    ).publish("pub", QUESTION),
    conflict("invalid-status"),
  );
  await assert.rejects(
    new QuestionWorkflow(
      fakePool(version({ status: "approved" }), { live: true }).pool,
    ).publish("pub", QUESTION),
    conflict("already-published"),
  );
});

test("withdraw, retire and review history", async () => {
  for (const status of ["in_review", "approved"]) {
    const fake = fakePool(version({ status }));
    assert.equal(
      (await new QuestionWorkflow(fake.pool).withdraw("author", QUESTION))
        .status,
      "draft",
    );
  }
  await assert.rejects(
    new QuestionWorkflow(fakePool(version()).pool).withdraw("author", QUESTION),
    conflict("invalid-status"),
  );
  const retire = fakePool(version({ status: "published" }));
  assert.equal(
    (await new QuestionWorkflow(retire.pool).retire("pub", QUESTION)).status,
    "retired",
  );
  assert.deepEqual(
    retire.calls.find((call) => /JOIN permission p/.test(call.sql)).params[2],
    ["question.retire"],
  );
  await assert.rejects(
    new QuestionWorkflow(fakePool(version({ status: "approved" })).pool).retire(
      "pub",
      QUESTION,
    ),
    conflict("invalid-status"),
  );
  const history = fakePool(version());
  const reviews = await new QuestionWorkflow(history.pool).reviews(
    "x",
    QUESTION,
  );
  assert.equal(reviews[0].reason, "Fix option B");
  assert.deepEqual(
    history.calls.find((call) => /JOIN permission p/.test(call.sql)).params[2],
    ["question.author", "question.review", "question.publish"],
  );
  await assert.rejects(
    new QuestionWorkflow(fakePool(null).pool).reviews("x", QUESTION),
    QuestionDraftAccessError,
  );
});

// ---- HTTP contract with a patched workflow ----

let app;
let base;
let workflow;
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
  workflow = app.get(QuestionWorkflow);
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

const post = (path, body) =>
  fetch(`${base}${path}`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${"A".repeat(43)}`,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

const receipt = (status) => ({
  questionId: QUESTION,
  versionId: "v1",
  version: 1,
  revision: 2,
  status,
});

test("workflow routes validate input and return the new status", async () => {
  let seen;
  workflow.submit = async (actor, id, revision) => {
    seen = { actor, id, revision };
    return receipt("in_review");
  };
  assert.equal((await post(`/${QUESTION}/submit`, {})).status, 422);
  assert.equal((await post("/nope/submit", { revision: 2 })).status, 404);
  const submitted = await post(`/${QUESTION}/submit`, { revision: 2 });
  assert.equal(submitted.status, 200);
  assert.equal((await submitted.json()).data.status, "in_review");
  assert.deepEqual(seen, { actor: "u1", id: QUESTION, revision: 2 });

  workflow.review = async (_a, _q, _r, decision, reason) => {
    seen = { decision, reason };
    return {
      ...receipt(decision === "approved" ? "approved" : "draft"),
      reviewId: "r1",
    };
  };
  const badReview = await post(`/${QUESTION}/reviews`, {
    revision: 2,
    decision: "maybe",
    reason: " ",
  });
  assert.deepEqual(
    (await badReview.json()).error.details.map((detail) => detail.field),
    ["decision", "reason"],
  );
  const reviewed = await post(`/${QUESTION}/reviews`, {
    revision: 2,
    decision: "approved",
    reason: "  Looks right  ",
  });
  assert.equal(reviewed.status, 201);
  assert.equal((await reviewed.json()).data.reviewId, "r1");
  assert.deepEqual(seen, { decision: "approved", reason: "Looks right" });

  workflow.publish = async () => receipt("published");
  workflow.retire = async () => receipt("retired");
  workflow.withdraw = async () => receipt("draft");
  assert.equal(
    (await (await post(`/${QUESTION}/publish`)).json()).data.status,
    "published",
  );
  assert.equal(
    (await (await post(`/${QUESTION}/retire`)).json()).data.status,
    "retired",
  );
  assert.equal(
    (await (await post(`/${QUESTION}/withdraw`)).json()).data.status,
    "draft",
  );
  assert.equal(
    (await post(`/${QUESTION}/publish`, { force: true })).status,
    422,
  );
});

test("workflow conflicts and history use stable shapes", async () => {
  workflow.publish = async () => {
    throw new QuestionWorkflowError("self-review", "in_review");
  };
  const conflictResponse = await post(`/${QUESTION}/publish`);
  assert.equal(conflictResponse.status, 409);
  const json = await conflictResponse.json();
  assert.equal(json.error.code, "self-review");
  assert.deepEqual(json.error.details, [
    { field: "status", issue: "in_review" },
  ]);
  workflow.retire = async () => {
    throw new QuestionWorkflowError("already-published");
  };
  const noStatus = await (await post(`/${QUESTION}/retire`)).json();
  assert.equal(noStatus.error.details, undefined);

  workflow.reviews = async () => [
    {
      id: "r1",
      revision: 2,
      reviewerId: "rev",
      decision: "rejected",
      reason: "Fix option B",
      createdAt: new Date(0),
    },
  ];
  const history = await fetch(`${base}/${QUESTION}/reviews`, {
    headers: { authorization: `Bearer ${"A".repeat(43)}` },
  });
  assert.equal(
    (await history.json()).data[0].createdAt,
    new Date(0).toISOString(),
  );
  const bad = await fetch(`${base}/nope/reviews`, {
    headers: { authorization: `Bearer ${"A".repeat(43)}` },
  });
  assert.equal(bad.status, 404);
  const badStatus = await fetch(`${base}?examId=${EXAM}&status=live`, {
    headers: { authorization: `Bearer ${"A".repeat(43)}` },
  });
  assert.equal(badStatus.status, 422);
});
