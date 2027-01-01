const { test } = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const app = require("../server");

async function startServer(t) {
  const server = app.listen(0, "127.0.0.1");

  await new Promise((resolve, reject) => {
    server.once("listening", resolve);
    server.once("error", reject);
  });

  t.after(() => new Promise((resolve, reject) => {
    server.close((error) => (error ? reject(error) : resolve()));
  }));

  return `http://127.0.0.1:${server.address().port}`;
}

function request(url, options = {}) {
  return new Promise((resolve, reject) => {
    http.get(url, options, (response) => {
      let body = "";
      response.setEncoding("utf8");
      response.on("data", (chunk) => { body += chunk; });
      response.on("end", () => resolve({ response, body }));
    }).on("error", reject);
  });
}

test("GET / returns service status and environment", async (t) => {
  const baseUrl = await startServer(t);
  const { response, body } = await request(baseUrl);

  assert.equal(response.statusCode, 200);
  const payload = JSON.parse(body);
  assert.equal(payload.message, "Node.js app running on ECS!");
  assert.equal(typeof payload.environment, "string");
});

test("GET /health returns healthy status", async (t) => {
  const baseUrl = await startServer(t);
  const { response, body } = await request(`${baseUrl}/health`);

  assert.equal(response.statusCode, 200);
  assert.deepEqual(JSON.parse(body), { status: "healthy" });
});

test("GET /ready returns a readiness response", async (t) => {
  const baseUrl = await startServer(t);
  const { response, body } = await request(`${baseUrl}/ready`);

  assert.equal(response.statusCode, 200);
  assert.ok(response.headers["content-type"].includes("application/json"));
  assert.deepEqual(JSON.parse(body), { status: "ready" });
});

test("GET /ready returns 503 while the app is draining", async (t) => {
  const previousState = app.locals.isShuttingDown;
  app.locals.isShuttingDown = true;
  t.after(() => { app.locals.isShuttingDown = previousState; });

  const baseUrl = await startServer(t);
  const { response, body } = await request(`${baseUrl}/ready`);

  assert.equal(response.statusCode, 503);
  assert.deepEqual(JSON.parse(body), { status: "shutting_down" });
});

test("requests receive unique server-generated correlation IDs", async (t) => {
  const baseUrl = await startServer(t);
  const first = await request(baseUrl, {
    headers: { "X-Request-ID": "client-controlled-id" }
  });
  const second = await request(`${baseUrl}/health`);

  const firstId = first.response.headers["x-request-id"];
  const secondId = second.response.headers["x-request-id"];

  assert.match(firstId, /^[0-9a-f-]{36}$/);
  assert.notEqual(firstId, "client-controlled-id");
  assert.notEqual(secondId, firstId);
});

test("structured request logs correlate IDs and omit query strings", async (t) => {
  const baseUrl = await startServer(t);
  const originalLog = console.log;
  const entries = [];
  let responseRequestId;
  console.log = (message) => entries.push(message);

  try {
    const { response } = await request(
      `${baseUrl}/ready?access_token=do-not-log-this`
    );
    assert.equal(response.statusCode, 200);
    responseRequestId = response.headers["x-request-id"];
  } finally {
    console.log = originalLog;
  }

  assert.equal(entries.length, 1);
  const record = JSON.parse(entries[0]);

  assert.equal(record.event, "http_request");
  assert.equal(record.request_id, responseRequestId);
  assert.equal(record.method, "GET");
  assert.equal(record.path, "/ready");
  assert.equal(record.status_code, 200);
  assert.ok(record.duration_ms >= 0);
  assert.equal(entries[0].includes("do-not-log-this"), false);
  assert.equal(entries[0].includes("access_token"), false);
});

test("GET /api returns service metadata and an ISO timestamp", async (t) => {
  const baseUrl = await startServer(t);
  const { response, body } = await request(`${baseUrl}/api`);
  const payload = JSON.parse(body);

  assert.equal(response.statusCode, 200);
  assert.equal(payload.service, "ecs-dynatrace-node-app");
  assert.equal(new Date(payload.timestamp).toISOString(), payload.timestamp);
});

test("unknown routes return 404", async (t) => {
  const baseUrl = await startServer(t);
  const { response } = await request(`${baseUrl}/missing`);

  assert.equal(response.statusCode, 404);
});

test("Express does not disclose its framework header", async (t) => {
  const baseUrl = await startServer(t);
  const { response } = await request(baseUrl);

  assert.equal(response.headers["x-powered-by"], undefined);
});
