const { test } = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const app = require("../app/server");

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

function request(url) {
  return new Promise((resolve, reject) => {
    http.get(url, (response) => {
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
